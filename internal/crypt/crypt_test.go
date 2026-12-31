package crypt

import (
	"bytes"
	"strings"
	"testing"
	"time"
)

func TestSealOpen(t *testing.T) {
	master, _ := ParseMasterKey(NewMasterKey())
	k := DeriveKey(master, "test")
	ct, err := Seal(k, []byte("hello"), []byte("aad"))
	if err != nil {
		t.Fatal(err)
	}
	pt, err := Open(k, ct, []byte("aad"))
	if err != nil || !bytes.Equal(pt, []byte("hello")) {
		t.Fatalf("roundtrip failed: %v", err)
	}
	if _, err := Open(k, ct, []byte("other")); err != ErrDecrypt {
		t.Fatal("aad not enforced")
	}
	ct[len(ct)-1] ^= 1
	if _, err := Open(k, ct, []byte("aad")); err != ErrDecrypt {
		t.Fatal("tamper not detected")
	}
	if bytes.Equal(DeriveKey(master, "a"), DeriveKey(master, "b")) {
		t.Fatal("subkeys must differ")
	}
}

func TestParseMasterKey(t *testing.T) {
	if _, err := ParseMasterKey("short"); err == nil {
		t.Fatal("expected error")
	}
	k := NewMasterKey()
	if _, err := ParseMasterKey(" " + k + "\n"); err != nil {
		t.Fatal(err)
	}
}

func TestPassword(t *testing.T) {
	h, err := HashPassword("correct horse battery")
	if err != nil {
		t.Fatal(err)
	}
	if ok, _, _ := VerifyPassword("correct horse battery", h); !ok {
		t.Fatal("verify failed")
	}
	if ok, _, _ := VerifyPassword("wrong", h); ok {
		t.Fatal("wrong password accepted")
	}
	if _, _, err := VerifyPassword("x", "pbkdf2-sha256$1000$AAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAA"); err == nil {
		t.Fatal("low iteration count must be rejected")
	}
}

// RFC 6238 test vector (SHA1, secret "12345678901234567890", T=59 → 94287082, 6 digits → 287082)
func TestTOTP(t *testing.T) {
	secret := b32.EncodeToString([]byte("12345678901234567890"))
	at := time.Unix(59, 0)
	if c := TOTPCodeAt(secret, at); c != "287082" {
		t.Fatalf("got %s", c)
	}
	ok, step := ValidateTOTP(secret, "287 082", at, 0)
	if !ok || step != 1 {
		t.Fatal("valid code rejected")
	}
	if ok, _ := ValidateTOTP(secret, "287082", at, step); ok {
		t.Fatal("replay accepted")
	}
	codes, hashes := NewRecoveryCodes(10)
	if len(codes) != 10 || SHA256Hex(NormalizeRecoveryCode(strings.ToUpper(codes[0]))) != hashes[0] {
		t.Fatal("recovery codes")
	}
}

func TestRecoveryCodesFormatAndAlphabet(t *testing.T) {
	codes, hashes := NewRecoveryCodes(200)
	counts := map[rune]int{}
	for i, c := range codes {
		if len(c) != 11 || c[5] != '-' || hashes[i] != SHA256Hex(NormalizeRecoveryCode(c)) {
			t.Fatalf("bad code %q", c)
		}
		for _, r := range strings.ReplaceAll(c, "-", "") {
			if !strings.ContainsRune(recoveryAlphabet, r) {
				t.Fatalf("char %q outside alphabet", r)
			}
			counts[r]++
		}
	}
	// 2000 draws over 31 symbols (~64.5 each): every symbol must appear, none wildly over-represented.
	for _, r := range recoveryAlphabet {
		if counts[r] == 0 || counts[r] > 130 {
			t.Errorf("symbol %q drawn %d times", r, counts[r])
		}
	}
}

func TestCheckHashAndTOTPSecret(t *testing.T) {
	h, err := HashPassword("long enough password")
	if err != nil || CheckHash(h) != nil {
		t.Fatalf("fresh hash rejected: %v", err)
	}
	for _, bad := range []string{"", "plain", "pbkdf2-sha256$99999$AAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAA", "bcrypt$1$2$3"} {
		if CheckHash(bad) == nil {
			t.Errorf("accepted %q", bad)
		}
	}
	if !ValidTOTPSecret(NewTOTPSecret()) || ValidTOTPSecret("AAAA") || ValidTOTPSecret("not base32!") {
		t.Error("ValidTOTPSecret")
	}
}
