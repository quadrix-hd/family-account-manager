package httpapi

import (
	"io"
	"mime"
	"net/http"
	"slices"
	"strconv"

	"github.com/quadrix-hd/family-account-manager/internal/audit"
	"github.com/quadrix-hd/family-account-manager/internal/auth"
	"github.com/quadrix-hd/family-account-manager/internal/store"
)

// --- output shapes ---

type accountOut struct {
	store.Account
	Secret    *string `json:"secret,omitempty"` // shadows Account.Secret; only set by GET /api/accounts/{id}
	HasSecret bool    `json:"hasSecret"`
}

func toAccountOut(a store.Account, withSecret bool) accountOut {
	o := accountOut{Account: a, HasSecret: a.Secret != ""}
	if withSecret {
		sec := a.Secret
		o.Secret = &sec
	}
	return o
}

type personOut struct {
	store.Person
	AvatarURL string `json:"avatarUrl"`
}

func toPersonOut(p store.Person) personOut {
	if p.Emails == nil {
		p.Emails = []string{}
	}
	return personOut{Person: p, AvatarURL: mediaURL(p.Avatar)}
}

type providerOut struct {
	store.Provider
	LogoURL string `json:"logoUrl"`
}

func toProviderOut(p store.Provider) providerOut {
	return providerOut{Provider: p, LogoURL: mediaURL(p.Logo)}
}

func mediaURL(id string) string {
	if id == "" {
		return ""
	}
	return "/api/media/" + id
}

func settingsOut(s store.Settings) store.Settings {
	if s.CompletenessIgnore == nil {
		s.CompletenessIgnore = []string{}
	}
	return s
}

func (s *Server) handleSnapshot(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	var out struct {
		Accounts   []accountOut     `json:"accounts"`
		Persons    []personOut      `json:"persons"`
		Categories []store.Category `json:"categories"`
		Providers  []providerOut    `json:"providers"`
		Settings   store.Settings   `json:"settings"`
	}
	s.st.Read(func(d *store.Document) {
		out.Accounts = make([]accountOut, 0, len(d.Accounts))
		for _, a := range d.Accounts {
			out.Accounts = append(out.Accounts, toAccountOut(a, false))
		}
		out.Persons = make([]personOut, 0, len(d.Persons))
		for _, p := range d.Persons {
			out.Persons = append(out.Persons, toPersonOut(p))
		}
		out.Categories = append(make([]store.Category, 0, len(d.Categories)), d.Categories...)
		out.Providers = make([]providerOut, 0, len(d.Providers))
		for _, p := range d.Providers {
			out.Providers = append(out.Providers, toProviderOut(p))
		}
		out.Settings = settingsOut(d.Settings)
	})
	writeJSON(w, http.StatusOK, out)
	return nil
}

func pathID(r *http.Request) (int64, error) {
	id, ok := parseID(r.PathValue("id"))
	if !ok {
		return 0, errNotFound
	}
	return id, nil
}

// --- accounts ---

func (s *Server) handleGetAccount(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var out *accountOut
	s.st.Read(func(d *store.Document) {
		if a := d.AccountByID(id); a != nil {
			o := toAccountOut(*a, true)
			out = &o
		}
	})
	if out == nil {
		return errNotFound
	}
	writeJSON(w, http.StatusOK, map[string]any{"account": out})
	return nil
}

