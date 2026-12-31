package httpapi

import (
	"bytes"
	"encoding/csv"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/audit"
	"github.com/quadrix-hd/family-account-manager/internal/auth"
	"github.com/quadrix-hd/family-account-manager/internal/store"
)

type importIn struct {
	NewProviders []struct {
		Key        string `json:"key"`
		Name       string `json:"name"`
		Website    string `json:"website"`
		LoginURL   string `json:"loginUrl"`
		CategoryID *int64 `json:"categoryId"`
	} `json:"newProviders"`
	Accounts []struct {
		Key         string  `json:"key"`
		Name        string  `json:"name"`
		ProviderID  *int64  `json:"providerId"`
		ProviderKey *string `json:"providerKey"`
		PersonID    *int64  `json:"personId"`
		CategoryID  *int64  `json:"categoryId"`
		LoginEmail  string  `json:"loginEmail"`
		Username    string  `json:"username"`
		LoginURL    string  `json:"loginUrl"`
	} `json:"accounts"`
}

type importCreated struct {
	Key string `json:"key"`
	ID  int64  `json:"id"`
}

// importURL mirrors v1: invalid URLs become "" instead of failing the whole import.
func importURL(s string) string {
	v, code := lenientURL(s)
	if code != "" {
		return ""
	}
	return v
}

func (s *Server) handleImport(w http.ResponseWriter, r *http.Request, id *auth.Identity) error {
	var in importIn
	if err := decodeJSON(w, r, maxImportBody, &in); err != nil {
		return err
	}
	f := fieldErrs{}
	if len(in.NewProviders) > 1000 {
		f.add("newProviders", "too_long")
	}
	if len(in.Accounts) > 2000 {
		f.add("accounts", "too_long")
	}
	if err := f.err(); err != nil {
		return err
	}
	var created []importCreated
	nProv := 0
	ip := s.auth.ClientIP(r)
	err := s.st.Update(func(d *store.Document) error {
		f := fieldErrs{}
		provByKey := map[string]int64{}
		for i, p := range in.NewProviders {
			pre := "newProviders." + strconv.Itoa(i) + "."
			if len(p.Key) > 200 {
				f.add(pre+"key", "too_long")
			}
			name, c := text(p.Name, 120, true)
			f.add(pre+"name", c)
			cat, c := refID(p.CategoryID, func(x int64) bool { return d.CategoryByID(x) != nil })
			f.add(pre+"categoryId", c)
			if len(f) > 0 {
				continue
			}
			prov := store.Provider{ID: d.NextID("provider"), Name: name, Website: importURL(p.Website), LoginURL: importURL(p.LoginURL), CategoryID: cat}
			d.Providers = append(d.Providers, prov)
			provByKey[p.Key] = prov.ID
			nProv++
		}
		now := s.now().UTC()
		active := "active"
		for i, a := range in.Accounts {
			pre := "accounts." + strconv.Itoa(i) + "."
			if len(a.Key) > 50 {
				f.add(pre+"key", "too_long")
			}
			name, c := text(a.Name, 200, true)
			f.add(pre+"name", c)
			prov, c := refID(a.ProviderID, func(x int64) bool { return d.ProviderByID(x) != nil })
			f.add(pre+"providerId", c)
			if prov == nil && a.ProviderKey != nil {
				if len(*a.ProviderKey) > 200 {
					f.add(pre+"providerKey", "too_long")
				} else if pid, ok := provByKey[*a.ProviderKey]; ok {
					prov = &pid
				}
			}
			person, c := refID(a.PersonID, func(x int64) bool { return d.PersonByID(x) != nil })
			f.add(pre+"personId", c)
			cat, c := refID(a.CategoryID, func(x int64) bool { return d.CategoryByID(x) != nil })
			f.add(pre+"categoryId", c)
			mail, c := email(a.LoginEmail)
			f.add(pre+"loginEmail", c)
			user, c := text(a.Username, 200, false)
			f.add(pre+"username", c)
			if len(f) > 0 {
				continue
			}
			st := active
			acc := store.Account{
				ID: d.NextID("account"), Name: name, ProviderID: prov, PersonID: person, CategoryID: cat,
				LoginEmail: mail, Username: user, LoginURL: importURL(a.LoginURL), AccountStatus: &st,
				CreatedAt: now, UpdatedAt: now,
			}
			d.Accounts = append(d.Accounts, acc)
			created = append(created, importCreated{Key: a.Key, ID: acc.ID})
		}
		if err := f.err(); err != nil {
			return err
		}
		audit.Record(d, audit.ImportCompleted, id.UserID(), ip, "accounts="+strconv.Itoa(len(created))+" providers="+strconv.Itoa(nProv))
		return nil
	})
	if err != nil {
		return err
	}
	if created == nil {
		created = []importCreated{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"created": created, "providers": nProv})
	return nil
}

