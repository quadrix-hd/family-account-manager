// Package migrate imports data from a v1 installation (Baserow REST API).
package migrate

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/crypt"
	"github.com/quadrix-hd/family-account-manager/internal/store"
)

// Options for FromBaserow.
type Options struct {
	URL        string           // Baserow base URL, e.g. http://baserow
	Token      string           // database token ("Token …" auth)
	Tables     map[string]int64 // accounts, persons, categories, providers, system (optional), shares (ignored)
	SchemaLang string           // "de" or "en" – field names of the v1 schema
	HTTPClient *http.Client     // optional; default with 30 s timeout
}

// Result holds the imported entities with their ORIGINAL Baserow row IDs (required: the client-side
// vault binds account secrets to "account:<id>").
type Result struct {
	Categories []store.Category
	Persons    []store.Person
	Providers  []store.Provider
	Accounts   []store.Account
	Vault      *store.VaultMeta
	Media      map[string][]byte // media id → bytes (avatars/logos), ids referenced by persons/providers
	MediaMeta  []store.Media
	// SkippedMedia counts avatars/logos that could not be downloaded or were not an allowed image
	// (PNG, JPEG, WEBP, GIF, ≤ 5 MB). The entity is imported without the image.
	SkippedMedia int
}

var (
	// ErrOptions is returned for missing or invalid options (URL, token, table IDs).
	ErrOptions = errors.New("migrate: invalid options")
	// ErrUnreachable is returned when Baserow cannot be reached.
	ErrUnreachable = errors.New("migrate: baserow unreachable")
	// ErrUnauthorized is returned when Baserow rejects the token (401/403).
	ErrUnauthorized = errors.New("migrate: baserow rejected the token")
	// ErrTableNotFound is returned when a table ID does not exist (404).
	ErrTableNotFound = errors.New("migrate: baserow table not found")
	// ErrResponse is returned for unexpected or malformed Baserow responses.
	ErrResponse = errors.New("migrate: unexpected baserow response")
	// ErrInvalidVault is returned when the vault metadata in the system table is malformed.
	ErrInvalidVault = errors.New("migrate: invalid vault metadata in system table")
)

const (
	pageSize        = 200
	maxPages        = 500      // 100 000 rows per table, like v1
	maxPageBytes    = 64 << 20 // one rows page
	defaultTimeout  = 30 * time.Second
	maxSecretLength = 40000
	// maxTotalBytes bounds the JSON read from Baserow over the whole migration (all tables and
	// pages), so a malicious or broken server cannot exhaust memory with many large pages.
	maxTotalBytes = 256 << 20
	// maxMediaBytes bounds the total size of downloaded avatars/logos; further images are skipped.
	// (A store with more media could not be exported as a backup anyway, see backup.MaxSize.)
	maxMediaBytes = 150 << 20
	// maxFieldRunes truncates text values (the largest limit the API accepts for any text field).
	maxFieldRunes = 10000
	// maxSafeID is the largest row ID that survives a round trip through JavaScript numbers; the
	// client binds vault ciphertexts to "account:<id>", so larger IDs would break decryption.
	maxSafeID = 1<<53 - 1
)

