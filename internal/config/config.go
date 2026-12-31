// Package config parses the infrastructure settings from the environment (docs/dev/v2-design.md,
// "Configuration"). Everything else is configured in the setup wizard and stored in the store.
package config

import (
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/crypt"
)

// Cookie security modes for FAM_COOKIE_SECURE.
const (
	CookieSecureAuto  = "auto"
	CookieSecureTrue  = "true"
	CookieSecureFalse = "false"
)

// KeyFileName is the file the generated master key is written to when FAM_SECRET_KEY is unset.
const KeyFileName = "secret.key"

// Config holds the parsed environment.
type Config struct {
	DataDir        string
	Listen         string
	TrustProxyHops int
	CookieSecure   string // auto | true | false
	SessionMaxAge  time.Duration
	SessionIdle    time.Duration
	LogLevel       slog.Level

	// MasterKey is set by LoadMasterKey.
	MasterKey []byte
	// KeyWarning is true when FAM_SECRET_KEY was not provided and the key lives next to the data.
	KeyWarning bool
	// KeyGenerated is true when LoadMasterKey created a new key file during this start.
	KeyGenerated bool

	secretKeyEnv string
}

// Load parses the environment through getenv (os.Getenv in production). It does no I/O.
func Load(getenv func(string) string) (*Config, error) {
	c := &Config{
		DataDir:        "/data",
		Listen:         ":3000",
		TrustProxyHops: 1,
		CookieSecure:   CookieSecureAuto,
		SessionMaxAge:  168 * time.Hour,
		SessionIdle:    24 * time.Hour,
		LogLevel:       slog.LevelInfo,
		secretKeyEnv:   strings.TrimSpace(getenv("FAM_SECRET_KEY")),
	}
	var errs []error
	if v := strings.TrimSpace(getenv("FAM_DATA_DIR")); v != "" {
		c.DataDir = filepath.Clean(v)
	}
	if v := strings.TrimSpace(getenv("FAM_LISTEN")); v != "" {
		c.Listen = v
	}
	if v := strings.TrimSpace(getenv("FAM_TRUST_PROXY_HOPS")); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 0 || n > 10 {
			errs = append(errs, fmt.Errorf("FAM_TRUST_PROXY_HOPS must be an integer between 0 and 10"))
		} else {
			c.TrustProxyHops = n
		}
	}
	if v := strings.ToLower(strings.TrimSpace(getenv("FAM_COOKIE_SECURE"))); v != "" {
		switch v {
		case CookieSecureAuto, CookieSecureTrue, CookieSecureFalse:
			c.CookieSecure = v
		case "1", "yes", "on":
			c.CookieSecure = CookieSecureTrue
		case "0", "no", "off":
			c.CookieSecure = CookieSecureFalse
		default:
			errs = append(errs, fmt.Errorf("FAM_COOKIE_SECURE must be auto, true or false"))
		}
	}
	parseDur := func(name string, dst *time.Duration, min, max time.Duration) {
		v := strings.TrimSpace(getenv(name))
		if v == "" {
			return
		}
		d, err := time.ParseDuration(v)
		if err != nil || d < min || d > max {
			errs = append(errs, fmt.Errorf("%s must be a duration between %s and %s (e.g. 24h)", name, min, max))
			return
		}
		*dst = d
	}
	parseDur("FAM_SESSION_MAX_AGE", &c.SessionMaxAge, 5*time.Minute, 90*24*time.Hour)
	parseDur("FAM_SESSION_IDLE", &c.SessionIdle, time.Minute, 90*24*time.Hour)
	if c.SessionIdle > c.SessionMaxAge {
		c.SessionIdle = c.SessionMaxAge
	}
	if v := strings.ToLower(strings.TrimSpace(getenv("FAM_LOG_LEVEL"))); v != "" {
		switch v {
		case "debug":
			c.LogLevel = slog.LevelDebug
		case "info":
			c.LogLevel = slog.LevelInfo
		case "warn", "warning":
			c.LogLevel = slog.LevelWarn
		case "error":
			c.LogLevel = slog.LevelError
		default:
			errs = append(errs, fmt.Errorf("FAM_LOG_LEVEL must be debug, info, warn or error"))
		}
	}
	if c.secretKeyEnv != "" {
		if _, err := crypt.ParseMasterKey(c.secretKeyEnv); err != nil {
			errs = append(errs, fmt.Errorf("FAM_SECRET_KEY must be 32 random bytes, base64 encoded (generate one with: fam gen-key)"))
		}
	}
	if err := errors.Join(errs...); err != nil {
		return nil, err
	}
	return c, nil
}

// KeyFile returns the path of the generated key file.
func (c *Config) KeyFile() string { return filepath.Join(c.DataDir, KeyFileName) }

// LoadMasterKey sets MasterKey from FAM_SECRET_KEY. Without it, the key is read from
// <data>/secret.key, or generated there (0600) if the file does not exist; KeyWarning is set then.
func (c *Config) LoadMasterKey() error {
	if c.secretKeyEnv != "" {
		k, err := crypt.ParseMasterKey(c.secretKeyEnv)
		if err != nil {
			return err
		}
		c.MasterKey, c.KeyWarning = k, false
		return nil
	}
	c.KeyWarning = true
	path := c.KeyFile()
	if b, err := os.ReadFile(path); err == nil {
		if fi, err := os.Stat(path); err == nil && fi.Mode().Perm()&0o077 != 0 {
			_ = os.Chmod(path, 0o600) // tighten permissions of a key file copied around carelessly
		}
		k, err := crypt.ParseMasterKey(string(b))
		if err != nil {
			return fmt.Errorf("%s: %w", path, err)
		}
		c.MasterKey = k
		return nil
	} else if !errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("read %s: %w", path, err)
	}
	if err := os.MkdirAll(c.DataDir, 0o700); err != nil {
		return fmt.Errorf("create data dir: %w", err)
	}
	key := crypt.NewMasterKey()
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return fmt.Errorf("create %s: %w", path, err)
	}
	if _, err := f.WriteString(key + "\n"); err != nil {
		f.Close()
		_ = os.Remove(path)
		return fmt.Errorf("write %s: %w", path, err)
	}
	if err := f.Sync(); err != nil {
		f.Close()
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	k, _ := crypt.ParseMasterKey(key)
	c.MasterKey, c.KeyGenerated = k, true
	return nil
}

// KeyFromEnv reports whether FAM_SECRET_KEY was provided.
func (c *Config) KeyFromEnv() bool { return c.secretKeyEnv != "" }

// HasKey reports whether a master key is available without generating one (env or key file).
func (c *Config) HasKey() bool {
	if c.secretKeyEnv != "" {
		return true
	}
	_, err := os.Stat(c.KeyFile())
	return err == nil
}
