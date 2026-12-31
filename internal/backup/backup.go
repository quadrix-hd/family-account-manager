// Package backup writes and reads passphrase-encrypted backup files (format in docs/dev/v2-design.md).
package backup

import "github.com/quadrix-hd/family-account-manager/internal/store"

// MinPassphrase is the minimum backup passphrase length.
const MinPassphrase = 12

// Export serializes doc + media and encrypts them with a key derived from passphrase.
// Sessions are never included. TODO(store-agent)
func Export(doc *store.Document, media map[string][]byte, passphrase string) ([]byte, error) {
	panic("TODO(store-agent)")
}

// Import decrypts and parses a backup file. Returns ErrWrongPassphrase or ErrInvalid. TODO(store-agent)
func Import(data []byte, passphrase string) (*store.Document, map[string][]byte, error) {
	panic("TODO(store-agent)")
}
