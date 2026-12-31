package store

import (
	"strings"
	"time"
)

// Document helpers. Pointers returned point into d and are only valid inside Read/Update.

// NextID returns max(id)+1 for the given kind: "category","person","provider","account","share","user".
// Unknown kinds return 0 (never a valid ID), so a programming error cannot silently reuse IDs.
func (d *Document) NextID(kind string) int64 {
	var max int64
	switch kind {
	case "category":
		for _, x := range d.Categories {
			max = maxID(max, x.ID)
		}
	case "person":
		for _, x := range d.Persons {
			max = maxID(max, x.ID)
		}
	case "provider":
		for _, x := range d.Providers {
			max = maxID(max, x.ID)
		}
	case "account":
		for _, x := range d.Accounts {
			max = maxID(max, x.ID)
		}
	case "share":
		for _, x := range d.Shares {
			max = maxID(max, x.ID)
		}
	case "user":
		for _, x := range d.Users {
			max = maxID(max, x.ID)
		}
	default:
		return 0
	}
	return max + 1
}

func maxID(a, b int64) int64 {
	if b > a {
		return b
	}
	return a
}

// AccountByID returns a pointer to the account or nil.
func (d *Document) AccountByID(id int64) *Account {
	for i := range d.Accounts {
		if d.Accounts[i].ID == id {
			return &d.Accounts[i]
		}
	}
	return nil
}

// PersonByID returns a pointer to the person or nil.
func (d *Document) PersonByID(id int64) *Person {
	for i := range d.Persons {
		if d.Persons[i].ID == id {
			return &d.Persons[i]
		}
	}
	return nil
}

// CategoryByID returns a pointer to the category or nil.
func (d *Document) CategoryByID(id int64) *Category {
	for i := range d.Categories {
		if d.Categories[i].ID == id {
			return &d.Categories[i]
		}
	}
	return nil
}

// ProviderByID returns a pointer to the provider or nil.
func (d *Document) ProviderByID(id int64) *Provider {
	for i := range d.Providers {
		if d.Providers[i].ID == id {
			return &d.Providers[i]
		}
	}
	return nil
}

// ShareByID returns a pointer to the share or nil.
func (d *Document) ShareByID(id int64) *Share {
	for i := range d.Shares {
		if d.Shares[i].ID == id {
			return &d.Shares[i]
		}
	}
	return nil
}

// UserByID returns a pointer to the user or nil.
func (d *Document) UserByID(id int64) *User {
	for i := range d.Users {
		if d.Users[i].ID == id {
			return &d.Users[i]
		}
	}
	return nil
}

// UserByName finds a user case-insensitively.
func (d *Document) UserByName(name string) *User {
	name = strings.TrimSpace(name)
	if name == "" {
		return nil
	}
	for i := range d.Users {
		if strings.EqualFold(d.Users[i].Username, name) {
			return &d.Users[i]
		}
	}
	return nil
}

// MediaByID returns a pointer to the media entry or nil.
func (d *Document) MediaByID(id string) *Media {
	for i := range d.Media {
		if d.Media[i].ID == id {
			return &d.Media[i]
		}
	}
	return nil
}

// AddAudit appends an event and trims the log to MaxAuditEvents (oldest events are dropped).
// A zero At is set to the current time.
func (d *Document) AddAudit(e AuditEvent) {
	if e.At.IsZero() {
		e.At = time.Now().UTC()
	}
	d.Audit = append(d.Audit, e)
	if n := len(d.Audit); n > MaxAuditEvents {
		// Copy into a fresh slice so the dropped events can be garbage collected.
		kept := make([]AuditEvent, MaxAuditEvents)
		copy(kept, d.Audit[n-MaxAuditEvents:])
		d.Audit = kept
	}
}

