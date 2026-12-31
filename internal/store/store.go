package store

// Public API of the store. internal/httpapi, internal/backup and internal/migrate only use what is
// declared here. Bodies marked TODO(store-agent) are implemented by the store agent.

import (
	"errors"
	"sync"
)

var (
	// ErrNotFound is returned by helpers when an entity does not exist.
	ErrNotFound = errors.New("store: not found")
	// ErrCorrupt is returned when the store file cannot be decrypted or parsed.
	ErrCorrupt = errors.New("store: file cannot be decrypted (wrong FAM_SECRET_KEY?) or is corrupt")
)

// Store is safe for concurrent use.
type Store struct {
	mu       sync.RWMutex
	dir      string
	storeKey []byte
	mediaKey []byte
	doc      *Document
	// further fields as needed by the implementation
}

// Open loads (or creates) the store in dir using the 32-byte master key.
// It creates dir/snapshots and dir/media as needed (0700) and applies schema migrations.
func Open(dir string, masterKey []byte) (*Store, error) { panic("TODO(store-agent)") }

// Close flushes nothing (every Update is durable) but releases resources.
func (s *Store) Close() error { panic("TODO(store-agent)") }

// Read runs fn with a read lock. fn must not modify d or keep references after returning.
func (s *Store) Read(fn func(d *Document)) { panic("TODO(store-agent)") }

// Update runs fn on a deep copy of the document under the write lock. If fn returns nil the copy is
// persisted atomically (tmp file + fsync + rename) and becomes the current state; if fn or the write
// fails, nothing changes and the error is returned. Takes an hourly snapshot before the first write
// of each hour.
func (s *Store) Update(fn func(d *Document) error) error { panic("TODO(store-agent)") }

// Snapshot returns a deep copy of the whole document (e.g. for backups).
func (s *Store) Snapshot() *Document { panic("TODO(store-agent)") }

// Replace swaps the whole document (backup restore / migration) and writes the given media files.
// Media not referenced by the new document are deleted afterwards.
func (s *Store) Replace(doc *Document, media map[string][]byte) error { panic("TODO(store-agent)") }

// PutMedia encrypts and stores an image; mime must already be sniffed and allowed by the caller.
// It also appends the Media entry to the document. Returns the new media id.
func (s *Store) PutMedia(data []byte, mime string) (string, error) { panic("TODO(store-agent)") }

// GetMedia returns decrypted media bytes and mime type, or ErrNotFound.
func (s *Store) GetMedia(id string) ([]byte, string, error) { panic("TODO(store-agent)") }

// ExportMedia returns all media (decrypted) keyed by id, for backups.
func (s *Store) ExportMedia() (map[string][]byte, error) { panic("TODO(store-agent)") }

// GCMedia deletes media files and entries that are referenced by no person avatar / provider logo
// and are older than one hour (uploads in progress are kept). Called by the server periodically.
func (s *Store) GCMedia() (int, error) { panic("TODO(store-agent)") }

// --- helpers on Document (implemented by the store agent in document.go) ---
//
// func (d *Document) NextID(kind string) int64       // kind: "category","person","provider","account","share","user"
// func (d *Document) AccountByID(id int64) *Account   // pointer into d (only valid inside Update/Read)
// func (d *Document) PersonByID(id int64) *Person
// func (d *Document) CategoryByID(id int64) *Category
// func (d *Document) ProviderByID(id int64) *Provider
// func (d *Document) ShareByID(id int64) *Share
// func (d *Document) UserByID(id int64) *User
// func (d *Document) UserByName(name string) *User    // case-insensitive
// func (d *Document) AddAudit(e AuditEvent)          // appends and trims to MaxAuditEvents
// func (d *Document) Clone() *Document               // deep copy
