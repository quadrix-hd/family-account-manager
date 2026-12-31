package store

// Public API of the store. internal/httpapi, internal/backup and internal/migrate only use what is
// declared here.

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sync"
	"syscall"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/crypt"
)

var (
	// ErrNotFound is returned by helpers when an entity does not exist.
	ErrNotFound = errors.New("store: not found")
	// ErrCorrupt is returned when the store file cannot be decrypted or parsed.
	ErrCorrupt = errors.New("store: file cannot be decrypted (wrong FAM_SECRET_KEY?) or is corrupt")
	// ErrClosed is returned by mutating operations after Close.
	ErrClosed = errors.New("store: closed")
	// ErrLocked is returned by Open when another process holds the store lock.
	ErrLocked = errors.New("store: data directory is in use by another process")
	// ErrNewerSchema is returned when the document was written by a newer version of the software.
	ErrNewerSchema = errors.New("store: document schema is newer than this version supports")
	// ErrInvalidMedia is returned for media that is too large, of a disallowed type or has a bad id.
	ErrInvalidMedia = errors.New("store: invalid media")
)

const (
	storeFile    = "store.fam"
	tmpSuffix    = ".tmp"
	lockFile     = ".lock"
	snapshotDir  = "snapshots"
	mediaDir     = "media"
	keepSnaps    = 48
	mediaGCAge   = time.Hour
	fileMode     = 0o600
	dirMode      = 0o700
	formatV1     = 0x01
	storeKeyInfo = "fam/store/v1"
	mediaKeyInfo = "fam/media/v1"
)

var (
	storeMagic = []byte("FAMSTORE")
	mediaMagic = []byte("FAMMEDIA")
)

// Store is safe for concurrent use.
type Store struct {
	mu       sync.RWMutex
	dir      string
	storeKey []byte
	mediaKey []byte
	doc      *Document

	// mediaMu serializes operations that create or delete media files (PutMedia, Replace, GCMedia)
	// so that a file is never deleted between being written and being referenced.
	mediaMu sync.Mutex

	lastSnapHour string // hour key ("YYYYMMDD-HH") of the last successful snapshot
	closed       bool
	unlock       func() error

	// Test hooks (nil in production).
	now      func() time.Time
	failHook func(stage string) error
}

// Open loads (or creates) the store in dir using the 32-byte master key.
// It creates dir/snapshots and dir/media as needed (0700) and applies schema migrations.
// Returns an error wrapping ErrCorrupt if the file cannot be decrypted (e.g. wrong key).
func Open(dir string, masterKey []byte) (*Store, error) {
	if len(masterKey) != crypt.KeySize {
		return nil, crypt.ErrInvalidKey
	}
	if err := os.MkdirAll(dir, dirMode); err != nil {
		return nil, fmt.Errorf("store: create data dir: %w", err)
	}
	for _, sub := range []string{snapshotDir, mediaDir} {
		p := filepath.Join(dir, sub)
		if err := os.MkdirAll(p, dirMode); err != nil {
			return nil, fmt.Errorf("store: create %s: %w", sub, err)
		}
		// Tighten permissions of directories we own (best effort for pre-existing ones).
		_ = os.Chmod(p, dirMode)
	}
	unlock, err := lockDir(filepath.Join(dir, lockFile))
	if err != nil {
		return nil, err
	}
	s := &Store{
		dir:      dir,
		storeKey: crypt.DeriveKey(masterKey, storeKeyInfo),
		mediaKey: crypt.DeriveKey(masterKey, mediaKeyInfo),
		unlock:   unlock,
	}
	if err := s.load(); err != nil {
		_ = unlock()
		return nil, err
	}
	return s, nil
}

func (s *Store) path() string { return filepath.Join(s.dir, storeFile) }

func (s *Store) clock() time.Time {
	if s.now != nil {
		return s.now()
	}
	return time.Now()
}

func (s *Store) hook(stage string) error {
	if s.failHook != nil {
		return s.failHook(stage)
	}
	return nil
}

// load reads the store file or initializes a new document.
func (s *Store) load() error {
	// A leftover tmp file is an interrupted write; the real file is still intact. (Tmp files only
	// ever contain ciphertext, but they would accumulate in the snapshot directory.)
	_ = os.Remove(s.path() + tmpSuffix)
	if tmps, err := filepath.Glob(filepath.Join(s.dir, snapshotDir, "*"+tmpSuffix)); err == nil {
		for _, t := range tmps {
			_ = os.Remove(t)
		}
	}

	raw, err := os.ReadFile(s.path())
	if errors.Is(err, os.ErrNotExist) {
		doc := NewDocument()
		if err := s.persist(doc, false); err != nil {
			return fmt.Errorf("store: initialize: %w", err)
		}
		s.doc = doc
		return nil
	}
	if err != nil {
		return fmt.Errorf("store: read: %w", err)
	}
	_ = os.Chmod(s.path(), fileMode)
	plain, err := openEnvelope(s.storeKey, storeMagic, raw, nil)
	if err != nil {
		return err
	}
	doc, migrated, err := decodeDocument(plain)
	if err != nil {
		return err
	}
	if migrated {
		// Keep the pre-migration state, then write the migrated document.
		if err := s.copyToSnapshot(s.eventSnapshotName("premigrate")); err != nil {
			return fmt.Errorf("store: snapshot before migration: %w", err)
		}
		if err := s.persist(doc, false); err != nil {
			return fmt.Errorf("store: write migrated document: %w", err)
		}
	}
	s.doc = doc
	return nil
}