// FromBaserow reads all rows (paged) and maps them. Option values (German or English) become the
// language-neutral keys. Field names are looked up in the configured schema language first, then
// in the other one. Links to rows that do not exist are dropped, URLs that are not http(s) are
// cleared, unknown select options become null and malformed vault envelopes are dropped.
func FromBaserow(ctx context.Context, o Options) (*Result, error) {
	c, err := newClient(o)
	if err != nil {
		return nil, err
	}
	lang := strings.ToLower(strings.TrimSpace(o.SchemaLang))

	tables := map[string][]row{}
	for _, t := range []string{"categories", "persons", "providers", "accounts"} {
		id := o.Tables[t]
		if id <= 0 {
			return nil, fmt.Errorf("%w: table id for %s missing", ErrOptions, t)
		}
		rows, err := c.listRows(ctx, id)
		if err != nil {
			return nil, fmt.Errorf("read %s: %w", t, err)
		}
		tables[t] = rows
	}

	res := &Result{Media: map[string][]byte{}, MediaMeta: []store.Media{}}
	now := time.Now().UTC()

	// Categories
	catIDs := map[int64]bool{}
	for _, r := range tables["categories"] {
		f := fields{r, lang, "categories"}
		res.Categories = append(res.Categories, store.Category{
			ID:          r.id,
			Name:        f.str("name"),
			Description: f.str("description"),
			Icon:        f.str("icon"),
			Color:       f.str("color"),
		})
		catIDs[r.id] = true
	}

	// Persons
	personIDs := map[int64]bool{}
	for _, r := range tables["persons"] {
		f := fields{r, lang, "persons"}
		p := store.Person{
			ID:       r.id,
			Name:     f.str("name"),
			Emails:   splitEmails(f.str("emails")),
			Phone:    f.str("phone"),
			Relation: f.str("relation"),
			Notes:    f.str("notes"),
		}
		p.Avatar = c.importImage(ctx, f.raw("avatar"), res, now)
		res.Persons = append(res.Persons, p)
		personIDs[r.id] = true
	}

	// Providers
	providerIDs := map[int64]bool{}
	for _, r := range tables["providers"] {
		f := fields{r, lang, "providers"}
		p := store.Provider{
			ID:          r.id,
			Name:        f.str("name"),
			Website:     httpURL(f.str("website")),
			LoginURL:    httpURL(f.str("loginUrl")),
			Description: f.str("description"),
			Notes:       f.str("notes"),
			CategoryID:  existing(f.link("category"), catIDs),
		}
		p.Logo = c.importImage(ctx, f.raw("logo"), res, now)
		res.Providers = append(res.Providers, p)
		providerIDs[r.id] = true
	}

	// Accounts
	for _, r := range tables["accounts"] {
		f := fields{r, lang, "accounts"}
		a := store.Account{
			ID:                 r.id,
			Name:               f.str("name"),
			ProviderID:         existing(f.link("provider"), providerIDs),
			LoginURL:           httpURL(f.str("loginUrl")),
			Username:           f.str("username"),
			LoginEmail:         f.str("loginEmail"),
			PersonID:           existing(f.link("person"), personIDs),
			CategoryID:         existing(f.link("category"), catIDs),
			CustomerNumber:     f.str("customerNumber"),
			PasswordStatus:     f.option("passwordStatus"),
			TwoFactorStatus:    f.option("twoFactorStatus"),
			AccountStatus:      f.option("accountStatus"),
			Recovery:           f.str("recovery"),
			PasswordManagerRef: f.str("passwordManagerRef"),
			Notes:              f.str("notes"),
			Archived:           f.bool("archived"),
			CreatedAt:          f.time("createdAt", now),
			UpdatedAt:          f.time("updatedAt", now),
		}
		if s := strings.TrimSpace(f.fullStr("secret")); validEnvelope(s) {
			a.Secret = s
		}
		res.Accounts = append(res.Accounts, a)
	}

	// Vault metadata (optional system table).
	if id := o.Tables["system"]; id > 0 {
		rows, err := c.listRows(ctx, id)
		if err != nil {
			return nil, fmt.Errorf("read system: %w", err)
		}
		for _, r := range rows {
			f := fields{r, lang, "system"}
			if f.str("key") != "vault" {
				continue
			}
			v := strings.TrimSpace(f.fullStr("value"))
			if v == "" {
				break
			}
			meta, err := parseVault(v)
			if err != nil {
				return nil, err
			}
			res.Vault = meta
			break
		}
	}
	return res, nil
}

// --- HTTP client ---

type client struct {
	base       *url.URL
	token      string
	http       *http.Client
	readBytes  int64 // JSON bytes read so far (maxTotalBytes)
	mediaBytes int64 // image bytes kept so far (maxMediaBytes)
}

