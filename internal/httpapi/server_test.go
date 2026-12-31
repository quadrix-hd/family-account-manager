package httpapi

import (
	"bytes"
	"crypto/tls"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/auth"
	"github.com/quadrix-hd/family-account-manager/internal/crypt"
	"github.com/quadrix-hd/family-account-manager/internal/setup"
	"github.com/quadrix-hd/family-account-manager/internal/store"
)

const testPassword = "correct horse battery staple"

type env struct {
	t      *testing.T
	dir    string
	st     *store.Store
	srv    *Server
	h      http.Handler
	token  string // setup token
	cookie *http.Cookie
	ip     string
}

func newEnv(t *testing.T) *env {
	t.Helper()
	dir := t.TempDir()
	key, _ := crypt.ParseMasterKey(crypt.NewMasterKey())
	st, err := store.Open(dir, key)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	a := auth.New(st, auth.Options{SessionMaxAge: time.Hour, SessionIdle: time.Hour, CookieSecure: "auto", ProxyHops: 0, Logger: log})
	tk := setup.NewTokens(dir, log)
	if err := tk.Ensure(":3000"); err != nil {
		t.Fatal(err)
	}
	b, _ := os.ReadFile(filepath.Join(dir, setup.TokenFileName))
	srv := New(Deps{Store: st, Auth: a, Setup: tk, Logger: log, Version: "test", KeyWarning: true})
	return &env{t: t, dir: dir, st: st, srv: srv, h: srv.Handler(), token: strings.TrimSpace(string(b)), ip: "192.0.2.10"}
}

type resp struct {
	*httptest.ResponseRecorder
	body map[string]any
}

func (r resp) code() string {
	if e, ok := r.body["error"].(map[string]any); ok {
		c, _ := e["code"].(string)
		return c
	}
	return ""
}

func (r resp) field(name string) string {
	if e, ok := r.body["error"].(map[string]any); ok {
		if f, ok := e["fields"].(map[string]any); ok {
			c, _ := f[name].(string)
			return c
		}
	}
	return ""
}

func (e *env) req(method, path string, body any, mod ...func(*http.Request)) resp {
	e.t.Helper()
	var rd io.Reader
	if body != nil {
		switch b := body.(type) {
		case string:
			rd = strings.NewReader(b)
		default:
			j, _ := json.Marshal(b)
			rd = bytes.NewReader(j)
		}
	}
	r := httptest.NewRequest(method, path, rd)
	r.RemoteAddr = e.ip + ":5555"
	if body != nil {
		r.Header.Set("Content-Type", "application/json")
	}
	if method != "GET" && method != "HEAD" {
		r.Header.Set("X-FAM-Request", "1")
	}
	if e.cookie != nil {
		r.AddCookie(e.cookie)
	}
	for _, m := range mod {
		m(r)
	}
	w := httptest.NewRecorder()
	e.h.ServeHTTP(w, r)
	out := resp{ResponseRecorder: w}
	if strings.HasPrefix(w.Header().Get("Content-Type"), "application/json") {
		_ = json.Unmarshal(w.Body.Bytes(), &out.body)
	}
	for _, c := range w.Result().Cookies() {
		if c.Name == auth.CookieName {
			if c.MaxAge < 0 {
				e.cookie = nil
			} else {
				e.cookie = &http.Cookie{Name: c.Name, Value: c.Value}
			}
		}
	}
	return out
}

func (e *env) expect(r resp, status int, code string) {
	e.t.Helper()
	if r.Code != status || (code != "" && r.code() != code) {
		e.t.Fatalf("expected %d %q, got %d %s", status, code, r.Code, r.Body.String())
	}
}

func (e *env) doSetup() {
	e.t.Helper()
	r := e.req("POST", "/api/setup", map[string]any{"token": e.token, "username": "admin", "password": testPassword,
		"appName": "Fam", "publicUrl": "", "defaultLocale": "en", "seedCategories": true, "locale": "en"})
	e.expect(r, 200, "")
}

