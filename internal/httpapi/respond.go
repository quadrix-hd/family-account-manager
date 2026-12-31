package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strconv"

	"github.com/quadrix-hd/family-account-manager/internal/auth"
	"github.com/quadrix-hd/family-account-manager/internal/store"
)

// Body size limits (docs/dev/v2-design.md, "Body limits").
const (
	maxJSONBody    = 1 << 20   // 1 MB
	maxImportBody  = 8 << 20   // 8 MB
	maxUploadBody  = 6 << 20   // multipart media upload
	maxMediaSize   = 5 << 20   // 5 MB per image
	maxRestoreBody = 256 << 20 // backup files contain all media
)

// apiError is rendered as {"error":{"code":…,"fields":{…},"retryAfter":…}}.
type apiError struct {
	status     int
	code       string
	fields     map[string]string
	retryAfter int
}

func (e *apiError) Error() string { return e.code }

func errStatus(status int, code string) *apiError { return &apiError{status: status, code: code} }

var (
	errBadRequest   = errStatus(http.StatusBadRequest, "bad_request")
	errUnauthorized = errStatus(http.StatusUnauthorized, "unauthorized")
	errForbidden    = errStatus(http.StatusForbidden, "forbidden")
	errCSRF         = errStatus(http.StatusForbidden, "csrf")
	errNotFound     = errStatus(http.StatusNotFound, "not_found")
	errConflict     = errStatus(http.StatusConflict, "conflict")
	errTooLarge     = errStatus(http.StatusRequestEntityTooLarge, "too_large")
	errSetupReq     = errStatus(http.StatusConflict, "setup_required")
	errSetupDone    = errStatus(http.StatusConflict, "setup_done")
	errSetupToken   = errStatus(http.StatusForbidden, "invalid_setup_token")
	errVaultMissing = errStatus(http.StatusConflict, "vault_not_initialized")
	errVaultExists  = errStatus(http.StatusConflict, "vault_exists")
	errShareGone    = errStatus(http.StatusGone, "share_gone")
	errUpstream     = errStatus(http.StatusBadGateway, "upstream_error")
	errInternal     = errStatus(http.StatusInternalServerError, "internal")
)

func rateLimitedErr(seconds int) *apiError {
	if seconds < 1 {
		seconds = 1
	}
	return &apiError{status: http.StatusTooManyRequests, code: "rate_limited", retryAfter: seconds}
}

// fieldErrs collects field validation codes; the first code per field wins.
type fieldErrs map[string]string

func (f fieldErrs) add(field, code string) {
	if code == "" {
		return
	}
	if _, ok := f[field]; !ok {
		f[field] = code
	}
}

func (f fieldErrs) err() error {
	if len(f) == 0 {
		return nil
	}
	return &apiError{status: http.StatusBadRequest, code: "validation", fields: f}
}

type errorBody struct {
	Error errorPayload `json:"error"`
}

type errorPayload struct {
	Code       string            `json:"code"`
	Fields     map[string]string `json:"fields,omitempty"`
	RetryAfter int               `json:"retryAfter,omitempty"`
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	h := w.Header()
	h.Set("Content-Type", "application/json; charset=utf-8")
	if h.Get("Cache-Control") == "" {
		h.Set("Cache-Control", "no-store")
	}
	w.WriteHeader(status)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(true)
	_ = enc.Encode(v)
}

func writeAPIError(w http.ResponseWriter, e *apiError) {
	if e.retryAfter > 0 {
		w.Header().Set("Retry-After", strconv.Itoa(e.retryAfter))
	}
	writeJSON(w, e.status, errorBody{Error: errorPayload{Code: e.code, Fields: e.fields, RetryAfter: e.retryAfter}})
}

// writeErr maps any error to an API error. Unknown errors are logged and returned as "internal"
// without details.
func (s *Server) writeErr(w http.ResponseWriter, r *http.Request, err error) {
	var ae *apiError
	var au *auth.Error
	var mbe *http.MaxBytesError
	switch {
	case errors.As(err, &ae):
		writeAPIError(w, ae)
	case errors.As(err, &au):
		e := &apiError{status: au.Status, code: au.Code, retryAfter: au.RetryAfterSeconds()}
		if au.Field != "" {
			e.fields = map[string]string{au.Field: au.FieldCode}
		}
		writeAPIError(w, e)
	case errors.As(err, &mbe):
		writeAPIError(w, errTooLarge)
	case errors.Is(err, store.ErrNotFound):
		writeAPIError(w, errNotFound)
	case errors.Is(err, context.Canceled), errors.Is(err, context.DeadlineExceeded):
		writeAPIError(w, errStatus(http.StatusServiceUnavailable, "unavailable"))
	default:
		s.log.Error("request failed", "method", r.Method, "path", logPath(r), "err", err)
		writeAPIError(w, errInternal)
	}
}

// decodeJSON reads a single JSON object with unknown fields rejected and a size limit.
func decodeJSON(w http.ResponseWriter, r *http.Request, limit int64, v any) error {
	mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mt != "application/json" {
		return errStatus(http.StatusUnsupportedMediaType, "bad_request")
	}
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		var mbe *http.MaxBytesError
		if errors.As(err, &mbe) {
			return errTooLarge
		}
		return errBadRequest
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		return errBadRequest
	}
	return nil
}

// Optional distinguishes an absent JSON field (Set=false) from null (Set, Null) and a value.
type Optional[T any] struct {
	Set   bool
	Null  bool
	Value T
}

// UnmarshalJSON is only called when the key is present.
func (o *Optional[T]) UnmarshalJSON(b []byte) error {
	o.Set = true
	if string(b) == "null" {
		o.Null = true
		return nil
	}
	return json.Unmarshal(b, &o.Value)
}

// ignored accepts any JSON value and discards it (read-only fields a client may echo back).
type ignored struct{}

func (ignored) UnmarshalJSON([]byte) error { return nil }

// codeForStatus is used for error responses produced outside our handlers (e.g. ServeMux 405).
func codeForStatus(status int) string {
	switch status {
	case http.StatusUnauthorized:
		return "unauthorized"
	case http.StatusForbidden:
		return "forbidden"
	case http.StatusNotFound:
		return "not_found"
	case http.StatusRequestEntityTooLarge:
		return "too_large"
	case http.StatusTooManyRequests:
		return "rate_limited"
	case http.StatusConflict:
		return "conflict"
	}
	if status >= 500 {
		return "internal"
	}
	return "bad_request"
}

func asMaxBytes(err error, target **http.MaxBytesError) bool { return errors.As(err, target) }