func newClient(o Options) (*client, error) {
	raw := strings.TrimRight(strings.TrimSpace(o.URL), "/")
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.User != nil {
		return nil, fmt.Errorf("%w: URL must be http(s)://host[:port]", ErrOptions)
	}
	u.RawQuery, u.Fragment = "", ""
	token := strings.TrimSpace(o.Token)
	if token == "" || strings.ContainsAny(token, "\r\n") {
		return nil, fmt.Errorf("%w: token missing", ErrOptions)
	}
	hc := o.HTTPClient
	if hc == nil {
		hc = &http.Client{Timeout: defaultTimeout}
	}
	return &client{base: u, token: token, http: hc}, nil
}

type rowsPage struct {
	Next    *string                      `json:"next"`
	Results []map[string]json.RawMessage `json:"results"`
}

type row struct {
	id int64
	m  map[string]json.RawMessage
}

func (c *client) listRows(ctx context.Context, table int64) ([]row, error) {
	var out []row
	seen := map[int64]bool{}
	for page := 1; page <= maxPages; page++ {
		u := *c.base
		u.Path = strings.TrimRight(u.Path, "/") + fmt.Sprintf("/api/database/rows/table/%d/", table)
		u.RawQuery = url.Values{
			"user_field_names": {"true"},
			"size":             {strconv.Itoa(pageSize)},
			"page":             {strconv.Itoa(page)},
		}.Encode()
		var p rowsPage
		if err := c.getJSON(ctx, u.String(), &p); err != nil {
			return nil, err
		}
		if len(p.Results) > pageSize {
			return nil, fmt.Errorf("%w: page with %d rows (requested %d)", ErrResponse, len(p.Results), pageSize)
		}
		for _, m := range p.Results {
			var id int64
			if err := json.Unmarshal(m["id"], &id); err != nil || id <= 0 || id > maxSafeID {
				return nil, fmt.Errorf("%w: row without valid id", ErrResponse)
			}
			if seen[id] {
				continue
			}
			seen[id] = true
			out = append(out, row{id: id, m: m})
		}
		// Do not follow the "next" URL itself: it is built from Baserow's PUBLIC_BACKEND_URL,
		// which is often not reachable from this container.
		if p.Next == nil || *p.Next == "" || len(p.Results) == 0 {
			return out, nil
		}
	}
	return nil, fmt.Errorf("%w: table %d has more than %d rows", ErrResponse, table, maxPages*pageSize)
}

func (c *client) getJSON(ctx context.Context, u string, dst any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return fmt.Errorf("%w: %v", ErrOptions, err)
	}
	req.Header.Set("Authorization", "Token "+c.token)
	req.Header.Set("Accept", "application/json")
	resp, err := c.http.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return fmt.Errorf("%w: %v", ErrUnreachable, redact(err))
	}
	defer resp.Body.Close()
	switch {
	case resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden:
		return ErrUnauthorized
	case resp.StatusCode == http.StatusNotFound:
		return ErrTableNotFound
	case resp.StatusCode != http.StatusOK:
		return fmt.Errorf("%w: HTTP %d", ErrResponse, resp.StatusCode)
	}
	limit := min(int64(maxPageBytes), maxTotalBytes-c.readBytes)
	body, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil {
		return fmt.Errorf("%w: %v", ErrUnreachable, err)
	}
	if int64(len(body)) > limit {
		return fmt.Errorf("%w: response too large", ErrResponse)
	}
	c.readBytes += int64(len(body))
	if err := json.Unmarshal(body, dst); err != nil {
		return fmt.Errorf("%w: invalid JSON", ErrResponse)
	}
	return nil
}

// redact strips the URL from *url.Error so query strings never end up in error messages.
func redact(err error) error {
	var ue *url.Error
	if errors.As(err, &ue) {
		return ue.Err
	}
	return err
}

// --- images ---

type fileRef struct {
	URL  string `json:"url"`
	Name string `json:"name"`
}

