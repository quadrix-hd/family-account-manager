package auth

import (
	"crypto/tls"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/crypt"
	"github.com/quadrix-hd/family-account-manager/internal/store"
)

func TestClientIP(t *testing.T) {
	tests := []struct {
		name   string
		remote string
		xff    []string
		hops   int
		want   string
	}{
		{"no proxy", "203.0.113.9:1234", nil, 0, "203.0.113.9"},
		{"no proxy ignores xff", "203.0.113.9:1234", []string{"1.1.1.1"}, 0, "203.0.113.9"},
		{"one hop", "10.0.0.2:80", []string{"198.51.100.7"}, 1, "198.51.100.7"},
		{"one hop spoofed left", "10.0.0.2:80", []string{"6.6.6.6, 198.51.100.7"}, 1, "198.51.100.7"},
		{"two hops", "10.0.0.2:80", []string{"6.6.6.6, 198.51.100.7, 10.0.0.3"}, 2, "198.51.100.7"},
		{"multiple headers", "10.0.0.2:80", []string{"6.6.6.6", "198.51.100.7"}, 1, "198.51.100.7"},
		{"too few entries", "10.0.0.2:80", []string{"198.51.100.7"}, 2, "10.0.0.2"},
		{"missing header", "10.0.0.2:80", nil, 1, "10.0.0.2"},
		{"garbage", "10.0.0.2:80", []string{"<script>"}, 1, "10.0.0.2"},
		{"ipv6", "[::1]:80", []string{"2001:db8::1"}, 1, "2001:db8::1"},
		{"ipv4 mapped", "[::ffff:10.0.0.1]:80", nil, 0, "10.0.0.1"},
		{"with port", "10.0.0.2:80", []string{"198.51.100.7:4711"}, 1, "198.51.100.7"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			r := httptest.NewRequest("GET", "/", nil)
			r.RemoteAddr = tt.remote
			for _, v := range tt.xff {
				r.Header.Add("X-Forwarded-For", v)
			}
			if got := ClientIP(r, tt.hops); got != tt.want {
				t.Fatalf("got %q want %q", got, tt.want)
			}
		})
	}
}

func TestIsHTTPS(t *testing.T) {
	r := httptest.NewRequest("GET", "/", nil)
	r.Header.Set("X-Forwarded-Proto", "https")
	if IsHTTPS(r, 0) {
		t.Fatal("untrusted header must be ignored")
	}
	if !IsHTTPS(r, 1) {
		t.Fatal("trusted header")
	}
	r.Header.Set("X-Forwarded-Proto", "https, http")
	if IsHTTPS(r, 1) {
		t.Fatal("rightmost value counts")
	}
	r2 := httptest.NewRequest("GET", "/", nil)
	r2.TLS = &tls.ConnectionState{}
	if !IsHTTPS(r2, 0) {
		t.Fatal("tls")
	}
}

func TestLimiter(t *testing.T) {
	now := time.Unix(1000, 0)
	l := NewLimiter(3, time.Minute)
	l.now = func() time.Time { return now }
	for i := 0; i < 3; i++ {
		if ok, _ := l.Take("a"); !ok {
			t.Fatalf("take %d", i)
		}
	}
	ok, wait := l.Take("a")
	if ok || wait != time.Minute {
		t.Fatalf("expected limit, wait=%s", wait)
	}
	if ok, _ := l.Check("b"); !ok {
		t.Fatal("other key")
	}
	now = now.Add(30 * time.Second)
	if _, wait := l.Check("a"); wait != 30*time.Second {
		t.Fatalf("wait %s", wait)
	}
	now = now.Add(30 * time.Second)
	if ok, _ := l.Check("a"); !ok {
		t.Fatal("window expired")
	}
	l.Hit("c")
	l.Reset("c")
	if l.Hit("c") != 1 {
		t.Fatal("reset")
	}
	now = now.Add(2 * time.Minute)
	l.Prune()
	if len(l.m) != 0 {
		t.Fatal("prune")
	}
}