// Clone returns a deep copy. Nil slices stay nil, empty slices stay empty.
func (d *Document) Clone() *Document {
	if d == nil {
		return nil
	}
	c := &Document{
		SchemaVersion: d.SchemaVersion,
		Settings:      d.Settings,
	}
	c.Settings.CompletenessIgnore = cloneStrings(d.Settings.CompletenessIgnore)

	if d.Users != nil {
		c.Users = make([]User, len(d.Users))
		for i, u := range d.Users {
			u.TOTP.RecoveryCodes = cloneStrings(u.TOTP.RecoveryCodes)
			c.Users[i] = u
		}
	}
	c.Sessions = cloneSlice(d.Sessions) // only value fields
	c.Categories = cloneSlice(d.Categories)
	if d.Persons != nil {
		c.Persons = make([]Person, len(d.Persons))
		for i, p := range d.Persons {
			p.Emails = cloneStrings(p.Emails)
			c.Persons[i] = p
		}
	}
	if d.Providers != nil {
		c.Providers = make([]Provider, len(d.Providers))
		for i, p := range d.Providers {
			p.CategoryID = clonePtr(p.CategoryID)
			c.Providers[i] = p
		}
	}
	if d.Accounts != nil {
		c.Accounts = make([]Account, len(d.Accounts))
		for i, a := range d.Accounts {
			a.ProviderID = clonePtr(a.ProviderID)
			a.PersonID = clonePtr(a.PersonID)
			a.CategoryID = clonePtr(a.CategoryID)
			a.PasswordStatus = clonePtr(a.PasswordStatus)
			a.TwoFactorStatus = clonePtr(a.TwoFactorStatus)
			a.AccountStatus = clonePtr(a.AccountStatus)
			c.Accounts[i] = a
		}
	}
	if d.Vault != nil {
		v := *d.Vault // value fields only
		c.Vault = &v
	}
	if d.Shares != nil {
		c.Shares = make([]Share, len(d.Shares))
		for i, s := range d.Shares {
			s.AccountID = clonePtr(s.AccountID)
			s.ExpiresAt = clonePtr(s.ExpiresAt)
			s.MaxViews = clonePtr(s.MaxViews)
			s.LastViewedAt = clonePtr(s.LastViewedAt)
			c.Shares[i] = s
		}
	}
	c.Media = cloneSlice(d.Media)
	if d.Audit != nil {
		c.Audit = make([]AuditEvent, len(d.Audit))
		for i, e := range d.Audit {
			e.UserID = clonePtr(e.UserID)
			c.Audit[i] = e
		}
	}
	return c
}

func cloneSlice[T any](s []T) []T {
	if s == nil {
		return nil
	}
	out := make([]T, len(s))
	copy(out, s)
	return out
}

func cloneStrings(s []string) []string { return cloneSlice(s) }

func clonePtr[T any](p *T) *T {
	if p == nil {
		return nil
	}
	v := *p
	return &v
}

// NewDocument returns an empty document with default settings. All slices are empty (not nil) so
// the JSON encoding contains [] instead of null.
func NewDocument() *Document {
	d := &Document{
		SchemaVersion: SchemaVersion,
		Settings: Settings{
			AppName:         DefaultAppName,
			AutoLockMinutes: DefaultAutoLockMinutes,
		},
	}
	d.normalize()
	return d
}

// Defaults for new documents.
const (
	DefaultAppName         = "Family Accounts"
	DefaultAutoLockMinutes = 15
)

// normalize replaces nil slices by empty ones (JSON [] instead of null). It never changes values.
func (d *Document) normalize() {
	if d.Settings.CompletenessIgnore == nil {
		d.Settings.CompletenessIgnore = []string{}
	}
	if d.Users == nil {
		d.Users = []User{}
	}
	if d.Sessions == nil {
		d.Sessions = []Session{}
	}
	if d.Categories == nil {
		d.Categories = []Category{}
	}
	if d.Persons == nil {
		d.Persons = []Person{}
	}
	for i := range d.Persons {
		if d.Persons[i].Emails == nil {
			d.Persons[i].Emails = []string{}
		}
	}
	if d.Providers == nil {
		d.Providers = []Provider{}
	}
	if d.Accounts == nil {
		d.Accounts = []Account{}
	}
	if d.Shares == nil {
		d.Shares = []Share{}
	}
	if d.Media == nil {
		d.Media = []Media{}
	}
	if d.Audit == nil {
		d.Audit = []AuditEvent{}
	}
}

// referencedMedia returns the set of media ids referenced by person avatars and provider logos.
func (d *Document) referencedMedia() map[string]bool {
	ref := make(map[string]bool)
	for _, p := range d.Persons {
		if p.Avatar != "" {
			ref[p.Avatar] = true
		}
	}
	for _, p := range d.Providers {
		if p.Logo != "" {
			ref[p.Logo] = true
		}
	}
	return ref
}
