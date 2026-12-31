package crypt

import (
	"crypto/pbkdf2"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"strconv"
	"strings"
)

// PBKDF2 parameters for user passwords (OWASP 2023+ recommendation for PBKDF2-HMAC-SHA256).
const (
	PasswordIterations = 600_000
	passwordSaltLen    = 16
	passwordKeyLen     = 32
	// MinIterations guards against downgraded hashes (e.g. a manipulated store).
	MinIterations = 100_000
)

// ErrBadHash is returned for malformed password hashes.
var ErrBadHash = errors.New("crypt: malformed password hash")

// HashPassword returns "pbkdf2-sha256$<iter>$<salt b64>$<key b64>".
func HashPassword(password string) (string, error) {
	salt := RandomBytes(passwordSaltLen)
	key, err := pbkdf2.Key(sha256.New, password, salt, PasswordIterations, passwordKeyLen)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("pbkdf2-sha256$%d$%s$%s", PasswordIterations,
		base64.RawStdEncoding.EncodeToString(salt), base64.RawStdEncoding.EncodeToString(key)), nil
}

// parseHash splits an encoded hash and enforces the parameter bounds.
func parseHash(encoded string) (iter int, salt, want []byte, err error) {
	parts := strings.Split(encoded, "$")
	if len(parts) != 4 || parts[0] != "pbkdf2-sha256" {
		return 0, nil, nil, ErrBadHash
	}
	iter, err = strconv.Atoi(parts[1])
	if err != nil || iter < MinIterations || iter > 10_000_000 {
		return 0, nil, nil, ErrBadHash
	}
	salt, err1 := base64.RawStdEncoding.DecodeString(parts[2])
	want, err2 := base64.RawStdEncoding.DecodeString(parts[3])
	if err1 != nil || err2 != nil || len(salt) < 8 || len(want) < 16 || len(salt) > 64 || len(want) > 64 {
		return 0, nil, nil, ErrBadHash
	}
	return iter, salt, want, nil
}

// CheckHash reports whether encoded is a well-formed password hash with acceptable parameters
// (without computing it). Used to validate restored documents.
func CheckHash(encoded string) error {
	_, _, _, err := parseHash(encoded)
	return err
}

// VerifyPassword checks password against an encoded hash in constant time.
// needsRehash is true when the hash uses fewer iterations than PasswordIterations.
func VerifyPassword(password, encoded string) (ok bool, needsRehash bool, err error) {
	iter, salt, want, err := parseHash(encoded)
	if err != nil {
		return false, false, err
	}
	got, err := pbkdf2.Key(sha256.New, password, salt, iter, len(want))
	if err != nil {
		return false, false, err
	}
	return subtle.ConstantTimeCompare(got, want) == 1, iter < PasswordIterations, nil
}

// DummyVerify burns the same CPU time as a real verification. Call it for unknown usernames
// so response times don't reveal which usernames exist.
func DummyVerify(password string) {
	_, _ = pbkdf2.Key(sha256.New, password, make([]byte, passwordSaltLen), PasswordIterations, passwordKeyLen)
}

// PassphraseKey derives an AES-256 key from a user passphrase (used for backup files).
func PassphraseKey(passphrase string, salt []byte) ([]byte, error) {
	return pbkdf2.Key(sha256.New, passphrase, salt, PasswordIterations, KeySize)
}