// Close releases the directory lock. Every Update is durable, so nothing is flushed.
// Read and Snapshot keep working on the last state; mutations return ErrClosed.
func (s *Store) Close() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return nil
	}
	s.closed = true
	if s.unlock != nil {
		return s.unlock()
	}
	return nil
}

// Read runs fn with a read lock. fn must not modify d or keep references after returning.
func (s *Store) Read(fn func(d *Document)) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	fn(s.doc)
}

// Update runs fn on a deep copy of the document under the write lock. If fn returns nil the copy is
// persisted atomically (tmp file + fsync + rename) and becomes the current state; if fn or the write
// fails, nothing changes and the error is returned. Takes an hourly snapshot before the first write
// of each hour.
func (s *Store) Update(fn func(d *Document) error) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return ErrClosed
	}
	next := s.doc.Clone()
	if err := fn(next); err != nil {
		return err
	}
	next.SchemaVersion = SchemaVersion
	next.normalize()
	if err := s.persist(next, true); err != nil {
		return err
	}
	s.doc = next
	return nil
}

// Snapshot returns a deep copy of the whole document (e.g. for backups).
func (s *Store) Snapshot() *Document {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.doc.Clone()
}

// Replace swaps the whole document (backup restore / migration) and writes the given media files.
// Media files not listed in the new document's Media entries are deleted afterwards. Media in the
// map without an entry in doc.Media get one (type sniffed). A snapshot of the previous state is
// always taken first. On failure the previous state (document and media files) is kept.
func (s *Store) Replace(doc *Document, media map[string][]byte) error {
	if doc == nil {
		return errors.New("store: replace with nil document")
	}
	next := doc.Clone()
	next.SchemaVersion = SchemaVersion
	next.normalize()
	now := s.clock().UTC()
	for id, data := range media {
		if !ValidMediaID(id) {
			return fmt.Errorf("%w: bad id", ErrInvalidMedia)
		}
		mime, ok := SniffImage(data)
		if !ok {
			return fmt.Errorf("%w: %s", ErrInvalidMedia, id)
		}
		if m := next.MediaByID(id); m != nil {
			m.Mime, m.Size = mime, len(data)
		} else {
			next.Media = append(next.Media, Media{ID: id, Mime: mime, Size: len(data), CreatedAt: now})
		}
	}
	// Drop entries that are malformed.
	kept := next.Media[:0]
	for _, m := range next.Media {
		if ValidMediaID(m.ID) {
			kept = append(kept, m)
		}
	}
	next.Media = kept

	s.mediaMu.Lock()
	defer s.mediaMu.Unlock()

	// Write media files before switching the document. Ids are random 128-bit values, so a file
	// that already exists holds the same content (e.g. restoring a backup of this instance); it is
	// left untouched so the current document never points at a half-written file.
	var written []string
	cleanup := func() {
		for _, id := range written {
			_ = os.Remove(s.mediaPath(id))
		}
	}
	for id, data := range media {
		if _, err := os.Stat(s.mediaPath(id)); err == nil {
			continue
		}
		if err := s.writeMediaFile(id, data); err != nil {
			cleanup()
			return err
		}
		written = append(written, id)
	}

	s.mu.Lock()
	if s.closed {
		s.mu.Unlock()
		cleanup()
		return ErrClosed
	}
	if err := s.copyToSnapshot(s.eventSnapshotName("replace")); err != nil {
		s.mu.Unlock()
		cleanup()
		return fmt.Errorf("store: snapshot before replace: %w", err)
	}
	s.pruneSnapshots()
	if err := s.persist(next, false); err != nil {
		s.mu.Unlock()
		cleanup()
		return err
	}
	s.doc = next
	keep := make(map[string]bool, len(next.Media))
	for _, m := range next.Media {
		keep[m.ID] = true
	}
	s.mu.Unlock()

	s.removeMediaFilesExcept(keep, 0)
	return nil
}

// persist serializes, encrypts and atomically writes doc. With snapshot=true it first takes the
// hourly snapshot of the current file. Must be called with s.mu held (or during Open).
func (s *Store) persist(doc *Document, snapshot bool) error {
	plain, err := json.Marshal(doc)
	if err != nil {
		return fmt.Errorf("store: encode: %w", err)
	}
	sealed, err := sealEnvelope(s.storeKey, storeMagic, plain, nil)
	if err != nil {
		return fmt.Errorf("store: encrypt: %w", err)
	}
	if snapshot {
		s.hourlySnapshot()
	}
	if err := s.writeAtomic(s.path(), sealed); err != nil {
		return fmt.Errorf("store: write: %w", err)
	}
	return nil
}

