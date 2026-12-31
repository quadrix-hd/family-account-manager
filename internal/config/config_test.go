package config

import (
	"log/slog"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/crypt"
)

func env(m map[string]string) func(string) string { return func(k string) string { return m[k] } }

func TestLoadDefaults(t *testing.T) {
	c, err := Load(env(nil))
	if err != nil {
		t.Fatal(err)
	}
	if c.DataDir != "/data" || c.Listen != ":3000" || c.TrustProxyHops != 1 || c.CookieSecure != "auto" ||
		c.SessionMaxAge != 168*time.Hour || c.SessionIdle != 24*time.Hour || c.LogLevel != slog.LevelInfo {
		t.Fatalf("unexpected defaults: %+v", c)
	}
}

func TestLoadValidation(t *testing.T) {
	tests := []struct {
		name string
		env  map[string]string
		ok   bool
	}{
		{"hops ok", map[string]string{"FAM_TRUST_PROXY_HOPS": "0"}, true},
		{"hops negative", map[string]string{"FAM_TRUST_PROXY_HOPS": "-1"}, false},
		{"hops text", map[string]string{"FAM_TRUST_PROXY_HOPS": "x"}, false},
		{"cookie true", map[string]string{"FAM_COOKIE_SECURE": "TRUE"}, true},
		{"cookie bad", map[string]string{"FAM_COOKIE_SECURE": "maybe"}, false},
		{"max age", map[string]string{"FAM_SESSION_MAX_AGE": "12h"}, true},
		{"max age bad", map[string]string{"FAM_SESSION_MAX_AGE": "forever"}, false},
		{"idle too small", map[string]string{"FAM_SESSION_IDLE": "1s"}, false},
		{"log level", map[string]string{"FAM_LOG_LEVEL": "debug"}, true},
		{"log level bad", map[string]string{"FAM_LOG_LEVEL": "verbose"}, false},
		{"key ok", map[string]string{"FAM_SECRET_KEY": crypt.NewMasterKey()}, true},
		{"key short", map[string]string{"FAM_SECRET_KEY": "c2hvcnQ="}, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := Load(env(tt.env))
			if (err == nil) != tt.ok {
				t.Fatalf("ok=%v err=%v", tt.ok, err)
			}
		})
	}
}

func TestIdleClampedToMaxAge(t *testing.T) {
	c, err := Load(env(map[string]string{"FAM_SESSION_MAX_AGE": "1h", "FAM_SESSION_IDLE": "48h"}))
	if err != nil {
		t.Fatal(err)
	}
	if c.SessionIdle != time.Hour {
		t.Fatalf("idle %s", c.SessionIdle)
	}
}

func TestMasterKeyGenerated(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "data")
	c, err := Load(env(map[string]string{"FAM_DATA_DIR": dir}))
	if err != nil {
		t.Fatal(err)
	}
	if err := c.LoadMasterKey(); err != nil {
		t.Fatal(err)
	}
	if !c.KeyWarning || !c.KeyGenerated || len(c.MasterKey) != 32 {
		t.Fatalf("unexpected: %+v", c)
	}
	fi, err := os.Stat(c.KeyFile())
	if err != nil || fi.Mode().Perm() != 0o600 {
		t.Fatalf("key file mode: %v %v", fi.Mode(), err)
	}
	// second start reuses the key
	c2, _ := Load(env(map[string]string{"FAM_DATA_DIR": dir}))
	if err := c2.LoadMasterKey(); err != nil {
		t.Fatal(err)
	}
	if string(c2.MasterKey) != string(c.MasterKey) || c2.KeyGenerated || !c2.KeyWarning {
		t.Fatal("key not reused")
	}
}

func TestMasterKeyFromEnv(t *testing.T) {
	dir := t.TempDir()
	c, _ := Load(env(map[string]string{"FAM_DATA_DIR": dir, "FAM_SECRET_KEY": crypt.NewMasterKey()}))
	if err := c.LoadMasterKey(); err != nil {
		t.Fatal(err)
	}
	if c.KeyWarning {
		t.Fatal("no warning expected")
	}
	if _, err := os.Stat(c.KeyFile()); err == nil {
		t.Fatal("key file must not be written when the env key is set")
	}
}
