package httpapi

import (
	"net/url"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/quadrix-hd/family-account-manager/internal/store"
)

// Option keys (language-neutral, unchanged from v1).
var (
	passwordStatuses   = []string{"known", "unknown", "reset", "manager", "vault"}
	twoFactorStatuses  = []string{"active", "inactive", "unknown"}
	accountStatuses    = []string{"active", "inactive", "locked", "unknown", "review"}
	completenessFields = []string{"login", "password", "owner", "recovery", "loginUrl"}
	locales            = []string{"", "de", "en"}
)

const maxSafeInt = 1<<53 - 1

var (
	envelopeRe  = regexp.MustCompile(`^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$`)
	passSaltRe  = regexp.MustCompile(`^([A-Za-z0-9_-]{16,64})?$`)
	kdfSaltRe   = regexp.MustCompile(`^[A-Za-z0-9_-]{16,64}$`)
	emailRe     = regexp.MustCompile(`^[A-Za-z0-9_'+\-.]*[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$`)
	phoneRe     = regexp.MustCompile(`^[+\d\s()/.-]{3,}$`)
	iconRe      = regexp.MustCompile(`^[A-Za-z0-9_-]*$`)
	colorRe     = regexp.MustCompile(`^[A-Za-z0-9#_-]*$`)
	usernameRe  = regexp.MustCompile(`^[\p{L}\p{N}._@+-]{1,64}$`)
	migTokenRe  = regexp.MustCompile(`^[\x21-\x7e]{1,200}$`)
	maxEnvelope = 40_000
)

// text trims s and checks required/max length (in characters). Returns the cleaned value and a
// field code ("" if valid). NUL and other control characters except tab/newline are rejected.
func text(s string, max int, required bool) (string, string) {
	s = strings.TrimSpace(s)
	if !utf8.ValidString(s) {
		return s, "invalid"
	}
	for _, r := range s {
		if r < 0x20 && r != '\n' && r != '\r' && r != '\t' || r == 0x7f {
			return s, "invalid"
		}
	}
	if required && s == "" {
		return s, "required"
	}
	if utf8.RuneCountInString(s) > max {
		return s, "too_long"
	}
	return s, ""
}

// lenientURL implements the v1 rule: "amazon.de/login" becomes "https://amazon.de/login"; only
// http(s) with a dotted host name, max 2000 characters.
func lenientURL(s string) (string, string) {
	s, code := text(s, 2000, false)
	if code != "" || s == "" {
		return s, code
	}
	if strings.ContainsAny(s, " \t\r\n\\") {
		return s, "invalid_url"
	}
	low := strings.ToLower(s)
	if !strings.HasPrefix(low, "http://") && !strings.HasPrefix(low, "https://") {
		s = "https://" + s
	}
	u, err := url.Parse(s)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || !strings.Contains(u.Hostname(), ".") || u.User != nil {
		return s, "invalid_url"
	}
	return s, ""
}

// strictURL validates an absolute http(s) URL (localhost and IPs allowed) without query and fragment.
// The trailing slash is removed.
func strictURL(s string, max int) (string, string) {
	s, code := text(s, max, false)
	if code != "" || s == "" {
		return s, code
	}
	u, err := url.Parse(s)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.Hostname() == "" ||
		u.User != nil || u.RawQuery != "" || u.Fragment != "" || strings.ContainsAny(s, " \t\r\n\\") {
		return s, "invalid_url"
	}
	return strings.TrimRight(s, "/"), ""
}

func validEmail(s string) bool {
	if len(s) > 254 || strings.HasPrefix(s, ".") || strings.Contains(s, "..") {
		return false
	}
	return emailRe.MatchString(s)
}

func email(s string) (string, string) {
	s, code := text(s, 254, false)
	if code != "" || s == "" {
		return s, code
	}
	if !validEmail(s) {
		return s, "invalid_email"
	}
	return s, ""
}

// enumPtr validates an optional enum: nil or "" → nil.
func enumPtr(v *string, allowed []string) (*string, string) {
	if v == nil || *v == "" {
		return nil, ""
	}
	if !slices.Contains(allowed, *v) {
		return nil, "invalid_enum"
	}
	x := *v
	return &x, ""
}

// refID validates an optional reference: nil → nil, otherwise positive and existing.
func refID(v *int64, exists func(int64) bool) (*int64, string) {
	if v == nil {
		return nil, ""
	}
	if *v <= 0 || *v > maxSafeInt {
		return nil, "invalid"
	}
	if !exists(*v) {
		return nil, "not_found"
	}
	x := *v
	return &x, ""
}

// mediaRef validates an avatar/logo reference: "" or the id of existing media.
func mediaRef(d *store.Document, id string) (string, string) {
	if id == "" {
		return "", ""
	}
	if !store.ValidMediaID(id) {
		return "", "invalid"
	}
	if d.MediaByID(id) == nil {
		return "", "not_found"
	}
	return id, ""
}