func TestSecurityHeaders(t *testing.T) {
	e := newEnv(t)
	r := e.req("GET", "/api/health", nil)
	e.expect(r, 200, "")
	want := map[string]string{
		"Content-Security-Policy":      ContentSecurityPolicy,
		"X-Content-Type-Options":       "nosniff",
		"Referrer-Policy":              "no-referrer",
		"X-Frame-Options":              "DENY",
		"Cross-Origin-Opener-Policy":   "same-origin",
		"Cross-Origin-Resource-Policy": "same-origin",
		"Permissions-Policy":           "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
		"X-Robots-Tag":                 "noindex, nofollow",
		"Cache-Control":                "no-store",
	}
	for k, v := range want {
		if got := r.Header().Get(k); got != v {
			t.Errorf("%s: %q", k, got)
		}
	}
	if r.Header().Get("Strict-Transport-Security") != "" {
		t.Error("HSTS on plain HTTP")
	}
	r = e.req("GET", "/api/health", nil, func(r *http.Request) { r.TLS = &tls.ConnectionState{} })
	if r.Header().Get("Strict-Transport-Security") != "max-age=31536000" {
		t.Error("HSTS missing on HTTPS")
	}
	// SPA paths get the headers too
	r = e.req("GET", "/accounts", nil)
	if r.Header().Get("Content-Security-Policy") == "" {
		t.Error("CSP missing on non-API path")
	}
}

func TestCSRF(t *testing.T) {
	e := newEnv(t)
	tests := []struct {
		name string
		mod  func(*http.Request)
		ok   bool
	}{
		{"no header", func(r *http.Request) { r.Header.Del("X-FAM-Request") }, false},
		{"wrong header", func(r *http.Request) { r.Header.Set("X-FAM-Request", "yes") }, false},
		{"foreign origin", func(r *http.Request) { r.Header.Set("Origin", "https://evil.example") }, false},
		{"null origin", func(r *http.Request) { r.Header.Set("Origin", "null") }, false},
		{"cross-site fetch", func(r *http.Request) { r.Header.Set("Sec-Fetch-Site", "cross-site") }, false},
		{"same origin", func(r *http.Request) {
			r.Header.Set("Origin", "http://example.com")
			r.Header.Set("Sec-Fetch-Site", "same-origin")
		}, true},
		{"no origin", func(r *http.Request) {}, true},
	}
	for _, tt := range tests {
		r := e.req("POST", "/api/auth/login", map[string]string{"username": "x", "password": "y"}, tt.mod)
		if tt.ok && r.code() == "csrf" || !tt.ok && (r.Code != 403 || r.code() != "csrf") {
			t.Errorf("%s: %d %s", tt.name, r.Code, r.Body.String())
		}
	}
}

func TestSetupFlow(t *testing.T) {
	e := newEnv(t)
	r := e.req("GET", "/api/config", nil)
	e.expect(r, 200, "")
	if r.body["setupRequired"] != true || r.body["version"] != "test" {
		t.Fatalf("config: %v", r.body)
	}
	if _, ok := r.body["keyWarning"]; ok {
		t.Fatal("keyWarning must not be public")
	}
	e.expect(e.req("GET", "/api/snapshot", nil), 409, "setup_required")
	e.expect(e.req("POST", "/api/auth/login", map[string]string{"username": "a", "password": "b"}), 409, "setup_required")

	body := map[string]any{"token": "wrong", "username": "admin", "password": testPassword, "appName": "Fam", "publicUrl": "", "defaultLocale": "", "seedCategories": true, "locale": "de"}
	e.expect(e.req("POST", "/api/setup", body), 403, "invalid_setup_token")

	body["token"] = e.token
	body["password"] = "short"
	r = e.req("POST", "/api/setup", body)
	e.expect(r, 400, "validation")
	if r.field("password") != "too_short" {
		t.Fatal(r.Body.String())
	}
	body["password"] = testPassword
	body["username"] = "bad user"
	e.expect(e.req("POST", "/api/setup", body), 400, "validation")
	body["username"] = "admin"
	body["extra"] = 1
	e.expect(e.req("POST", "/api/setup", body), 400, "bad_request")
	delete(body, "extra")

	r = e.req("POST", "/api/setup", body)
	e.expect(r, 200, "")
	if e.cookie == nil {
		t.Fatal("no session cookie")
	}
	if _, err := os.Stat(filepath.Join(e.dir, setup.TokenFileName)); !os.IsNotExist(err) {
		t.Fatal("setup token file not deleted")
	}
	e.expect(e.req("POST", "/api/setup", body), 409, "setup_done")

	r = e.req("GET", "/api/config", nil)
	if r.body["keyWarning"] != true || r.body["setupRequired"] != false {
		t.Fatalf("config after setup: %v", r.body)
	}
	r = e.req("GET", "/api/snapshot", nil)
	e.expect(r, 200, "")
	cats := r.body["categories"].([]any)
	if len(cats) == 0 || cats[0].(map[string]any)["name"] != "E-Mail" {
		t.Fatalf("categories not seeded in de: %v", cats)
	}
	r = e.req("GET", "/api/auth/me", nil)
	if r.body["user"].(map[string]any)["username"] != "admin" {
		t.Fatal(r.Body.String())
	}
}