// importImage downloads the first file of a Baserow file field and registers it as media.
// Returns the media id or "" (no file, or skipped).
func (c *client) importImage(ctx context.Context, raw json.RawMessage, res *Result, now time.Time) string {
	var files []fileRef
	if len(raw) == 0 || json.Unmarshal(raw, &files) != nil || len(files) == 0 {
		return ""
	}
	f := files[0]
	if f.URL == "" && f.Name == "" {
		return ""
	}
	data, ok := c.downloadImage(ctx, f)
	if !ok {
		res.SkippedMedia++
		return ""
	}
	mime, ok := store.SniffImage(data)
	if !ok || c.mediaBytes+int64(len(data)) > maxMediaBytes {
		res.SkippedMedia++
		return ""
	}
	c.mediaBytes += int64(len(data))
	id := crypt.RandomHex(16)
	res.Media[id] = data
	res.MediaMeta = append(res.MediaMeta, store.Media{ID: id, Mime: mime, Size: len(data), CreatedAt: now})
	return id
}

// downloadImage tries, in order: the file's url (resolved against the base URL if relative), the
// same path on the configured base URL (Baserow's PUBLIC_BACKEND_URL is often a host name that is
// not reachable from here), and {base}/media/user_files/{name}. The token is never sent.
// Only the configured Baserow host is ever contacted: the URLs come from row data, so following
// them to other hosts would let whoever can edit Baserow rows make this server issue requests to
// arbitrary (internal) addresses (SSRF).
func (c *client) downloadImage(ctx context.Context, f fileRef) ([]byte, bool) {
	var candidates []string
	add := func(u *url.URL) {
		if u == nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" ||
			!strings.EqualFold(u.Host, c.base.Host) || u.User != nil {
			return
		}
		s := u.String()
		for _, x := range candidates {
			if x == s {
				return
			}
		}
		candidates = append(candidates, s)
	}
	if f.URL != "" {
		if ref, err := url.Parse(f.URL); err == nil {
			abs := c.base.ResolveReference(ref)
			add(abs)
			onBase := *c.base
			onBase.Path, onBase.RawPath, onBase.RawQuery = abs.Path, abs.RawPath, abs.RawQuery
			add(&onBase)
		}
	}
	if f.Name != "" && !strings.ContainsAny(f.Name, "/\\") && f.Name != ".." {
		u := *c.base
		u.Path = strings.TrimRight(u.Path, "/") + "/media/user_files/" + f.Name
		u.RawPath, u.RawQuery = "", ""
		add(&u)
	}
	for _, u := range candidates {
		if data, err := c.fetch(ctx, u); err == nil {
			return data, true
		}
		if ctx.Err() != nil {
			return nil, false
		}
	}
	return nil, false
}

func (c *client) fetch(ctx context.Context, u string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, err
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	if resp.ContentLength > store.MaxMediaSize {
		return nil, errors.New("too large")
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, store.MaxMediaSize+1))
	if err != nil {
		return nil, err
	}
	if len(data) > store.MaxMediaSize {
		return nil, errors.New("too large")
	}
	return data, nil
}

// --- field access ---