func (s *Server) handleImportSecrets(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	var in struct {
		Items []struct {
			ID          int64  `json:"id"`
			Secret      string `json:"secret"`
			HasPassword *bool  `json:"hasPassword"`
		} `json:"items"`
	}
	if err := decodeJSON(w, r, maxImportBody, &in); err != nil {
		return err
	}
	if len(in.Items) > 2000 {
		return fieldErrs{"items": "too_long"}.err()
	}
	f := fieldErrs{}
	for i, it := range in.Items {
		if it.ID <= 0 || it.ID > maxSafeInt {
			f.add("items."+strconv.Itoa(i)+".id", "invalid")
		}
		if !validEnvelope(it.Secret) {
			f.add("items."+strconv.Itoa(i)+".secret", "invalid")
		}
	}
	if err := f.err(); err != nil {
		return err
	}
	saved := 0
	err := s.st.Update(func(d *store.Document) error {
		f := fieldErrs{}
		now := s.now().UTC()
		for i, it := range in.Items {
			a := d.AccountByID(it.ID)
			if a == nil {
				f.add("items."+strconv.Itoa(i)+".id", "not_found")
				continue
			}
			a.Secret = it.Secret
			hasPw := it.HasPassword == nil || *it.HasPassword
			if hasPw && (a.PasswordStatus == nil || *a.PasswordStatus != "reset") {
				v := "vault"
				a.PasswordStatus = &v
			}
			a.UpdatedAt = now
			saved++
		}
		return f.err()
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]int{"saved": saved})
	return nil
}

// csvSafe neutralizes spreadsheet formulas (CSV injection).
func csvSafe(v string) string {
	if v != "" && strings.ContainsRune("=+-@\t\r", rune(v[0])) {
		return "'" + v
	}
	return v
}

func idStr(p *int64) string {
	if p == nil {
		return ""
	}
	return strconv.FormatInt(*p, 10)
}

func strPtr(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

func (s *Server) handleExport(w http.ResponseWriter, r *http.Request, _ *auth.Identity) error {
	file := r.PathValue("file")
	typ, ok := strings.CutSuffix(file, ".csv")
	if !ok {
		return errNotFound
	}
	var rows [][]string
	s.st.Read(func(d *store.Document) {
		catName := func(p *int64) string {
			if p != nil {
				if c := d.CategoryByID(*p); c != nil {
					return c.Name
				}
			}
			return ""
		}
		switch typ {
		case "accounts":
			rows = append(rows, []string{"id", "name", "provider", "person", "category", "loginUrl", "username", "loginEmail",
				"customerNumber", "passwordStatus", "twoFactorStatus", "accountStatus", "recovery", "passwordManagerRef", "notes", "archived", "createdAt", "updatedAt"})
			for _, a := range d.Accounts {
				prov, pers := "", ""
				if a.ProviderID != nil {
					if p := d.ProviderByID(*a.ProviderID); p != nil {
						prov = p.Name
					}
				}
				if a.PersonID != nil {
					if p := d.PersonByID(*a.PersonID); p != nil {
						pers = p.Name
					}
				}
				rows = append(rows, []string{strconv.FormatInt(a.ID, 10), a.Name, prov, pers, catName(a.CategoryID), a.LoginURL, a.Username, a.LoginEmail,
					a.CustomerNumber, strPtr(a.PasswordStatus), strPtr(a.TwoFactorStatus), strPtr(a.AccountStatus), a.Recovery, a.PasswordManagerRef,
					a.Notes, strconv.FormatBool(a.Archived), a.CreatedAt.Format(time.RFC3339), a.UpdatedAt.Format(time.RFC3339)})
			}
		case "persons":
			rows = append(rows, []string{"id", "name", "emails", "phone", "relation", "notes"})
			for _, p := range d.Persons {
				rows = append(rows, []string{strconv.FormatInt(p.ID, 10), p.Name, strings.Join(p.Emails, "; "), p.Phone, p.Relation, p.Notes})
			}
		case "providers":
			rows = append(rows, []string{"id", "name", "website", "loginUrl", "category", "description", "notes"})
			for _, p := range d.Providers {
				rows = append(rows, []string{strconv.FormatInt(p.ID, 10), p.Name, p.Website, p.LoginURL, catName(p.CategoryID), p.Description, p.Notes})
			}
		case "categories":
			rows = append(rows, []string{"id", "name", "description", "icon", "color"})
			for _, c := range d.Categories {
				rows = append(rows, []string{strconv.FormatInt(c.ID, 10), c.Name, c.Description, c.Icon, c.Color})
			}
		}
	})
	if rows == nil {
		return errNotFound
	}
	var buf bytes.Buffer
	buf.WriteString("\uFEFF") // UTF-8 BOM for spreadsheet applications
	cw := csv.NewWriter(&buf)
	for _, row := range rows {
		for i := range row {
			row[i] = csvSafe(row[i])
		}
		_ = cw.Write(row)
	}
	cw.Flush()
	h := w.Header()
	h.Set("Content-Type", "text/csv; charset=utf-8")
	h.Set("Content-Disposition", `attachment; filename="fam-`+typ+"-"+s.now().Format("20060102")+`.csv"`)
	h.Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(buf.Bytes())
	return nil
}