func TestUnauthorizedAndErrors(t *testing.T) {
	e := newEnv(t)
	e.doSetup()
	e.cookie = nil
	for _, p := range []string{"/api/snapshot", "/api/accounts/1", "/api/sessions", "/api/audit", "/api/media/" + strings.Repeat("a", 32)} {
		e.expect(e.req("GET", p, nil), 401, "unauthorized")
	}
	e.expect(e.req("GET", "/api/nope", nil), 404, "not_found")
	e.cookie = &http.Cookie{Name: auth.CookieName, Value: strings.Repeat("x", 43)}
	e.expect(e.req("GET", "/api/snapshot", nil), 401, "unauthorized")
}

func TestLoginAndRateLimit(t *testing.T) {
	e := newEnv(t)
	e.doSetup()
	e.cookie = nil
	e.ip = "198.51.100.1"
	e.expect(e.req("POST", "/api/auth/login", map[string]string{"username": "admin", "password": "wrong password!"}), 401, "invalid_credentials")
	e.expect(e.req("POST", "/api/auth/login", map[string]string{"username": "nobody", "password": "wrong password!"}), 401, "invalid_credentials")
	r := e.req("POST", "/api/auth/login", map[string]string{"username": "ADMIN", "password": testPassword})
	e.expect(r, 200, "")
	if e.cookie == nil || r.body["user"] == nil {
		t.Fatal("login failed")
	}
	// logout
	e.expect(e.req("POST", "/api/auth/logout", map[string]any{}), 200, "")
	e.expect(e.req("GET", "/api/auth/me", nil), 401, "unauthorized")

	e.ip = "198.51.100.2"
	for i := 0; i < 5; i++ {
		e.expect(e.req("POST", "/api/auth/login", map[string]string{"username": "admin", "password": "nope nope nope"}), 401, "invalid_credentials")
	}
	r = e.req("POST", "/api/auth/login", map[string]string{"username": "admin", "password": testPassword})
	e.expect(r, 429, "rate_limited")
	if r.Header().Get("Retry-After") == "" {
		t.Fatal("Retry-After missing")
	}
}

func TestTOTPFlow(t *testing.T) {
	e := newEnv(t)
	e.doSetup()
	e.expect(e.req("POST", "/api/auth/totp/setup", map[string]string{"password": "wrong"}), 400, "validation")
	r := e.req("POST", "/api/auth/totp/setup", map[string]string{"password": testPassword})
	e.expect(r, 200, "")
	secret := r.body["secret"].(string)
	if !strings.HasPrefix(r.body["otpauthUrl"].(string), "otpauth://totp/") {
		t.Fatal("otpauth url")
	}
	e.expect(e.req("POST", "/api/auth/totp/enable", map[string]string{"code": "000000"}), 401, "invalid_totp")
	r = e.req("POST", "/api/auth/totp/enable", map[string]string{"code": crypt.TOTPCodeAt(secret, time.Now())})
	e.expect(r, 200, "")
	codes := r.body["recoveryCodes"].([]any)
	if len(codes) != 10 {
		t.Fatal("recovery codes")
	}
	e.expect(e.req("POST", "/api/auth/logout", map[string]any{}), 200, "")

	r = e.req("POST", "/api/auth/login", map[string]string{"username": "admin", "password": testPassword})
	e.expect(r, 200, "")
	if r.body["totpRequired"] != true || e.cookie != nil {
		t.Fatalf("expected challenge: %v", r.body)
	}
	ch := r.body["challenge"].(string)
	// a wrong code consumes the challenge
	e.expect(e.req("POST", "/api/auth/login/totp", map[string]string{"challenge": ch, "code": "123456"}), 401, "invalid_totp")
	e.expect(e.req("POST", "/api/auth/login/totp", map[string]string{"challenge": ch, "code": codes[0].(string)}), 401, "invalid_totp")

	r = e.req("POST", "/api/auth/login", map[string]string{"username": "admin", "password": testPassword})
	ch = r.body["challenge"].(string)
	r = e.req("POST", "/api/auth/login/totp", map[string]string{"challenge": ch, "code": codes[0].(string)})
	e.expect(r, 200, "")
	if r.body["user"].(map[string]any)["totpEnabled"] != true || e.cookie == nil {
		t.Fatal(r.Body.String())
	}
	// a recovery code works only once
	e.expect(e.req("POST", "/api/auth/totp/disable", map[string]string{"password": testPassword, "code": codes[0].(string)}), 401, "invalid_totp")
	e.expect(e.req("POST", "/api/auth/totp/disable", map[string]string{"password": testPassword, "code": codes[1].(string)}), 200, "")
}

