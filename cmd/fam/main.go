// Command fam is the Family Account Manager server and its maintenance CLI.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/auth"
	"github.com/quadrix-hd/family-account-manager/internal/config"
	"github.com/quadrix-hd/family-account-manager/internal/crypt"
	"github.com/quadrix-hd/family-account-manager/internal/httpapi"
	"github.com/quadrix-hd/family-account-manager/internal/setup"
	"github.com/quadrix-hd/family-account-manager/internal/store"
	"github.com/quadrix-hd/family-account-manager/internal/web"
)

// version is set at build time with -ldflags "-X main.version=…".
var version = "dev"

const usage = `Family Account Manager %s

Usage:
  fam [serve]                   run the server
  fam healthcheck               check the local server (Docker HEALTHCHECK)
  fam reset-password <user>     set and print a new random password (server must be stopped)
  fam disable-totp <user>       disable two-factor login for a user (server must be stopped)
  fam gen-key                   print a new FAM_SECRET_KEY
  fam version                   print the version
`

func main() {
	cmd := "serve"
	if len(os.Args) > 1 {
		cmd = os.Args[1]
	}
	var err error
	switch cmd {
	case "serve":
		err = serve()
	case "healthcheck":
		err = healthcheck()
	case "reset-password":
		err = withUser(func(st *store.Store, user string) error {
			pw, err := auth.ResetPassword(st, user)
			if err != nil {
				return err
			}
			fmt.Printf("New password for %s: %s\nAll sessions of this user were signed out. Change the password after logging in.\n", user, pw)
			return nil
		})
	case "disable-totp":
		err = withUser(func(st *store.Store, user string) error {
			if err := auth.DisableTOTP(st, user); err != nil {
				return err
			}
			fmt.Printf("Two-factor login disabled for %s.\n", user)
			return nil
		})
	case "gen-key":
		fmt.Println(crypt.NewMasterKey())
	case "version", "--version", "-v":
		fmt.Println(version)
	case "help", "--help", "-h":
		fmt.Printf(usage, version)
	default:
		fmt.Fprintf(os.Stderr, usage, version)
		os.Exit(2)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "fam:", err)
		os.Exit(1)
	}
}

func newLogger(level slog.Level) *slog.Logger {
	return slog.New(slog.NewJSONHandler(os.Stderr, &slog.HandlerOptions{Level: level}))
}

func openStore(cfg *config.Config) (*store.Store, error) {
	st, err := store.Open(cfg.DataDir, cfg.MasterKey)
	switch {
	case errors.Is(err, store.ErrLocked):
		return nil, fmt.Errorf("the data directory %s is in use by another fam process (is the server running? stop it first, e.g. `docker compose stop`, then use `docker compose run --rm fam …`)", cfg.DataDir)
	case errors.Is(err, store.ErrCorrupt):
		return nil, fmt.Errorf("cannot decrypt %s: wrong FAM_SECRET_KEY or damaged file (snapshots are in %s/snapshots)", cfg.DataDir, cfg.DataDir)
	case errors.Is(err, store.ErrNewerSchema):
		return nil, fmt.Errorf("the data was written by a newer version of fam; please upgrade")
	}
	return st, err
}

