package auth

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/audit"
	"github.com/quadrix-hd/family-account-manager/internal/crypt"
	"github.com/quadrix-hd/family-account-manager/internal/store"
)

var recordIn = audit.Record

// LoginResult is returned by Login: either User is set (session cookie written) or TOTPRequired
// with a challenge for LoginTOTP.
type LoginResult struct {
	User         *UserInfo `json:"user,omitempty"`
	TOTPRequired bool      `json:"totpRequired,omitempty"`
	Challenge    string    `json:"challenge,omitempty"`
}

// Login performs the password step.
func (s *Service) Login(ctx context.Context, w http.ResponseWriter, r *http.Request, username, password string) (*LoginResult, error) {
	ip := s.ClientIP(r)
	username = strings.TrimSpace(username)
	if username == "" || password == "" || len(username) > MaxUsernameLength*4 || len(password) > MaxPasswordLength {
		// cheap rejection still counts as an attempt to keep the limiter semantics simple
		a, err := s.BeginAttempt(ctx, ip, "")
		if err != nil {
			return nil, err
		}
		a.End()
		return nil, ErrInvalidCredentials
	}
	userKey := UserKey(username)
	a, err := s.BeginAttempt(ctx, ip, "")
	if err != nil {
		return nil, err
	}
	defer a.End()
	// per-username lockout: checked and counted after the IP gate
	if ok, wait := s.usrL.Check(userKey); !ok {
		return nil, locked(wait)
	}
	reachedLock := a.addUser(userKey)

	var (
		userID    int64
		hash      string
		totpOn    bool
		username2 string
	)
	s.st.Read(func(d *store.Document) {
		if u := d.UserByName(username); u != nil {
			userID, hash, totpOn, username2 = u.ID, u.PasswordHash, u.TOTP.Enabled, u.Username
		}
	})
	ok, needsRehash := s.verifyPassword(ctx, password, hash)
	ok = ok && hash != ""
	if !ok {
		var uid *int64
		if userID != 0 {
			uid = &userID
		}
		s.recordAudit(audit.LoginFailed, uid, ip, "")
		if reachedLock {
			s.recordAudit(audit.LoginLocked, uid, ip, "")
			s.log.Warn("login locked for username", "ip", ip)
		}
		return nil, ErrInvalidCredentials
	}
	// Upgrade a hash with outdated parameters while the plaintext is at hand (only if it was not
	// changed concurrently). Failures are not fatal for the login.
	newHash := ""
	if needsRehash {
		if h, err := s.HashPassword(ctx, password); err == nil {
			newHash = h
		}
	}
	rehashIn := func(d *store.Document) {
		if u := d.UserByID(userID); newHash != "" && u != nil && u.PasswordHash == hash {
			u.PasswordHash = newHash
		}
	}
	if totpOn {
		if newHash != "" {
			if err := s.st.Update(func(d *store.Document) error { rehashIn(d); return nil }); err != nil {
				s.log.Warn("password rehash failed", "err", err)
			}
		}
		// The counters are NOT reset here: only a complete login (incl. TOTP) resets them, otherwise
		// someone who knows the password could brute-force the second factor.
		c := crypt.RandomToken(32)
		s.chMu.Lock()
		if len(s.challenges) >= maxChallenges {
			now := s.now()
			for k, v := range s.challenges {
				if now.After(v.expires) {
					delete(s.challenges, k)
				}
			}
			if len(s.challenges) >= maxChallenges {
				s.chMu.Unlock()
				return nil, rateLimited(time.Minute)
			}
		}
		s.challenges[crypt.SHA256Hex(c)] = challenge{userID: userID, ip: ip, expires: s.now().Add(challengeTTL)}
		s.chMu.Unlock()
		return &LoginResult{TOTPRequired: true, Challenge: c}, nil
	}
	var info UserInfo
	var token string
	err = s.st.Update(func(d *store.Document) error {
		u := d.UserByID(userID)
		if u == nil || u.Username != username2 {
			return ErrInvalidCredentials
		}
		rehashIn(d)
		token = s.NewSession(d, userID, r)
		info = userInfo(u)
		recordIn(d, audit.LoginSuccess, &userID, ip, "password")
		return nil
	})
	if err != nil {
		return nil, err
	}
	a.Succeed()
	s.SetCookie(w, r, token)
	return &LoginResult{User: &info}, nil
}

