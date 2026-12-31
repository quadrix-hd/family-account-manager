package httpapi

import (
	"context"
	"crypto/pbkdf2"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"strings"
	"testing"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/backup"
	"github.com/quadrix-hd/family-account-manager/internal/crypt"
	"github.com/quadrix-hd/family-account-manager/internal/store"
)

// enableTOTP turns on TOTP for the logged in admin and returns the secret.
func (e *env) enableTOTP() string {
	e.t.Helper()
	r := e.req("POST", "/api/auth/totp/setup", map[string]string{"password": testPassword})
	e.expect(r, 200, "")
	secret := r.body["secret"].(string)
	e.expect(e.req("POST", "/api/auth/totp/enable", map[string]string{"code": crypt.TOTPCodeAt(secret, time.Now())}), 200, "")
	return secret
}

// A stolen session must not be enough to export the users (password hashes, TOTP secrets) or to
// replace them via restore (which would turn the session into a permanent account takeover with TOTP
// removed). Verified against the running server before the fix: export → edit users → restore with
// includeUsers=true → login with the attacker's password, TOTP gone, owner locked out.
func TestBackupRequiresReauthentication(t *testing.T) {
	e := newEnv(t)
	e.doSetup()
	secret := e.enableTOTP()

	r := e.req("POST", "/api/backup/export", map[string]string{"passphrase": "backup passphrase 123"})
	if r.Code != 400 || r.field("password") != "required" {
		t.Fatalf("export without password: %d %s", r.Code, r.Body.String())
	}
	r = e.req("POST", "/api/backup/export", map[string]string{"passphrase": "backup passphrase 123", "password": "not the password"})
	if r.Code != 400 || r.field("password") != "invalid" {
		t.Fatalf("export with wrong password: %d %s", r.Code, r.Body.String())
	}
	r = e.req("POST", "/api/backup/export", map[string]string{"passphrase": "backup passphrase 123", "password": testPassword})
	if r.Code != 200 {
		t.Fatalf("export: %d %s", r.Code, r.Body.String())
	}
	file := r.Body.Bytes()

	// attacker edits the users in the (self-encrypted) backup
	doc, media, err := backup.Import(file, "backup passphrase 123")
	if err != nil {
		t.Fatal(err)
	}
	h, _ := crypt.HashPassword("attacker owned password")
	for i := range doc.Users {
		doc.Users[i].PasswordHash = h
		doc.Users[i].TOTP = store.TOTP{}
	}
	evil, err := backup.Export(doc, media, "backup passphrase 123")
	if err != nil {
		t.Fatal(err)
	}
	f := map[string]string{"passphrase": "backup passphrase 123", "includeUsers": "true"}
	r = e.upload("/api/backup/restore", "file", evil, f)
	if r.Code != 400 || r.field("password") != "required" {
		t.Fatalf("restore without password: %d %s", r.Code, r.Body.String())
	}
	f["password"] = "wrong password!!"
	if r = e.upload("/api/backup/restore", "file", evil, f); r.Code != 400 || r.field("password") != "invalid" {
		t.Fatalf("restore with wrong password: %d %s", r.Code, r.Body.String())
	}
	f["password"] = testPassword
	if r = e.upload("/api/backup/restore", "file", evil, f); r.Code != 400 || r.field("code") != "required" {
		t.Fatalf("includeUsers without 2FA code: %d %s", r.Code, r.Body.String())
	}
	f["code"] = "000000"
	if r = e.upload("/api/backup/restore", "file", evil, f); r.Code != 400 || r.field("code") != "invalid" {
		t.Fatalf("includeUsers with wrong code: %d %s", r.Code, r.Body.String())
	}
	// users unchanged so far
	var hash string
	var totpOn bool
	e.st.Read(func(d *store.Document) { hash, totpOn = d.Users[0].PasswordHash, d.Users[0].TOTP.Enabled })
	if hash == h || !totpOn {
		t.Fatal("users were replaced without re-authentication")
	}
	// with password and a valid code the (legitimate) owner may restore users
	f["code"] = crypt.TOTPCodeAt(secret, time.Now().Add(30*time.Second))
	e.expect(e.upload("/api/backup/restore", "file", evil, f), 200, "")
	// without includeUsers the password is enough (users are kept)
	e.cookie = nil
	e.ip = "192.0.2.77"
	e.expect(e.req("POST", "/api/auth/login", map[string]string{"username": "admin", "password": "attacker owned password"}), 200, "")
	e.expect(e.upload("/api/backup/restore", "file", file, map[string]string{"passphrase": "backup passphrase 123", "password": "attacker owned password"}), 200, "")
}