func serve() error {
	cfg, err := config.Load(os.Getenv)
	if err != nil {
		return err
	}
	log := newLogger(cfg.LogLevel)
	slog.SetDefault(log)
	if err := cfg.LoadMasterKey(); err != nil {
		return err
	}
	if cfg.KeyGenerated {
		log.Warn("FAM_SECRET_KEY is not set: generated a new key", "file", cfg.KeyFile())
	}
	if cfg.KeyWarning {
		log.Warn("the encryption key is stored next to the data; set FAM_SECRET_KEY (see `fam gen-key`) and keep it separate from backups of " + cfg.DataDir)
	}
	st, err := openStore(cfg)
	if err != nil {
		return err
	}
	defer st.Close()

	authSvc := auth.New(st, auth.Options{
		SessionMaxAge: cfg.SessionMaxAge,
		SessionIdle:   cfg.SessionIdle,
		CookieSecure:  cfg.CookieSecure,
		ProxyHops:     cfg.TrustProxyHops,
		Logger:        log,
	})
	tokens := setup.NewTokens(cfg.DataDir, log)
	users := 0
	st.Read(func(d *store.Document) { users = len(d.Users) })
	if users == 0 {
		if err := tokens.Ensure(cfg.Listen); err != nil {
			return err
		}
	} else {
		tokens.Done() // remove a stale token file
	}

	api := httpapi.New(httpapi.Deps{
		Store:      st,
		Auth:       authSvc,
		Setup:      tokens,
		Logger:     log,
		Version:    version,
		KeyWarning: cfg.KeyWarning,
		SPA:        web.Handler(),
	})
	srv := &http.Server{
		Addr:              cfg.Listen,
		Handler:           api.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
		MaxHeaderBytes:    64 << 10,
		ErrorLog:          slog.NewLogLogger(log.Handler(), slog.LevelWarn),
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	go periodic(ctx, log, st, authSvc, api)

	ln, err := net.Listen("tcp", cfg.Listen)
	if err != nil {
		return err
	}
	log.Info("listening", "addr", ln.Addr().String(), "version", version)
	errc := make(chan error, 1)
	go func() { errc <- srv.Serve(ln) }()
	select {
	case err := <-errc:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
	case <-ctx.Done():
		log.Info("shutting down")
		sctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		if err := srv.Shutdown(sctx); err != nil {
			log.Warn("graceful shutdown incomplete", "err", err)
		}
	}
	return nil
}

// periodic runs housekeeping: limiter pruning, expired session cleanup and media GC.
func periodic(ctx context.Context, log *slog.Logger, st *store.Store, a *auth.Service, api *httpapi.Server) {
	prune := time.NewTicker(5 * time.Minute)
	sessions := time.NewTicker(15 * time.Minute)
	media := time.NewTicker(time.Hour)
	defer prune.Stop()
	defer sessions.Stop()
	defer media.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-prune.C:
			a.Prune()
			api.Prune()
		case <-sessions.C:
			housekeep(ctx, log, st, a, time.Now().UTC())
		case <-media.C:
			if n, err := st.GCMedia(); err != nil {
				log.Warn("media gc failed", "err", err)
			} else if n > 0 {
				log.Info("orphaned media removed", "count", n)
			}
		}
	}
}

// housekeep removes expired sessions and deletes the ciphertexts of expired, used up or revoked
// shares (the docs promise that a share's content is destroyed once it is no longer active).
func housekeep(ctx context.Context, log *slog.Logger, st *store.Store, a *auth.Service, now time.Time) {
	if n, err := a.Cleanup(ctx); err != nil {
		log.Warn("session cleanup failed", "err", err)
	} else if n > 0 {
		log.Info("expired sessions removed", "count", n)
	}
	if n, err := st.ExpireShares(now); err != nil {
		log.Warn("share expiry failed", "err", err)
	} else if n > 0 {
		log.Info("ciphertexts of inactive shares deleted", "count", n)
	}
}

func healthcheck() error {
	cfg, err := config.Load(os.Getenv)
	if err != nil {
		return err
	}
	host, port, err := net.SplitHostPort(cfg.Listen)
	if err != nil {
		return err
	}
	switch host {
	case "", "0.0.0.0":
		host = "127.0.0.1"
	case "::", "[::]":
		host = "::1"
	}
	c := &http.Client{Timeout: 3 * time.Second}
	res, err := c.Get("http://" + net.JoinHostPort(host, port) + "/api/health")
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("unhealthy: HTTP %d", res.StatusCode)
	}
	return nil
}

func withUser(fn func(st *store.Store, user string) error) error {
	if len(os.Args) != 3 || os.Args[2] == "" {
		return fmt.Errorf("usage: fam %s <username>", os.Args[1])
	}
	cfg, err := config.Load(os.Getenv)
	if err != nil {
		return err
	}
	if !cfg.HasKey() {
		return fmt.Errorf("no FAM_SECRET_KEY and no %s – nothing to open", cfg.KeyFile())
	}
	if err := cfg.LoadMasterKey(); err != nil {
		return err
	}
	st, err := openStore(cfg)
	if err != nil {
		return err
	}
	defer st.Close()
	return fn(st, os.Args[2])
}