// fieldNames maps table → app key → [German name, English name] (schema/baserow-schema.json).
var fieldNames = map[string]map[string][2]string{
	"categories": {
		"name":        {"Name", "Name"},
		"description": {"Beschreibung", "Description"},
		"icon":        {"Icon", "Icon"},
		"color":       {"Farbe", "Color"},
	},
	"persons": {
		"name":     {"Name", "Name"},
		"avatar":   {"Avatar", "Avatar"},
		"emails":   {"E-Mail-Adressen", "Email addresses"},
		"phone":    {"Telefonnummer", "Phone number"},
		"relation": {"Beziehung", "Relationship"},
		"notes":    {"Notizen", "Notes"},
	},
	"providers": {
		"name":        {"Name", "Name"},
		"website":     {"Website", "Website"},
		"loginUrl":    {"Login-URL", "Login URL"},
		"logo":        {"Logo", "Logo"},
		"description": {"Beschreibung", "Description"},
		"notes":       {"Notizen", "Notes"},
		"category":    {"Kategorie", "Category"},
	},
	"accounts": {
		"name":               {"Account-Name", "Account name"},
		"provider":           {"Anbieter", "Provider"},
		"loginUrl":           {"Login-URL", "Login URL"},
		"username":           {"Benutzername", "Username"},
		"loginEmail":         {"Login-E-Mail", "Login email"},
		"person":             {"Person", "Person"},
		"category":           {"Kategorie", "Category"},
		"customerNumber":     {"Kunden-/Vertragsnummer", "Customer/contract number"},
		"passwordStatus":     {"Passwortstatus", "Password status"},
		"twoFactorStatus":    {"2FA-Status", "2FA status"},
		"accountStatus":      {"Accountstatus", "Account status"},
		"recovery":           {"Recovery-Methode", "Recovery method"},
		"passwordManagerRef": {"Passwortmanager-Verweis", "Password manager reference"},
		"secret":             {"Tresor (verschlüsselt)", "Vault (encrypted)"},
		"notes":              {"Notizen", "Notes"},
		"archived":           {"Archiviert", "Archived"},
		"createdAt":          {"Erstellt am", "Created on"},
		"updatedAt":          {"Zuletzt aktualisiert", "Last updated"},
	},
	"system": {
		"key":   {"Schlüssel", "Key"},
		"value": {"Wert", "Value"},
	},
}

// optionValues maps select field → key → [German value, English value].
var optionValues = map[string]map[string][2]string{
	"passwordStatus": {
		"known":   {"Bekannt", "Known"},
		"unknown": {"Unbekannt", "Unknown"},
		"reset":   {"Muss zurückgesetzt werden", "Needs reset"},
		"manager": {"Im Passwortmanager gespeichert", "Stored in password manager"},
		"vault":   {"Im Tresor gespeichert", "Stored in vault"},
	},
	"twoFactorStatus": {
		"active":   {"Aktiv", "Active"},
		"inactive": {"Inaktiv", "Inactive"},
		"unknown":  {"Unbekannt", "Unknown"},
	},
	"accountStatus": {
		"active":   {"Aktiv", "Active"},
		"inactive": {"Inaktiv", "Inactive"},
		"locked":   {"Gesperrt", "Locked"},
		"unknown":  {"Unbekannt", "Unknown"},
		"review":   {"Wird überprüft", "Under review"},
	},
}

type fields struct {
	r     row
	lang  string
	table string
}

// raw returns the raw value of a field, trying the configured language's name first.
func (f fields) raw(key string) json.RawMessage {
	names, ok := fieldNames[f.table][key]
	if !ok {
		return nil
	}
	order := []string{names[0], names[1]}
	if f.lang == "en" {
		order = []string{names[1], names[0]}
	}
	for _, n := range order {
		if v, ok := f.r.m[n]; ok {
			return v
		}
	}
	return nil
}

// str returns text fields truncated to maxFieldRunes; numbers are formatted, null/missing/other
// types become "".
func (f fields) str(key string) string { return truncate(f.fullStr(key), maxFieldRunes) }

// fullStr is str without truncation (vault envelopes and metadata, validated by their own rules).
func (f fields) fullStr(key string) string {
	v := bytes.TrimSpace(f.raw(key))
	if len(v) == 0 || string(v) == "null" {
		return ""
	}
	var s string
	if json.Unmarshal(v, &s) == nil {
		return s
	}
	var n json.Number
	if json.Unmarshal(v, &n) == nil {
		return n.String()
	}
	return ""
}

// truncate shortens s to at most max runes.
func truncate(s string, max int) string {
	if len(s) <= max {
		return s
	}
	n := 0
	for i := range s {
		if n == max {
			return s[:i]
		}
		n++
	}
	return s
}