// LoginTOTP performs the second step with a 6-digit TOTP code or a recovery code. The challenge is
// single use: after a wrong code the client must start again with the password.
func (s *Service) LoginTOTP(ctx context.Context, w http.ResponseWriter, r *http.Request, challengeToken, code string) (*UserInfo, error) {
	ip := s.ClientIP(r)
	a, err := s.BeginAttempt(ctx, ip, "")
	if err != nil {
		return nil, err
	}
	defer a.End()
	if len(challengeToken) != tokenLen || len(code) > 64 {
		return nil, ErrInvalidTOTP
	}
	key := crypt.SHA256Hex(challengeToken)
	s.chMu.Lock()
	ch, found := s.challenges[key]
	delete(s.challenges, key)
	s.chMu.Unlock()
	if !found || s.now().After(ch.expires) || !crypt.Equal(ch.ip, ip) {
		return nil, ErrInvalidTOTP
	}
	var username string
	s.st.Read(func(d *store.Document) {
		if u := d.UserByID(ch.userID); u != nil {
			username = u.Username
		}
	})
	if username == "" {
		return nil, ErrInvalidTOTP
	}
	userKey := UserKey(username)
	if ok, wait := s.usrL.Check(userKey); !ok {
		return nil, locked(wait)
	}
	reachedLock := a.addUser(userKey)

	var (
		info   UserInfo
		token  string
		method string
	)
	now := s.now()
	err = s.st.Update(func(d *store.Document) error {
		u := d.UserByID(ch.userID)
		if u == nil || !u.TOTP.Enabled {
			return ErrInvalidTOTP
		}
		m, ok := verifySecondFactor(u, code, now)
		if !ok {
			return ErrInvalidTOTP
		}
		method = m
		token = s.NewSession(d, u.ID, r)
		info = userInfo(u)
		recordIn(d, audit.LoginSuccess, &u.ID, ip, method)
		return nil
	})
	if err != nil {
		if errors.Is(err, ErrInvalidTOTP) {
			uid := ch.userID
			s.recordAudit(audit.LoginFailed, &uid, ip, "totp")
			if reachedLock {
				s.recordAudit(audit.LoginLocked, &uid, ip, "")
			}
		}
		return nil, err
	}
	a.Succeed()
	s.SetCookie(w, r, token)
	return &info, nil
}

// verifySecondFactor checks a TOTP code (updating LastStep) or consumes a recovery code. u must be a
// pointer into a document inside store.Update.
func verifySecondFactor(u *store.User, code string, now time.Time) (string, bool) {
	c := strings.ReplaceAll(strings.TrimSpace(code), " ", "")
	if isDigits(c) && len(c) == 6 {
		ok, step := crypt.ValidateTOTP(u.TOTP.Secret, c, now, u.TOTP.LastStep)
		if !ok {
			return "", false
		}
		u.TOTP.LastStep = step
		return "totp", true
	}
	norm := crypt.NormalizeRecoveryCode(code)
	if len(norm) != 10 {
		return "", false
	}
	h := crypt.SHA256Hex(norm)
	idx := -1
	for i, rc := range u.TOTP.RecoveryCodes {
		if crypt.Equal(rc, h) && idx < 0 {
			idx = i
		}
	}
	if idx < 0 {
		return "", false
	}
	u.TOTP.RecoveryCodes = append(u.TOTP.RecoveryCodes[:idx:idx], u.TOTP.RecoveryCodes[idx+1:]...)
	return "recovery", true
}

func isDigits(s string) bool {
	for _, c := range s {
		if c < '0' || c > '9' {
			return false
		}
	}
	return s != ""
}

// ValidateNewPassword checks the password policy. field is the API field name for errors.
func ValidateNewPassword(pw, field string) *Error {
	if len([]rune(pw)) < MinPasswordLength {
		return &Error{Status: http.StatusBadRequest, Code: "validation", Field: field, FieldCode: "too_short"}
	}
	if len(pw) > MaxPasswordLength {
		return &Error{Status: http.StatusBadRequest, Code: "validation", Field: field, FieldCode: "too_long"}
	}
	return nil
}

