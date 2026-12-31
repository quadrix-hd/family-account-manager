package httpapi

import (
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"github.com/quadrix-hd/family-account-manager/internal/audit"
	"github.com/quadrix-hd/family-account-manager/internal/auth"
	"github.com/quadrix-hd/family-account-manager/internal/crypt"
	"github.com/quadrix-hd/family-account-manager/internal/setup"
	"github.com/quadrix-hd/family-account-manager/internal/store"
)

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) error {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	return nil
}

type configOut struct {
	SetupRequired bool   `json:"setupRequired"`
	AppName       string `json:"appName"`
	DefaultLocale string `json:"defaultLocale"`
	Version       string `json:"version"`
	PublicURL     string `json:"publicUrl"`
	KeyWarning    *bool  `json:"keyWarning,omitempty"`
}

func (s *Server) handleConfig(w http.ResponseWriter, r *http.Request) error {
	var out configOut
	s.st.Read(func(d *store.Document) {
		out = configOut{
			SetupRequired: len(d.Users) == 0,
			AppName:       d.Settings.AppName,
			DefaultLocale: d.Settings.DefaultLocale,
			Version:       s.version,
			PublicURL:     d.Settings.PublicURL,
		}
	})
	if out.AppName == "" {
		out.AppName = store.DefaultAppName
	}
	if !out.SetupRequired && s.auth.Authenticate(r) != nil {
		kw := s.keyWarning
		out.KeyWarning = &kw
	}
	writeJSON(w, http.StatusOK, out)
	return nil
}

type setupIn struct {
	Token          string `json:"token"`
	Username       string `json:"username"`
	Password       string `json:"password"`
	AppName        string `json:"appName"`
	PublicURL      string `json:"publicUrl"`
	DefaultLocale  string `json:"defaultLocale"`
	SeedCategories bool   `json:"seedCategories"`
	Locale         string `json:"locale"`
}

// checkSetupToken verifies a setup token with the login rate limits.
func (s *Server) checkSetupToken(r *http.Request, token string) (*auth.Attempt, error) {
	a, err := s.auth.BeginAttempt(r.Context(), s.auth.ClientIP(r), "")
	if err != nil {
		return nil, err
	}
	if !s.setup.Check(token) {
		a.End()
		return nil, errSetupToken
	}
	return a, nil
}

func (s *Server) handleSetup(w http.ResponseWriter, r *http.Request) error {
	var in setupIn
	if err := decodeJSON(w, r, maxJSONBody, &in); err != nil {
		return err
	}
	if !s.setupRequired() {
		return errSetupDone
	}
	a, err := s.checkSetupToken(r, in.Token)
	if err != nil {
		return err
	}
	defer a.End()

	f := fieldErrs{}
	username := strings.TrimSpace(in.Username)
	if username == "" {
		f.add("username", "required")
	} else if !usernameRe.MatchString(username) {
		f.add("username", "invalid")
	}
	if e := auth.ValidateNewPassword(in.Password, "password"); e != nil {
		f.add(e.Field, e.FieldCode)
	}
	if strings.TrimSpace(in.AppName) == "" {
		in.AppName = store.DefaultAppName
	}
	settings, err := validateSettings(store.Settings{AppName: in.AppName, PublicURL: in.PublicURL, DefaultLocale: in.DefaultLocale, AutoLockMinutes: store.DefaultAutoLockMinutes})
	var ae *apiError
	if errors.As(err, &ae) {
		for k, v := range ae.fields {
			f.add(k, v)
		}
	}
	locale := in.Locale
	if locale == "" {
		locale = "en"
	}
	if !slices.Contains([]string{"de", "en"}, locale) {
		f.add("locale", "invalid_enum")
	}
	if err := f.err(); err != nil {
		return err
	}
	hash, err := s.auth.HashPassword(r.Context(), in.Password)
	if err != nil {
		return err
	}

	s.replaceMu.Lock()
	defer s.replaceMu.Unlock()
	var (
		token string
		user  auth.UserInfo
	)
	ip := s.auth.ClientIP(r)
	err = s.st.Update(func(d *store.Document) error {
		id, err := setup.Apply(d, setup.Input{
			Username: username, PasswordHash: hash, AppName: settings.AppName, PublicURL: settings.PublicURL,
			DefaultLocale: settings.DefaultLocale, SeedCategories: in.SeedCategories, Locale: locale,
		}, ip, s.now())
		if err != nil {
			return err
		}
		token = s.auth.NewSession(d, id, r)
		user = auth.UserInfo{ID: id, Username: username}
		return nil
	})
	if errors.Is(err, setup.ErrDone) {
		return errSetupDone
	}
	if err != nil {
		return err
	}
	a.Succeed()
	s.setup.Done()
	s.auth.SetCookie(w, r, token)
	s.log.Info("setup completed")
	writeJSON(w, http.StatusOK, map[string]any{"user": user})
	return nil
}