func (f fields) bool(key string) bool {
	var b bool
	return json.Unmarshal(f.raw(key), &b) == nil && b
}

// link returns the id of the first entry of a link_row field ([{id, value}]) or nil.
func (f fields) link(key string) *int64 {
	var links []struct {
		ID int64 `json:"id"`
	}
	if json.Unmarshal(f.raw(key), &links) != nil || len(links) == 0 || links[0].ID <= 0 {
		return nil
	}
	id := links[0].ID
	return &id
}

// option maps a single_select value ({id, value, color} or null) to its language-neutral key.
// Unknown values become nil (the v2 API only accepts the known keys).
func (f fields) option(key string) *string {
	var sel *struct {
		Value string `json:"value"`
	}
	if json.Unmarshal(f.raw(key), &sel) != nil || sel == nil {
		return nil
	}
	v := strings.ToLower(strings.TrimSpace(sel.Value))
	if v == "" {
		return nil
	}
	for k, names := range optionValues[key] {
		if v == strings.ToLower(names[0]) || v == strings.ToLower(names[1]) || v == k {
			return &k
		}
	}
	return nil
}

func (f fields) time(key string, fallback time.Time) time.Time {
	s := f.str(key)
	if s == "" {
		return fallback
	}
	for _, layout := range []string{time.RFC3339Nano, "2006-01-02T15:04:05.999999", "2006-01-02"} {
		if t, err := time.Parse(layout, s); err == nil {
			return t.UTC()
		}
	}
	return fallback
}

// --- helpers ---

func existing(id *int64, known map[int64]bool) *int64 {
	if id == nil || !known[*id] {
		return nil
	}
	return id
}

var emailSplit = regexp.MustCompile(`[\n,;]+`)

// splitEmails splits the v1 emails text (newline separated; v1 also accepted , and ;).
func splitEmails(s string) []string {
	out := []string{}
	for _, p := range emailSplit.Split(s, -1) {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}

// httpURL returns s if it is an absolute http(s) URL, otherwise "" (blocks javascript: etc.).
func httpURL(s string) string {
	s = strings.TrimSpace(s)
	if s == "" {
		return ""
	}
	u, err := url.Parse(s)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return ""
	}
	return s
}

var (
	envelopeRe = regexp.MustCompile(`^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$`)
	kdfSaltRe  = regexp.MustCompile(`^[A-Za-z0-9_-]{16,64}$`)
)

const errVaultFmt = "%w: %s"

func validEnvelope(s string) bool { return len(s) <= maxSecretLength && envelopeRe.MatchString(s) }

// parseVault decodes and validates the vault metadata exactly like v1 (src/app/actions/vault.ts).
func parseVault(s string) (*store.VaultMeta, error) {
	dec := json.NewDecoder(strings.NewReader(s))
	dec.DisallowUnknownFields()
	var m store.VaultMeta
	if err := dec.Decode(&m); err != nil {
		return nil, fmt.Errorf(errVaultFmt, ErrInvalidVault, "not valid JSON")
	}
	k := m.KDF
	switch {
	case m.V != 1:
		return nil, fmt.Errorf(errVaultFmt, ErrInvalidVault, "unsupported version")
	case k.Alg != "argon2id" || k.M < 19456 || k.M > 262144 || k.T < 2 || k.T > 10 || k.P < 1 || k.P > 8 || !kdfSaltRe.MatchString(k.Salt):
		return nil, fmt.Errorf(errVaultFmt, ErrInvalidVault, "invalid kdf parameters")
	case !validEnvelope(m.WrapPw) || !validEnvelope(m.WrapRk):
		return nil, fmt.Errorf(errVaultFmt, ErrInvalidVault, "invalid key envelope")
	case len(m.CreatedAt) > 40 || len(m.UpdatedAt) > 40:
		return nil, fmt.Errorf(errVaultFmt, ErrInvalidVault, "invalid timestamps")
	}
	return &m, nil
}
