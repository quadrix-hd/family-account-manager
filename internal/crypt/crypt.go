// Package crypt contains every cryptographic primitive the server uses.
// Standard library only. All functions are safe for concurrent use.
package crypt

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
)

// KeySize is the size of all symmetric keys (AES-256).
const KeySize = 32

var (
	// ErrDecrypt is returned when authentication of a ciphertext fails (wrong key or tampered data).
	ErrDecrypt = errors.New("crypt: decryption failed")
	// ErrInvalidKey is returned for master keys that are not 32 bytes of base64.
	ErrInvalidKey = errors.New("crypt: master key must be 32 bytes, base64 encoded")
)

// ParseMasterKey decodes a base64 (standard or URL alphabet, padded or not) master key of exactly 32 bytes.
func ParseMasterKey(s string) ([]byte, error) {
	s = strings.TrimSpace(s)
	for _, enc := range []*base64.Encoding{base64.StdEncoding, base64.RawStdEncoding, base64.URLEncoding, base64.RawURLEncoding} {
		if b, err := enc.DecodeString(s); err == nil {
			if len(b) != KeySize {
				return nil, ErrInvalidKey
			}
			return b, nil
		}
	}
	return nil, ErrInvalidKey
}

// NewMasterKey returns a fresh random master key, base64 (standard alphabet) encoded.
func NewMasterKey() string {
	return base64.StdEncoding.EncodeToString(RandomBytes(KeySize))
}

// DeriveKey derives a purpose-bound subkey from the master key with HKDF-SHA256.
// Use a distinct info string per purpose, e.g. "fam/store/v1".
func DeriveKey(master []byte, info string) []byte {
	k, err := hkdf.Key(sha256.New, master, nil, info, KeySize)
	if err != nil {
		panic(fmt.Sprintf("crypt: hkdf: %v", err)) // only possible for invalid lengths
	}
	return k
}

// Seal encrypts plaintext with AES-256-GCM. Output: 12-byte random nonce || ciphertext+tag.
func Seal(key, plaintext, aad []byte) ([]byte, error) {
	gcm, err := newGCM(key)
	if err != nil {
		return nil, err
	}
	nonce := RandomBytes(gcm.NonceSize())
	out := make([]byte, 0, len(nonce)+len(plaintext)+gcm.Overhead())
	out = append(out, nonce...)
	return gcm.Seal(out, nonce, plaintext, aad), nil
}

// Open decrypts the output of Seal. Returns ErrDecrypt if the data was tampered with or the key is wrong.
func Open(key, sealed, aad []byte) ([]byte, error) {
	gcm, err := newGCM(key)
	if err != nil {
		return nil, err
	}
	ns := gcm.NonceSize()
	if len(sealed) < ns+gcm.Overhead() {
		return nil, ErrDecrypt
	}
	pt, err := gcm.Open(nil, sealed[:ns], sealed[ns:], aad)
	if err != nil {
		return nil, ErrDecrypt
	}
	return pt, nil
}

func newGCM(key []byte) (cipher.AEAD, error) {
	if len(key) != KeySize {
		return nil, ErrInvalidKey
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(block)
}

// RandomBytes returns n cryptographically secure random bytes. Panics if the system RNG fails.
func RandomBytes(n int) []byte {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		panic(fmt.Sprintf("crypt: rng: %v", err))
	}
	return b
}

// RandomToken returns n random bytes encoded as unpadded base64url (URL- and cookie-safe).
func RandomToken(n int) string { return base64.RawURLEncoding.EncodeToString(RandomBytes(n)) }

// RandomHex returns n random bytes hex encoded (used for IDs such as media or session IDs).
func RandomHex(n int) string { return hex.EncodeToString(RandomBytes(n)) }

// SHA256Hex returns the hex encoded SHA-256 of s (for storing tokens; tokens have ≥256 bit entropy,
// so a fast hash is appropriate).
func SHA256Hex(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

// Equal compares two strings in constant time (with respect to their content).
func Equal(a, b string) bool {
	return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}
