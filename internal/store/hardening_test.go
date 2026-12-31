package store

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/crypt"
)

// Two restores within the same second must not overwrite the snapshot of the state before the
// first restore.
func TestReplaceSnapshotsDoNotCollide(t *testing.T) {
	dir := t.TempDir()
	s := openTest(t, dir)
	fixed := time.Date(2026, 12, 31, 12, 0, 0, 0, time.UTC)
	s.now = func() time.Time { return fixed }
	_ = s.Update(func(d *Document) error {
		d.Accounts = append(d.Accounts, Account{ID: 1, Name: "original"})
		return nil
	})
	for range 2 {
		if err := s.Replace(NewDocument(), nil); err != nil {
			t.Fatal(err)
		}
	}
	names, _ := s.snapshotNames()
	var replaces []string
	for _, n := range names {
		if strings.HasSuffix(n, "-replace.fam") {
			replaces = append(replaces, n)
		}
	}
	if len(replaces) != 2 {
		t.Fatalf("want 2 distinct pre-replace snapshots, got %v", replaces)
	}
	// The first one still holds the original state.
	raw, err := os.ReadFile(filepath.Join(dir, snapshotDir, replaces[0]))
	if err != nil {
		t.Fatal(err)
	}
	plain, err := openEnvelope(s.storeKey, storeMagic, raw, nil)
	if err != nil || !strings.Contains(string(plain), `"original"`) {
		t.Fatalf("first pre-replace snapshot lost the original state (%v)", err)
	}
}

func TestLeftoverSnapshotTmpRemoved(t *testing.T) {
	dir := t.TempDir()
	s := openTest(t, dir)
	_ = s.Close()
	tmp := filepath.Join(dir, snapshotDir, "store-20260101-01.fam.tmp")
	if err := os.WriteFile(tmp, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	openTest(t, dir)
	if _, err := os.Stat(tmp); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("leftover snapshot tmp file not removed")
	}
}

func TestExpireShares(t *testing.T) {
	s := openTest(t, t.TempDir())
	now := time.Now().UTC()
	past, future := now.Add(-time.Minute), now.Add(time.Hour)
	_ = s.Update(func(d *Document) error {
		d.Shares = []Share{
			{ID: 1, Ciphertext: "ct1", PassSalt: "salt", ExpiresAt: &past},             // expired
			{ID: 2, Ciphertext: "ct2", ExpiresAt: &future},                             // active
			{ID: 3, Ciphertext: "ct3", ExpiresAt: &future, Revoked: true},              // revoked
			{ID: 4, Ciphertext: "ct4", ExpiresAt: &future, MaxViews: ptr(1), Views: 1}, // used up
		}
		return nil
	})
	n, err := s.ExpireShares(now)
	if err != nil || n != 3 {
		t.Fatalf("n=%d err=%v", n, err)
	}
	s.Read(func(d *Document) {
		if d.Shares[0].Ciphertext != "" || d.Shares[0].PassSalt != "salt" || d.Shares[1].Ciphertext != "ct2" ||
			d.Shares[2].Ciphertext != "" || d.Shares[3].Ciphertext != "" {
			t.Fatalf("shares: %+v", d.Shares)
		}
	})
	if n, err := s.ExpireShares(now); err != nil || n != 0 {
		t.Fatalf("second run n=%d err=%v", n, err)
	}
}

func TestValidateDocument(t *testing.T) {
	hash := "pbkdf2-sha256$600000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
	good := func() *Document {
		d := NewDocument()
		d.Users = []User{{ID: 1, Username: "a", PasswordHash: hash, TOTP: TOTP{Enabled: true, Secret: crypt.NewTOTPSecret()}}}
		d.Accounts = []Account{{ID: 1}, {ID: MaxSafeID}}
		d.Persons = []Person{{ID: 1}}
		d.Media = []Media{{ID: crypt.RandomHex(16)}}
		return d
	}
	if err := good().Validate(); err != nil {
		t.Fatal(err)
	}
	for name, mod := range map[string]func(d *Document){
		"dup account":   func(d *Document) { d.Accounts[1].ID = 1 },
		"zero id":       func(d *Document) { d.Persons[0].ID = 0 },
		"unsafe id":     func(d *Document) { d.Accounts[1].ID = MaxSafeID + 1 },
		"dup user":      func(d *Document) { d.Users = append(d.Users, User{ID: 2, Username: " A ", PasswordHash: hash}) },
		"empty user":    func(d *Document) { d.Users[0].Username = " " },
		"bad hash":      func(d *Document) { d.Users[0].PasswordHash = "plain" },
		"low iter hash": func(d *Document) { d.Users[0].PasswordHash = strings.Replace(hash, "600000", "99999", 1) },
		"short totp":    func(d *Document) { d.Users[0].TOTP.Secret = "AAAA" },
		"dup media":     func(d *Document) { d.Media = append(d.Media, d.Media[0]) },
		"bad media":     func(d *Document) { d.Media[0].ID = "../x" },
	} {
		d := good()
		mod(d)
		if err := d.Validate(); !errors.Is(err, ErrInvalidDocument) {
			t.Errorf("%s: %v", name, err)
		}
	}
}
