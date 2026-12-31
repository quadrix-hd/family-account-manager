// Package backup writes and reads passphrase-encrypted backup files (format in docs/dev/v2-design.md).
//
// File layout: "FAMBACK1" (8 bytes) || salt (16) || nonce (12) || AES-256-GCM ciphertext.
// Key = PBKDF2-HMAC-SHA256(passphrase, salt, 600 000 iterations). AAD = magic || salt, so the
// header cannot be swapped without detection. The plaintext is the JSON payload below.
package backup

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/crypt"
	"github.com/quadrix-hd/family-account-manager/internal/store"
)

// MinPassphrase is the minimum backup passphrase length.
const MinPassphrase = 12

// MaxSize is the largest backup file Import accepts (200 MB).
const MaxSize = 200 << 20

// FormatVersion is the version of the JSON payload inside the encrypted container.
const FormatVersion = 1

var (
	// ErrWrongPassphrase is returned by Import when the file cannot be decrypted with the
	// passphrase (wrong passphrase or tampered file – indistinguishable by design).
	ErrWrongPassphrase = errors.New("backup: wrong passphrase or damaged file")
	// ErrInvalid is returned by Import for files that are not a valid backup (bad magic, too
	// short, too large, malformed content, unsupported version).
	ErrInvalid = errors.New("backup: not a valid backup file")
	// ErrPassphraseTooShort is returned by Export for passphrases shorter than MinPassphrase.
	ErrPassphraseTooShort = fmt.Errorf("backup: passphrase must be at least %d characters", MinPassphrase)
)

var magic = []byte("FAMBACK1")

const (
	saltLen   = 16
	nonceLen  = 12
	gcmTagLen = 16
	headerLen = 8 + saltLen
)

// payload is the plaintext JSON. Media bytes are base64 encoded by encoding/json.
type payload struct {
	Version   int               `json:"version"`
	CreatedAt time.Time         `json:"createdAt"`
	Document  json.RawMessage   `json:"document"`
	Media     map[string][]byte `json:"media"`
}

// Export serializes doc + media and encrypts them with a key derived from passphrase.
// Sessions are never included. doc is not modified.
func Export(doc *store.Document, media map[string][]byte, passphrase string) ([]byte, error) {
	if doc == nil {
		return nil, errors.New("backup: nil document")
	}
	if len([]rune(passphrase)) < MinPassphrase {
		return nil, ErrPassphraseTooShort
	}
	d := doc.Clone()
	d.Sessions = []store.Session{}
	docJSON, err := json.Marshal(d)
	if err != nil {
		return nil, fmt.Errorf("backup: encode document: %w", err)
	}
	if media == nil {
		media = map[string][]byte{}
	}
	plain, err := json.Marshal(payload{
		Version:   FormatVersion,
		CreatedAt: time.Now().UTC(),
		Document:  docJSON,
		Media:     media,
	})
	if err != nil {
		return nil, fmt.Errorf("backup: encode payload: %w", err)
	}
	salt := crypt.RandomBytes(saltLen)
	key, err := crypt.PassphraseKey(passphrase, salt)
	if err != nil {
		return nil, fmt.Errorf("backup: derive key: %w", err)
	}
	header := append(append(make([]byte, 0, headerLen), magic...), salt...)
	sealed, err := crypt.Seal(key, plain, header)
	if err != nil {
		return nil, fmt.Errorf("backup: encrypt: %w", err)
	}
	return append(header, sealed...), nil
}

// Import decrypts and parses a backup file. Returns ErrWrongPassphrase or ErrInvalid (wrapped).
// The returned document has been migrated to the current schema and never contains sessions.
// Media ids and contents are validated (only allowed image types, see store.SniffImage).
func Import(data []byte, passphrase string) (*store.Document, map[string][]byte, error) {
	if len(data) > MaxSize {
		return nil, nil, fmt.Errorf("%w: file larger than %d bytes", ErrInvalid, MaxSize)
	}
	if len(data) < headerLen+nonceLen+gcmTagLen || !bytes.Equal(data[:len(magic)], magic) {
		return nil, nil, fmt.Errorf("%w: missing FAMBACK1 header", ErrInvalid)
	}
	header := data[:headerLen]
	key, err := crypt.PassphraseKey(passphrase, header[len(magic):])
	if err != nil {
		return nil, nil, fmt.Errorf("backup: derive key: %w", err)
	}
	plain, err := crypt.Open(key, data[headerLen:], header)
	if err != nil {
		return nil, nil, ErrWrongPassphrase
	}

	var p payload
	if err := json.Unmarshal(plain, &p); err != nil {
		return nil, nil, fmt.Errorf("%w: malformed payload", ErrInvalid)
	}
	if p.Version != FormatVersion {
		return nil, nil, fmt.Errorf("%w: unsupported backup version %d", ErrInvalid, p.Version)
	}
	if len(p.Document) == 0 {
		return nil, nil, fmt.Errorf("%w: no document", ErrInvalid)
	}
	doc, err := store.DecodeDocument(p.Document)
	if err != nil {
		return nil, nil, fmt.Errorf("%w: %w", ErrInvalid, err)
	}
	doc.Sessions = []store.Session{}
	if err := doc.Validate(); err != nil {
		return nil, nil, fmt.Errorf("%w: %w", ErrInvalid, err)
	}

	media := make(map[string][]byte, len(p.Media))
	for id, b := range p.Media {
		if !store.ValidMediaID(id) {
			return nil, nil, fmt.Errorf("%w: bad media id", ErrInvalid)
		}
		if _, ok := store.SniffImage(b); !ok {
			return nil, nil, fmt.Errorf("%w: media %s is not an allowed image", ErrInvalid, id)
		}
		media[id] = b
	}
	return doc, media, nil
}