func TestPenalty(t *testing.T) {
	now := time.Unix(1000, 0)
	p := NewPenalty(time.Minute)
	p.now = func() time.Time { return now }
	for i := 0; i < 9; i++ {
		p.Fail()
	}
	if p.Delay() != 0 {
		t.Fatal("no delay below threshold")
	}
	p.Fail()
	if p.Delay() != 250*time.Millisecond {
		t.Fatalf("delay %s", p.Delay())
	}
	for i := 0; i < 100; i++ {
		p.Fail()
	}
	if p.Delay() != 5*time.Second {
		t.Fatal("max delay")
	}
	now = now.Add(time.Minute)
	if p.Delay() != 0 {
		t.Fatal("window")
	}
}

func TestInflightAndSemaphore(t *testing.T) {
	f := NewInflight()
	if !f.Acquire("x") || f.Acquire("x") {
		t.Fatal("inflight")
	}
	f.Release("x")
	if !f.Acquire("x") {
		t.Fatal("release")
	}
	s := NewSemaphore(2)
	ctx := t.Context()
	_ = s.Acquire(ctx)
	_ = s.Acquire(ctx)
	select {
	case s <- struct{}{}:
		t.Fatal("third slot")
	default:
	}
}

func TestCookieFlags(t *testing.T) {
	tests := []struct {
		mode   string
		https  bool
		secure bool
	}{
		{"auto", false, false},
		{"auto", true, true},
		{"true", false, true},
		{"false", true, false},
	}
	for _, tt := range tests {
		s := New(nil, Options{CookieSecure: tt.mode, ProxyHops: 1, SessionMaxAge: time.Hour})
		r := httptest.NewRequest("POST", "/api/auth/login", nil)
		if tt.https {
			r.Header.Set("X-Forwarded-Proto", "https")
		}
		w := httptest.NewRecorder()
		s.SetCookie(w, r, strings.Repeat("a", 43))
		c := w.Result().Cookies()[0]
		if c.Name != CookieName || !c.HttpOnly || c.SameSite != http.SameSiteStrictMode || c.Path != "/" || c.MaxAge != 3600 || c.Secure != tt.secure {
			t.Fatalf("%s/%v: bad cookie %+v", tt.mode, tt.https, c)
		}
		w = httptest.NewRecorder()
		s.ClearCookie(w, r)
		if c := w.Result().Cookies()[0]; c.MaxAge >= 0 || c.Value != "" {
			t.Fatal("clear cookie")
		}
	}
}

func TestVerifySecondFactor(t *testing.T) {
	secret := crypt.NewTOTPSecret()
	codes, hashes := crypt.NewRecoveryCodes(3)
	u := &store.User{TOTP: store.TOTP{Enabled: true, Secret: secret, RecoveryCodes: hashes}}
	now := time.Now()
	code := crypt.TOTPCodeAt(secret, now)
	if m, ok := verifySecondFactor(u, code, now); !ok || m != "totp" {
		t.Fatal("totp rejected")
	}
	if _, ok := verifySecondFactor(u, code, now); ok {
		t.Fatal("replay accepted")
	}
	if _, ok := verifySecondFactor(u, "000000x", now); ok {
		t.Fatal("garbage accepted")
	}
	if m, ok := verifySecondFactor(u, strings.ToUpper(codes[1]), now); !ok || m != "recovery" {
		t.Fatal("recovery rejected")
	}
	if len(u.TOTP.RecoveryCodes) != 2 {
		t.Fatal("recovery code not consumed")
	}
	if _, ok := verifySecondFactor(u, codes[1], now); ok {
		t.Fatal("recovery code reused")
	}
	if hashes[0] != u.TOTP.RecoveryCodes[0] || hashes[2] != u.TOTP.RecoveryCodes[1] {
		t.Fatal("wrong code removed")
	}
}

func TestValidateNewPassword(t *testing.T) {
	if ValidateNewPassword("short", "new") == nil {
		t.Fatal("short")
	}
	if ValidateNewPassword("äöüäöüäöüäöü", "new") != nil {
		t.Fatal("12 runes must be fine")
	}
	if ValidateNewPassword(strings.Repeat("a", MaxPasswordLength+1), "new") == nil {
		t.Fatal("long")
	}
}
