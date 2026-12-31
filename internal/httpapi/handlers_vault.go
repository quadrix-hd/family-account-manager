package httpapi

import (
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/audit"
	"github.com/quadrix-hd/family-account-manager/internal/auth"
	"github.com/quadrix-hd/family-account-manager/internal/crypt"
	"github.com/quadrix-hd/family-account-manager/internal/store"
)

// --- vault ---

func (s *Server) handleGetVault(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	var meta *store.VaultMeta
	s.st.Read(func(d *store.Document) {
		if d.Vault != nil {
			m := *d.Vault
			meta = &m
		}
	})
	writeJSON(w, http.StatusOK, map[string]any{"initialized": meta != nil, "meta": meta})
	return nil
}

func (s *Server) decodeVault(w http.ResponseWriter, r *http.Request) (*store.VaultMeta, error) {
	var in struct {
		Meta *store.VaultMeta `json:"meta"`
	}
	if err := decodeJSON(w, r, maxJSONBody, &in); err != nil {
		return nil, err
	}
	if err := validateVaultMeta(in.Meta); err != nil {
		return nil, err
	}
	return in.Meta, nil
}

func (s *Server) handleInitVault(w http.ResponseWriter, r *http.Request, id *auth.Identity) error {
	meta, err := s.decodeVault(w, r)
	if err != nil {
		return err
	}
	ip := s.auth.ClientIP(r)
	err = s.st.Update(func(d *store.Document) error {
		if d.Vault != nil {
			return errVaultExists
		}
		d.Vault = meta
		audit.Record(d, audit.VaultInitialized, id.UserID(), ip, "")
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, struct{}{})
	return nil
}

// handleUpdateVault replaces the wrapped vault key (master password change / new recovery key).
// Body: {meta, password, previousUpdatedAt}. Replacing the wraps with garbage would make every secret
// undecryptable, so a session alone is not enough: the current login password is required, and
// previousUpdatedAt must equal the stored meta.updatedAt (compare-and-swap against stale clients).
func (s *Server) handleUpdateVault(w http.ResponseWriter, r *http.Request, id *auth.Identity) error {
	var in struct {
		Meta              *store.VaultMeta `json:"meta"`
		Password          string           `json:"password"`
		PreviousUpdatedAt *string          `json:"previousUpdatedAt"`
	}
	if err := decodeJSON(w, r, maxJSONBody, &in); err != nil {
		return err
	}
	if err := validateVaultMeta(in.Meta); err != nil {
		return err
	}
	f := fieldErrs{}
	if in.Password == "" {
		f.add("password", "required")
	}
	if in.PreviousUpdatedAt == nil {
		f.add("previousUpdatedAt", "required")
	}
	if err := f.err(); err != nil {
		return err
	}
	meta := in.Meta
	var exists bool
	s.st.Read(func(d *store.Document) { exists = d.Vault != nil })
	if !exists {
		return errVaultMissing
	}
	if err := s.auth.Reauthenticate(r.Context(), r, id, in.Password, "", false); err != nil {
		return err
	}
	ip := s.auth.ClientIP(r)
	err := s.st.Update(func(d *store.Document) error {
		if d.Vault == nil {
			return errVaultMissing
		}
		// The vault key itself must not be replaced (that would orphan all secrets): createdAt is fixed.
		if d.Vault.CreatedAt != meta.CreatedAt || d.Vault.UpdatedAt != *in.PreviousUpdatedAt {
			return errConflict
		}
		d.Vault = meta
		audit.Record(d, audit.VaultChanged, id.UserID(), ip, "")
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, struct{}{})
	return nil
}

// --- shares ---

type shareOut struct {
	ID            int64      `json:"id"`
	Label         string     `json:"label"`
	AccountID     *int64     `json:"accountId"`
	HasPassphrase bool       `json:"hasPassphrase"`
	ExpiresAt     *time.Time `json:"expiresAt"`
	MaxViews      *int       `json:"maxViews"`
	Views         int        `json:"views"`
	Revoked       bool       `json:"revoked"`
	LastViewedAt  *time.Time `json:"lastViewedAt"`
	CreatedAt     time.Time  `json:"createdAt"`
	Active        bool       `json:"active"`
}

func (s *Server) handleListShares(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	out := []shareOut{}
	now := s.now()
	s.st.Read(func(d *store.Document) {
		for _, sh := range d.Shares {
			out = append(out, shareOut{
				ID: sh.ID, Label: sh.Label, AccountID: sh.AccountID, HasPassphrase: sh.PassSalt != "",
				ExpiresAt: sh.ExpiresAt, MaxViews: sh.MaxViews, Views: sh.Views, Revoked: sh.Revoked,
				LastViewedAt: sh.LastViewedAt, CreatedAt: sh.CreatedAt, Active: sh.Active(now),
			})
		}
	})
	slices.SortFunc(out, func(a, b shareOut) int { return b.CreatedAt.Compare(a.CreatedAt) })
	writeJSON(w, http.StatusOK, map[string]any{"shares": out})
	return nil
}

const maxShareLifetime = 30 * 24 * time.Hour

func (s *Server) handleCreateShare(w http.ResponseWriter, r *http.Request, id *auth.Identity) error {
	var in struct {
		Label      string `json:"label"`
		AccountID  *int64 `json:"accountId"`
		Ciphertext string `json:"ciphertext"`
		PassSalt   string `json:"passSalt"`
		ExpiresAt  string `json:"expiresAt"`
		MaxViews   *int   `json:"maxViews"`
	}
	if err := decodeJSON(w, r, maxJSONBody, &in); err != nil {
		return err
	}
	f := fieldErrs{}
	label, c := text(in.Label, 200, false)
	f.add("label", c)
	if !validEnvelope(in.Ciphertext) {
		f.add("ciphertext", "invalid")
	}
	if !passSaltRe.MatchString(in.PassSalt) {
		f.add("passSalt", "invalid")
	}
	now := s.now().UTC()
	var expires time.Time
	if strings.TrimSpace(in.ExpiresAt) == "" {
		f.add("expiresAt", "required")
	} else if t, err := time.Parse(time.RFC3339Nano, in.ExpiresAt); err != nil {
		f.add("expiresAt", "invalid")
	} else if t = t.UTC(); !t.After(now) || t.After(now.Add(maxShareLifetime+time.Minute)) {
		f.add("expiresAt", "invalid")
	} else {
		expires = t
	}
	if in.MaxViews != nil && (*in.MaxViews < 1 || *in.MaxViews > 100) {
		f.add("maxViews", "invalid")
	}
	if err := f.err(); err != nil {
		return err
	}
	token := crypt.RandomToken(32)
	var shareID int64
	ip := s.auth.ClientIP(r)
	err := s.st.Update(func(d *store.Document) error {
		acc, c := refID(in.AccountID, func(x int64) bool { return d.AccountByID(x) != nil })
		if c != "" {
			return fieldErrs{"accountId": c}.err()
		}
		shareID = d.NextID("share")
		d.Shares = append(d.Shares, store.Share{
			ID: shareID, TokenHash: crypt.SHA256Hex(token), Label: label, AccountID: acc,
			Ciphertext: in.Ciphertext, PassSalt: in.PassSalt, ExpiresAt: &expires, MaxViews: clonePtr(in.MaxViews),
			CreatedAt: now,
		})
		audit.Record(d, audit.ShareCreated, id.UserID(), ip, "share "+strconv.FormatInt(shareID, 10))
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusCreated, map[string]any{"id": shareID, "token": token})
	return nil
}

func (s *Server) handleRevokeShares(w http.ResponseWriter, r *http.Request, id *auth.Identity) error {
	var in struct {
		IDs []int64 `json:"ids"`
	}
	if err := decodeJSON(w, r, maxJSONBody, &in); err != nil {
		return err
	}
	ids, code := idList(in.IDs, 500)
	if code != "" {
		return fieldErrs{"ids": code}.err()
	}
	n := 0
	ip := s.auth.ClientIP(r)
	err := s.st.Update(func(d *store.Document) error {
		for _, x := range ids {
			sh := d.ShareByID(x)
			if sh == nil || (sh.Revoked && sh.Ciphertext == "") {
				continue
			}
			sh.Revoked = true
			sh.Ciphertext = ""
			n++
		}
		if n > 0 {
			audit.Record(d, audit.ShareRevoked, id.UserID(), ip, "count="+strconv.Itoa(n))
		}
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]int{"revoked": n})
	return nil
}

func (s *Server) handlePurgeShares(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	n := 0
	now := s.now()
	err := s.st.Update(func(d *store.Document) error {
		before := len(d.Shares)
		d.Shares = slices.DeleteFunc(d.Shares, func(sh store.Share) bool { return !sh.Active(now) })
		n = before - len(d.Shares)
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]int{"deleted": n})
	return nil
}
