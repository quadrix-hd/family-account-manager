package httpapi

import (
	"context"
	"errors"
	"fmt"
	"io"
	"mime"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/audit"
	"github.com/quadrix-hd/family-account-manager/internal/auth"
	"github.com/quadrix-hd/family-account-manager/internal/backup"
	"github.com/quadrix-hd/family-account-manager/internal/migrate"
	"github.com/quadrix-hd/family-account-manager/internal/store"
)

// --- settings ---

func (s *Server) handleGetSettings(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	var out store.Settings
	s.st.Read(func(d *store.Document) { out = settingsOut(d.Settings) })
	writeJSON(w, http.StatusOK, out)
	return nil
}

func (s *Server) handlePutSettings(w http.ResponseWriter, r *http.Request, id *auth.Identity) error {
	var in store.Settings
	if err := decodeJSON(w, r, maxJSONBody, &in); err != nil {
		return err
	}
	out, err := validateSettings(in)
	if err != nil {
		return err
	}
	ip := s.auth.ClientIP(r)
	err = s.st.Update(func(d *store.Document) error {
		d.Settings = out
		audit.Record(d, audit.SettingsChanged, id.UserID(), ip, "")
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, out)
	return nil
}

// --- audit ---

func (s *Server) handleAudit(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	limit := 200
	if v := r.URL.Query().Get("limit"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 || n > 500 {
			return fieldErrs{"limit": "invalid"}.err()
		}
		limit = n
	}
	events := []store.AuditEvent{}
	s.st.Read(func(d *store.Document) {
		for i := len(d.Audit) - 1; i >= 0 && len(events) < limit; i-- {
			events = append(events, d.Audit[i])
		}
	})
	writeJSON(w, http.StatusOK, map[string]any{"events": events})
	return nil
}

// --- backup ---

func (s *Server) handleBackupExport(w http.ResponseWriter, r *http.Request, id *auth.Identity) error {
	var in struct {
		Passphrase string `json:"passphrase"`
		Password   string `json:"password"` // current login password (re-authentication)
	}
	if err := decodeJSON(w, r, 8192, &in); err != nil {
		return err
	}
	if len([]rune(in.Passphrase)) < backup.MinPassphrase {
		return fieldErrs{"passphrase": "too_short"}.err()
	}
	if len(in.Passphrase) > 1024 {
		return fieldErrs{"passphrase": "too_long"}.err()
	}
	if in.Password == "" {
		return fieldErrs{"password": "required"}.err()
	}
	// The backup contains every user's password hash and TOTP secret: a session alone is not enough.
	if err := s.auth.Reauthenticate(r.Context(), r, id, in.Password, "", false); err != nil {
		return err
	}
	extendDeadlines(w, 10*time.Minute)
	ip := s.auth.ClientIP(r)
	if err := audit.Log(s.st, audit.BackupExported, id.UserID(), ip, ""); err != nil {
		return err
	}
	doc := s.st.Snapshot()
	media, err := s.st.ExportMedia()
	if err != nil {
		return err
	}
	var data []byte
	err = s.auth.RunHashed(r.Context(), func() error {
		var err error
		data, err = backup.Export(doc, media, in.Passphrase)
		return err
	})
	if errors.Is(err, backup.ErrPassphraseTooShort) {
		return fieldErrs{"passphrase": "too_short"}.err()
	}
	if err != nil {
		return err
	}
	h := w.Header()
	h.Set("Content-Type", "application/octet-stream")
	h.Set("Content-Disposition", `attachment; filename="fam-backup-`+s.now().Format("20060102")+`.fambak"`)
	h.Set("Content-Length", strconv.Itoa(len(data)))
	h.Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
	return nil
}

func (s *Server) handleBackupRestore(w http.ResponseWriter, r *http.Request, id *auth.Identity) error {
	extendDeadlines(w, 10*time.Minute)
	limit := int64(backup.MaxSize) + 1<<20
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mt != "multipart/form-data" {
		return errBadRequest
	}
	mr, err := r.MultipartReader()
	if err != nil {
		return errBadRequest
	}
	var (
		file         []byte
		passphrase   string
		password     string
		code         string
		includeUsers bool
		seen         = map[string]bool{}
	)
	for {
		part, err := mr.NextPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			return mapBodyErr(err)
		}
		name := part.FormName()
		if seen[name] {
			part.Close()
			return errBadRequest
		}
		seen[name] = true
		switch name {
		case "file":
			file, err = io.ReadAll(io.LimitReader(part, int64(backup.MaxSize)+1))
		case "passphrase", "includeUsers", "password", "code":
			var b []byte
			b, err = io.ReadAll(io.LimitReader(part, 1025))
			switch name {
			case "passphrase":
				passphrase = string(b)
			case "password":
				password = string(b)
			case "code":
				code = string(b)
			default:
				includeUsers = string(b) == "true"
			}
		default:
			_, err = io.Copy(io.Discard, io.LimitReader(part, 1<<20))
		}
		part.Close()
		if err != nil {
			return mapBodyErr(err)
		}
	}
	f := fieldErrs{}
	if len(file) == 0 {
		f.add("file", "required")
	} else if len(file) > backup.MaxSize {
		return errTooLarge
	}
	if passphrase == "" {
		f.add("passphrase", "required")
	} else if len(passphrase) > 1024 {
		f.add("passphrase", "too_long")
	}
	if password == "" {
		f.add("password", "required")
	} else if len(password) > auth.MaxPasswordLength {
		f.add("password", "too_long")
	}
	if err := f.err(); err != nil {
		return err
	}
	// Restoring replaces all data (and with includeUsers the users, i.e. password hashes and TOTP):
	// require the current password, plus the second factor when users are replaced. Otherwise a stolen
	// session could be turned into a permanent account takeover (export, edit users, restore).
	if err := s.auth.Reauthenticate(r.Context(), r, id, password, code, includeUsers); err != nil {
		return err
	}
	var (
		doc   *store.Document
		media map[string][]byte
	)
	err = s.auth.RunHashed(r.Context(), func() error {
		var err error
		doc, media, err = backup.Import(file, passphrase)
		return err
	})
	switch {
	case errors.Is(err, backup.ErrWrongPassphrase):
		return errStatus(http.StatusBadRequest, "wrong_passphrase")
	case errors.Is(err, backup.ErrInvalid), errors.Is(err, store.ErrNewerSchema):
		return fieldErrs{"file": "invalid"}.err()
	case err != nil:
		return err
	}
	sanitizeImported(doc, media)

	s.replaceMu.Lock()
	defer s.replaceMu.Unlock()
	cur := s.st.Snapshot()
	if !includeUsers || len(doc.Users) == 0 {
		doc.Users, doc.Sessions = cur.Users, cur.Sessions
	} else {
		// Users from the backup replace the current ones: every session is ended (also ours), the
		// client has to log in again with the restored credentials.
		doc.Sessions = []store.Session{}
	}
	// The audit log is not part of what a restore may change: keep the current one, so restoring an
	// old backup cannot erase the trail of what happened since.
	doc.Audit = cur.Audit
	doc.Shares = mergeRestoredShares(doc.Shares, cur.Shares)
	audit.Record(doc, audit.BackupRestored, id.UserID(), s.auth.ClientIP(r), "includeUsers="+strconv.FormatBool(includeUsers && len(doc.Users) > 0))
	if err := s.st.Replace(doc, media); err != nil {
		if errors.Is(err, store.ErrInvalidMedia) {
			return fieldErrs{"file": "invalid"}.err()
		}
		return err
	}
	writeJSON(w, http.StatusOK, struct{}{})
	return nil
}

