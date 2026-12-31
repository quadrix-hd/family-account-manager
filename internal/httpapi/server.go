// Package httpapi implements the HTTP API (docs/dev/v2-design.md, "API") and wires the middleware:
// panic recovery, request logging, security headers, JSON errors, CSRF, setup gate and auth.
package httpapi

import (
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/auth"
	"github.com/quadrix-hd/family-account-manager/internal/setup"
	"github.com/quadrix-hd/family-account-manager/internal/store"
)

// Deps are the server's dependencies.
type Deps struct {
	Store      *store.Store
	Auth       *auth.Service
	Setup      *setup.Tokens
	Logger     *slog.Logger
	Version    string
	KeyWarning bool         // FAM_SECRET_KEY was not provided
	SPA        http.Handler // serves everything outside /api (optional)
	// MigrateClient is used for the Baserow migration (optional; tests inject one).
	MigrateClient *http.Client
}

// Server is the HTTP API.
type Server struct {
	st         *store.Store
	auth       *auth.Service
	setup      *setup.Tokens
	log        *slog.Logger
	version    string
	keyWarning bool
	spa        http.Handler
	migClient  *http.Client

	shareOpen   *auth.Limiter // 30 / 15 min / IP
	shareStatus *auth.Limiter // 60 / 15 min / IP

	// replaceMu serializes operations that swap the whole document (restore, migration) with setup.
	replaceMu sync.Mutex
	now       func() time.Time

	mux *http.ServeMux
}

// New creates the server.
func New(d Deps) *Server {
	if d.Logger == nil {
		d.Logger = slog.Default()
	}
	if d.Version == "" {
		d.Version = "dev"
	}
	s := &Server{
		st:          d.Store,
		auth:        d.Auth,
		setup:       d.Setup,
		log:         d.Logger,
		version:     d.Version,
		keyWarning:  d.KeyWarning,
		spa:         d.SPA,
		migClient:   d.MigrateClient,
		shareOpen:   auth.NewLimiter(30, 15*time.Minute),
		shareStatus: auth.NewLimiter(60, 15*time.Minute),
		now:         time.Now,
		mux:         http.NewServeMux(),
	}
	if s.spa == nil {
		s.spa = http.NotFoundHandler()
	}
	s.routes()
	return s
}

// Prune drops expired rate limiter entries (called periodically).
func (s *Server) Prune() {
	s.shareOpen.Prune()
	s.shareStatus.Prune()
}

