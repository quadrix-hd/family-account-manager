package store

import (
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/crypt"
)

// MaxMediaSize is the maximum size of one stored image (5 MB).
const MaxMediaSize = 5 << 20

var allowedMedia = map[string]bool{
	"image/png":  true,
	"image/jpeg": true,
	"image/webp": true,
	"image/gif":  true,
}

// SniffImage detects the content type of data with http.DetectContentType and reports whether it
// is an allowed image (PNG, JPEG, WEBP, GIF) of at most MaxMediaSize bytes. Never trust a
// client-provided content type; use this instead.
func SniffImage(data []byte) (mime string, ok bool) {
	if len(data) == 0 || len(data) > MaxMediaSize {
		return "", false
	}
	mime = http.DetectContentType(data)
	return mime, allowedMedia[mime]
}

// ValidMediaID reports whether id is 32 lowercase hex characters (16 random bytes). This also
// guarantees that the id is safe to use as a file name.
func ValidMediaID(id string) bool {
	if len(id) != 32 {
		return false
	}
	for i := 0; i < len(id); i++ {
		c := id[i]
		if !(c >= '0' && c <= '9' || c >= 'a' && c <= 'f') {
			return false
		}
	}
	return true
}

func (s *Store) mediaPath(id string) string { return filepath.Join(s.dir, mediaDir, id) }

// writeMediaFile encrypts data (AAD binds the ciphertext to its id) and writes it atomically.
func (s *Store) writeMediaFile(id string, data []byte) error {
	sealed, err := sealEnvelope(s.mediaKey, mediaMagic, data, []byte(id))
	if err != nil {
		return fmt.Errorf("store: encrypt media: %w", err)
	}
	if err := s.writeAtomic(s.mediaPath(id), sealed); err != nil {
		return fmt.Errorf("store: write media: %w", err)
	}
	return nil
}

func (s *Store) readMediaFile(id string) ([]byte, error) {
	raw, err := os.ReadFile(s.mediaPath(id))
	if errors.Is(err, os.ErrNotExist) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("store: read media: %w", err)
	}
	return openEnvelope(s.mediaKey, mediaMagic, raw, []byte(id))
}

// PutMedia encrypts and stores an image; mime must already be sniffed and allowed by the caller
// (it is checked again here). It also appends the Media entry to the document. Returns the new
// media id.
func (s *Store) PutMedia(data []byte, mime string) (string, error) {
	sniffed, ok := SniffImage(data)
	if !ok || sniffed != mime {
		return "", fmt.Errorf("%w: type or size not allowed", ErrInvalidMedia)
	}
	s.mediaMu.Lock()
	defer s.mediaMu.Unlock()

	id := crypt.RandomHex(16)
	if err := s.writeMediaFile(id, data); err != nil {
		return "", err
	}
	err := s.Update(func(d *Document) error {
		d.Media = append(d.Media, Media{ID: id, Mime: mime, Size: len(data), CreatedAt: s.clock().UTC()})
		return nil
	})
	if err != nil {
		_ = os.Remove(s.mediaPath(id))
		return "", err
	}
	return id, nil
}

// GetMedia returns decrypted media bytes and mime type, or ErrNotFound.
func (s *Store) GetMedia(id string) ([]byte, string, error) {
	if !ValidMediaID(id) {
		return nil, "", ErrNotFound
	}
	var mime string
	s.Read(func(d *Document) {
		if m := d.MediaByID(id); m != nil {
			mime = m.Mime
		}
	})
	if mime == "" {
		return nil, "", ErrNotFound
	}
	data, err := s.readMediaFile(id)
	if err != nil {
		return nil, "", err
	}
	return data, mime, nil
}

// ExportMedia returns all media (decrypted) keyed by id, for backups. Entries whose file is
// missing are skipped; a file that cannot be decrypted is an error.
func (s *Store) ExportMedia() (map[string][]byte, error) {
	var ids []string
	s.Read(func(d *Document) {
		for _, m := range d.Media {
			ids = append(ids, m.ID)
		}
	})
	out := make(map[string][]byte, len(ids))
	for _, id := range ids {
		if !ValidMediaID(id) {
			continue
		}
		data, err := s.readMediaFile(id)
		if errors.Is(err, ErrNotFound) {
			continue
		}
		if err != nil {
			return nil, fmt.Errorf("store: export media %s: %w", id, err)
		}
		out[id] = data
	}
	return out, nil
}

// GCMedia deletes media files and entries that are referenced by no person avatar / provider logo
// and are older than one hour (uploads in progress are kept). Files in the media directory without
// any entry (e.g. from an interrupted upload) are deleted once they are older than one hour.
// Returns the number of deleted media. Called by the server periodically.
func (s *Store) GCMedia() (int, error) {
	s.mediaMu.Lock()
	defer s.mediaMu.Unlock()

	cutoff := s.clock().Add(-mediaGCAge)
	var removed []string
	err := s.Update(func(d *Document) error {
		ref := d.referencedMedia()
		kept := make([]Media, 0, len(d.Media))
		for _, m := range d.Media {
			if !ref[m.ID] && m.CreatedAt.Before(cutoff) {
				removed = append(removed, m.ID)
				continue
			}
			kept = append(kept, m)
		}
		if len(removed) == 0 {
			return errNoChange
		}
		d.Media = kept
		return nil
	})
	if err != nil && !errors.Is(err, errNoChange) {
		return 0, err
	}
	for _, id := range removed {
		if ValidMediaID(id) {
			_ = os.Remove(s.mediaPath(id))
		}
	}

	keep := make(map[string]bool)
	s.Read(func(d *Document) {
		for _, m := range d.Media {
			keep[m.ID] = true
		}
	})
	return len(removed) + s.removeMediaFilesExcept(keep, mediaGCAge), nil
}

// errNoChange aborts an Update without writing.
var errNoChange = errors.New("store: no change")

// removeMediaFilesExcept deletes files in the media directory whose name is not in keep and whose
// modification time is older than minAge. Leftover tmp files are treated the same way.
// Returns the number of deleted media files (tmp files are not counted).
func (s *Store) removeMediaFilesExcept(keep map[string]bool, minAge time.Duration) int {
	entries, err := os.ReadDir(filepath.Join(s.dir, mediaDir))
	if err != nil {
		return 0
	}
	cutoff := s.clock().Add(-minAge)
	n := 0
	for _, e := range entries {
		name := e.Name()
		if e.IsDir() || keep[name] {
			continue
		}
		if minAge > 0 {
			info, err := e.Info()
			if err != nil || info.ModTime().After(cutoff) {
				continue
			}
		}
		if os.Remove(filepath.Join(s.dir, mediaDir, name)) == nil && ValidMediaID(name) {
			n++
		}
	}
	return n
}
