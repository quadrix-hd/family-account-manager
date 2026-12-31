// Package audit records security relevant events into the store (newest last, trimmed by the store).
package audit

import (
	"strings"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/store"
)

// Event names (docs/dev/v2-design.md, "Audit events").
const (
	LoginSuccess     = "login.success"
	LoginFailed      = "login.failed"
	LoginLocked      = "login.locked"
	Logout           = "logout"
	PasswordChanged  = "password.changed"
	TOTPEnabled      = "totp.enabled"
	TOTPDisabled     = "totp.disabled"
	SessionRevoked   = "session.revoked"
	SetupCompleted   = "setup.completed"
	VaultInitialized = "vault.initialized"
	VaultChanged     = "vault.changed"
	ShareCreated     = "share.created"
	ShareOpened      = "share.opened"
	ShareRevoked     = "share.revoked"
	BackupExported   = "backup.exported"
	BackupRestored   = "backup.restored"
	ImportCompleted  = "import.completed"
	MigrateCompleted = "migrate.completed"
	AccountsDeleted  = "accounts.deleted"
	SettingsChanged  = "settings.changed"
	maxDetail        = 200
	maxIP            = 64
)

// now is replaceable in tests.
var now = func() time.Time { return time.Now().UTC() }

// Record appends an event to d. Call it inside store.Update so it is persisted with the change.
// detail must never contain secrets (passwords, tokens, ciphertexts).
func Record(d *store.Document, event string, userID *int64, ip, detail string) {
	d.AddAudit(store.AuditEvent{
		At:     now(),
		Event:  event,
		UserID: copyID(userID),
		IP:     clip(ip, maxIP),
		Detail: clip(detail, maxDetail),
	})
}

// Log records a single event in its own store transaction.
func Log(st *store.Store, event string, userID *int64, ip, detail string) error {
	return st.Update(func(d *store.Document) error {
		Record(d, event, userID, ip, detail)
		return nil
	})
}

// UserID returns a pointer to id (convenience for Record).
func UserID(id int64) *int64 { return &id }

func copyID(p *int64) *int64 {
	if p == nil {
		return nil
	}
	v := *p
	return &v
}

// clip limits s to n bytes on a rune boundary and removes control characters (log injection).
func clip(s string, n int) string {
	s = strings.Map(func(r rune) rune {
		if r < 0x20 || r == 0x7f {
			return ' '
		}
		return r
	}, s)
	if len(s) <= n {
		return s
	}
	for n > 0 && !isRuneStart(s[n]) {
		n--
	}
	return s[:n]
}

func isRuneStart(b byte) bool { return b&0xC0 != 0x80 }
