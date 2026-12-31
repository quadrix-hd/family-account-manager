package main

import (
	"context"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/auth"
	"github.com/quadrix-hd/family-account-manager/internal/crypt"
	"github.com/quadrix-hd/family-account-manager/internal/store"
)

func TestHousekeepExpiresSharesAndSessions(t *testing.T) {
	key, _ := crypt.ParseMasterKey(crypt.NewMasterKey())
	st, err := store.Open(t.TempDir(), key)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	now := time.Now().UTC()
	past, future := now.Add(-time.Minute), now.Add(time.Hour)
	err = st.Update(func(d *store.Document) error {
		d.Users = []store.User{{ID: 1, Username: "admin"}}
		d.Shares = []store.Share{
			{ID: 1, TokenHash: "a", Ciphertext: "v1.x", ExpiresAt: &past, CreatedAt: now},
			{ID: 2, TokenHash: "b", Ciphertext: "v1.y", ExpiresAt: &future, CreatedAt: now},
		}
		d.Sessions = []store.Session{{ID: "s", TokenHash: "h", UserID: 1, CreatedAt: past, LastSeenAt: past, ExpiresAt: past}}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	a := auth.New(st, auth.Options{})
	housekeep(context.Background(), slog.New(slog.NewTextHandler(io.Discard, nil)), st, a, now)
	st.Read(func(d *store.Document) {
		if d.Shares[0].Ciphertext != "" {
			t.Error("ciphertext of expired share kept")
		}
		if d.Shares[1].Ciphertext == "" {
			t.Error("active share destroyed")
		}
		if len(d.Sessions) != 0 {
			t.Error("expired session kept")
		}
	})
}
