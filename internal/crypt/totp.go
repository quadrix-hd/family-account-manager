package crypt

import (
	"crypto/hmac"
	"crypto/sha1" //nolint:gosec // RFC 6238 TOTP uses HMAC-SHA1; authenticator apps expect it
	"encoding/base32"
	"encoding/binary"
	"fmt"
	"net/url"
	"strings"
	"time"
)

const (
	totpPeriod = 30
	totpDigits = 6
)

var b32 = base32.StdEncoding.WithPadding(base32.NoPadding)

// NewTOTPSecret returns a random 160-bit secret, base32 encoded (no padding).
func NewTOTPSecret() string { return b32.EncodeToString(RandomBytes(20)) }

// TOTPURL builds the otpauth:// URL for QR codes.
func TOTPURL(issuer, account, secret string) string {
	label := url.PathEscape(issuer + ":" + account)
	q := url.Values{}
	q.Set("secret", secret)
	q.Set("issuer", issuer)
	q.Set("algorithm", "SHA1")
	q.Set("digits", fmt.Sprint(totpDigits))
	q.Set("period", fmt.Sprint(totpPeriod))
	return "otpauth://totp/" + label + "?" + q.Encode()
}

// totpCode computes the code for a time step (RFC 6238 / RFC 4226).
func totpCode(key []byte, step int64) string {
	var msg [8]byte
	binary.BigEndian.PutUint64(msg[:], uint64(step))
	mac := hmac.New(sha1.New, key)
	mac.Write(msg[:])
	sum := mac.Sum(nil)
	off := sum[len(sum)-1] & 0x0f
	v := binary.BigEndian.Uint32(sum[off:off+4]) & 0x7fffffff
	return fmt.Sprintf("%0*d", totpDigits, v%1_000_000)
}

// ValidateTOTP checks a 6-digit code with ±1 step tolerance. Steps ≤ lastStep are rejected (replay
// protection). Returns the matched step on success, which the caller must persist as the new lastStep.
func ValidateTOTP(secret, code string, now time.Time, lastStep int64) (ok bool, step int64) {
	code = strings.ReplaceAll(strings.TrimSpace(code), " ", "")
	if len(code) != totpDigits {
		return false, 0
	}
	key, err := b32.DecodeString(strings.ToUpper(strings.TrimRight(secret, "=")))
	if err != nil || len(key) == 0 {
		return false, 0
	}
	cur := now.Unix() / totpPeriod
	for _, s := range []int64{cur - 1, cur, cur + 1} {
		if s <= lastStep {
			continue
		}
		if Equal(totpCode(key, s), code) {
			return true, s
		}
	}
	return false, 0
}

// TOTPCodeAt returns the code for a given time (tests and tooling only).
func TOTPCodeAt(secret string, t time.Time) string {
	key, _ := b32.DecodeString(strings.ToUpper(secret))
	return totpCode(key, t.Unix()/totpPeriod)
}

// ValidTOTPSecret reports whether secret is base32 that decodes to at least 80 bits (RFC 4226
// minimum 128 bits recommended; our own secrets have 160).
func ValidTOTPSecret(secret string) bool {
	key, err := b32.DecodeString(strings.ToUpper(strings.TrimRight(secret, "=")))
	return err == nil && len(key) >= 10
}

const recoveryAlphabet = "abcdefghjkmnpqrstuvwxyz23456789" // no ambiguous chars

// NewRecoveryCodes returns n human-friendly single-use codes (xxxxx-xxxxx, ~49 bits each) and
// their SHA-256 hashes. Characters are drawn uniformly (rejection sampling, no modulo bias).
func NewRecoveryCodes(n int) (codes []string, hashes []string) {
	const limit = 256 - 256%len(recoveryAlphabet)
	for range n {
		var sb strings.Builder
		for j := 0; j < 10; {
			c := RandomBytes(1)[0]
			if int(c) >= limit {
				continue
			}
			if j == 5 {
				sb.WriteByte('-')
			}
			sb.WriteByte(recoveryAlphabet[int(c)%len(recoveryAlphabet)])
			j++
		}
		c := sb.String()
		codes = append(codes, c)
		hashes = append(hashes, SHA256Hex(NormalizeRecoveryCode(c)))
	}
	return codes, hashes
}

// NormalizeRecoveryCode lowercases and strips spaces/dashes so users can type codes loosely.
func NormalizeRecoveryCode(c string) string {
	return strings.NewReplacer("-", "", " ", "").Replace(strings.ToLower(strings.TrimSpace(c)))
}