// Restoring an old backup must neither erase the audit trail nor revive revoked/consumed share links.
func TestRestoreKeepsAuditAndShareState(t *testing.T) {
	e := newEnv(t)
	e.doSetup()
	env := "v1." + strings.Repeat("A", 16) + "." + strings.Repeat("B", 30)
	exp := time.Now().Add(time.Hour).UTC().Format(time.RFC3339)
	mk := func() (string, string) {
		r := e.req("POST", "/api/shares", map[string]any{"label": "x", "accountId": nil, "ciphertext": env, "passSalt": "", "expiresAt": exp, "maxViews": 3})
		e.expect(r, 201, "")
		return jsonNum(int(r.body["id"].(float64))), r.body["token"].(string)
	}
	revokedID, revokedTok := mk()
	purgedID, purgedTok := mk()
	viewedID, viewedTok := mk()
	keptID, keptTok := mk()

	r := e.req("POST", "/api/backup/export", map[string]string{"passphrase": "backup passphrase 123", "password": testPassword})
	e.expect(r, 200, "")
	file := r.Body.Bytes()

	e.expect(e.req("POST", "/api/shares/revoke", map[string]any{"ids": []any{atoi64(revokedID), atoi64(purgedID)}}), 200, "")
	e.expect(e.req("POST", "/api/shares/purge", map[string]any{}), 200, "")
	open := func(id, tok string) resp {
		return e.req("POST", "/api/public/share/"+id+"/open", map[string]string{"token": tok})
	}
	e.expect(open(viewedID, viewedTok), 200, "")
	e.expect(e.upload("/api/backup/restore", "file", file, map[string]string{"passphrase": "backup passphrase 123", "password": testPassword}), 200, "")

	e.expect(open(revokedID, revokedTok), 410, "share_gone")
	e.expect(open(purgedID, purgedTok), 410, "share_gone")
	if r := open(viewedID, viewedTok); r.Code != 200 || r.body["remainingViews"] != float64(1) {
		t.Fatalf("view count was reset by restore: %d %s", r.Code, r.Body.String())
	}
	e.expect(open(keptID, keptTok), 200, "")

	r = e.req("GET", "/api/audit?limit=500", nil)
	seen := map[string]bool{}
	for _, ev := range r.body["events"].([]any) {
		seen[ev.(map[string]any)["event"].(string)] = true
	}
	for _, want := range []string{"share.revoked", "backup.exported", "backup.restored", "setup.completed"} {
		if !seen[want] {
			t.Fatalf("audit event %q lost by restore: %v", want, seen)
		}
	}
}

func atoi64(s string) int64 {
	var n int64
	fmt.Sscan(s, &n)
	return n
}

// A session thief must not be able to guess the password through the re-authentication endpoints
// from many addresses: the per-username lockout applies there too.
func TestPasswordRecheckHasUsernameLockout(t *testing.T) {
	e := newEnv(t)
	e.doSetup()
	var last resp
	for i := 0; i < 11; i++ {
		e.ip = fmt.Sprintf("198.51.100.%d", i+1)
		last = e.req("POST", "/api/auth/totp/setup", map[string]string{"password": "guess guess guess"})
	}
	e.expect(last, 429, "locked")
	// the lockout is per username, so the login is locked as well
	e.cookie = nil
	e.ip = "198.51.100.200"
	e.expect(e.req("POST", "/api/auth/login", map[string]string{"username": "admin", "password": testPassword}), 429, "locked")
}

func TestPublicShareLimitGroupsIPv6Prefix(t *testing.T) {
	e := newEnv(t)
	e.doSetup()
	e.cookie = nil
	var last resp
	for i := 0; i < 31; i++ {
		e.ip = fmt.Sprintf("[2001:db8:5:6::%x]", i+1)
		last = e.req("POST", "/api/public/share/1/open", map[string]string{"token": strings.Repeat("x", 43)})
	}
	e.expect(last, 429, "rate_limited")
}