// checkPassword verifies the current password of the identity's user. It is rate limited per IP and
// per username like the login, so a stolen session cannot be used to guess the password (or, in
// TOTPDisable, the second factor) from many addresses.
func (s *Service) checkPassword(ctx context.Context, r *http.Request, id *Identity, pw string, wrong *Error) error {
	ip := s.ClientIP(r)
	a, err := s.BeginAttempt(ctx, ip, UserKey(id.User.Username))
	if err != nil {
		return err
	}
	defer a.End()
	var hash string
	s.st.Read(func(d *store.Document) {
		if u := d.UserByID(id.User.ID); u != nil {
			hash = u.PasswordHash
		}
	})
	if pw == "" || !s.VerifyPassword(ctx, pw, hash) || hash == "" {
		return wrong
	}
	a.Succeed()
	return nil
}

// ChangePassword verifies current, sets next and revokes all other sessions of the user.
func (s *Service) ChangePassword(ctx context.Context, r *http.Request, id *Identity, current, next string) error {
	if e := ValidateNewPassword(next, "new"); e != nil {
		return e
	}
	if err := s.checkPassword(ctx, r, id, current, ErrWrongCurrent); err != nil {
		return err
	}
	if current == next {
		return &Error{Status: http.StatusBadRequest, Code: "validation", Field: "new", FieldCode: "invalid"}
	}
	hash, err := s.HashPassword(ctx, next)
	if err != nil {
		return err
	}
	ip := s.ClientIP(r)
	return s.st.Update(func(d *store.Document) error {
		u := d.UserByID(id.User.ID)
		if u == nil {
			return ErrUnauthorized
		}
		u.PasswordHash = hash
		u.PasswordChangedAt = s.now().UTC()
		revokeOthersIn(d, u.ID, id.SessionID)
		recordIn(d, audit.PasswordChanged, &u.ID, ip, "")
		return nil
	})
}

// TOTPSetup verifies the password and stores a new pending secret. Returns the secret and the
// otpauth URL for a QR code. Fails with ErrConflict if TOTP is already enabled.
func (s *Service) TOTPSetup(ctx context.Context, r *http.Request, id *Identity, password, issuer string) (string, string, error) {
	if err := s.checkPassword(ctx, r, id, password, ErrWrongPassword); err != nil {
		return "", "", err
	}
	secret := crypt.NewTOTPSecret()
	var username string
	err := s.st.Update(func(d *store.Document) error {
		u := d.UserByID(id.User.ID)
		if u == nil {
			return ErrUnauthorized
		}
		if u.TOTP.Enabled {
			return ErrConflict
		}
		u.TOTP = store.TOTP{Secret: secret}
		username = u.Username
		return nil
	})
	if err != nil {
		return "", "", err
	}
	if strings.TrimSpace(issuer) == "" {
		issuer = "Family Accounts"
	}
	return secret, crypt.TOTPURL(issuer, username, secret), nil
}

// TOTPEnable activates the pending secret after checking a code and returns 10 recovery codes.
func (s *Service) TOTPEnable(ctx context.Context, r *http.Request, id *Identity, code string) ([]string, error) {
	ip := s.ClientIP(r)
	a, err := s.BeginAttempt(ctx, ip, "")
	if err != nil {
		return nil, err
	}
	defer a.End()
	codes, hashes := crypt.NewRecoveryCodes(10)
	err = s.st.Update(func(d *store.Document) error {
		u := d.UserByID(id.User.ID)
		if u == nil {
			return ErrUnauthorized
		}
		if u.TOTP.Enabled {
			return ErrConflict
		}
		if u.TOTP.Secret == "" {
			return &Error{Status: http.StatusBadRequest, Code: "bad_request"}
		}
		ok, step := crypt.ValidateTOTP(u.TOTP.Secret, code, s.now(), 0)
		if !ok {
			return ErrInvalidTOTP
		}
		u.TOTP.Enabled = true
		u.TOTP.LastStep = step
		u.TOTP.RecoveryCodes = hashes
		recordIn(d, audit.TOTPEnabled, &u.ID, ip, "")
		return nil
	})
	if err != nil {
		return nil, err
	}
	a.Succeed()
	return codes, nil
}