// mergeRestoredShares prevents a restore from reviving share links: a share from the backup keeps its
// current state (revocation, consumed views, deleted ciphertext) if it still exists with the same
// token; shares that no longer exist (purged) are restored as revoked without ciphertext. Shares
// created after the backup are dropped like all other newer data.
func mergeRestoredShares(restored, cur []store.Share) []store.Share {
	byID := make(map[int64]store.Share, len(cur))
	for _, sh := range cur {
		byID[sh.ID] = sh
	}
	out := make([]store.Share, 0, len(restored))
	for _, sh := range restored {
		if c, ok := byID[sh.ID]; ok && c.TokenHash == sh.TokenHash {
			out = append(out, c)
			continue
		}
		sh.Revoked = true
		sh.Ciphertext = ""
		out = append(out, sh)
	}
	return out
}

// sanitizeImported drops invalid media references and repairs settings of a restored/imported
// document, so the rest of the server can rely on the invariants.
func sanitizeImported(doc *store.Document, media map[string][]byte) {
	for id := range media {
		if !store.ValidMediaID(id) {
			delete(media, id)
		}
	}
	known := map[string]bool{}
	kept := doc.Media[:0]
	for _, m := range doc.Media {
		if store.ValidMediaID(m.ID) && media[m.ID] != nil {
			kept = append(kept, m)
			known[m.ID] = true
		}
	}
	doc.Media = kept
	for id := range media {
		known[id] = true
	}
	for i := range doc.Persons {
		if !known[doc.Persons[i].Avatar] {
			doc.Persons[i].Avatar = ""
		}
	}
	for i := range doc.Providers {
		if !known[doc.Providers[i].Logo] {
			doc.Providers[i].Logo = ""
		}
	}
	if st, err := validateSettings(doc.Settings); err == nil {
		doc.Settings = st
	} else {
		def := store.NewDocument().Settings
		if st, err := validateSettings(store.Settings{AppName: doc.Settings.AppName, AutoLockMinutes: def.AutoLockMinutes}); err == nil {
			doc.Settings = st
		} else {
			doc.Settings = def
		}
	}
	if doc.Vault != nil && validateVaultMeta(doc.Vault) != nil {
		doc.Vault = nil
	}
}

