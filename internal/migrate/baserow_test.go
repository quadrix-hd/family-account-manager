package migrate

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/quadrix-hd/family-account-manager/internal/store"
)

const (
	tCategories = 101
	tPersons    = 102
	tProviders  = 103
	tAccounts   = 104
	tSystem     = 106
	token       = "secret-db-token"
	envPw       = "v1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBBBB"
	envRk       = "v1.CCCCCCCCCCCCCCCC.DDDDDDDDDDDDDDDDDDDDDDDD"
	secretEnv   = "v1.EEEEEEEEEEEEEEEE.FFFFFFFFFFFFFFFFFFFFFFFFFF"
)

func vaultJSON() string {
	b, _ := json.Marshal(map[string]any{
		"v":         1,
		"kdf":       map[string]any{"alg": "argon2id", "m": 65536, "t": 3, "p": 1, "salt": "abcdefghijklmnopqrstuv"},
		"wrapPw":    envPw,
		"wrapRk":    envRk,
		"createdAt": "2025-01-01T00:00:00.000Z",
		"updatedAt": "2025-01-02T00:00:00.000Z",
	})
	return string(b)
}

type jrow = map[string]any

// fakeBaserow serves rows for the given field-name language. Pages hold 2 rows to exercise paging.
type fakeBaserow struct {
	t        *testing.T
	srv      *httptest.Server
	rows     map[int][]jrow
	files    map[string][]byte
	authSeen atomic.Int32
	mediaReq atomic.Int32
}

