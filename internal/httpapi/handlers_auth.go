package httpapi

import (
	"net/http"

	"github.com/quadrix-hd/family-account-manager/internal/auth"
	"github.com/quadrix-hd/family-account-manager/internal/store"
)

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := decodeJSON(w, r, 8192, &in); err != nil {
		return err
	}
	res, err := s.auth.Login(r.Context(), w, r, in.Username, in.Password)
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, res)
	return nil
}

func (s *Server) handleLoginTOTP(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Challenge string `json:"challenge"`
		Code      string `json:"code"`
	}
	if err := decodeJSON(w, r, 4096, &in); err != nil {
		return err
	}
	u, err := s.auth.LoginTOTP(r.Context(), w, r, in.Challenge, in.Code)
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]any{"user": u})
	return nil
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request, id *auth.Identity) error {
	if err := s.auth.Logout(w, r, id); err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, struct{}{})
	return nil
}

func (s *Server) handleMe(w http.ResponseWriter, r *http.Request, id *auth.Identity) error {
	writeJSON(w, http.StatusOK, map[string]any{"user": id.User})
	return nil
}

func (s *Server) handlePassword(w http.ResponseWriter, r *http.Request, id *auth.Identity) error {
	var in struct {
		Current string `json:"current"`
		New     string `json:"new"`
	}
	if err := decodeJSON(w, r, 8192, &in); err != nil {
		return err
	}
	if err := s.auth.ChangePassword(r.Context(), r, id, in.Current, in.New); err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, struct{}{})
	return nil
}

func (s *Server) handleTOTPSetup(w http.ResponseWriter, r *http.Request, id *auth.Identity) error {
	var in struct {
		Password string `json:"password"`
	}
	if err := decodeJSON(w, r, 8192, &in); err != nil {
		return err
	}
	var issuer string
	s.st.Read(func(d *store.Document) { issuer = d.Settings.AppName })
	secret, u, err := s.auth.TOTPSetup(r.Context(), r, id, in.Password, issuer)
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]string{"secret": secret, "otpauthUrl": u})
	return nil
}

func (s *Server) handleTOTPEnable(w http.ResponseWriter, r *http.Request, id *auth.Identity) error {
	var in struct {
		Code string `json:"code"`
	}
	if err := decodeJSON(w, r, 4096, &in); err != nil {
		return err
	}
	codes, err := s.auth.TOTPEnable(r.Context(), r, id, in.Code)
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]any{"recoveryCodes": codes})
	return nil
}

func (s *Server) handleTOTPDisable(w http.ResponseWriter, r *http.Request, id *auth.Identity) error {
	var in struct {
		Password string `json:"password"`
		Code     string `json:"code"`
	}
	if err := decodeJSON(w, r, 8192, &in); err != nil {
		return err
	}
	if err := s.auth.TOTPDisable(r.Context(), r, id, in.Password, in.Code); err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, struct{}{})
	return nil
}

func (s *Server) handleSessions(w http.ResponseWriter, r *http.Request, id *auth.Identity) error {
	writeJSON(w, http.StatusOK, map[string]any{"sessions": s.auth.Sessions(id)})
	return nil
}

func (s *Server) handleRevokeSession(w http.ResponseWriter, r *http.Request, id *auth.Identity) error {
	sid := r.PathValue("id")
	if len(sid) != 32 {
		return errNotFound
	}
	if err := s.auth.RevokeSession(r, id, sid); err != nil {
		return err
	}
	if sid == id.SessionID {
		s.auth.ClearCookie(w, r)
	}
	writeJSON(w, http.StatusOK, struct{}{})
	return nil
}

func (s *Server) handleRevokeOthers(w http.ResponseWriter, r *http.Request, id *auth.Identity) error {
	n, err := s.auth.RevokeOthers(r, id)
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]int{"revoked": n})
	return nil
}
