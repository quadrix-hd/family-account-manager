// Package store holds the complete application state in one encrypted file.
// See docs/dev/v2-design.md ("Store") for the file format and guarantees.
package store

import "time"

// SchemaVersion is the current document schema version.
const SchemaVersion = 1

// Document is the whole persisted state. Field names are the JSON/API names.
type Document struct {
	SchemaVersion int          `json:"schemaVersion"`
	Settings      Settings     `json:"settings"`
	Users         []User       `json:"users"`
	Sessions      []Session    `json:"sessions"`
	Categories    []Category   `json:"categories"`
	Persons       []Person     `json:"persons"`
	Providers     []Provider   `json:"providers"`
	Accounts      []Account    `json:"accounts"`
	Vault         *VaultMeta   `json:"vault"`
	Shares        []Share      `json:"shares"`
	Media         []Media      `json:"media"`
	Audit         []AuditEvent `json:"audit"`
}

type Settings struct {
	AppName            string   `json:"appName"`
	PublicURL          string   `json:"publicUrl"`
	DefaultLocale      string   `json:"defaultLocale"`      // "", "de", "en"
	CompletenessIgnore []string `json:"completenessIgnore"` // subset of login,password,owner,recovery,loginUrl
	AutoLockMinutes    int      `json:"autoLockMinutes"`
}

type User struct {
	ID                int64     `json:"id"`
	Username          string    `json:"username"`
	DisplayName       string    `json:"displayName"`
	PasswordHash      string    `json:"passwordHash"`
	PasswordChangedAt time.Time `json:"passwordChangedAt"`
	TOTP              TOTP      `json:"totp"`
	CreatedAt         time.Time `json:"createdAt"`
}

type TOTP struct {
	Enabled       bool     `json:"enabled"`
	Secret        string   `json:"secret,omitempty"`        // base32; set (pending) during setup, active when Enabled
	LastStep      int64    `json:"lastStep,omitempty"`      // replay protection
	RecoveryCodes []string `json:"recoveryCodes,omitempty"` // SHA-256 hex of normalized codes, removed when used
}

type Session struct {
	ID         string    `json:"id"`        // random hex, used to list/revoke
	TokenHash  string    `json:"tokenHash"` // sha256 hex of the cookie token
	UserID     int64     `json:"userId"`
	CreatedAt  time.Time `json:"createdAt"`
	LastSeenAt time.Time `json:"lastSeenAt"`
	ExpiresAt  time.Time `json:"expiresAt"` // absolute expiry
	IP         string    `json:"ip"`
	UserAgent  string    `json:"userAgent"`
}

type Category struct {
	ID          int64  `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Icon        string `json:"icon"`
	Color       string `json:"color"`
}

type Person struct {
	ID       int64    `json:"id"`
	Name     string   `json:"name"`
	Avatar   string   `json:"avatar"` // media id or ""
	Emails   []string `json:"emails"`
	Phone    string   `json:"phone"`
	Relation string   `json:"relation"`
	Notes    string   `json:"notes"`
}

type Provider struct {
	ID          int64  `json:"id"`
	Name        string `json:"name"`
	Website     string `json:"website"`
	LoginURL    string `json:"loginUrl"`
	Logo        string `json:"logo"` // media id or ""
	Description string `json:"description"`
	Notes       string `json:"notes"`
	CategoryID  *int64 `json:"categoryId"`
}

type Account struct {
	ID                 int64     `json:"id"`
	Name               string    `json:"name"`
	ProviderID         *int64    `json:"providerId"`
	LoginURL           string    `json:"loginUrl"`
	Username           string    `json:"username"`
	LoginEmail         string    `json:"loginEmail"`
	PersonID           *int64    `json:"personId"`
	CategoryID         *int64    `json:"categoryId"`
	CustomerNumber     string    `json:"customerNumber"`
	PasswordStatus     *string   `json:"passwordStatus"`
	TwoFactorStatus    *string   `json:"twoFactorStatus"`
	AccountStatus      *string   `json:"accountStatus"`
	Recovery           string    `json:"recovery"`
	PasswordManagerRef string    `json:"passwordManagerRef"`
	Secret             string    `json:"secret"` // client-side E2E envelope "v1.<iv>.<ct>" or ""
	Notes              string    `json:"notes"`
	Archived           bool      `json:"archived"`
	CreatedAt          time.Time `json:"createdAt"`
	UpdatedAt          time.Time `json:"updatedAt"`
}

// VaultMeta mirrors web/src/lib/crypto/vault.ts. The server cannot decrypt it; it only validates the shape.
type VaultMeta struct {
	V         int       `json:"v"`
	KDF       VaultKDF  `json:"kdf"`
	WrapPw    string    `json:"wrapPw"` // vault key encrypted with the master password (envelope)
	WrapRk    string    `json:"wrapRk"` // vault key encrypted with the recovery key (envelope)
	CreatedAt string    `json:"createdAt"`
	UpdatedAt string    `json:"updatedAt"`
}

type VaultKDF struct {
	Alg  string `json:"alg"` // "argon2id"
	M    int    `json:"m"`
	T    int    `json:"t"`
	P    int    `json:"p"`
	Salt string `json:"salt"`
}

type Share struct {
	ID           int64      `json:"id"`
	TokenHash    string     `json:"tokenHash"`
	Label        string     `json:"label"`
	AccountID    *int64     `json:"accountId"`
	Ciphertext   string     `json:"ciphertext"`
	PassSalt     string     `json:"passSalt"`
	ExpiresAt    *time.Time `json:"expiresAt"`
	MaxViews     *int       `json:"maxViews"`
	Views        int        `json:"views"`
	Revoked      bool       `json:"revoked"`
	LastViewedAt *time.Time `json:"lastViewedAt"`
	CreatedAt    time.Time  `json:"createdAt"`
}

// Active reports whether a share can still be opened at time now.
func (s Share) Active(now time.Time) bool {
	if s.Revoked || s.Ciphertext == "" {
		return false
	}
	if s.ExpiresAt != nil && !now.Before(*s.ExpiresAt) {
		return false
	}
	if s.MaxViews != nil && s.Views >= *s.MaxViews {
		return false
	}
	return true
}

type Media struct {
	ID        string    `json:"id"` // 16 random bytes hex
	Mime      string    `json:"mime"`
	Size      int       `json:"size"`
	CreatedAt time.Time `json:"createdAt"`
}

type AuditEvent struct {
	At     time.Time `json:"at"`
	Event  string    `json:"event"`
	UserID *int64    `json:"userId,omitempty"`
	IP     string    `json:"ip,omitempty"`
	Detail string    `json:"detail,omitempty"`
}

// MaxAuditEvents is the number of audit events kept (oldest are dropped).
const MaxAuditEvents = 2000
