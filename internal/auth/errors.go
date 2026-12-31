// Package auth implements sessions, the login flow (password + optional TOTP), password and TOTP
// management and brute-force protection. See docs/dev/v2-design.md ("Authentication & security").
package auth

import (
	"net/http"
	"time"
)

// Error is a language-neutral API error produced by this package. The HTTP layer renders it as
// {"error":{"code":Code,"retryAfter":…,"fields":{Field:FieldCode}}}.
type Error struct {
	Status     int
	Code       string
	RetryAfter time.Duration
	Field      string
	FieldCode  string
}

func (e *Error) Error() string { return "auth: " + e.Code }

var (
	ErrInvalidCredentials = &Error{Status: http.StatusUnauthorized, Code: "invalid_credentials"}
	ErrInvalidTOTP        = &Error{Status: http.StatusUnauthorized, Code: "invalid_totp"}
	ErrUnauthorized       = &Error{Status: http.StatusUnauthorized, Code: "unauthorized"}
	ErrNotFound           = &Error{Status: http.StatusNotFound, Code: "not_found"}
	ErrConflict           = &Error{Status: http.StatusConflict, Code: "conflict"}
	ErrPasswordTooShort   = &Error{Status: http.StatusBadRequest, Code: "validation", Field: "new", FieldCode: "too_short"}
	ErrPasswordTooLong    = &Error{Status: http.StatusBadRequest, Code: "validation", Field: "new", FieldCode: "too_long"}
	ErrWrongPassword      = &Error{Status: http.StatusBadRequest, Code: "validation", Field: "password", FieldCode: "invalid"}
	ErrWrongCurrent       = &Error{Status: http.StatusBadRequest, Code: "validation", Field: "current", FieldCode: "invalid"}
)

func rateLimited(wait time.Duration) *Error {
	return &Error{Status: http.StatusTooManyRequests, Code: "rate_limited", RetryAfter: roundUp(wait)}
}

func locked(wait time.Duration) *Error {
	return &Error{Status: http.StatusTooManyRequests, Code: "locked", RetryAfter: roundUp(wait)}
}

func roundUp(d time.Duration) time.Duration {
	if d < time.Second {
		return time.Second
	}
	return (d + time.Second - 1).Truncate(time.Second)
}

// RetryAfterSeconds returns RetryAfter in whole seconds (0 if unset).
func (e *Error) RetryAfterSeconds() int { return int(e.RetryAfter / time.Second) }