// --- migration from v1 (Baserow) ---

type migrateIn struct {
	URL        string            `json:"url"`
	Token      string            `json:"token"`
	Tables     map[string]*int64 `json:"tables"`
	SchemaLang string            `json:"schemaLang"`
	Replace    bool              `json:"replace"`
	SetupToken string            `json:"setupToken"`
}

var migrateTables = map[string]bool{"accounts": true, "persons": true, "categories": true, "providers": true, "shares": false, "system": false}

func validateMigrate(in *migrateIn) (migrate.Options, error) {
	f := fieldErrs{}
	var o migrate.Options
	u, c := strictURL(in.URL, 500)
	if c == "" && u == "" {
		c = "required"
	}
	f.add("url", c)
	o.URL = u
	if pu, err := url.Parse(u); c == "" && (err != nil || pu.RawQuery != "") {
		f.add("url", "invalid_url")
	}
	if !migTokenRe.MatchString(in.Token) {
		if in.Token == "" {
			f.add("token", "required")
		} else {
			f.add("token", "invalid")
		}
	}
	o.Token = in.Token
	o.Tables = map[string]int64{}
	for k, v := range in.Tables {
		required, ok := migrateTables[k]
		if !ok {
			f.add("tables", "invalid")
			continue
		}
		if v == nil {
			if required {
				f.add("tables."+k, "required")
			}
			continue
		}
		if *v <= 0 || *v > maxSafeInt {
			f.add("tables."+k, "invalid")
			continue
		}
		o.Tables[k] = *v
	}
	for k, required := range migrateTables {
		if _, ok := o.Tables[k]; required && !ok {
			f.add("tables."+k, "required")
		}
	}
	delete(o.Tables, "shares") // active shares are not migrated
	if in.SchemaLang != "de" && in.SchemaLang != "en" {
		f.add("schemaLang", "invalid_enum")
	}
	o.SchemaLang = in.SchemaLang
	return o, f.err()
}