func TestPasswordChangeRevokesOtherSessions(t *testing.T) {
	e := newEnv(t)
	e.doSetup()
	first := e.cookie
	e.cookie = nil
	e.expect(e.req("POST", "/api/auth/login", map[string]string{"username": "admin", "password": testPassword}), 200, "")
	second := e.cookie
	r := e.req("GET", "/api/sessions", nil)
	if n := len(r.body["sessions"].([]any)); n != 2 {
		t.Fatalf("sessions: %d", n)
	}
	r = e.req("POST", "/api/auth/password", map[string]string{"current": testPassword, "new": "short"})
	e.expect(r, 400, "validation")
	e.expect(e.req("POST", "/api/auth/password", map[string]string{"current": "wrong wrong wrong", "new": "another long password"}), 400, "validation")
	e.expect(e.req("POST", "/api/auth/password", map[string]string{"current": testPassword, "new": "another long password"}), 200, "")
	e.cookie = first
	e.expect(e.req("GET", "/api/auth/me", nil), 401, "unauthorized")
	e.cookie = second
	e.expect(e.req("GET", "/api/auth/me", nil), 200, "")
}

func TestAccountsCRUD(t *testing.T) {
	e := newEnv(t)
	e.doSetup()
	// category duplicate
	r := e.req("POST", "/api/categories", map[string]any{"name": "Email", "description": "", "icon": "mail", "color": "blue"})
	e.expect(r, 400, "validation")
	if r.field("name") != "duplicate" {
		t.Fatal(r.Body.String())
	}
	e.expect(e.req("POST", "/api/categories", map[string]any{"name": "X", "description": "", "icon": "<svg>", "color": ""}), 400, "validation")
	r = e.req("POST", "/api/categories", map[string]any{"name": "Zzz Test", "description": "", "icon": "gamepad", "color": "red"})
	e.expect(r, 201, "")
	catID := r.body["category"].(map[string]any)["id"]

	r = e.req("POST", "/api/persons", map[string]any{"name": "Anna", "avatar": "", "emails": []string{"bad"}, "phone": "", "relation": "", "notes": ""})
	if r.field("emails") != "invalid_email" {
		t.Fatal(r.Body.String())
	}
	e.expect(e.req("POST", "/api/persons", map[string]any{"name": "Anna", "avatar": "../../etc/passwd", "emails": []string{}, "phone": "", "relation": "", "notes": ""}), 400, "validation")
	r = e.req("POST", "/api/persons", map[string]any{"name": "Anna", "avatar": "", "emails": []string{"anna@example.com"}, "phone": "+49 123", "relation": "", "notes": ""})
	e.expect(r, 201, "")
	personID := r.body["person"].(map[string]any)["id"]

	r = e.req("POST", "/api/providers", map[string]any{"name": "Amazon", "website": "amazon.de", "loginUrl": "", "logo": "", "description": "", "notes": "", "categoryId": 999})
	if r.field("categoryId") != "not_found" {
		t.Fatal(r.Body.String())
	}
	r = e.req("POST", "/api/providers", map[string]any{"name": "Amazon", "website": "amazon.de", "loginUrl": "", "logo": "", "description": "", "notes": "", "categoryId": catID})
	e.expect(r, 201, "")
	prov := r.body["provider"].(map[string]any)
	if prov["website"] != "https://amazon.de" || prov["logoUrl"] != "" {
		t.Fatal(prov)
	}

	acc := map[string]any{"name": "Prime", "providerId": prov["id"], "loginUrl": "javascript:alert(1)", "username": "", "loginEmail": "",
		"personId": personID, "categoryId": nil, "customerNumber": "", "passwordStatus": "known", "twoFactorStatus": nil,
		"accountStatus": "active", "recovery": "", "passwordManagerRef": "", "notes": "", "archived": false}
	r = e.req("POST", "/api/accounts", acc)
	if r.field("loginUrl") != "invalid_url" {
		t.Fatal(r.Body.String())
	}
	acc["loginUrl"] = ""
	acc["passwordStatus"] = "bogus"
	if r = e.req("POST", "/api/accounts", acc); r.field("passwordStatus") != "invalid_enum" {
		t.Fatal(r.Body.String())
	}
	acc["passwordStatus"] = "known"
	acc["unknownField"] = true
	e.expect(e.req("POST", "/api/accounts", acc), 400, "bad_request")
	delete(acc, "unknownField")
	r = e.req("POST", "/api/accounts", acc)
	e.expect(r, 201, "")
	a := r.body["account"].(map[string]any)
	id := int(a["id"].(float64))
	idStr := jsonNum(id)
	if _, has := a["secret"]; has || a["hasSecret"] != false {
		t.Fatal("secret leaked", a)
	}

	// echoing read-only fields back is tolerated
	acc["id"], acc["hasSecret"], acc["createdAt"] = id, false, "x"
	acc["name"] = "Prime Video"
	e.expect(e.req("PUT", "/api/accounts/"+idStr, acc), 200, "")

	env := "v1." + strings.Repeat("A", 16) + "." + strings.Repeat("B", 30)
	e.expect(e.req("PUT", "/api/accounts/"+idStr+"/secret", map[string]any{"secret": "plaintext"}), 400, "validation")
	e.expect(e.req("PUT", "/api/accounts/"+idStr+"/secret", map[string]any{"secret": env, "passwordStatus": "known"}), 400, "validation")
	e.expect(e.req("PUT", "/api/accounts/"+idStr+"/secret", map[string]any{"secret": env, "passwordStatus": "vault"}), 200, "")
	r = e.req("GET", "/api/snapshot", nil)
	sa := r.body["accounts"].([]any)[0].(map[string]any)
	if _, has := sa["secret"]; has || sa["hasSecret"] != true || sa["passwordStatus"] != "vault" {
		t.Fatal("snapshot", sa)
	}
	r = e.req("GET", "/api/accounts/"+idStr, nil)
	if r.body["account"].(map[string]any)["secret"] != env {
		t.Fatal("secret not returned")
	}
	// absent passwordStatus keeps the value
	e.expect(e.req("PUT", "/api/accounts/"+idStr+"/secret", map[string]any{"secret": ""}), 200, "")
	r = e.req("GET", "/api/accounts/"+idStr, nil)
	if r.body["account"].(map[string]any)["passwordStatus"] != "vault" {
		t.Fatal("passwordStatus changed")
	}
	e.expect(e.req("PUT", "/api/accounts/"+idStr+"/secret", map[string]any{"secret": env}), 200, "")

	r = e.req("POST", "/api/accounts/"+idStr+"/duplicate", map[string]any{"name": "Prime (copy)"})
	e.expect(r, 201, "")
	dup := r.body["account"].(map[string]any)
	if dup["hasSecret"] != false || dup["passwordStatus"] != nil || dup["name"] != "Prime (copy)" {
		t.Fatal(dup)
	}
	dupID := int(dup["id"].(float64))

	// bulk
	r = e.req("POST", "/api/accounts/bulk", map[string]any{"ids": []int{id, dupID}, "patch": map[string]any{}})
	e.expect(r, 400, "validation")
	r = e.req("POST", "/api/accounts/bulk", map[string]any{"ids": []int{id, dupID}, "patch": map[string]any{"providerId": 12345}})
	if r.field("providerId") != "not_found" {
		t.Fatal(r.Body.String())
	}
	r = e.req("POST", "/api/accounts/bulk", map[string]any{"ids": []int{id, dupID}, "patch": map[string]any{"personId": nil, "archived": true, "accountStatus": "review"}})
	e.expect(r, 200, "")
	if r.body["updated"] != float64(2) {
		t.Fatal(r.Body.String())
	}
	r = e.req("GET", "/api/accounts/"+idStr, nil)
	ga := r.body["account"].(map[string]any)
	if ga["personId"] != nil || ga["archived"] != true || ga["accountStatus"] != "review" || ga["providerId"] == nil {
		t.Fatal(ga)
	}

	// share + delete revokes it
	exp := time.Now().Add(time.Hour).UTC().Format(time.RFC3339)
	r = e.req("POST", "/api/shares", map[string]any{"label": "x", "accountId": id, "ciphertext": env, "passSalt": "", "expiresAt": exp, "maxViews": 1})
	e.expect(r, 201, "")
	r = e.req("POST", "/api/accounts/delete", map[string]any{"ids": []int{id}})
	e.expect(r, 200, "")
	if r.body["deleted"] != float64(1) || r.body["revokedShares"] != float64(1) {
		t.Fatal(r.Body.String())
	}
	e.expect(e.req("GET", "/api/accounts/"+idStr, nil), 404, "not_found")
	e.expect(e.req("GET", "/api/accounts/abc", nil), 404, "not_found")

	// delete person clears references
	e.expect(e.req("DELETE", "/api/persons/"+jsonNum(int(personID.(float64))), nil), 200, "")
	e.expect(e.req("DELETE", "/api/persons/"+jsonNum(int(personID.(float64))), nil), 404, "not_found")
}