// TOTPDisable requires the password and a current TOTP code (or a recovery code).
func (s *Service) TOTPDisable(ctx context.Context, r *http.Request, id *Identity, password, code string) error {
	if err := s.checkPassword(ctx, r, id, password, ErrWrongPassword); err != nil {
		return err
	}
	ip := s.ClientIP(r)
	a, err := s.BeginAttempt(ctx, ip, UserKey(id.User.Username))
	if err != nil {
		return err
	}
	defer a.End()
	now := s.now()
	err = s.st.Update(func(d *store.Document) error {
		u := d.UserByID(id.User.ID)
		if u == nil {
			return ErrUnauthorized
		}
		if !u.TOTP.Enabled {
			return ErrConflict
		}
		if _, ok := verifySecondFactor(u, code, now); !ok {
			return ErrInvalidTOTP
		}
		u.TOTP = store.TOTP{}
		recordIn(d, audit.TOTPDisabled, &u.ID, ip, "")
		return nil
	})
	if err != nil {
		return err
	}
	a.Succeed()
	return nil
}

// --- CLI helpers (run against the store while the server may be stopped) ---

// ResetPassword sets a new random password for username, disables nothing else and revokes all of
// the user's sessions. Returns the new password.
func ResetPassword(st *store.Store, username string) (string, error) {
	pw := crypt.RandomToken(15) // 20 chars, 120 bit
	hash, err := crypt.HashPassword(pw)
	if err != nil {
		return "", err
	}
	err = st.Update(func(d *store.Document) error {
		u := d.UserByName(username)
		if u == nil {
			return fmt.Errorf("user %q not found", username)
		}
		u.PasswordHash = hash
		u.PasswordChangedAt = time.Now().UTC()
		revokeOthersIn(d, u.ID, "")
		recordIn(d, audit.PasswordChanged, &u.ID, "cli", "reset-password")
		return nil
	})
	if err != nil {
		return "", err
	}
	return pw, nil
}

// DisableTOTP turns off TOTP for username (CLI recovery).
func DisableTOTP(st *store.Store, username string) error {
	return st.Update(func(d *store.Document) error {
		u := d.UserByName(username)
		if u == nil {
			return fmt.Errorf("user %q not found", username)
		}
		u.TOTP = store.TOTP{}
		recordIn(d, audit.TOTPDisabled, &u.ID, "cli", "disable-totp")
		return nil
	})
}

// Reauthenticate confirms a sensitive operation (backup export/restore) with the current password of
// the identity's user and, when withSecondFactor is set and the user has TOTP enabled, a current TOTP
// or recovery code. A stolen session cookie alone is thereby not enough to export the password hashes
// and TOTP secrets or to replace the users. Errors are validation errors on the fields "password" and
// "code" (never 401, which would sign the client out).
func (s *Service) Reauthenticate(ctx context.Context, r *http.Request, id *Identity, password, code string, withSecondFactor bool) error {
	if err := s.checkPassword(ctx, r, id, password, ErrWrongPassword); err != nil {
		return err
	}
	if !withSecondFactor {
		return nil
	}
	totpOn := false
	s.st.Read(func(d *store.Document) {
		if u := d.UserByID(id.User.ID); u != nil {
			totpOn = u.TOTP.Enabled
		}
	})
	if !totpOn {
		return nil
	}
	if strings.TrimSpace(code) == "" {
		return &Error{Status: http.StatusBadRequest, Code: "validation", Field: "code", FieldCode: "required"}
	}
	a, err := s.BeginAttempt(ctx, s.ClientIP(r), UserKey(id.User.Username))
	if err != nil {
		return err
	}
	defer a.End()
	now := s.now()
	err = s.st.Update(func(d *store.Document) error {
		u := d.UserByID(id.User.ID)
		if u == nil {
			return ErrUnauthorized
		}
		if !u.TOTP.Enabled {
			return nil
		}
		if _, ok := verifySecondFactor(u, code, now); !ok {
			return &Error{Status: http.StatusBadRequest, Code: "validation", Field: "code", FieldCode: "invalid"}
		}
		return nil
	})
	if err != nil {
		return err
	}
	a.Succeed()
	return nil
}
