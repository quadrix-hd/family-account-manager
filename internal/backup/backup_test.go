package backup

import (
	"bytes"
	"errors"
	"image"
	"image/png"
	"testing"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/crypt"
	"github.com/quadrix-hd/family-account-manager/internal/store"
)

const pass = "correct horse battery"

func pngBytes(t *testing.T) []byte {
	t.Helper()
	var buf bytes.Buffer
	if err := png.Encode(&buf, image.NewGray(image.Rect(0, 0, 1, 1))); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

// testHash is a well-formed hash (format check only; never verified in these tests).
const testHash = "pbkdf2-sha256$600000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"

func sampleDoc() *store.Document {
	d := store.NewDocument()
	d.Users = []store.User{{ID: 1, Username: "admin", PasswordHash: testHash}}
	d.Sessions = []store.Session{{ID: "s", TokenHash: "secret-token-hash", UserID: 1}}
	d.Accounts = []store.Account{{ID: 17, Name: "Bank", Secret: "v1.abc.def"}}
	d.Vault = &store.VaultMeta{V: 1, WrapPw: "v1.x.y"}
	return d
}

func TestRoundtrip(t *testing.T) {
	doc := sampleDoc()
	id := crypt.RandomHex(16)
	img := pngBytes(t)
	out, err := Export(doc, map[string][]byte{id: img}, pass)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.HasPrefix(out, []byte("FAMBACK1")) {
		t.Fatal("missing magic")
	}
	for _, leak := range []string{"secret-token-hash", "Bank", "admin"} {
		if bytes.Contains(out, []byte(leak)) {
			t.Fatalf("plaintext %q in backup", leak)
		}
	}
	if len(doc.Sessions) != 1 {
		t.Fatal("Export modified the input document")
	}
	got, media, err := Import(out, pass)
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Sessions) != 0 {
		t.Fatal("sessions exported")
	}
	if a := got.AccountByID(17); a == nil || a.Secret != "v1.abc.def" || got.Vault == nil || got.UserByName("admin") == nil {
		t.Fatalf("document not restored: %+v", got)
	}
	if !bytes.Equal(media[id], img) {
		t.Fatal("media not restored")
	}
}

func TestWrongPassphraseAndTamper(t *testing.T) {
	out, err := Export(sampleDoc(), nil, pass)
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := Import(out, "wrong passphrase!!"); !errors.Is(err, ErrWrongPassphrase) {
		t.Fatalf("want ErrWrongPassphrase, got %v", err)
	}
	for _, pos := range []int{9, 30, len(out) - 1} { // salt, nonce, tag
		b := append([]byte{}, out...)
		b[pos] ^= 0x01
		if _, _, err := Import(b, pass); !errors.Is(err, ErrWrongPassphrase) {
			t.Fatalf("tamper at %d: %v", pos, err)
		}
	}
}

func TestInvalid(t *testing.T) {
	for name, data := range map[string][]byte{
		"empty":     nil,
		"short":     []byte("FAMBACK1"),
		"magic":     append([]byte("NOTBACK1"), make([]byte, 100)...),
		"too large": make([]byte, MaxSize+1),
	} {
		if _, _, err := Import(data, pass); !errors.Is(err, ErrInvalid) {
			t.Errorf("%s: want ErrInvalid, got %v", name, err)
		}
	}
}

func TestInvalidMediaRejected(t *testing.T) {
	cases := map[string]map[string][]byte{
		"bad id":    {"../../etc/passwd": pngBytes(t)},
		"not image": {crypt.RandomHex(16): []byte("<svg onload=alert(1)>")},
	}
	for name, m := range cases {
		out, err := Export(store.NewDocument(), m, pass)
		if err != nil {
			t.Fatal(err)
		}
		if _, _, err := Import(out, pass); !errors.Is(err, ErrInvalid) {
			t.Errorf("%s: want ErrInvalid, got %v", name, err)
		}
	}
}

func TestShortPassphrase(t *testing.T) {
	if _, err := Export(store.NewDocument(), nil, "short"); !errors.Is(err, ErrPassphraseTooShort) {
		t.Fatalf("got %v", err)
	}
}

func TestNewerSchemaRejected(t *testing.T) {
	// Build a payload by hand with a document from the future.
	salt := crypt.RandomBytes(16)
	key, _ := crypt.PassphraseKey(pass, salt)
	header := append([]byte("FAMBACK1"), salt...)
	plain := []byte(`{"version":1,"createdAt":"` + time.Now().Format(time.RFC3339) + `","document":{"schemaVersion":99},"media":{}}`)
	sealed, _ := crypt.Seal(key, plain, header)
	if _, _, err := Import(append(header, sealed...), pass); !errors.Is(err, ErrInvalid) || !errors.Is(err, store.ErrNewerSchema) {
		t.Fatalf("got %v", err)
	}
}

// A crafted backup must not plant documents that break server invariants.
func TestMaliciousDocumentRejected(t *testing.T) {
	for name, mod := range map[string]func(d *store.Document){
		"duplicate account id": func(d *store.Document) { d.Accounts = append(d.Accounts, store.Account{ID: 17}) },
		"negative id":          func(d *store.Document) { d.Persons = []store.Person{{ID: -1}} },
		"unsafe id":            func(d *store.Document) { d.Accounts[0].ID = 1 << 62 },
		"weak hash": func(d *store.Document) {
			d.Users[0].PasswordHash = "pbkdf2-sha256$1000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
		},
		"duplicate username": func(d *store.Document) {
			d.Users = append(d.Users, store.User{ID: 2, Username: "ADMIN", PasswordHash: testHash})
		},
		"totp without secret": func(d *store.Document) { d.Users[0].TOTP.Enabled = true },
		"bad media id":        func(d *store.Document) { d.Media = []store.Media{{ID: "../../store.fam"}} },
	} {
		d := sampleDoc()
		mod(d)
		data, err := Export(d, nil, "correct horse battery")
		if err != nil {
			t.Fatal(err)
		}
		if _, _, err := Import(data, "correct horse battery"); !errors.Is(err, ErrInvalid) {
			t.Errorf("%s: accepted (%v)", name, err)
		}
	}
}