func jsonNum(n int) string { b, _ := json.Marshal(n); return string(b) }

func TestSharesPublic(t *testing.T) {
	e := newEnv(t)
	e.doSetup()
	env := "v1." + strings.Repeat("A", 16) + "." + strings.Repeat("B", 30)
	exp := time.Now().Add(time.Hour).UTC().Format(time.RFC3339)
	tooLate := time.Now().Add(31 * 24 * time.Hour).UTC().Format(time.RFC3339)
	e.expect(e.req("POST", "/api/shares", map[string]any{"label": "x", "accountId": nil, "ciphertext": env, "passSalt": "", "expiresAt": tooLate, "maxViews": nil}), 400, "validation")
	e.expect(e.req("POST", "/api/shares", map[string]any{"label": "x", "accountId": nil, "ciphertext": env, "passSalt": "", "expiresAt": exp, "maxViews": 101}), 400, "validation")
	e.expect(e.req("POST", "/api/shares", map[string]any{"label": "x", "accountId": 77, "ciphertext": env, "passSalt": "", "expiresAt": exp, "maxViews": 1}), 400, "validation")
	r := e.req("POST", "/api/shares", map[string]any{"label": "Netflix", "accountId": nil, "ciphertext": env, "passSalt": strings.Repeat("p", 22), "expiresAt": exp, "maxViews": 2})
	e.expect(r, 201, "")
	sid := jsonNum(int(r.body["id"].(float64)))
	token := r.body["token"].(string)

	r = e.req("GET", "/api/shares", nil)
	sh := r.body["shares"].([]any)[0].(map[string]any)
	if sh["active"] != true || sh["hasPassphrase"] != true || sh["accountId"] != nil {
		t.Fatal(sh)
	}
	if _, leaked := sh["ciphertext"]; leaked {
		t.Fatal("ciphertext in list")
	}
	if _, leaked := sh["tokenHash"]; leaked {
		t.Fatal("token hash in list")
	}

	e.cookie = nil
	e.expect(e.req("GET", "/api/public/share/"+sid+"?t="+strings.Repeat("x", 43), nil), 404, "not_found")
	r = e.req("GET", "/api/public/share/"+sid+"?t="+token, nil)
	e.expect(r, 200, "")
	if r.body["status"] != "active" || r.body["remainingViews"] != float64(2) || r.body["label"] != "Netflix" {
		t.Fatal(r.body)
	}
	e.expect(e.req("POST", "/api/public/share/"+sid+"/open", map[string]string{"token": strings.Repeat("x", 43)}), 404, "not_found")
	e.expect(e.req("POST", "/api/public/share/"+sid+"/open", map[string]string{"token": token}, func(r *http.Request) { r.Header.Del("X-FAM-Request") }), 403, "csrf")
	r = e.req("POST", "/api/public/share/"+sid+"/open", map[string]string{"token": token})
	e.expect(r, 200, "")
	if r.body["ciphertext"] != env || r.body["remainingViews"] != float64(1) {
		t.Fatal(r.body)
	}
	r = e.req("POST", "/api/public/share/"+sid+"/open", map[string]string{"token": token})
	e.expect(r, 200, "")
	e.expect(e.req("POST", "/api/public/share/"+sid+"/open", map[string]string{"token": token}), 410, "share_gone")
	r = e.req("GET", "/api/public/share/"+sid+"?t="+token, nil)
	if r.body["status"] != "gone" {
		t.Fatal(r.body)
	}
	var ct string
	e.st.Read(func(d *store.Document) { ct = d.Shares[0].Ciphertext })
	if ct != "" {
		t.Fatal("ciphertext not deleted after last view")
	}

	// rate limit 30 / 15 min / IP
	e.ip = "203.0.113.50"
	var last resp
	for i := 0; i < 31; i++ {
		last = e.req("POST", "/api/public/share/"+sid+"/open", map[string]string{"token": token})
	}
	e.expect(last, 429, "rate_limited")
}

