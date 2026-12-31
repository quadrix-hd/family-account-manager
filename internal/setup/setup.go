// Package setup implements the first-run setup: the setup token (required by the setup wizard while
// no user exists) and the creation of the admin user, settings and optional default categories.
package setup

import (
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/audit"
	"github.com/quadrix-hd/family-account-manager/internal/crypt"
	"github.com/quadrix-hd/family-account-manager/internal/store"
)

// TokenFileName is the file in the data dir that holds the setup token while setup is pending.
const TokenFileName = "setup-token"

// ErrDone is returned when setup was already completed.
var ErrDone = errors.New("setup: already completed")

//go:embed default-categories.json
var defaultCategoriesJSON []byte

// Tokens manages the setup token. Safe for concurrent use.
type Tokens struct {
	mu     sync.Mutex
	dir    string
	token  string
	logged bool
	log    *slog.Logger
}

// NewTokens creates a token manager for the data dir.
func NewTokens(dataDir string, log *slog.Logger) *Tokens {
	if log == nil {
		log = slog.Default()
	}
	return &Tokens{dir: dataDir, log: log}
}

func (t *Tokens) path() string { return filepath.Join(t.dir, TokenFileName) }

// Ensure creates (or reuses the token from the file of a previous start) the setup token and logs
// the setup URL once at WARN. listen is the configured listen address (used for the URL hint).
func (t *Tokens) Ensure(listen string) error {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.token == "" {
		if b, err := os.ReadFile(t.path()); err == nil {
			if tok := strings.TrimSpace(string(b)); len(tok) == 43 && isToken(tok) {
				t.token = tok
			}
		} else if !errors.Is(err, fs.ErrNotExist) {
			return fmt.Errorf("read setup token: %w", err)
		}
	}
	if t.token == "" {
		t.token = crypt.RandomToken(32)
		if err := os.MkdirAll(t.dir, 0o700); err != nil {
			return err
		}
		if err := writeFile0600(t.path(), t.token+"\n"); err != nil {
			return fmt.Errorf("write setup token: %w", err)
		}
	}
	if !t.logged {
		t.logged = true
		t.log.Warn("setup required: open the setup wizard in your browser",
			"url", SetupURL(listen, t.token), "tokenFile", t.path())
	}
	return nil
}

func writeFile0600(path, content string) error {
	tmp := path + ".tmp"
	_ = os.Remove(tmp)
	f, err := os.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	if _, err := f.WriteString(content); err != nil {
		f.Close()
		os.Remove(tmp)
		return err
	}
	if err := f.Sync(); err != nil {
		f.Close()
		os.Remove(tmp)
		return err
	}
	if err := f.Close(); err != nil {
		os.Remove(tmp)
		return err
	}
	return os.Rename(tmp, path)
}

func isToken(s string) bool {
	for _, c := range s {
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '-' || c == '_') {
			return false
		}
	}
	return true
}

// SetupURL builds "http://<host>:<port>/setup#token=…" from the listen address. The token travels in
// the URL fragment, which browsers never send to the server, so it cannot end up in proxy access logs.
func SetupURL(listen, token string) string {
	host, port, err := net.SplitHostPort(listen)
	if err != nil {
		host, port = "", "3000"
	}
	if host == "" || host == "0.0.0.0" || host == "::" {
		host = "localhost"
	}
	return "http://" + net.JoinHostPort(host, port) + "/setup#token=" + token
}

// Check compares tok with the setup token in constant time. Always false when no token is active.
func (t *Tokens) Check(tok string) bool {
	t.mu.Lock()
	cur := t.token
	t.mu.Unlock()
	if cur == "" || len(tok) != len(cur) {
		// still do a comparison of equal cost
		crypt.Equal(cur, cur)
		return false
	}
	return crypt.Equal(tok, cur)
}

// Active reports whether a setup token exists.
func (t *Tokens) Active() bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.token != ""
}

// Done forgets the token and deletes the token file.
func (t *Tokens) Done() {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.token = ""
	if err := os.Remove(t.path()); err != nil && !errors.Is(err, fs.ErrNotExist) {
		t.log.Error("could not delete setup token file", "err", err)
	}
}

// Input of the setup wizard (validated by the caller, see Validate).
type Input struct {
	Username       string
	PasswordHash   string
	AppName        string
	PublicURL      string
	DefaultLocale  string
	SeedCategories bool
	Locale         string // "de" or "en" – language of the default categories
}

type defaultCategory struct {
	Key           string `json:"key"`
	Name          string `json:"name"`
	NameEN        string `json:"name_en"`
	Icon          string `json:"icon"`
	Color         string `json:"color"`
	Description   string `json:"description"`
	DescriptionEN string `json:"description_en"`
}

// DefaultCategories returns the bundled default categories in locale ("de" or "en").
func DefaultCategories(locale string) ([]store.Category, error) {
	var f struct {
		Categories []defaultCategory `json:"categories"`
	}
	if err := json.Unmarshal(defaultCategoriesJSON, &f); err != nil {
		return nil, err
	}
	out := make([]store.Category, 0, len(f.Categories))
	for _, c := range f.Categories {
		name, desc := c.Name, c.Description
		if locale == "en" {
			if c.NameEN != "" {
				name = c.NameEN
			}
			if c.DescriptionEN != "" {
				desc = c.DescriptionEN
			}
		}
		out = append(out, store.Category{Name: name, Description: desc, Icon: c.Icon, Color: c.Color})
	}
	return out, nil
}

// Apply creates the admin user, settings and (optionally, only if no categories exist yet – e.g.
// after a migration in the wizard) the default categories in d. Call inside store.Update.
// Returns the new user's id, or ErrDone if a user already exists.
func Apply(d *store.Document, in Input, ip string, now time.Time) (int64, error) {
	if len(d.Users) > 0 {
		return 0, ErrDone
	}
	now = now.UTC()
	id := d.NextID("user")
	d.Users = append(d.Users, store.User{
		ID:                id,
		Username:          in.Username,
		PasswordHash:      in.PasswordHash,
		PasswordChangedAt: now,
		CreatedAt:         now,
	})
	d.Settings.AppName = in.AppName
	d.Settings.PublicURL = in.PublicURL
	d.Settings.DefaultLocale = in.DefaultLocale
	if d.Settings.AutoLockMinutes < 1 || d.Settings.AutoLockMinutes > 240 {
		d.Settings.AutoLockMinutes = 15
	}
	if d.Settings.CompletenessIgnore == nil {
		d.Settings.CompletenessIgnore = []string{}
	}
	if in.SeedCategories && len(d.Categories) == 0 {
		cats, err := DefaultCategories(in.Locale)
		if err != nil {
			return 0, err
		}
		for _, c := range cats {
			c.ID = d.NextID("category")
			d.Categories = append(d.Categories, c)
		}
	}
	audit.Record(d, audit.SetupCompleted, &id, ip, "")
	return id, nil
}