func (s *Server) handleCreateAccount(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	var in accountIn
	if err := decodeJSON(w, r, maxJSONBody, &in); err != nil {
		return err
	}
	var out store.Account
	err := s.st.Update(func(d *store.Document) error {
		a := store.Account{}
		if err := in.apply(d, &a); err != nil {
			return err
		}
		now := s.now().UTC()
		a.ID = d.NextID("account")
		a.CreatedAt, a.UpdatedAt = now, now
		d.Accounts = append(d.Accounts, a)
		out = a
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusCreated, map[string]any{"account": toAccountOut(out, false)})
	return nil
}

func (s *Server) handleUpdateAccount(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in accountIn
	if err := decodeJSON(w, r, maxJSONBody, &in); err != nil {
		return err
	}
	var out store.Account
	err = s.st.Update(func(d *store.Document) error {
		a := d.AccountByID(id)
		if a == nil {
			return errNotFound
		}
		next := *a
		if err := in.apply(d, &next); err != nil {
			return err
		}
		next.UpdatedAt = s.now().UTC()
		*a = next
		out = next
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]any{"account": toAccountOut(out, false)})
	return nil
}

func (s *Server) handleDuplicateAccount(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in struct {
		Name string `json:"name"`
	}
	if err := decodeJSON(w, r, maxJSONBody, &in); err != nil {
		return err
	}
	name, code := text(in.Name, 200, true)
	if code != "" {
		return fieldErrs{"name": code}.err()
	}
	var out store.Account
	err = s.st.Update(func(d *store.Document) error {
		src := d.AccountByID(id)
		if src == nil {
			return errNotFound
		}
		now := s.now().UTC()
		a := *src
		a.ID = d.NextID("account")
		a.Name = name
		a.CustomerNumber = ""
		a.PasswordManagerRef = ""
		a.Secret = "" // secrets are bound to the account id (AAD) and cannot be copied
		if a.PasswordStatus != nil && *a.PasswordStatus == "vault" {
			a.PasswordStatus = nil
		}
		a.Archived = false
		a.CreatedAt, a.UpdatedAt = now, now
		d.Accounts = append(d.Accounts, a)
		out = a
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusCreated, map[string]any{"account": toAccountOut(out, false)})
	return nil
}

func (s *Server) handleDeleteAccounts(w http.ResponseWriter, r *http.Request, id *auth.Identity) error {
	var in struct {
		IDs []int64 `json:"ids"`
	}
	if err := decodeJSON(w, r, maxJSONBody, &in); err != nil {
		return err
	}
	ids, code := idList(in.IDs, 5000)
	if code != "" {
		return fieldErrs{"ids": code}.err()
	}
	set := make(map[int64]bool, len(ids))
	for _, x := range ids {
		set[x] = true
	}
	var deleted, revoked int
	ip := s.auth.ClientIP(r)
	err := s.st.Update(func(d *store.Document) error {
		before := len(d.Accounts)
		d.Accounts = slices.DeleteFunc(d.Accounts, func(a store.Account) bool { return set[a.ID] })
		deleted = before - len(d.Accounts)
		now := s.now()
		for i := range d.Shares {
			sh := &d.Shares[i]
			if sh.AccountID != nil && set[*sh.AccountID] {
				if sh.Active(now) {
					revoked++
				}
				if !sh.Revoked || sh.Ciphertext != "" {
					sh.Revoked = true
					sh.Ciphertext = ""
				}
			}
		}
		if deleted > 0 {
			audit.Record(d, audit.AccountsDeleted, id.UserID(), ip, "count="+strconv.Itoa(deleted)+" revokedShares="+strconv.Itoa(revoked))
		}
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]int{"deleted": deleted, "revokedShares": revoked})
	return nil
}

type bulkPatch struct {
	ProviderID      Optional[int64]  `json:"providerId"`
	PersonID        Optional[int64]  `json:"personId"`
	CategoryID      Optional[int64]  `json:"categoryId"`
	AccountStatus   Optional[string] `json:"accountStatus"`
	PasswordStatus  Optional[string] `json:"passwordStatus"`
	TwoFactorStatus Optional[string] `json:"twoFactorStatus"`
	Archived        Optional[bool]   `json:"archived"`
}

// optRef validates an optional reference patch: returns the value to set (nil = clear).
func optRef(o Optional[int64], exists func(int64) bool) (*int64, string) {
	if !o.Set || o.Null {
		return nil, ""
	}
	v := o.Value
	return refID(&v, exists)
}

func optEnum(o Optional[string], allowed []string) (*string, string) {
	if !o.Set || o.Null || o.Value == "" {
		return nil, ""
	}
	return enumPtr(&o.Value, allowed)
}

func (s *Server) handleBulkAccounts(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	var in struct {
		IDs   []int64   `json:"ids"`
		Patch bulkPatch `json:"patch"`
	}
	if err := decodeJSON(w, r, maxJSONBody, &in); err != nil {
		return err
	}
	ids, code := idList(in.IDs, 5000)
	if code != "" {
		return fieldErrs{"ids": code}.err()
	}
	p := in.Patch
	if !p.ProviderID.Set && !p.PersonID.Set && !p.CategoryID.Set && !p.AccountStatus.Set &&
		!p.PasswordStatus.Set && !p.TwoFactorStatus.Set && !p.Archived.Set {
		return fieldErrs{"patch": "required"}.err()
	}
	if p.Archived.Set && p.Archived.Null {
		return fieldErrs{"archived": "invalid"}.err()
	}
	set := make(map[int64]bool, len(ids))
	for _, x := range ids {
		set[x] = true
	}
	updated := 0
	err := s.st.Update(func(d *store.Document) error {
		f := fieldErrs{}
		provider, c := optRef(p.ProviderID, func(id int64) bool { return d.ProviderByID(id) != nil })
		f.add("providerId", c)
		person, c := optRef(p.PersonID, func(id int64) bool { return d.PersonByID(id) != nil })
		f.add("personId", c)
		category, c := optRef(p.CategoryID, func(id int64) bool { return d.CategoryByID(id) != nil })
		f.add("categoryId", c)
		as, c := optEnum(p.AccountStatus, accountStatuses)
		f.add("accountStatus", c)
		ps, c := optEnum(p.PasswordStatus, passwordStatuses)
		f.add("passwordStatus", c)
		tf, c := optEnum(p.TwoFactorStatus, twoFactorStatuses)
		f.add("twoFactorStatus", c)
		if err := f.err(); err != nil {
			return err
		}
		now := s.now().UTC()
		for i := range d.Accounts {
			a := &d.Accounts[i]
			if !set[a.ID] {
				continue
			}
			if p.ProviderID.Set {
				a.ProviderID = clonePtr(provider)
			}
			if p.PersonID.Set {
				a.PersonID = clonePtr(person)
			}
			if p.CategoryID.Set {
				a.CategoryID = clonePtr(category)
			}
			if p.AccountStatus.Set {
				a.AccountStatus = clonePtr(as)
			}
			if p.PasswordStatus.Set {
				a.PasswordStatus = clonePtr(ps)
			}
			if p.TwoFactorStatus.Set {
				a.TwoFactorStatus = clonePtr(tf)
			}
			if p.Archived.Set {
				a.Archived = p.Archived.Value
			}
			a.UpdatedAt = now
			updated++
		}
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]int{"updated": updated})
	return nil
}

func clonePtr[T any](p *T) *T {
	if p == nil {
		return nil
	}
	v := *p
	return &v
}

func (s *Server) handleSaveSecret(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in struct {
		Secret         string           `json:"secret"`
		PasswordStatus Optional[string] `json:"passwordStatus"`
	}
	if err := decodeJSON(w, r, maxJSONBody, &in); err != nil {
		return err
	}
	f := fieldErrs{}
	if in.Secret != "" && !validEnvelope(in.Secret) {
		f.add("secret", "invalid")
	}
	if in.PasswordStatus.Set && !in.PasswordStatus.Null && in.PasswordStatus.Value != "vault" && in.PasswordStatus.Value != "unknown" {
		f.add("passwordStatus", "invalid_enum")
	}
	if err := f.err(); err != nil {
		return err
	}
	err = s.st.Update(func(d *store.Document) error {
		a := d.AccountByID(id)
		if a == nil {
			return errNotFound
		}
		a.Secret = in.Secret
		if in.PasswordStatus.Set {
			if in.PasswordStatus.Null {
				a.PasswordStatus = nil
			} else {
				v := in.PasswordStatus.Value
				a.PasswordStatus = &v
			}
		}
		a.UpdatedAt = s.now().UTC()
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, struct{}{})
	return nil
}

// --- persons ---

func (s *Server) handleCreatePerson(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	var in personIn
	if err := decodeJSON(w, r, maxJSONBody, &in); err != nil {
		return err
	}
	var out store.Person
	err := s.st.Update(func(d *store.Document) error {
		p := store.Person{}
		if err := in.apply(d, &p); err != nil {
			return err
		}
		p.ID = d.NextID("person")
		d.Persons = append(d.Persons, p)
		out = p
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusCreated, map[string]any{"person": toPersonOut(out)})
	return nil
}

func (s *Server) handleUpdatePerson(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in personIn
	if err := decodeJSON(w, r, maxJSONBody, &in); err != nil {
		return err
	}
	var out store.Person
	err = s.st.Update(func(d *store.Document) error {
		p := d.PersonByID(id)
		if p == nil {
			return errNotFound
		}
		next := store.Person{ID: p.ID}
		if err := in.apply(d, &next); err != nil {
			return err
		}
		*p = next
		out = next
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]any{"person": toPersonOut(out)})
	return nil
}

func (s *Server) handleDeletePerson(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	err = s.st.Update(func(d *store.Document) error {
		n := len(d.Persons)
		d.Persons = slices.DeleteFunc(d.Persons, func(p store.Person) bool { return p.ID == id })
		if len(d.Persons) == n {
			return errNotFound
		}
		for i := range d.Accounts {
			if d.Accounts[i].PersonID != nil && *d.Accounts[i].PersonID == id {
				d.Accounts[i].PersonID = nil
			}
		}
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, struct{}{})
	return nil
}

// --- categories ---

func (s *Server) handleCreateCategory(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	var in categoryIn
	if err := decodeJSON(w, r, maxJSONBody, &in); err != nil {
		return err
	}
	var out store.Category
	err := s.st.Update(func(d *store.Document) error {
		c := store.Category{}
		if err := in.apply(d, &c); err != nil {
			return err
		}
		c.ID = d.NextID("category")
		d.Categories = append(d.Categories, c)
		out = c
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusCreated, map[string]any{"category": out})
	return nil
}

func (s *Server) handleUpdateCategory(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in categoryIn
	if err := decodeJSON(w, r, maxJSONBody, &in); err != nil {
		return err
	}
	var out store.Category
	err = s.st.Update(func(d *store.Document) error {
		c := d.CategoryByID(id)
		if c == nil {
			return errNotFound
		}
		next := store.Category{ID: c.ID}
		if err := in.apply(d, &next); err != nil {
			return err
		}
		*c = next
		out = next
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]any{"category": out})
	return nil
}

func (s *Server) handleDeleteCategory(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	err = s.st.Update(func(d *store.Document) error {
		n := len(d.Categories)
		d.Categories = slices.DeleteFunc(d.Categories, func(c store.Category) bool { return c.ID == id })
		if len(d.Categories) == n {
			return errNotFound
		}
		for i := range d.Accounts {
			if d.Accounts[i].CategoryID != nil && *d.Accounts[i].CategoryID == id {
				d.Accounts[i].CategoryID = nil
			}
		}
		for i := range d.Providers {
			if d.Providers[i].CategoryID != nil && *d.Providers[i].CategoryID == id {
				d.Providers[i].CategoryID = nil
			}
		}
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, struct{}{})
	return nil
}

// --- providers ---

func (s *Server) handleCreateProvider(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	var in providerIn
	if err := decodeJSON(w, r, maxJSONBody, &in); err != nil {
		return err
	}
	var out store.Provider
	err := s.st.Update(func(d *store.Document) error {
		p := store.Provider{}
		if err := in.apply(d, &p); err != nil {
			return err
		}
		p.ID = d.NextID("provider")
		d.Providers = append(d.Providers, p)
		out = p
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusCreated, map[string]any{"provider": toProviderOut(out)})
	return nil
}

func (s *Server) handleUpdateProvider(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in providerIn
	if err := decodeJSON(w, r, maxJSONBody, &in); err != nil {
		return err
	}
	var out store.Provider
	err = s.st.Update(func(d *store.Document) error {
		p := d.ProviderByID(id)
		if p == nil {
			return errNotFound
		}
		next := store.Provider{ID: p.ID}
		if err := in.apply(d, &next); err != nil {
			return err
		}
		*p = next
		out = next
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]any{"provider": toProviderOut(out)})
	return nil
}

func (s *Server) handleDeleteProvider(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	err = s.st.Update(func(d *store.Document) error {
		n := len(d.Providers)
		d.Providers = slices.DeleteFunc(d.Providers, func(p store.Provider) bool { return p.ID == id })
		if len(d.Providers) == n {
			return errNotFound
		}
		for i := range d.Accounts {
			if d.Accounts[i].ProviderID != nil && *d.Accounts[i].ProviderID == id {
				d.Accounts[i].ProviderID = nil
			}
		}
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, struct{}{})
	return nil
}

// --- media ---

func (s *Server) handleUploadMedia(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	r.Body = http.MaxBytesReader(w, r.Body, maxUploadBody)
	mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mt != "multipart/form-data" {
		return errBadRequest
	}
	mr, err := r.MultipartReader()
	if err != nil {
		return errBadRequest
	}
	var data []byte
	for {
		part, err := mr.NextPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			return mapBodyErr(err)
		}
		if part.FormName() != "file" {
			_, _ = io.Copy(io.Discard, io.LimitReader(part, maxUploadBody))
			part.Close()
			continue
		}
		data, err = io.ReadAll(io.LimitReader(part, int64(store.MaxMediaSize)+1))
		part.Close()
		if err != nil {
			return mapBodyErr(err)
		}
		break
	}
	if len(data) == 0 {
		return fieldErrs{"file": "required"}.err()
	}
	if len(data) > store.MaxMediaSize {
		return errTooLarge
	}
	mimeType, ok := store.SniffImage(data)
	if !ok {
		return fieldErrs{"file": "invalid"}.err()
	}
	id, err := s.st.PutMedia(data, mimeType)
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusCreated, map[string]string{"id": id, "url": mediaURL(id)})
	return nil
}

func mapBodyErr(err error) error {
	var mbe *http.MaxBytesError
	if asMaxBytes(err, &mbe) {
		return errTooLarge
	}
	return errBadRequest
}

func (s *Server) handleGetMedia(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	id := r.PathValue("id")
	if !store.ValidMediaID(id) {
		return errNotFound
	}
	data, mimeType, err := s.st.GetMedia(id)
	if err != nil {
		return err
	}
	if sniffed, ok := store.SniffImage(data); ok {
		mimeType = sniffed
	} else {
		return errNotFound
	}
	h := w.Header()
	h.Set("Content-Type", mimeType)
	h.Set("Content-Length", strconv.Itoa(len(data)))
	h.Set("Cache-Control", "private, max-age=3600")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Content-Security-Policy", "default-src 'none'; sandbox")
	h.Set("Content-Disposition", "inline")
	w.WriteHeader(http.StatusOK)
	if r.Method != http.MethodHead {
		_, _ = w.Write(data)
	}
	return nil
}