func pngBytes() []byte {
	img := image.NewRGBA(image.Rect(0, 0, 2, 2))
	img.Set(0, 0, color.RGBA{255, 0, 0, 255})
	var b bytes.Buffer
	_ = png.Encode(&b, img)
	return b.Bytes()
}

func (e *env) upload(path, field string, data []byte, extra map[string]string) resp {
	var b bytes.Buffer
	mw := multipart.NewWriter(&b)
	fw, _ := mw.CreateFormFile(field, "x.png")
	fw.Write(data)
	for k, v := range extra {
		mw.WriteField(k, v)
	}
	mw.Close()
	return e.req("POST", path, nil, func(r *http.Request) {
		r.Body = io.NopCloser(bytes.NewReader(b.Bytes()))
		r.ContentLength = int64(b.Len())
		r.Header.Set("Content-Type", mw.FormDataContentType())
	})
}

func TestMedia(t *testing.T) {
	e := newEnv(t)
	e.doSetup()
	e.expect(e.upload("/api/media", "file", []byte("<html><script>alert(1)</script></html>"), nil), 400, "validation")
	e.expect(e.upload("/api/media", "file", bytes.Repeat([]byte{0x89}, 7<<20), nil), 413, "too_large")
	r := e.upload("/api/media", "file", pngBytes(), nil)
	e.expect(r, 201, "")
	id := r.body["id"].(string)
	if r.body["url"] != "/api/media/"+id {
		t.Fatal(r.body)
	}
	r = e.req("GET", "/api/media/"+id, nil)
	if r.Code != 200 || r.Header().Get("Content-Type") != "image/png" || r.Header().Get("Cache-Control") != "private, max-age=3600" ||
		r.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("media get: %d %v", r.Code, r.Header())
	}
	e.expect(e.req("GET", "/api/media/..%2F..%2Fstore.fam", nil), 404, "not_found")
	e.expect(e.req("GET", "/api/media/"+strings.Repeat("0", 32), nil), 404, "not_found")
	r = e.req("POST", "/api/persons", map[string]any{"name": "Bob", "avatar": id, "emails": []string{}, "phone": "", "relation": "", "notes": ""})
	e.expect(r, 201, "")
	if r.body["person"].(map[string]any)["avatarUrl"] != "/api/media/"+id {
		t.Fatal(r.body)
	}
}