// idList validates a list of ids (1..max entries, positive, de-duplicated).
func idList(ids []int64, max int) ([]int64, string) {
	if len(ids) == 0 {
		return nil, "required"
	}
	if len(ids) > max {
		return nil, "too_long"
	}
	seen := make(map[int64]bool, len(ids))
	out := make([]int64, 0, len(ids))
	for _, id := range ids {
		if id <= 0 || id > maxSafeInt {
			return nil, "invalid"
		}
		if !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	return out, ""
}

func validEnvelope(s string) bool { return len(s) <= maxEnvelope && envelopeRe.MatchString(s) }

// --- entity inputs ---

type accountIn struct {
	Name               string  `json:"name"`
	ProviderID         *int64  `json:"providerId"`
	LoginURL           string  `json:"loginUrl"`
	Username           string  `json:"username"`
	LoginEmail         string  `json:"loginEmail"`
	PersonID           *int64  `json:"personId"`
	CategoryID         *int64  `json:"categoryId"`
	CustomerNumber     string  `json:"customerNumber"`
	PasswordStatus     *string `json:"passwordStatus"`
	TwoFactorStatus    *string `json:"twoFactorStatus"`
	AccountStatus      *string `json:"accountStatus"`
	Recovery           string  `json:"recovery"`
	PasswordManagerRef string  `json:"passwordManagerRef"`
	Notes              string  `json:"notes"`
	Archived           bool    `json:"archived"`

	// Read-only fields a client may echo back; they are ignored (the secret is only changed via
	// PUT /api/accounts/{id}/secret).
	ID        ignored `json:"id"`
	Secret    ignored `json:"secret"`
	HasSecret ignored `json:"hasSecret"`
	CreatedAt ignored `json:"createdAt"`
	UpdatedAt ignored `json:"updatedAt"`
}

// apply validates in against d and writes the fields into a.
func (in *accountIn) apply(d *store.Document, a *store.Account) error {
	f := fieldErrs{}
	var c string
	a.Name, c = text(in.Name, 200, true)
	f.add("name", c)
	a.ProviderID, c = refID(in.ProviderID, func(id int64) bool { return d.ProviderByID(id) != nil })
	f.add("providerId", c)
	a.PersonID, c = refID(in.PersonID, func(id int64) bool { return d.PersonByID(id) != nil })
	f.add("personId", c)
	a.CategoryID, c = refID(in.CategoryID, func(id int64) bool { return d.CategoryByID(id) != nil })
	f.add("categoryId", c)
	a.LoginURL, c = lenientURL(in.LoginURL)
	f.add("loginUrl", c)
	a.Username, c = text(in.Username, 200, false)
	f.add("username", c)
	a.LoginEmail, c = email(in.LoginEmail)
	f.add("loginEmail", c)
	a.CustomerNumber, c = text(in.CustomerNumber, 200, false)
	f.add("customerNumber", c)
	a.PasswordStatus, c = enumPtr(in.PasswordStatus, passwordStatuses)
	f.add("passwordStatus", c)
	a.TwoFactorStatus, c = enumPtr(in.TwoFactorStatus, twoFactorStatuses)
	f.add("twoFactorStatus", c)
	a.AccountStatus, c = enumPtr(in.AccountStatus, accountStatuses)
	f.add("accountStatus", c)
	a.Recovery, c = text(in.Recovery, 5000, false)
	f.add("recovery", c)
	a.PasswordManagerRef, c = text(in.PasswordManagerRef, 500, false)
	f.add("passwordManagerRef", c)
	a.Notes, c = text(in.Notes, 10000, false)
	f.add("notes", c)
	a.Archived = in.Archived
	return f.err()
}

type personIn struct {
	Name      string   `json:"name"`
	Avatar    string   `json:"avatar"`
	Emails    []string `json:"emails"`
	Phone     string   `json:"phone"`
	Relation  string   `json:"relation"`
	Notes     string   `json:"notes"`
	ID        ignored  `json:"id"`
	AvatarURL ignored  `json:"avatarUrl"`
}

func (in *personIn) apply(d *store.Document, p *store.Person) error {
	f := fieldErrs{}
	var c string
	p.Name, c = text(in.Name, 120, true)
	f.add("name", c)
	p.Avatar, c = mediaRef(d, in.Avatar)
	f.add("avatar", c)
	p.Emails = []string{}
	if len(in.Emails) > 20 {
		f.add("emails", "too_long")
	}
	total := 0
	for _, e := range in.Emails {
		e = strings.TrimSpace(e)
		if e == "" {
			continue
		}
		total += len(e)
		if !validEmail(e) {
			f.add("emails", "invalid_email")
		}
		if !slices.Contains(p.Emails, e) {
			p.Emails = append(p.Emails, e)
		}
	}
	if total > 2000 {
		f.add("emails", "too_long")
	}
	p.Phone, c = text(in.Phone, 60, false)
	if c == "" && p.Phone != "" && !phoneRe.MatchString(p.Phone) {
		c = "invalid"
	}
	f.add("phone", c)
	p.Relation, c = text(in.Relation, 100, false)
	f.add("relation", c)
	p.Notes, c = text(in.Notes, 10000, false)
	f.add("notes", c)
	return f.err()
}

type categoryIn struct {
	Name        string  `json:"name"`
	Description string  `json:"description"`
	Icon        string  `json:"icon"`
	Color       string  `json:"color"`
	ID          ignored `json:"id"`
}

func (in *categoryIn) apply(d *store.Document, cat *store.Category) error {
	f := fieldErrs{}
	var c string
	cat.Name, c = text(in.Name, 80, true)
	f.add("name", c)
	if c == "" {
		for _, o := range d.Categories {
			if o.ID != cat.ID && strings.EqualFold(o.Name, cat.Name) {
				f.add("name", "duplicate")
			}
		}
	}
	cat.Description, c = text(in.Description, 2000, false)
	f.add("description", c)
	cat.Icon, c = text(in.Icon, 50, false)
	if c == "" && !iconRe.MatchString(cat.Icon) {
		c = "invalid"
	}
	f.add("icon", c)
	cat.Color, c = text(in.Color, 30, false)
	if c == "" && !colorRe.MatchString(cat.Color) {
		c = "invalid"
	}
	f.add("color", c)
	return f.err()
}

type providerIn struct {
	Name        string  `json:"name"`
	Website     string  `json:"website"`
	LoginURL    string  `json:"loginUrl"`
	Logo        string  `json:"logo"`
	Description string  `json:"description"`
	Notes       string  `json:"notes"`
	CategoryID  *int64  `json:"categoryId"`
	ID          ignored `json:"id"`
	LogoURL     ignored `json:"logoUrl"`
}

func (in *providerIn) apply(d *store.Document, p *store.Provider) error {
	f := fieldErrs{}
	var c string
	p.Name, c = text(in.Name, 120, true)
	f.add("name", c)
	p.Website, c = lenientURL(in.Website)
	f.add("website", c)
	p.LoginURL, c = lenientURL(in.LoginURL)
	f.add("loginUrl", c)
	p.Logo, c = mediaRef(d, in.Logo)
	f.add("logo", c)
	p.Description, c = text(in.Description, 2000, false)
	f.add("description", c)
	p.Notes, c = text(in.Notes, 10000, false)
	f.add("notes", c)
	p.CategoryID, c = refID(in.CategoryID, func(id int64) bool { return d.CategoryByID(id) != nil })
	f.add("categoryId", c)
	return f.err()
}

// validateSettings validates and normalizes settings.
func validateSettings(in store.Settings) (store.Settings, error) {
	f := fieldErrs{}
	var out store.Settings
	var c string
	out.AppName, c = text(in.AppName, 80, true)
	if c == "" && strings.ContainsAny(out.AppName, "\r\n\t") {
		c = "invalid"
	}
	f.add("appName", c)
	out.PublicURL, c = strictURL(in.PublicURL, 500)
	f.add("publicUrl", c)
	if !slices.Contains(locales, in.DefaultLocale) {
		f.add("defaultLocale", "invalid_enum")
	}
	out.DefaultLocale = in.DefaultLocale
	out.CompletenessIgnore = []string{}
	for _, k := range in.CompletenessIgnore {
		if !slices.Contains(completenessFields, k) {
			f.add("completenessIgnore", "invalid_enum")
			continue
		}
		if !slices.Contains(out.CompletenessIgnore, k) {
			out.CompletenessIgnore = append(out.CompletenessIgnore, k)
		}
	}
	if in.AutoLockMinutes < 1 || in.AutoLockMinutes > 240 {
		f.add("autoLockMinutes", "invalid")
	}
	out.AutoLockMinutes = in.AutoLockMinutes
	return out, f.err()
}

// validateVaultMeta implements the v1 rules (src/app/actions/vault.ts).
func validateVaultMeta(m *store.VaultMeta) error {
	f := fieldErrs{}
	if m == nil {
		f.add("meta", "required")
		return f.err()
	}
	if m.V != 1 {
		f.add("v", "invalid")
	}
	if m.KDF.Alg != "argon2id" {
		f.add("kdf.alg", "invalid_enum")
	}
	if m.KDF.M < 19456 || m.KDF.M > 262144 {
		f.add("kdf.m", "invalid")
	}
	if m.KDF.T < 2 || m.KDF.T > 10 {
		f.add("kdf.t", "invalid")
	}
	if m.KDF.P < 1 || m.KDF.P > 8 {
		f.add("kdf.p", "invalid")
	}
	if !kdfSaltRe.MatchString(m.KDF.Salt) {
		f.add("kdf.salt", "invalid")
	}
	if !validEnvelope(m.WrapPw) {
		f.add("wrapPw", "invalid")
	}
	if !validEnvelope(m.WrapRk) {
		f.add("wrapRk", "invalid")
	}
	if len(m.CreatedAt) > 40 || !utf8.ValidString(m.CreatedAt) {
		f.add("createdAt", "too_long")
	}
	if len(m.UpdatedAt) > 40 || !utf8.ValidString(m.UpdatedAt) {
		f.add("updatedAt", "too_long")
	}
	return f.err()
}