func newFake(t *testing.T, lang string) *fakeBaserow {
	f := &fakeBaserow{t: t, files: map[string][]byte{}}
	f.srv = httptest.NewServer(http.HandlerFunc(f.handle))
	t.Cleanup(f.srv.Close)

	img := pngBytesNoT()
	f.files["avatar_1.png"] = img
	f.files["logo_1.png"] = img
	f.files["evil.svg"] = []byte(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`)
	f.files["huge.png"] = append(append([]byte{}, img...), make([]byte, store.MaxMediaSize)...)

	n := func(de, en string) string {
		if lang == "en" {
			return en
		}
		return de
	}
	file := func(name, url string) []jrow {
		return []jrow{{"name": name, "visible_name": "x.png", "url": url, "is_image": true, "mime_type": "image/png", "size": 1}}
	}
	sel := func(value string) jrow { return jrow{"id": 1, "value": value, "color": "green"} }
	link := func(id int, value string) []jrow { return []jrow{{"id": id, "value": value}} }

	f.rows = map[int][]jrow{
		tCategories: {
			{"id": 1, "Name": "Banken", n("Beschreibung", "Description"): "Konten", "Icon": "landmark", n("Farbe", "Color"): "teal"},
			{"id": 5, "Name": "Mail", n("Beschreibung", "Description"): nil, "Icon": "mail", n("Farbe", "Color"): "blue"},
			{"id": 9, "Name": "Other"},
		},
		tPersons: {
			{"id": 3, "Name": "Anna", n("E-Mail-Adressen", "Email addresses"): "anna@example.com\n anna2@example.com ;x@y.z\n\n",
				n("Telefonnummer", "Phone number"): "+49 1", n("Beziehung", "Relationship"): "Mutter", n("Notizen", "Notes"): "n",
				"Avatar": file("avatar_1.png", "/media/user_files/avatar_1.png"), "Accounts": link(10, "x")},
			{"id": 4, "Name": "Ben", n("E-Mail-Adressen", "Email addresses"): nil, "Avatar": []jrow{}},
			{"id": 6, "Name": "Evil", "Avatar": file("evil.svg", f.srv.URL+"/media/user_files/evil.svg")},
			{"id": 7, "Name": "Huge", "Avatar": file("huge.png", "/media/user_files/huge.png")},
		},
		tProviders: {
			// Absolute URL with an unreachable PUBLIC_BACKEND_URL host → fallback to base URL + path.
			{"id": 20, "Name": "Sparkasse", "Website": "https://sparkasse.de", n("Login-URL", "Login URL"): "javascript:alert(1)",
				"Logo":                     file("logo_1.png", "http://public-backend.invalid:1/media/user_files/logo_1.png"),
				n("Kategorie", "Category"): link(1, "Banken")},
			{"id": 21, "Name": "Ghost", n("Kategorie", "Category"): link(999, "deleted")},
		},
		tAccounts: {
			{"id": 10, n("Account-Name", "Account name"): "Online-Banking", n("Anbieter", "Provider"): link(20, "Sparkasse"),
				n("Login-URL", "Login URL"): "https://banking.example", n("Benutzername", "Username"): "anna",
				n("Login-E-Mail", "Login email"): "anna@example.com", "Person": link(3, "Anna"), n("Kategorie", "Category"): link(1, "Banken"),
				n("Kunden-/Vertragsnummer", "Customer/contract number"):    "4711",
				n("Passwortstatus", "Password status"):                     sel(n("Im Tresor gespeichert", "Stored in vault")),
				n("2FA-Status", "2FA status"):                              sel(n("Aktiv", "Active")),
				n("Accountstatus", "Account status"):                       sel(n("Wird überprüft", "Under review")),
				n("Recovery-Methode", "Recovery method"):                   "SMS",
				n("Passwortmanager-Verweis", "Password manager reference"): "kp://1",
				n("Tresor (verschlüsselt)", "Vault (encrypted)"):           secretEnv,
				n("Notizen", "Notes"):                                      "note",
				n("Archiviert", "Archived"):                                true,
				n("Erstellt am", "Created on"):                             "2024-03-01T10:20:30.123456Z",
				n("Zuletzt aktualisiert", "Last updated"):                  "2024-04-01T10:20:30Z",
				n("Account-ID", "Account ID"):                              "10"},
			{"id": 11, n("Account-Name", "Account name"): "Netflix", n("Passwortstatus", "Password status"): sel("Custom option"),
				n("2FA-Status", "2FA status"): nil, n("Tresor (verschlüsselt)", "Vault (encrypted)"): "garbage",
				"Person": link(12345, "gone"), n("Archiviert", "Archived"): false},
			{"id": 12, n("Account-Name", "Account name"): "Mixed language", n("Accountstatus", "Account status"): sel("Gesperrt")},
			{"id": 13, n("Account-Name", "Account name"): 42},
			{"id": 14, n("Account-Name", "Account name"): "Five"},
		},
		tSystem: {
			{"id": 1, n("Schlüssel", "Key"): "other", n("Wert", "Value"): "x"},
			{"id": 2, n("Schlüssel", "Key"): "vault", n("Wert", "Value"): vaultJSON()},
		},
	}
	return f
}

func (f *fakeBaserow) handle(w http.ResponseWriter, r *http.Request) {
	if strings.HasPrefix(r.URL.Path, "/media/user_files/") {
		f.mediaReq.Add(1)
		if r.Header.Get("Authorization") != "" {
			f.t.Error("token sent to media endpoint")
		}
		data, ok := f.files[strings.TrimPrefix(r.URL.Path, "/media/user_files/")]
		if !ok {
			http.NotFound(w, r)
			return
		}
		_, _ = w.Write(data)
		return
	}
	if r.Header.Get("Authorization") != "Token "+token {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error":"ERROR_TOKEN_DOES_NOT_EXIST"}`))
		return
	}
	f.authSeen.Add(1)
	var table int
	if _, err := fmt.Sscanf(r.URL.Path, "/api/database/rows/table/%d/", &table); err != nil {
		http.NotFound(w, r)
		return
	}
	rows, ok := f.rows[table]
	if !ok {
		w.WriteHeader(http.StatusNotFound)
		_, _ = w.Write([]byte(`{"error":"ERROR_TABLE_DOES_NOT_EXIST"}`))
		return
	}
	q := r.URL.Query()
	if q.Get("user_field_names") != "true" || q.Get("size") != "200" {
		f.t.Errorf("unexpected query %s", r.URL.RawQuery)
	}
	page, _ := strconv.Atoi(q.Get("page"))
	const per = 2
	start, end := (page-1)*per, page*per
	if start > len(rows) {
		start = len(rows)
	}
	if end > len(rows) {
		end = len(rows)
	}
	var next any
	if end < len(rows) {
		next = fmt.Sprintf("http://public-backend.invalid/api/database/rows/table/%d/?page=%d", table, page+1)
	}
	_ = json.NewEncoder(w).Encode(map[string]any{"count": len(rows), "next": next, "previous": nil, "results": rows[start:end]})
}

func (f *fakeBaserow) opts(lang string) Options {
	return Options{
		URL:        f.srv.URL + "/",
		Token:      token,
		Tables:     map[string]int64{"categories": tCategories, "persons": tPersons, "providers": tProviders, "accounts": tAccounts, "system": tSystem, "shares": 105},
		SchemaLang: lang,
		// No proxy from the environment: the test must not leave the machine.
		HTTPClient: &http.Client{Transport: &http.Transport{Proxy: nil}},
	}
}

func TestFromBaserow(t *testing.T) {
	for _, tc := range []struct{ schema, configured string }{
		{"de", "de"}, {"en", "en"},
		{"de", "en"}, {"en", "de"}, // names are accepted in both languages regardless of SchemaLang
	} {
		t.Run(tc.schema+"-as-"+tc.configured, func(t *testing.T) {
			f := newFake(t, tc.schema)
			res, err := FromBaserow(context.Background(), f.opts(tc.configured))
			if err != nil {
				t.Fatal(err)
			}
			checkResult(t, res)
		})
	}
}