func TestImportAndExport(t *testing.T) {
	e := newEnv(t)
	e.doSetup()
	r := e.req("POST", "/api/import", map[string]any{
		"newProviders": []map[string]any{{"key": "p1", "name": "Shop", "website": "shop.example.com", "loginUrl": "", "categoryId": nil}},
		"accounts": []map[string]any{
			{"key": "a1", "name": "=HYPERLINK(\"http://evil\")", "providerId": nil, "providerKey": "p1", "personId": nil, "categoryId": nil, "loginEmail": "a@b.de", "username": "u", "loginUrl": "not a url"},
			{"key": "a2", "name": "Two", "providerId": nil, "providerKey": nil, "personId": nil, "categoryId": nil, "loginEmail": "", "username": "", "loginUrl": ""},
		},
	})
	e.expect(r, 200, "")
	created := r.body["created"].([]any)
	if len(created) != 2 || r.body["providers"] != float64(1) {
		t.Fatal(r.body)
	}
	id1 := int(created[0].(map[string]any)["id"].(float64))
	env := "v1." + strings.Repeat("A", 16) + "." + strings.Repeat("B", 30)
	e.expect(e.req("POST", "/api/import/secrets", map[string]any{"items": []map[string]any{{"id": 999, "secret": env}}}), 400, "validation")
	r = e.req("POST", "/api/import/secrets", map[string]any{"items": []map[string]any{{"id": id1, "secret": env}}})
	e.expect(r, 200, "")
	r = e.req("GET", "/api/accounts/"+jsonNum(id1), nil)
	a := r.body["account"].(map[string]any)
	if a["passwordStatus"] != "vault" || a["providerId"] == nil || a["loginUrl"] != "" {
		t.Fatal(a)
	}
	r = e.req("GET", "/api/export/accounts.csv", nil)
	if r.Code != 200 || !strings.HasPrefix(r.Header().Get("Content-Type"), "text/csv") {
		t.Fatal(r.Code)
	}
	if strings.Contains(r.Body.String(), env) {
		t.Fatal("secret in export")
	}
	if !strings.Contains(r.Body.String(), `"'=HYPERLINK(""http://evil"")"`) {
		t.Fatalf("csv injection not neutralized: %s", r.Body.String())
	}
	e.expect(e.req("GET", "/api/export/users.csv", nil), 404, "not_found")
}

