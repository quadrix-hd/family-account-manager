package auth

import (
	"context"
	"net/http"
	"slices"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/crypt"
	"github.com/quadrix-hd/family-account-manager/internal/store"
)

// CookieName is the session cookie.
const CookieName = "fam_session"

// tokenLen is the encoded length of a 32-byte base64url token.
const tokenLen = 43

// UserInfo is the public user representation ({user:{…}} in the API).
type UserInfo struct {
	ID          int64  `json:"id"`
	Username    string `json:"username"`
	DisplayName string `json:"displayName"`
	TOTPEnabled bool   `json:"totpEnabled"`
}

// Identity is an authenticated request.
type Identity struct {
	SessionID string
	User      UserInfo
}

// UserID returns a pointer to the user id (for audit records).
func (id *Identity) UserID() *int64 { v := id.User.ID; return &v }

// SessionInfo is the list representation of a session.
type SessionInfo struct {
	ID         string    `json:"id"`
	CreatedAt  time.Time `json:"createdAt"`
	LastSeenAt time.Time `json:"lastSeenAt"`
	IP         string    `json:"ip"`
	UserAgent  string    `json:"userAgent"`
	Current    bool      `json:"current"`
}

func userInfo(u *store.User) UserInfo {
	return UserInfo{ID: u.ID, Username: u.Username, DisplayName: u.DisplayName, TOTPEnabled: u.TOTP.Enabled}
}

// NewSession appends a new session for userID to d (call inside store.Update) and returns the
// cookie token. Only sha256(token) is stored. The oldest sessions beyond maxSessions are dropped.
func (s *Service) NewSession(d *store.Document, userID int64, r *http.Request) string {
	now := s.now().UTC()
	token := crypt.RandomToken(32)
	d.Sessions = append(d.Sessions, store.Session{
		ID:         crypt.RandomHex(16),
		TokenHash:  crypt.SHA256Hex(token),
		UserID:     userID,
		CreatedAt:  now,
		LastSeenAt: now,
		ExpiresAt:  now.Add(s.opt.SessionMaxAge),
		IP:         s.ClientIP(r),
		UserAgent:  sanitizeUA(r.UserAgent()),
	})
	// drop expired sessions and enforce the per-user cap
	d.Sessions = slices.DeleteFunc(d.Sessions, func(x store.Session) bool { return s.expired(&x, now) })
	n := 0
	for i := len(d.Sessions) - 1; i >= 0; i-- {
		if d.Sessions[i].UserID == userID {
			n++
			if n > maxSessions {
				d.Sessions = slices.Delete(d.Sessions, i, i+1)
			}
		}
	}
	return token
}

func (s *Service) expired(x *store.Session, now time.Time) bool {
	return !now.Before(x.ExpiresAt) || now.Sub(x.LastSeenAt) >= s.opt.SessionIdle
}

// secureCookie decides the Secure flag.
func (s *Service) secureCookie(r *http.Request) bool {
	switch s.opt.CookieSecure {
	case "true":
		return true
	case "false":
		return false
	default:
		return s.IsHTTPS(r)
	}
}

// SetCookie sets the session cookie.
func (s *Service) SetCookie(w http.ResponseWriter, r *http.Request, token string) {
	http.SetCookie(w, &http.Cookie{
		Name:     CookieName,
		Value:    token,
		Path:     "/",
		MaxAge:   int(s.opt.SessionMaxAge / time.Second),
		HttpOnly: true,
		Secure:   s.secureCookie(r),
		SameSite: http.SameSiteStrictMode,
	})
}

// ClearCookie removes the session cookie.
func (s *Service) ClearCookie(w http.ResponseWriter, r *http.Request) {
	http.SetCookie(w, &http.Cookie{
		Name:     CookieName,
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   s.secureCookie(r),
		SameSite: http.SameSiteStrictMode,
	})
}

func cookieToken(r *http.Request) string {
	c, err := r.Cookie(CookieName)
	if err != nil || len(c.Value) != tokenLen {
		return ""
	}
	return c.Value
}

// Authenticate returns the identity of r, or nil if there is no valid session. It refreshes the
// session's lastSeenAt at most once per minute.
func (s *Service) Authenticate(r *http.Request) *Identity {
	token := cookieToken(r)
	if token == "" {
		return nil
	}
	hash := crypt.SHA256Hex(token)
	now := s.now().UTC()
	var (
		id       *Identity
		lastSeen time.Time
	)
	s.st.Read(func(d *store.Document) {
		for i := range d.Sessions {
			x := &d.Sessions[i]
			if !crypt.Equal(x.TokenHash, hash) {
				continue
			}
			if s.expired(x, now) {
				return
			}
			u := d.UserByID(x.UserID)
			if u == nil {
				return
			}
			id = &Identity{SessionID: x.ID, User: userInfo(u)}
			lastSeen = x.LastSeenAt
			return
		}
	})
	if id == nil {
		return nil
	}
	if now.Sub(lastSeen) >= touchInterval {
		s.touch(id.SessionID, now)
	}
	return id
}

