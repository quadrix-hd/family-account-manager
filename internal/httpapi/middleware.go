package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"runtime/debug"
	"strings"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/auth"
)

// ContentSecurityPolicy is sent on every response (docs/dev/v2-design.md).
const ContentSecurityPolicy = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; " +
	"img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; " +
	"form-action 'self'; object-src 'none'"

// securityHeaders sets the security headers on every response.
func (s *Server) securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", ContentSecurityPolicy)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Cross-Origin-Opener-Policy", "same-origin")
		h.Set("Cross-Origin-Resource-Policy", "same-origin")
		h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()")
		h.Set("X-Robots-Tag", "noindex, nofollow")
		if s.auth.IsHTTPS(r) {
			h.Set("Strict-Transport-Security", "max-age=31536000")
		}
		next.ServeHTTP(w, r)
	})
}

// statusWriter records the status code for logging.
type statusWriter struct {
	http.ResponseWriter
	status int
}

func (w *statusWriter) WriteHeader(code int) {
	if w.status == 0 {
		w.status = code
	}
	w.ResponseWriter.WriteHeader(code)
}

func (w *statusWriter) Write(b []byte) (int, error) {
	if w.status == 0 {
		w.status = http.StatusOK
	}
	return w.ResponseWriter.Write(b)
}

func (w *statusWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }

// logPath returns the path without query string; share link tokens are redacted.
func logPath(r *http.Request) string {
	p := r.URL.Path
	if strings.HasPrefix(p, "/s/") {
		return "/s/…"
	}
	if len(p) > 200 {
		p = p[:200]
	}
	return p
}

// logRequests logs method, path (no query), status, duration and client IP.
func (s *Server) logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		sw := &statusWriter{ResponseWriter: w}
		next.ServeHTTP(sw, r)
		status := sw.status
		if status == 0 {
			status = http.StatusOK
		}
		s.log.Info("http", "method", r.Method, "path", logPath(r), "status", status,
			"durationMs", time.Since(start).Milliseconds(), "ip", s.auth.ClientIP(r))
	})
}

// recoverPanics turns panics into a 500 {error:{code:"internal"}} (if nothing was written yet).
func (s *Server) recoverPanics(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if v := recover(); v != nil {
				if v == http.ErrAbortHandler {
					panic(v)
				}
				s.log.Error("panic", "method", r.Method, "path", logPath(r), "panic", v, "stack", string(debug.Stack()))
				writeAPIError(w, errInternal)
			}
		}()
		next.ServeHTTP(w, r)
	})
}

// jsonErrorWriter converts plain text error responses written outside our handlers (ServeMux 404/405,
// http.Error) into the JSON error format, so the API never returns human readable text.
type jsonErrorWriter struct {
	http.ResponseWriter
	wroteHeader bool
	swallow     bool
}

func (w *jsonErrorWriter) WriteHeader(code int) {
	if w.wroteHeader {
		return
	}
	w.wroteHeader = true
	ct := w.Header().Get("Content-Type")
	if code >= 400 && (ct == "" || strings.HasPrefix(ct, "text/plain")) {
		w.swallow = true
		h := w.Header()
		h.Del("Content-Length")
		h.Set("Content-Type", "application/json; charset=utf-8")
		h.Set("Cache-Control", "no-store")
		w.ResponseWriter.WriteHeader(code)
		_ = json.NewEncoder(w.ResponseWriter).Encode(errorBody{Error: errorPayload{Code: codeForStatus(code)}})
		return
	}
	w.ResponseWriter.WriteHeader(code)
}

func (w *jsonErrorWriter) Write(b []byte) (int, error) {
	if !w.wroteHeader {
		w.WriteHeader(http.StatusOK)
	}
	if w.swallow {
		return len(b), nil
	}
	return w.ResponseWriter.Write(b)
}

func (w *jsonErrorWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }

func jsonErrors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		next.ServeHTTP(&jsonErrorWriter{ResponseWriter: w}, r)
	})
}

// csrf requires X-FAM-Request: 1 on every state changing request and rejects foreign origins.
func (s *Server) csrf(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet, http.MethodHead, http.MethodOptions:
			next.ServeHTTP(w, r)
			return
		}
		if !s.csrfOK(r) {
			writeAPIError(w, errCSRF)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) csrfOK(r *http.Request) bool {
	if r.Header.Get("X-FAM-Request") != "1" {
		return false
	}
	// Browsers send Sec-Fetch-Site; anything other than same-origin (or a direct navigation) is foreign.
	if sfs := r.Header.Get("Sec-Fetch-Site"); sfs != "" && sfs != "same-origin" && sfs != "none" {
		return false
	}
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	u, err := url.Parse(origin)
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") {
		return false
	}
	if strings.EqualFold(u.Host, r.Host) {
		return true
	}
	if pu := s.publicURL(); pu != "" {
		if p, err := url.Parse(pu); err == nil && p.Host != "" && strings.EqualFold(p.Host, u.Host) && strings.EqualFold(p.Scheme, u.Scheme) {
			return true
		}
	}
	return false
}

// setupGate returns 409 setup_required for every API endpoint except the setup ones while no user exists.
func (s *Server) setupGate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/health", "/api/config", "/api/setup", "/api/migrate/baserow":
			next.ServeHTTP(w, r)
			return
		}
		if s.setupRequired() {
			writeAPIError(w, errSetupReq)
			return
		}
		next.ServeHTTP(w, r)
	})
}

type ctxKey int

const identityKey ctxKey = 1

func identityFrom(ctx context.Context) *auth.Identity {
	id, _ := ctx.Value(identityKey).(*auth.Identity)
	return id
}

// handler is an API handler that returns an error instead of writing it.
type handler func(w http.ResponseWriter, r *http.Request) error

// authedHandler additionally receives the authenticated identity.
type authedHandler func(w http.ResponseWriter, r *http.Request, id *auth.Identity) error

func (s *Server) public(h handler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := h(w, r); err != nil {
			s.writeErr(w, r, err)
		}
	}
}

func (s *Server) authed(h authedHandler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id := s.auth.Authenticate(r)
		if id == nil {
			writeAPIError(w, errUnauthorized)
			return
		}
		r = r.WithContext(context.WithValue(r.Context(), identityKey, id))
		if err := h(w, r, id); err != nil {
			s.writeErr(w, r, err)
		}
	}
}

// extendDeadlines gives long running handlers (backup, migration) more time than the server's
// default WriteTimeout/ReadTimeout.
func extendDeadlines(w http.ResponseWriter, d time.Duration) {
	rc := http.NewResponseController(w)
	deadline := time.Now().Add(d)
	if err := rc.SetWriteDeadline(deadline); err != nil && !errors.Is(err, http.ErrNotSupported) {
		return
	}
	_ = rc.SetReadDeadline(deadline)
}
