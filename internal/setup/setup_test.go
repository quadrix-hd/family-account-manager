package setup

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestTokenLifecycle(t *testing.T) {
	dir := t.TempDir()
	tk := NewTokens(dir, nil)
	if tk.Check("") || tk.Active() {
		t.Fatal("no token yet")
	}
	if err := tk.Ensure(":3000"); err != nil {
		t.Fatal(err)
	}
	fi, err := os.Stat(filepath.Join(dir, TokenFileName))
	if err != nil || fi.Mode().Perm() != 0o600 {
		t.Fatalf("token file: %v %v", fi, err)
	}
	b, _ := os.ReadFile(filepath.Join(dir, TokenFileName))
	tok := strings.TrimSpace(string(b))
	if !tk.Check(tok) || tk.Check(tok+"x") || tk.Check(strings.ToUpper(tok)) || tk.Check("") {
		t.Fatal("check")
	}
	// restart: the token from the file is reused
	tk2 := NewTokens(dir, nil)
	if err := tk2.Ensure(":3000"); err != nil || !tk2.Check(tok) {
		t.Fatal("token not reused", err)
	}
	tk2.Done()
	if tk2.Check(tok) || tk2.Active() {
		t.Fatal("token still valid after Done")
	}
	if _, err := os.Stat(filepath.Join(dir, TokenFileName)); !os.IsNotExist(err) {
		t.Fatal("token file not deleted")
	}
}

func TestSetupURL(t *testing.T) {
	tests := map[string]string{
		":3000":         "http://localhost:3000/setup?token=T",
		"0.0.0.0:8080":  "http://localhost:8080/setup?token=T",
		"10.0.0.5:3000": "http://10.0.0.5:3000/setup?token=T",
		"[::]:3000":     "http://localhost:3000/setup?token=T",
		"garbage":       "http://localhost:3000/setup?token=T",
	}
	for in, want := range tests {
		if got := SetupURL(in, "T"); got != want {
			t.Errorf("%s: got %s want %s", in, got, want)
		}
	}
}

func TestDefaultCategories(t *testing.T) {
	de, err := DefaultCategories("de")
	if err != nil || len(de) == 0 {
		t.Fatal(err)
	}
	en, _ := DefaultCategories("en")
	if len(en) != len(de) {
		t.Fatal("length mismatch")
	}
	if de[0].Name != "E-Mail" || en[0].Name != "Email" {
		t.Fatalf("locale not applied: %q %q", de[0].Name, en[0].Name)
	}
}
