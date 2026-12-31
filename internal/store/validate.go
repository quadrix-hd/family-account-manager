package store

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/crypt"
)

// MaxSafeID is the largest entity ID: IDs travel through JavaScript numbers and the client-side
// vault binds ciphertexts to "account:<id>", so they must be exactly representable as float64.
const MaxSafeID = 1<<53 - 1

// ErrInvalidDocument is returned by Validate.
var ErrInvalidDocument = errors.New("store: invalid document")

// Validate checks the structural invariants the rest of the server relies on and that the HTTP API
// never violates: positive, JS-safe and unique IDs per entity type, unique non-empty usernames with
// well-formed password hashes, a usable TOTP secret where TOTP is enabled, and unique valid media
// ids. It is applied to documents that come from outside (backup restore) – a crafted document must
// not be able to plant duplicate IDs (which make lookups and deletes act on the wrong entity), IDs
// that overflow NextID, or users that can never log in.
func (d *Document) Validate() error {
	bad := func(format string, a ...any) error {
		return fmt.Errorf("%w: %s", ErrInvalidDocument, fmt.Sprintf(format, a...))
	}
	type idList struct {
		kind string
		ids  []int64
	}
	lists := []idList{{kind: "user"}, {kind: "category"}, {kind: "person"}, {kind: "provider"}, {kind: "account"}, {kind: "share"}}
	for _, u := range d.Users {
		lists[0].ids = append(lists[0].ids, u.ID)
	}
	for _, x := range d.Categories {
		lists[1].ids = append(lists[1].ids, x.ID)
	}
	for _, x := range d.Persons {
		lists[2].ids = append(lists[2].ids, x.ID)
	}
	for _, x := range d.Providers {
		lists[3].ids = append(lists[3].ids, x.ID)
	}
	for _, x := range d.Accounts {
		lists[4].ids = append(lists[4].ids, x.ID)
	}
	for _, x := range d.Shares {
		lists[5].ids = append(lists[5].ids, x.ID)
	}
	for _, l := range lists {
		seen := make(map[int64]bool, len(l.ids))
		for _, id := range l.ids {
			if id <= 0 || id > MaxSafeID {
				return bad("%s id %d out of range", l.kind, id)
			}
			if seen[id] {
				return bad("duplicate %s id %d", l.kind, id)
			}
			seen[id] = true
		}
	}
	names := make(map[string]bool, len(d.Users))
	for _, u := range d.Users {
		n := strings.ToLower(strings.TrimSpace(u.Username))
		if n == "" || names[n] {
			return bad("empty or duplicate username (user %d)", u.ID)
		}
		names[n] = true
		if crypt.CheckHash(u.PasswordHash) != nil {
			return bad("malformed or weak password hash (user %d)", u.ID)
		}
		if u.TOTP.Enabled && !crypt.ValidTOTPSecret(u.TOTP.Secret) {
			return bad("TOTP enabled without a valid secret (user %d)", u.ID)
		}
	}
	media := make(map[string]bool, len(d.Media))
	for _, m := range d.Media {
		if !ValidMediaID(m.ID) || media[m.ID] {
			return bad("invalid or duplicate media id")
		}
		media[m.ID] = true
	}
	return nil
}

// ExpireShares destroys the ciphertext of every share that can no longer be opened (expired,
// used up or revoked) and returns how many were cleared. The share rows stay for the UI.
func (d *Document) ExpireShares(now time.Time) int {
	n := 0
	for i := range d.Shares {
		sh := &d.Shares[i]
		if sh.Ciphertext != "" && !sh.Active(now) {
			sh.Ciphertext = "" // the salt is not secret and keeps "hasPassphrase" in the list
			n++
		}
	}
	return n
}

// ExpireShares runs Document.ExpireShares and persists the result if anything changed. Call it
// periodically so ciphertexts of expired links do not linger in the store (and its snapshots and
// backups) until someone tries to open them.
func (s *Store) ExpireShares(now time.Time) (int, error) {
	var n int
	err := s.Update(func(d *Document) error {
		n = d.ExpireShares(now)
		if n == 0 {
			return errNoChange
		}
		return nil
	})
	if errors.Is(err, errNoChange) {
		return 0, nil
	}
	return n, err
}
