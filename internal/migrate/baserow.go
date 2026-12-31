// Package migrate imports data from a v1 installation (Baserow REST API).
package migrate

import (
	"context"
	"net/http"

	"github.com/quadrix-hd/family-account-manager/internal/store"
)

// Options for FromBaserow.
type Options struct {
	URL        string           // Baserow base URL, e.g. http://baserow
	Token      string           // database token ("Token …" auth)
	Tables     map[string]int64 // accounts, persons, categories, providers, system (optional), shares (ignored)
	SchemaLang string           // "de" or "en" – field names of the v1 schema
	HTTPClient *http.Client     // optional; default with 30 s timeout
}

// Result holds the imported entities with their ORIGINAL Baserow row IDs (required: the client-side
// vault binds account secrets to "account:<id>").
type Result struct {
	Categories []store.Category
	Persons    []store.Person
	Providers  []store.Provider
	Accounts   []store.Account
	Vault      *store.VaultMeta
	Media      map[string][]byte // media id → bytes (avatars/logos), ids referenced by persons/providers
	MediaMeta  []store.Media
}

// FromBaserow reads all rows (paged) and maps them. Option values (German or English) become the
// language-neutral keys. TODO(store-agent)
func FromBaserow(ctx context.Context, o Options) (*Result, error) {
	panic("TODO(store-agent)")
}