// --- public share endpoints ---

// shareID parses a share id from the path; invalid ids are reported as not found.
func parseID(s string) (int64, bool) {
	if s == "" || len(s) > 16 {
		return 0, false
	}
	for _, c := range s {
		if c < '0' || c > '9' {
			return 0, false
		}
	}
	id, err := strconv.ParseInt(s, 10, 64)
	if err != nil || id <= 0 || id > maxSafeInt {
		return 0, false
	}
	return id, true
}

// dummyShareHash keeps the timing of unknown share ids similar to known ones.
var dummyShareHash = crypt.SHA256Hex("dummy")

// findShare returns a copy of the share if id and token match (constant-time compare).
func findShare(d *store.Document, id int64, token string) *store.Share {
	h := crypt.SHA256Hex(token)
	sh := d.ShareByID(id)
	if sh == nil {
		crypt.Equal(h, dummyShareHash)
		return nil
	}
	if !crypt.Equal(h, sh.TokenHash) {
		return nil
	}
	return sh
}

func remaining(sh *store.Share) *int {
	if sh.MaxViews == nil {
		return nil
	}
	n := max(0, *sh.MaxViews-sh.Views)
	return &n
}

func (s *Server) handlePublicShare(w http.ResponseWriter, r *http.Request) error {
	ip := s.auth.ClientIP(r)
	if ok, wait := s.shareStatus.Take(auth.LimitKey(ip)); !ok {
		return rateLimitedErr(int(wait.Seconds()) + 1)
	}
	id, ok := parseID(r.PathValue("id"))
	token := r.URL.Query().Get("t")
	if !ok || len(token) != 43 {
		return errNotFound
	}
	var out map[string]any
	now := s.now()
	s.st.Read(func(d *store.Document) {
		sh := findShare(d, id, token)
		if sh == nil {
			return
		}
		status := "gone"
		if sh.Active(now) {
			status = "active"
		}
		out = map[string]any{
			"status":         status,
			"label":          sh.Label,
			"hasPassphrase":  sh.PassSalt != "",
			"expiresAt":      sh.ExpiresAt,
			"remainingViews": remaining(sh),
		}
	})
	if out == nil {
		return errNotFound
	}
	writeJSON(w, http.StatusOK, out)
	return nil
}

func (s *Server) handlePublicShareOpen(w http.ResponseWriter, r *http.Request) error {
	ip := s.auth.ClientIP(r)
	if ok, wait := s.shareOpen.Take(auth.LimitKey(ip)); !ok {
		return rateLimitedErr(int(wait.Seconds()) + 1)
	}
	var in struct {
		Token string `json:"token"`
	}
	if err := decodeJSON(w, r, 4096, &in); err != nil {
		return err
	}
	id, ok := parseID(r.PathValue("id"))
	if !ok || len(in.Token) != 43 {
		return errNotFound
	}
	var out map[string]any
	now := s.now().UTC()
	err := s.st.Update(func(d *store.Document) error {
		sh := findShare(d, id, in.Token)
		if sh == nil {
			return errNotFound
		}
		if !sh.Active(now) {
			if sh.Ciphertext != "" {
				// expired: destroy the ciphertext now
				sh.Ciphertext = ""
				return nil
			}
			return errShareGone
		}
		ct, salt := sh.Ciphertext, sh.PassSalt
		sh.Views++
		sh.LastViewedAt = &now
		if sh.MaxViews != nil && sh.Views >= *sh.MaxViews {
			sh.Ciphertext = "" // last allowed view
		}
		audit.Record(d, audit.ShareOpened, nil, ip, "share "+strconv.FormatInt(sh.ID, 10))
		out = map[string]any{"ciphertext": ct, "passSalt": salt, "remainingViews": remaining(sh)}
		return nil
	})
	if err != nil {
		return err
	}
	if out == nil {
		return errShareGone
	}
	writeJSON(w, http.StatusOK, out)
	return nil
}