func (s *Server) migrateHTTPClient() *http.Client {
	if s.migClient != nil {
		return s.migClient
	}
	return &http.Client{
		Timeout:   60 * time.Second,
		Transport: migrateTransport(),
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 3 {
				return errors.New("too many redirects")
			}
			if req.URL.Scheme != "http" && req.URL.Scheme != "https" {
				return errors.New("redirect to unsupported scheme")
			}
			// never forward the Baserow token to another host
			if !strings.EqualFold(req.URL.Host, via[0].URL.Host) {
				return errors.New("redirect to another host")
			}
			return nil
		},
	}
}

// errBlockedAddress is returned when the migration would connect to a forbidden address.
var errBlockedAddress = errors.New("migrate: destination address not allowed")

// blockedMigrateAddr reports whether the migration client must not connect to a. Baserow usually runs
// on the LAN, in the same Docker network or on the same host, so private and loopback addresses stay
// allowed. Blocked are addresses that are never a Baserow server but are typical SSRF targets: link
// local (cloud metadata services such as 169.254.169.254 / fd00:ec2::254 are link local or
// ULA-mapped – the IPv4 one is covered here), unspecified (0.0.0.0 / :: reach the local host),
// multicast and broadcast.
func blockedMigrateAddr(a netip.Addr) bool {
	a = a.Unmap()
	return !a.IsValid() || a.IsUnspecified() || a.IsLinkLocalUnicast() || a.IsLinkLocalMulticast() ||
		a.IsInterfaceLocalMulticast() || a.IsMulticast() || a == netip.AddrFrom4([4]byte{255, 255, 255, 255}) ||
		a == netip.MustParseAddr("fd00:ec2::254")
}

// migrateTransport checks the address at connect time (after DNS resolution, for every connection
// incl. redirects), so DNS rebinding cannot smuggle a forbidden address past a check on the URL.
// Proxies from the environment are not used: the check must see the real destination.
func migrateTransport() *http.Transport {
	d := &net.Dialer{
		Timeout: 10 * time.Second,
		Control: func(network, address string, _ syscall.RawConn) error {
			ap, err := netip.ParseAddrPort(address)
			if err != nil || blockedMigrateAddr(ap.Addr()) {
				return errBlockedAddress
			}
			return nil
		},
	}
	return &http.Transport{
		Proxy:                 nil,
		DialContext:           d.DialContext,
		TLSHandshakeTimeout:   10 * time.Second,
		ResponseHeaderTimeout: 30 * time.Second,
		MaxIdleConns:          4,
		IdleConnTimeout:       30 * time.Second,
		ForceAttemptHTTP2:     true,
	}
}

func migrateErr(err error) error {
	switch {
	case errors.Is(err, migrate.ErrOptions):
		return errStatus(http.StatusBadRequest, "validation")
	case errors.Is(err, migrate.ErrUnreachable):
		return errStatus(http.StatusBadGateway, "migrate_unreachable")
	case errors.Is(err, migrate.ErrUnauthorized):
		return errStatus(http.StatusBadGateway, "migrate_unauthorized")
	case errors.Is(err, migrate.ErrTableNotFound):
		return errStatus(http.StatusBadGateway, "migrate_table_not_found")
	case errors.Is(err, migrate.ErrInvalidVault):
		return errStatus(http.StatusBadGateway, "migrate_invalid_vault")
	case errors.Is(err, migrate.ErrResponse):
		return errStatus(http.StatusBadGateway, "migrate_bad_response")
	case errors.Is(err, context.DeadlineExceeded):
		return errStatus(http.StatusGatewayTimeout, "migrate_timeout")
	}
	return errUpstream
}

