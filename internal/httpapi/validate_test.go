package httpapi

import (
	"strings"
	"testing"

	"github.com/quadrix-hd/family-account-manager/internal/store"
)

func TestLenientURL(t *testing.T) {
	tests := []struct{ in, want, code string }{
		{"", "", ""},
		{"amazon.de/login", "https://amazon.de/login", ""},
		{"http://example.com", "http://example.com", ""},
		{"HTTPS://Example.com/x", "HTTPS://Example.com/x", ""},
		{"javascript:alert(1)", "", "invalid_url"},
		{"localhost", "", "invalid_url"},
		{"ftp://example.com", "", "invalid_url"},
		{"https://user:pw@example.com", "", "invalid_url"},
		{"exa mple.com", "", "invalid_url"},
		{strings.Repeat("a", 2001), "", "too_long"},
	}
	for _, tt := range tests {
		got, code := lenientURL(tt.in)
		if code != tt.code || (code == "" && got != tt.want) {
			t.Errorf("%q: got %q/%q want %q/%q", tt.in, got, code, tt.want, tt.code)
		}
	}
}

func TestStrictURL(t *testing.T) {
	tests := []struct{ in, want, code string }{
		{"", "", ""},
		{"https://accounts.example.com/", "https://accounts.example.com", ""},
		{"http://localhost:3000", "http://localhost:3000", ""},
		{"http://10.0.0.5:3000/fam", "http://10.0.0.5:3000/fam", ""},
		{"accounts.example.com", "", "invalid_url"},
		{"https://example.com/?x=1", "", "invalid_url"},
		{"https://example.com/#f", "", "invalid_url"},
		{"javascript://example.com", "", "invalid_url"},
	}
	for _, tt := range tests {
		got, code := strictURL(tt.in, 500)
		if code != tt.code || (code == "" && got != tt.want) {
			t.Errorf("%q: got %q/%q want %q/%q", tt.in, got, code, tt.want, tt.code)
		}
	}
}

func TestEmail(t *testing.T) {
	ok := []string{"a@b.de", "first.last+tag@sub.example.com", "o'neil@example.org"}
	bad := []string{"a", "a@b", ".a@b.de", "a..b@c.de", "a@b.c", "a @b.de", "Name <a@b.de>", "a.@b.de"}
	for _, e := range ok {
		if !validEmail(e) {
			t.Errorf("%q rejected", e)
		}
	}
	for _, e := range bad {
		if validEmail(e) {
			t.Errorf("%q accepted", e)
		}
	}
}

func TestText(t *testing.T) {
	if v, c := text("  hi  ", 10, true); v != "hi" || c != "" {
		t.Fatal("trim")
	}
	if _, c := text(" ", 10, true); c != "required" {
		t.Fatal("required")
	}
	if _, c := text("äöü", 3, false); c != "" {
		t.Fatal("runes counted as characters")
	}
	if _, c := text("abcd", 3, false); c != "too_long" {
		t.Fatal("too long")
	}
	if _, c := text("a\x00b", 10, false); c != "invalid" {
		t.Fatal("NUL")
	}
	if _, c := text("line1\nline2", 20, false); c != "" {
		t.Fatal("newline allowed")
	}
}

func TestIDList(t *testing.T) {
	if _, c := idList(nil, 10); c != "required" {
		t.Fatal("empty")
	}
	if _, c := idList([]int64{1, 0}, 10); c != "invalid" {
		t.Fatal("zero")
	}
	if _, c := idList([]int64{1, 2, 3}, 2); c != "too_long" {
		t.Fatal("max")
	}
	if ids, _ := idList([]int64{3, 3, 1}, 10); len(ids) != 2 {
		t.Fatal("dedupe")
	}
}

func TestValidateSettings(t *testing.T) {
	base := store.Settings{AppName: "Fam", AutoLockMinutes: 15}
	tests := []struct {
		name  string
		mod   func(*store.Settings)
		field string
	}{
		{"ok", func(*store.Settings) {}, ""},
		{"no name", func(s *store.Settings) { s.AppName = " " }, "appName"},
		{"locale", func(s *store.Settings) { s.DefaultLocale = "fr" }, "defaultLocale"},
		{"url", func(s *store.Settings) { s.PublicURL = "ftp://x" }, "publicUrl"},
		{"ignore", func(s *store.Settings) { s.CompletenessIgnore = []string{"login", "bogus"} }, "completenessIgnore"},
		{"lock low", func(s *store.Settings) { s.AutoLockMinutes = 0 }, "autoLockMinutes"},
		{"lock high", func(s *store.Settings) { s.AutoLockMinutes = 241 }, "autoLockMinutes"},
	}
	for _, tt := range tests {
		s := base
		tt.mod(&s)
		_, err := validateSettings(s)
		if tt.field == "" {
			if err != nil {
				t.Errorf("%s: %v", tt.name, err)
			}
			continue
		}
		ae, ok := err.(*apiError)
		if !ok || ae.fields[tt.field] == "" {
			t.Errorf("%s: expected field error on %s, got %v", tt.name, tt.field, err)
		}
	}
}

func validMeta() *store.VaultMeta {
	env := "v1." + strings.Repeat("A", 16) + "." + strings.Repeat("B", 40)
	return &store.VaultMeta{V: 1, KDF: store.VaultKDF{Alg: "argon2id", M: 19456, T: 2, P: 1, Salt: strings.Repeat("s", 22)},
		WrapPw: env, WrapRk: env, CreatedAt: "2026-01-01T00:00:00Z", UpdatedAt: "2026-01-01T00:00:00Z"}
}

func TestValidateVaultMeta(t *testing.T) {
	if err := validateVaultMeta(validMeta()); err != nil {
		t.Fatal(err)
	}
	mods := map[string]func(*store.VaultMeta){
		"v":    func(m *store.VaultMeta) { m.V = 2 },
		"alg":  func(m *store.VaultMeta) { m.KDF.Alg = "scrypt" },
		"m":    func(m *store.VaultMeta) { m.KDF.M = 1024 },
		"t":    func(m *store.VaultMeta) { m.KDF.T = 11 },
		"p":    func(m *store.VaultMeta) { m.KDF.P = 0 },
		"salt": func(m *store.VaultMeta) { m.KDF.Salt = "short" },
		"wrap": func(m *store.VaultMeta) { m.WrapPw = "v2.x" },
		"wraplong": func(m *store.VaultMeta) {
			m.WrapRk = "v1." + strings.Repeat("A", 16) + "." + strings.Repeat("B", 40000)
		},
		"created": func(m *store.VaultMeta) { m.CreatedAt = strings.Repeat("x", 41) },
	}
	for name, mod := range mods {
		m := validMeta()
		mod(m)
		if validateVaultMeta(m) == nil {
			t.Errorf("%s accepted", name)
		}
	}
	if validateVaultMeta(nil) == nil {
		t.Fatal("nil")
	}
}

func TestCSVSafe(t *testing.T) {
	for in, want := range map[string]string{"=1+1": "'=1+1", "+x": "'+x", "-2": "'-2", "@SUM": "'@SUM", "\tx": "'\tx", "\rx": "'\rx", "ok": "ok", "": ""} {
		if got := csvSafe(in); got != want {
			t.Errorf("%q: %q", in, got)
		}
	}
}

func TestParseID(t *testing.T) {
	for in, ok := range map[string]bool{"1": true, "42": true, "0": false, "-1": false, "1e3": false, "+1": false, "": false, "9007199254740992": false, "abc": false} {
		if _, got := parseID(in); got != ok {
			t.Errorf("%q: %v", in, got)
		}
	}
}