func (s *Server) routes() {
	m := s.mux
	// public
	m.HandleFunc("GET /api/health", s.public(s.handleHealth))
	m.HandleFunc("GET /api/config", s.public(s.handleConfig))
	m.HandleFunc("POST /api/setup", s.public(s.handleSetup))
	m.HandleFunc("GET /api/public/share/{id}", s.public(s.handlePublicShare))
	m.HandleFunc("POST /api/public/share/{id}/open", s.public(s.handlePublicShareOpen))

	// auth & account
	m.HandleFunc("POST /api/auth/login", s.public(s.handleLogin))
	m.HandleFunc("POST /api/auth/login/totp", s.public(s.handleLoginTOTP))
	m.HandleFunc("POST /api/auth/logout", s.authed(s.handleLogout))
	m.HandleFunc("GET /api/auth/me", s.authed(s.handleMe))
	m.HandleFunc("POST /api/auth/password", s.authed(s.handlePassword))
	m.HandleFunc("POST /api/auth/totp/setup", s.authed(s.handleTOTPSetup))
	m.HandleFunc("POST /api/auth/totp/enable", s.authed(s.handleTOTPEnable))
	m.HandleFunc("POST /api/auth/totp/disable", s.authed(s.handleTOTPDisable))
	m.HandleFunc("GET /api/sessions", s.authed(s.handleSessions))
	m.HandleFunc("DELETE /api/sessions/{id}", s.authed(s.handleRevokeSession))
	m.HandleFunc("POST /api/sessions/revoke-others", s.authed(s.handleRevokeOthers))

	// data
	m.HandleFunc("GET /api/snapshot", s.authed(s.handleSnapshot))
	m.HandleFunc("GET /api/accounts/{id}", s.authed(s.handleGetAccount))
	m.HandleFunc("POST /api/accounts", s.authed(s.handleCreateAccount))
	m.HandleFunc("PUT /api/accounts/{id}", s.authed(s.handleUpdateAccount))
	m.HandleFunc("POST /api/accounts/{id}/duplicate", s.authed(s.handleDuplicateAccount))
	m.HandleFunc("POST /api/accounts/delete", s.authed(s.handleDeleteAccounts))
	m.HandleFunc("POST /api/accounts/bulk", s.authed(s.handleBulkAccounts))
	m.HandleFunc("PUT /api/accounts/{id}/secret", s.authed(s.handleSaveSecret))
	m.HandleFunc("POST /api/persons", s.authed(s.handleCreatePerson))
	m.HandleFunc("PUT /api/persons/{id}", s.authed(s.handleUpdatePerson))
	m.HandleFunc("DELETE /api/persons/{id}", s.authed(s.handleDeletePerson))
	m.HandleFunc("POST /api/categories", s.authed(s.handleCreateCategory))
	m.HandleFunc("PUT /api/categories/{id}", s.authed(s.handleUpdateCategory))
	m.HandleFunc("DELETE /api/categories/{id}", s.authed(s.handleDeleteCategory))
	m.HandleFunc("POST /api/providers", s.authed(s.handleCreateProvider))
	m.HandleFunc("PUT /api/providers/{id}", s.authed(s.handleUpdateProvider))
	m.HandleFunc("DELETE /api/providers/{id}", s.authed(s.handleDeleteProvider))
	m.HandleFunc("POST /api/media", s.authed(s.handleUploadMedia))
	m.HandleFunc("GET /api/media/{id}", s.authed(s.handleGetMedia))
	m.HandleFunc("POST /api/import", s.authed(s.handleImport))
	m.HandleFunc("POST /api/import/secrets", s.authed(s.handleImportSecrets))
	m.HandleFunc("GET /api/export/{file}", s.authed(s.handleExport))

	// vault
	m.HandleFunc("GET /api/vault", s.authed(s.handleGetVault))
	m.HandleFunc("POST /api/vault", s.authed(s.handleInitVault))
	m.HandleFunc("PUT /api/vault", s.authed(s.handleUpdateVault))

	// shares
	m.HandleFunc("GET /api/shares", s.authed(s.handleListShares))
	m.HandleFunc("POST /api/shares", s.authed(s.handleCreateShare))
	m.HandleFunc("POST /api/shares/revoke", s.authed(s.handleRevokeShares))
	m.HandleFunc("POST /api/shares/purge", s.authed(s.handlePurgeShares))

	// settings, audit, backup, migration
	m.HandleFunc("GET /api/settings", s.authed(s.handleGetSettings))
	m.HandleFunc("PUT /api/settings", s.authed(s.handlePutSettings))
	m.HandleFunc("GET /api/audit", s.authed(s.handleAudit))
	m.HandleFunc("POST /api/backup/export", s.authed(s.handleBackupExport))
	m.HandleFunc("POST /api/backup/restore", s.authed(s.handleBackupRestore))
	m.HandleFunc("POST /api/migrate/baserow", s.public(s.handleMigrate)) // auth checked inside (setup token or session)

	m.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) { writeAPIError(w, errNotFound) })
}

// Handler returns the complete HTTP handler (API + SPA).
func (s *Server) Handler() http.Handler {
	api := jsonErrors(s.csrf(s.setupGate(s.mux)))
	root := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/") {
			// default for every API response, incl. redirects and errors produced by ServeMux;
			// handlers that may be cached (media) override it
			w.Header().Set("Cache-Control", "no-store")
			api.ServeHTTP(w, r)
			return
		}
		s.spa.ServeHTTP(w, r)
	})
	return s.logRequests(s.securityHeaders(s.recoverPanics(root)))
}

// setupRequired is true while no user exists.
func (s *Server) setupRequired() bool {
	n := 0
	s.st.Read(func(d *store.Document) { n = len(d.Users) })
	return n == 0
}

func (s *Server) publicURL() string {
	var u string
	s.st.Read(func(d *store.Document) { u = d.Settings.PublicURL })
	return u
}