// writeAtomic writes data to path via path.tmp + fsync + rename + fsync(dir).
func (s *Store) writeAtomic(path string, data []byte) (err error) {
	tmp := path + tmpSuffix
	f, err := os.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, fileMode)
	if err != nil {
		return err
	}
	defer func() {
		if err != nil {
			_ = f.Close()
			_ = os.Remove(tmp)
		}
	}()
	if err = s.hook("write"); err != nil {
		return err
	}
	if _, err = f.Write(data); err != nil {
		return err
	}
	if err = s.hook("sync"); err != nil {
		return err
	}
	if err = f.Sync(); err != nil {
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	if err = s.hook("rename"); err != nil {
		return err
	}
	if err = os.Rename(tmp, path); err != nil {
		return err
	}
	return syncDir(filepath.Dir(path))
}

func syncDir(dir string) error {
	d, err := os.Open(dir)
	if err != nil {
		return err
	}
	defer d.Close()
	if err := d.Sync(); err != nil && !errors.Is(err, syscall.EINVAL) && !errors.Is(err, errors.ErrUnsupported) {
		return err // filesystems that cannot fsync directories report EINVAL; tolerate that
	}
	return nil
}

// --- envelope ---

// sealEnvelope returns magic || version || nonce || AES-GCM(plain), AAD = magic || version || extra.
func sealEnvelope(key, magic, plain, extraAAD []byte) ([]byte, error) {
	header := append(append([]byte{}, magic...), formatV1)
	sealed, err := crypt.Seal(key, plain, append(append([]byte{}, header...), extraAAD...))
	if err != nil {
		return nil, err
	}
	return append(header, sealed...), nil
}

// openEnvelope reverses sealEnvelope. Any failure is reported as ErrCorrupt.
func openEnvelope(key, magic, data, extraAAD []byte) ([]byte, error) {
	hl := len(magic) + 1
	if len(data) < hl || !bytes.Equal(data[:len(magic)], magic) {
		return nil, fmt.Errorf("%w: bad header", ErrCorrupt)
	}
	if data[len(magic)] != formatV1 {
		return nil, fmt.Errorf("%w: unsupported format version %d", ErrCorrupt, data[len(magic)])
	}
	aad := append(append([]byte{}, data[:hl]...), extraAAD...)
	plain, err := crypt.Open(key, data[hl:], aad)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrCorrupt, err)
	}
	return plain, nil
}

// --- snapshots ---

// hourlySnapshot copies the current store file to snapshots/store-YYYYMMDD-HH.fam before the
// first write of each hour and prunes old snapshots. Failures are not fatal (the next write
// retries): the write itself is still atomic and durable.
func (s *Store) hourlySnapshot() {
	hour := s.clock().Format("20060102-15")
	if hour == s.lastSnapHour {
		return
	}
	name := "store-" + hour + ".fam"
	if _, err := os.Stat(filepath.Join(s.dir, snapshotDir, name)); err == nil {
		s.lastSnapHour = hour // already taken (e.g. before a restart)
		return
	}
	if err := s.copyToSnapshot(name); err != nil {
		return
	}
	s.lastSnapHour = hour
	s.pruneSnapshots()
}

// copyToSnapshot copies the current store file (if any) into the snapshot directory.
func (s *Store) copyToSnapshot(name string) error {
	src, err := os.Open(s.path())
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	defer src.Close()
	data, err := io.ReadAll(src)
	if err != nil {
		return err
	}
	if err := s.hook("snapshot"); err != nil {
		return err
	}
	return s.writeAtomic(filepath.Join(s.dir, snapshotDir, name), data)
}

// eventSnapshotName returns a snapshot file name for an event (replace, premigrate) that does not
// exist yet. Two events within the same second must not overwrite each other's snapshot: the
// first one holds the state before the first restore/migration, which is the one worth keeping.
// The names still sort chronologically with the hourly ones.
func (s *Store) eventSnapshotName(kind string) string {
	t := s.clock()
	for i := 0; ; i++ {
		name := fmt.Sprintf("store-%s.%09d-%s.fam", t.Format("20060102-150405"), t.Nanosecond()+i, kind)
		if _, err := os.Stat(filepath.Join(s.dir, snapshotDir, name)); errors.Is(err, os.ErrNotExist) || i > 1000 {
			return name
		}
	}
}

// pruneSnapshots keeps the newest keepSnaps snapshot files (names sort chronologically).
func (s *Store) pruneSnapshots() {
	names, err := s.snapshotNames()
	if err != nil || len(names) <= keepSnaps {
		return
	}
	for _, n := range names[:len(names)-keepSnaps] {
		_ = os.Remove(filepath.Join(s.dir, snapshotDir, n))
	}
}

// snapshotNames returns the snapshot file names sorted oldest first.
func (s *Store) snapshotNames() ([]string, error) {
	matches, err := filepath.Glob(filepath.Join(s.dir, snapshotDir, "store-*.fam"))
	if err != nil {
		return nil, err
	}
	names := make([]string, len(matches))
	for i, m := range matches {
		names[i] = filepath.Base(m)
	}
	// Glob returns lexically sorted results; the timestamp format makes that chronological.
	return names, nil
}