func TestVaultSettingsAudit(t *testing.T) {
	e := newEnv(t)
	e.doSetup()
	r := e.req("GET", "/api/vault", nil)
	if r.body["initialized"] != false {
		t.Fatal(r.body)
	}
	m := validMeta()
	e.expect(e.req("PUT", "/api/vault", map[string]any{"meta": m, "password": testPassword, "previousUpdatedAt": ""}), 409, "vault_not_initialized")
	bad := *m
	bad.KDF.M = 10
	e.expect(e.req("POST", "/api/vault", map[string]any{"meta": bad}), 400, "validation")
	e.expect(e.req("POST", "/api/vault", map[string]any{"meta": m}), 200, "")
	e.expect(e.req("POST", "/api/vault", map[string]any{"meta": m}), 409, "vault_exists")
	other := *m
	other.CreatedAt = "2030-01-01T00:00:00Z"
	e.expect(e.req("PUT", "/api/vault", map[string]any{"meta": other, "password": testPassword, "previousUpdatedAt": m.UpdatedAt}), 409, "conflict")
	upd := *m
	upd.UpdatedAt = "2027-01-01T00:00:00Z"
	e.expect(e.req("PUT", "/api/vault", map[string]any{"meta": upd, "password": testPassword, "previousUpdatedAt": m.UpdatedAt}), 200, "")

	s := map[string]any{"appName": "Ours", "publicUrl": "https://fam.example.com/", "defaultLocale": "de", "completenessIgnore": []string{"recovery"}, "autoLockMinutes": 30}
	r = e.req("PUT", "/api/settings", s)
	e.expect(r, 200, "")
	if r.body["publicUrl"] != "https://fam.example.com" {
		t.Fatal(r.body)
	}
	s["autoLockMinutes"] = 0
	e.expect(e.req("PUT", "/api/settings", s), 400, "validation")
	// Origin matching publicUrl is accepted
	e.expect(e.req("GET", "/api/settings", nil), 200, "")
	r = e.req("POST", "/api/sessions/revoke-others", map[string]any{}, func(r *http.Request) { r.Header.Set("Origin", "https://fam.example.com") })
	e.expect(r, 200, "")

	e.expect(e.req("GET", "/api/audit?limit=0", nil), 400, "validation")
	r = e.req("GET", "/api/audit?limit=500", nil)
	ev := r.body["events"].([]any)
	if len(ev) < 3 || ev[0].(map[string]any)["event"] != "settings.changed" {
		t.Fatal(ev)
	}
}

func TestBackupRoundtrip(t *testing.T) {
	e := newEnv(t)
	e.doSetup()
	e.expect(e.req("POST", "/api/backup/export", map[string]string{"passphrase": "short", "password": testPassword}), 400, "validation")
	r := e.req("POST", "/api/backup/export", map[string]string{"passphrase": "backup passphrase 123", "password": testPassword})
	if r.Code != 200 || r.Header().Get("Content-Type") != "application/octet-stream" ||
		!strings.Contains(r.Header().Get("Content-Disposition"), ".fambak") {
		t.Fatalf("export: %d %s", r.Code, r.Body.String())
	}
	file := r.Body.Bytes()
	// change data, then restore
	e.expect(e.req("POST", "/api/categories", map[string]any{"name": "After backup", "description": "", "icon": "", "color": ""}), 201, "")
	e.expect(e.upload("/api/backup/restore", "file", file, map[string]string{"passphrase": "wrong passphrase!!", "includeUsers": "false", "password": testPassword}), 400, "wrong_passphrase")
	e.expect(e.upload("/api/backup/restore", "file", []byte("garbage"), map[string]string{"passphrase": "backup passphrase 123", "password": testPassword}), 400, "validation")
	e.expect(e.upload("/api/backup/restore", "file", file, map[string]string{"passphrase": "backup passphrase 123", "includeUsers": "false", "password": testPassword}), 200, "")
	r = e.req("GET", "/api/snapshot", nil)
	e.expect(r, 200, "") // session kept
	for _, c := range r.body["categories"].([]any) {
		if c.(map[string]any)["name"] == "After backup" {
			t.Fatal("restore did not replace data")
		}
	}
}

func TestMethodNotAllowedIsJSON(t *testing.T) {
	e := newEnv(t)
	e.doSetup()
	r := e.req("DELETE", "/api/snapshot", nil)
	if r.Code < 400 || r.code() == "" {
		t.Fatalf("%d %q", r.Code, r.Body.String())
	}
}

func TestMigrateRequiresAuth(t *testing.T) {
	e := newEnv(t)
	body := map[string]any{"url": "http://baserow", "token": "t", "tables": map[string]any{"accounts": 1, "persons": 2, "categories": 3, "providers": 4}, "schemaLang": "de"}
	body["setupToken"] = "wrong"
	e.expect(e.req("POST", "/api/migrate/baserow", body), 403, "invalid_setup_token")
	body["setupToken"] = e.token
	body["url"] = "file:///etc/passwd"
	r := e.req("POST", "/api/migrate/baserow", body)
	if r.field("url") != "invalid_url" {
		t.Fatal(r.Body.String())
	}
	e.doSetup()
	e.cookie = nil
	body["url"] = "http://baserow"
	e.expect(e.req("POST", "/api/migrate/baserow", body), 401, "unauthorized")
}