func checkResult(t *testing.T, res *Result) {
	t.Helper()
	if len(res.Categories) != 3 || len(res.Persons) != 4 || len(res.Providers) != 2 || len(res.Accounts) != 5 {
		t.Fatalf("counts: %d %d %d %d", len(res.Categories), len(res.Persons), len(res.Providers), len(res.Accounts))
	}
	if c := res.Categories[0]; c.ID != 1 || c.Name != "Banken" || c.Description != "Konten" || c.Color != "teal" || c.Icon != "landmark" {
		t.Errorf("category: %+v", c)
	}
	if res.Categories[1].ID != 5 || res.Categories[1].Description != "" {
		t.Errorf("category ids/null: %+v", res.Categories[1])
	}

	anna := res.Persons[0]
	if anna.ID != 3 || anna.Phone != "+49 1" || anna.Relation != "Mutter" || anna.Notes != "n" ||
		strings.Join(anna.Emails, "|") != "anna@example.com|anna2@example.com|x@y.z" {
		t.Errorf("person: %+v", anna)
	}
	if anna.Avatar == "" || !bytes.Equal(res.Media[anna.Avatar], pngBytesNoT()) {
		t.Errorf("avatar not imported")
	}
	if res.Persons[1].Emails == nil || len(res.Persons[1].Emails) != 0 || res.Persons[1].Avatar != "" {
		t.Errorf("empty person: %+v", res.Persons[1])
	}
	if res.Persons[2].Avatar != "" || res.Persons[3].Avatar != "" || res.SkippedMedia != 2 {
		t.Errorf("svg/huge not skipped: skipped=%d", res.SkippedMedia)
	}

	sp := res.Providers[0]
	if sp.ID != 20 || sp.Website != "https://sparkasse.de" || sp.LoginURL != "" || sp.CategoryID == nil || *sp.CategoryID != 1 {
		t.Errorf("provider: %+v", sp)
	}
	if sp.Logo == "" || res.Media[sp.Logo] == nil {
		t.Errorf("logo fallback to base URL failed")
	}
	if res.Providers[1].CategoryID != nil {
		t.Errorf("dangling category link kept")
	}
	if len(res.Media) != 2 || len(res.MediaMeta) != 2 {
		t.Errorf("media: %d meta: %d", len(res.Media), len(res.MediaMeta))
	}
	for _, m := range res.MediaMeta {
		if m.Mime != "image/png" || m.Size == 0 || !store.ValidMediaID(m.ID) || res.Media[m.ID] == nil {
			t.Errorf("media meta: %+v", m)
		}
	}

	a := res.Accounts[0]
	str := func(p *string) string {
		if p == nil {
			return "<nil>"
		}
		return *p
	}
	if a.ID != 10 || a.Name != "Online-Banking" || *a.ProviderID != 20 || *a.PersonID != 3 || *a.CategoryID != 1 ||
		a.LoginURL != "https://banking.example" || a.Username != "anna" || a.LoginEmail != "anna@example.com" ||
		a.CustomerNumber != "4711" || str(a.PasswordStatus) != "vault" || str(a.TwoFactorStatus) != "active" ||
		str(a.AccountStatus) != "review" || a.Recovery != "SMS" || a.PasswordManagerRef != "kp://1" ||
		a.Secret != secretEnv || a.Notes != "note" || !a.Archived ||
		a.CreatedAt.Format("2006-01-02T15:04:05") != "2024-03-01T10:20:30" || a.UpdatedAt.Month() != 4 {
		t.Errorf("account: %+v", a)
	}
	b := res.Accounts[1]
	if b.ID != 11 || b.PasswordStatus != nil || b.TwoFactorStatus != nil || b.Secret != "" || b.PersonID != nil || b.Archived {
		t.Errorf("account 11: %+v", b)
	}
	if str(res.Accounts[2].AccountStatus) != "locked" {
		t.Errorf("German option value with English schema not mapped")
	}
	if res.Accounts[3].Name != "42" {
		t.Errorf("number field not stringified: %q", res.Accounts[3].Name)
	}
	if res.Accounts[4].ID != 14 {
		t.Errorf("paging lost rows")
	}

	if res.Vault == nil || res.Vault.WrapPw != envPw || res.Vault.WrapRk != envRk || res.Vault.KDF.M != 65536 || res.Vault.CreatedAt == "" {
		t.Errorf("vault: %+v", res.Vault)
	}
}