func TestMigrateDialGuard(t *testing.T) {
	for _, a := range []string{"169.254.169.254", "0.0.0.0", "::", "fe80::1", "224.0.0.1", "255.255.255.255", "::ffff:169.254.169.254", "fd00:ec2::254"} {
		if !blockedMigrateAddr(netip.MustParseAddr(a)) {
			t.Errorf("%s must be blocked", a)
		}
	}
	for _, a := range []string{"127.0.0.1", "10.1.2.3", "192.168.1.10", "172.17.0.2", "::1", "203.0.113.5"} {
		if blockedMigrateAddr(netip.MustParseAddr(a)) {
			t.Errorf("%s must be allowed (Baserow on LAN/host)", a)
		}
	}
	// the check runs at connect time, i.e. after DNS resolution (DNS rebinding)
	tr := migrateTransport()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	for _, addr := range []string{"169.254.169.254:80", "0.0.0.0:80"} {
		_, err := tr.DialContext(ctx, "tcp", addr)
		if !errors.Is(err, errBlockedAddress) {
			t.Errorf("dial %s: %v", addr, err)
		}
	}
	if tr.Proxy != nil {
		t.Error("migration must not go through an environment proxy (the address check would see the proxy)")
	}
	// allowed addresses still connect
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	c, err := tr.DialContext(ctx, "tcp", ln.Addr().String())
	if err != nil {
		t.Fatalf("loopback dial: %v", err)
	}
	c.Close()
}

// Every API response, including ServeMux redirects and errors, must not be cached.
func TestAPIResponsesNoStore(t *testing.T) {
	e := newEnv(t)
	e.doSetup()
	for _, p := range []string{"/api//snapshot", "/api/nope", "/api/snapshot"} {
		r := e.req("GET", p, nil)
		if r.Header().Get("Cache-Control") != "no-store" {
			t.Errorf("%s: %d Cache-Control=%q", p, r.Code, r.Header().Get("Cache-Control"))
		}
	}
	r := e.req("GET", "/api/snapshot", nil, func(r *http.Request) { r.Header.Del("Cookie") })
	if r.Code != 401 || r.Header().Get("Cache-Control") != "no-store" {
		t.Errorf("401: %d %q", r.Code, r.Header().Get("Cache-Control"))
	}
}

// Replacing the vault wraps needs the login password and a matching previousUpdatedAt.
func TestVaultUpdateRequiresReauthAndCAS(t *testing.T) {
	e := newEnv(t)
	e.doSetup()
	m := validMeta()
	e.expect(e.req("POST", "/api/vault", map[string]any{"meta": m}), 200, "")
	upd := *m
	upd.UpdatedAt = "2027-01-01T00:00:00Z"
	r := e.req("PUT", "/api/vault", map[string]any{"meta": upd})
	if r.Code != 400 || r.field("password") != "required" || r.field("previousUpdatedAt") != "required" {
		t.Fatalf("missing fields: %d %s", r.Code, r.Body.String())
	}
	r = e.req("PUT", "/api/vault", map[string]any{"meta": upd, "password": "wrong password!!", "previousUpdatedAt": m.UpdatedAt})
	if r.Code != 400 || r.field("password") != "invalid" {
		t.Fatalf("wrong password: %d %s", r.Code, r.Body.String())
	}
	e.expect(e.req("PUT", "/api/vault", map[string]any{"meta": upd, "password": testPassword, "previousUpdatedAt": "stale"}), 409, "conflict")
	e.expect(e.req("PUT", "/api/vault", map[string]any{"meta": upd, "password": testPassword, "previousUpdatedAt": m.UpdatedAt}), 200, "")
	// the same (now stale) request again is rejected
	e.expect(e.req("PUT", "/api/vault", map[string]any{"meta": upd, "password": testPassword, "previousUpdatedAt": m.UpdatedAt}), 409, "conflict")
}

// A login with a hash using outdated parameters upgrades it.
func TestLoginRehashesOutdatedHash(t *testing.T) {
	e := newEnv(t)
	e.doSetup()
	salt := crypt.RandomBytes(16)
	k, err := pbkdf2.Key(sha256.New, testPassword, salt, crypt.MinIterations, 32)
	if err != nil {
		t.Fatal(err)
	}
	old := fmt.Sprintf("pbkdf2-sha256$%d$%s$%s", crypt.MinIterations, base64.RawStdEncoding.EncodeToString(salt), base64.RawStdEncoding.EncodeToString(k))
	if err := e.st.Update(func(d *store.Document) error { d.Users[0].PasswordHash = old; return nil }); err != nil {
		t.Fatal(err)
	}
	e.cookie = nil
	e.expect(e.req("POST", "/api/auth/login", map[string]string{"username": "admin", "password": testPassword}), 200, "")
	var h string
	e.st.Read(func(d *store.Document) { h = d.Users[0].PasswordHash })
	if h == old || !strings.HasPrefix(h, fmt.Sprintf("pbkdf2-sha256$%d$", crypt.PasswordIterations)) {
		t.Fatalf("hash not upgraded: %s", h)
	}
	e.cookie = nil
	e.expect(e.req("POST", "/api/auth/login", map[string]string{"username": "admin", "password": testPassword}), 200, "")
}