// touch persists lastSeenAt, de-duplicating concurrent requests of the same session.
func (s *Service) touch(sessionID string, now time.Time) {
	s.touchMu.Lock()
	if t, ok := s.touched[sessionID]; ok && now.Sub(t) < touchInterval {
		s.touchMu.Unlock()
		return
	}
	s.touched[sessionID] = now
	if len(s.touched) > 10_000 {
		clear(s.touched)
	}
	s.touchMu.Unlock()
	err := s.st.Update(func(d *store.Document) error {
		for i := range d.Sessions {
			if d.Sessions[i].ID == sessionID {
				d.Sessions[i].LastSeenAt = now
			}
		}
		return nil
	})
	if err != nil {
		s.log.Warn("session touch failed", "err", err)
	}
}

// Logout revokes the current session and clears the cookie.
func (s *Service) Logout(w http.ResponseWriter, r *http.Request, id *Identity) error {
	s.ClearCookie(w, r)
	ip := s.ClientIP(r)
	return s.st.Update(func(d *store.Document) error {
		d.Sessions = slices.DeleteFunc(d.Sessions, func(x store.Session) bool { return x.ID == id.SessionID })
		recordIn(d, "logout", id.UserID(), ip, "")
		return nil
	})
}

// Sessions lists the active sessions of the identity's user, newest first.
func (s *Service) Sessions(id *Identity) []SessionInfo {
	now := s.now().UTC()
	out := []SessionInfo{}
	s.st.Read(func(d *store.Document) {
		for _, x := range d.Sessions {
			if x.UserID != id.User.ID || s.expired(&x, now) {
				continue
			}
			out = append(out, SessionInfo{ID: x.ID, CreatedAt: x.CreatedAt, LastSeenAt: x.LastSeenAt, IP: x.IP, UserAgent: x.UserAgent, Current: x.ID == id.SessionID})
		}
	})
	slices.SortFunc(out, func(a, b SessionInfo) int { return b.LastSeenAt.Compare(a.LastSeenAt) })
	return out
}

// RevokeSession deletes one session of the identity's user. Returns ErrNotFound for unknown ids.
func (s *Service) RevokeSession(r *http.Request, id *Identity, sessionID string) error {
	ip := s.ClientIP(r)
	return s.st.Update(func(d *store.Document) error {
		n := len(d.Sessions)
		d.Sessions = slices.DeleteFunc(d.Sessions, func(x store.Session) bool {
			return x.UserID == id.User.ID && crypt.Equal(x.ID, sessionID)
		})
		if len(d.Sessions) == n {
			return ErrNotFound
		}
		recordIn(d, "session.revoked", id.UserID(), ip, "")
		return nil
	})
}

// RevokeOthers deletes all sessions of the user except the current one.
func (s *Service) RevokeOthers(r *http.Request, id *Identity) (int, error) {
	ip := s.ClientIP(r)
	var n int
	err := s.st.Update(func(d *store.Document) error {
		n = revokeOthersIn(d, id.User.ID, id.SessionID)
		if n > 0 {
			recordIn(d, "session.revoked", id.UserID(), ip, "others")
		}
		return nil
	})
	return n, err
}

func revokeOthersIn(d *store.Document, userID int64, keep string) int {
	before := len(d.Sessions)
	d.Sessions = slices.DeleteFunc(d.Sessions, func(x store.Session) bool { return x.UserID == userID && x.ID != keep })
	return before - len(d.Sessions)
}

// Cleanup removes expired sessions. Returns the number removed.
func (s *Service) Cleanup(ctx context.Context) (int, error) {
	now := s.now().UTC()
	expired := 0
	s.st.Read(func(d *store.Document) {
		for i := range d.Sessions {
			if s.expired(&d.Sessions[i], now) {
				expired++
			}
		}
	})
	if expired == 0 {
		return 0, ctx.Err()
	}
	n := 0
	err := s.st.Update(func(d *store.Document) error {
		before := len(d.Sessions)
		d.Sessions = slices.DeleteFunc(d.Sessions, func(x store.Session) bool { return s.expired(&x, now) })
		n = before - len(d.Sessions)
		return nil
	})
	return n, err
}