var pngCache []byte

func pngBytesNoT() []byte {
	if pngCache == nil {
		var buf bytes.Buffer
		_ = png.Encode(&buf, image.NewGray(image.Rect(0, 0, 3, 3)))
		pngCache = buf.Bytes()
	}
	return pngCache
}

func TestNoSystemTable(t *testing.T) {
	f := newFake(t, "de")
	o := f.opts("de")
	delete(o.Tables, "system")
	res, err := FromBaserow(context.Background(), o)
	if err != nil || res.Vault != nil {
		t.Fatalf("err=%v vault=%v", err, res.Vault)
	}
}

func TestErrors(t *testing.T) {
	f := newFake(t, "de")
	ctx := context.Background()

	o := f.opts("de")
	o.Token = "wrong"
	if _, err := FromBaserow(ctx, o); !errors.Is(err, ErrUnauthorized) {
		t.Errorf("wrong token: %v", err)
	}
	o = f.opts("de")
	o.Tables["accounts"] = 999
	if _, err := FromBaserow(ctx, o); !errors.Is(err, ErrTableNotFound) {
		t.Errorf("missing table: %v", err)
	}
	o = f.opts("de")
	delete(o.Tables, "persons")
	if _, err := FromBaserow(ctx, o); !errors.Is(err, ErrOptions) {
		t.Errorf("missing table id: %v", err)
	}
	for _, u := range []string{"", "ftp://x", "file:///etc/passwd", "http://user:pw@host", "notaurl"} {
		o = f.opts("de")
		o.URL = u
		if _, err := FromBaserow(ctx, o); !errors.Is(err, ErrOptions) {
			t.Errorf("url %q: %v", u, err)
		}
	}
	o = f.opts("de")
	o.Token = " "
	if _, err := FromBaserow(ctx, o); !errors.Is(err, ErrOptions) {
		t.Errorf("empty token: %v", err)
	}
	o = f.opts("de")
	o.URL = "http://127.0.0.1:1"
	if _, err := FromBaserow(ctx, o); !errors.Is(err, ErrUnreachable) {
		t.Errorf("unreachable: %v", err)
	} else if strings.Contains(err.Error(), token) {
		t.Error("token in error message")
	}

	// Invalid vault meta is reported.
	f.rows[tSystem][1]["Wert"] = `{"v":1,"kdf":{"alg":"pbkdf2"}}`
	if _, err := FromBaserow(ctx, f.opts("de")); !errors.Is(err, ErrInvalidVault) {
		t.Errorf("invalid vault: %v", err)
	}

	cctx, cancel := context.WithCancel(ctx)
	cancel()
	if _, err := FromBaserow(cctx, f.opts("de")); !errors.Is(err, context.Canceled) {
		t.Errorf("canceled: %v", err)
	}
}

func TestMalformedResponses(t *testing.T) {
	for name, body := range map[string]string{
		"not json":  "<html>",
		"no id":     `{"next":null,"results":[{"Name":"x"}]}`,
		"status500": "",
	} {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if name == "status500" {
				w.WriteHeader(500)
				return
			}
			_, _ = w.Write([]byte(body))
		}))
		_, err := FromBaserow(context.Background(), Options{URL: srv.URL, Token: "t", HTTPClient: srv.Client(),
			Tables: map[string]int64{"categories": 1, "persons": 2, "providers": 3, "accounts": 4}})
		srv.Close()
		if !errors.Is(err, ErrResponse) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestParseVault(t *testing.T) {
	if _, err := parseVault(vaultJSON()); err != nil {
		t.Fatal(err)
	}
	bad := []string{
		`not json`,
		strings.Replace(vaultJSON(), `"v":1`, `"v":2`, 1),
		strings.Replace(vaultJSON(), `"m":65536`, `"m":1024`, 1),
		strings.Replace(vaultJSON(), envPw, "v1.short.x", 1),
		strings.Replace(vaultJSON(), `"v":1`, `"v":1,"extra":true`, 1),
	}
	for _, b := range bad {
		if _, err := parseVault(b); !errors.Is(err, ErrInvalidVault) {
			t.Errorf("accepted %s", b)
		}
	}
}

func TestHelpers(t *testing.T) {
	for in, want := range map[string]string{
		"https://a.b/x":           "https://a.b/x",
		" http://a ":              "http://a",
		"javascript:alert(1)":     "",
		"data:text/html,<script>": "",
		"//evil.com":              "",
		"":                        "",
	} {
		if got := httpURL(in); got != want {
			t.Errorf("httpURL(%q) = %q", in, got)
		}
	}
	if got := splitEmails(""); got == nil || len(got) != 0 {
		t.Error("splitEmails empty")
	}
}