func (s *Server) handleMigrate(w http.ResponseWriter, r *http.Request) error {
	var in migrateIn
	if err := decodeJSON(w, r, 64<<10, &in); err != nil {
		return err
	}
	var userID *int64
	if s.setupRequired() {
		a, err := s.checkSetupToken(r, in.SetupToken)
		if err != nil {
			return err
		}
		a.Succeed()
		a.End()
	} else {
		id := s.auth.Authenticate(r)
		if id == nil {
			return errUnauthorized
		}
		userID = id.UserID()
	}
	opts, err := validateMigrate(&in)
	if err != nil {
		return err
	}
	hasAccounts := false
	s.st.Read(func(d *store.Document) { hasAccounts = len(d.Accounts) > 0 })
	if hasAccounts && !in.Replace {
		return errConflict
	}
	if !s.replaceMu.TryLock() {
		return errConflict
	}
	defer s.replaceMu.Unlock()

	extendDeadlines(w, 11*time.Minute)
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Minute)
	defer cancel()
	opts.HTTPClient = s.migrateHTTPClient()
	res, err := migrate.FromBaserow(ctx, opts)
	if err != nil {
		s.log.Warn("migration from baserow failed", "err", err)
		return migrateErr(err)
	}
	if res.Vault != nil && validateVaultMeta(res.Vault) != nil {
		return errStatus(http.StatusBadGateway, "migrate_invalid_vault")
	}

	// Build the new document: users, sessions, settings and audit log stay; data is replaced.
	doc := s.st.Snapshot()
	if !in.Replace && len(doc.Accounts) > 0 {
		return errConflict
	}
	doc.Categories = orEmpty(res.Categories)
	doc.Persons = orEmpty(res.Persons)
	doc.Providers = orEmpty(res.Providers)
	doc.Accounts = orEmpty(res.Accounts)
	doc.Shares = []store.Share{} // shares refer to the old accounts; active v1 shares are not migrated
	if res.Vault != nil {
		doc.Vault = res.Vault
	}
	media := res.Media
	if media == nil {
		media = map[string][]byte{}
	}
	doc.Media = orEmpty(res.MediaMeta)
	sanitizeMigrated(doc, media)
	audit.Record(doc, audit.MigrateCompleted, userID, s.auth.ClientIP(r),
		fmt.Sprintf("accounts=%d persons=%d categories=%d providers=%d media=%d skippedMedia=%d",
			len(doc.Accounts), len(doc.Persons), len(doc.Categories), len(doc.Providers), len(media), res.SkippedMedia))
	if err := s.st.Replace(doc, media); err != nil {
		if errors.Is(err, store.ErrInvalidMedia) {
			return errStatus(http.StatusBadGateway, "migrate_bad_response")
		}
		return err
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"accounts": len(doc.Accounts), "persons": len(doc.Persons), "categories": len(doc.Categories),
		"providers": len(doc.Providers), "media": len(media), "vault": res.Vault != nil,
	})
	return nil
}

func orEmpty[T any](s []T) []T {
	if s == nil {
		return []T{}
	}
	return s
}

// sanitizeMigrated enforces media id and envelope invariants on migrated data.
func sanitizeMigrated(doc *store.Document, media map[string][]byte) {
	for id, data := range media {
		if _, ok := store.SniffImage(data); !ok || !store.ValidMediaID(id) || len(data) > store.MaxMediaSize {
			delete(media, id)
		}
	}
	kept := doc.Media[:0]
	for _, m := range doc.Media {
		if media[m.ID] != nil {
			kept = append(kept, m)
		}
	}
	doc.Media = kept
	for i := range doc.Persons {
		if media[doc.Persons[i].Avatar] == nil {
			doc.Persons[i].Avatar = ""
		}
	}
	for i := range doc.Providers {
		if media[doc.Providers[i].Logo] == nil {
			doc.Providers[i].Logo = ""
		}
	}
	for i := range doc.Accounts {
		if doc.Accounts[i].Secret != "" && !validEnvelope(doc.Accounts[i].Secret) {
			doc.Accounts[i].Secret = ""
		}
	}
}
