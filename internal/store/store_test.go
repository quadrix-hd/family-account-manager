package store

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/quadrix-hd/family-account-manager/internal/crypt"
)

func testKey(b byte) []byte { return bytes.Repeat([]byte{b}, crypt.KeySize) }

func openTest(t *testing.T, dir string) *Store {
	t.Helper()
	s, err := Open(dir, testKey(1))
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	t.Cleanup(func() { _ = s.Close() })
	return s
}

func pngBytes(t *testing.T) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 2, 2))
	img.Set(0, 0, color.RGBA{255, 0, 0, 255})
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func ptr[T any](v T) *T { return &v }

func TestNewDocumentDefaults(t *testing.T) {
	d := NewDocument()
	if d.SchemaVersion != SchemaVersion || d.Settings.AppName != "Family Accounts" || d.Settings.AutoLockMinutes != 15 {
		t.Fatalf("unexpected defaults: %+v", d.Settings)
	}
	b, _ := json.Marshal(d)
	if bytes.Contains(b, []byte("null,")) && !bytes.Contains(b, []byte(`"vault":null`)) {
		t.Fatalf("nil slices in JSON: %s", b)
	}
	for _, k := range []string{`"users":[]`, `"accounts":[]`, `"completenessIgnore":[]`, `"audit":[]`, `"vault":null`} {
		if !bytes.Contains(b, []byte(k)) {
			t.Errorf("JSON lacks %s: %s", k, b)
		}
	}
}

func TestOpenCreatesFilesWithPermissions(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "data")
	openTest(t, dir)
	for p, want := range map[string]os.FileMode{
		dir:                             0o700,
		filepath.Join(dir, "snapshots"): 0o700,
		filepath.Join(dir, "media"):     0o700,
		filepath.Join(dir, "store.fam"): 0o600,
	} {
		fi, err := os.Stat(p)
		if err != nil {
			t.Fatal(err)
		}
		if fi.Mode().Perm() != want {
			t.Errorf("%s: mode %o, want %o", p, fi.Mode().Perm(), want)
		}
	}
	raw, _ := os.ReadFile(filepath.Join(dir, "store.fam"))
	if !bytes.HasPrefix(raw, []byte("FAMSTORE\x01")) {
		t.Fatalf("bad header %q", raw[:9])
	}
	if bytes.Contains(raw, []byte("Family Accounts")) {
		t.Fatal("store file is not encrypted")
	}
}

func TestUpdatePersistsAndReloads(t *testing.T) {
	dir := t.TempDir()
	s := openTest(t, dir)
	err := s.Update(func(d *Document) error {
		d.Accounts = append(d.Accounts, Account{ID: d.NextID("account"), Name: "Mail", PersonID: ptr(int64(3))})
		d.Settings.AppName = "Müller"
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	_ = s.Close()

	s2 := openTest(t, dir)
	s2.Read(func(d *Document) {
		a := d.AccountByID(1)
		if a == nil || a.Name != "Mail" || *a.PersonID != 3 || d.Settings.AppName != "Müller" {
			t.Fatalf("reloaded wrong state: %+v", d.Accounts)
		}
	})
}

func TestWrongKeyIsCorrupt(t *testing.T) {
	dir := t.TempDir()
	s := openTest(t, dir)
	_ = s.Close()
	_, err := Open(dir, testKey(2))
	if !errors.Is(err, ErrCorrupt) {
		t.Fatalf("want ErrCorrupt, got %v", err)
	}
}

func TestTamperedFileIsCorrupt(t *testing.T) {
	dir := t.TempDir()
	s := openTest(t, dir)
	_ = s.Close()
	p := filepath.Join(dir, "store.fam")
	raw, _ := os.ReadFile(p)
	for _, mutate := range []func([]byte) []byte{
		func(b []byte) []byte { b[len(b)-1] ^= 1; return b }, // ciphertext/tag
		func(b []byte) []byte { b[8] = 2; return b },         // version byte
		func(b []byte) []byte { b[0] = 'X'; return b },       // magic
		func(b []byte) []byte { return b[:20] },              // truncated
	} {
		b := mutate(append([]byte{}, raw...))
		if err := os.WriteFile(p, b, 0o600); err != nil {
			t.Fatal(err)
		}
		if _, err := Open(dir, testKey(1)); !errors.Is(err, ErrCorrupt) {
			t.Fatalf("want ErrCorrupt, got %v", err)
		}
	}
}

func TestInvalidKeyLength(t *testing.T) {
	if _, err := Open(t.TempDir(), []byte("short")); err == nil {
		t.Fatal("expected error")
	}
}

func TestDirLock(t *testing.T) {
	dir := t.TempDir()
	s := openTest(t, dir)
	if _, err := Open(dir, testKey(1)); !errors.Is(err, ErrLocked) {
		t.Fatalf("want ErrLocked, got %v", err)
	}
	_ = s.Close()
	s2, err := Open(dir, testKey(1))
	if err != nil {
		t.Fatalf("reopen after close: %v", err)
	}
	_ = s2.Close()
}

func TestUpdateErrorRollsBack(t *testing.T) {
	s := openTest(t, t.TempDir())
	boom := errors.New("boom")
	err := s.Update(func(d *Document) error {
		d.Settings.AppName = "changed"
		d.Categories = append(d.Categories, Category{ID: 1})
		return boom
	})
	if !errors.Is(err, boom) {
		t.Fatalf("got %v", err)
	}
	s.Read(func(d *Document) {
		if d.Settings.AppName != DefaultAppName || len(d.Categories) != 0 {
			t.Fatal("change leaked into state")
		}
	})
}

func TestWriteFailureRollsBack(t *testing.T) {
	for _, stage := range []string{"write", "sync", "rename"} {
		t.Run(stage, func(t *testing.T) {
			dir := t.TempDir()
			s := openTest(t, dir)
			if err := s.Update(func(d *Document) error { d.Settings.AppName = "v1"; return nil }); err != nil {
				t.Fatal(err)
			}
			injected := errors.New("disk on fire")
			s.failHook = func(st string) error {
				if st == stage {
					return injected
				}
				return nil
			}
			err := s.Update(func(d *Document) error { d.Settings.AppName = "v2"; return nil })
			if !errors.Is(err, injected) {
				t.Fatalf("want injected error, got %v", err)
			}
			s.Read(func(d *Document) {
				if d.Settings.AppName != "v1" {
					t.Fatalf("memory not rolled back: %q", d.Settings.AppName)
				}
			})
			if _, err := os.Stat(filepath.Join(dir, "store.fam.tmp")); !errors.Is(err, os.ErrNotExist) {
				t.Fatal("tmp file left behind")
			}
			s.failHook = nil
			_ = s.Close()
			s2 := openTest(t, dir)
			s2.Read(func(d *Document) {
				if d.Settings.AppName != "v1" {
					t.Fatalf("disk state %q, want v1", d.Settings.AppName)
				}
			})
		})
	}
}

func TestLeftoverTmpIgnored(t *testing.T) {
	dir := t.TempDir()
	s := openTest(t, dir)
	_ = s.Update(func(d *Document) error { d.Settings.AppName = "good"; return nil })
	_ = s.Close()
	// Simulate a crash in the middle of writing the tmp file.
	if err := os.WriteFile(filepath.Join(dir, "store.fam.tmp"), []byte("FAMSTORE\x01garbage"), 0o600); err != nil {
		t.Fatal(err)
	}
	s2 := openTest(t, dir)
	s2.Read(func(d *Document) {
		if d.Settings.AppName != "good" {
			t.Fatal("wrong state")
		}
	})
	if _, err := os.Stat(filepath.Join(dir, "store.fam.tmp")); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("tmp not cleaned")
	}
}

func TestUpdateDeepCopy(t *testing.T) {
	s := openTest(t, t.TempDir())
	_ = s.Update(func(d *Document) error {
		d.Persons = append(d.Persons, Person{ID: 1, Emails: []string{"a@x"}})
		d.Accounts = append(d.Accounts, Account{ID: 1, PersonID: ptr(int64(1)), PasswordStatus: ptr("known")})
		return nil
	})
	_ = s.Update(func(d *Document) error {
		d.Persons[0].Emails[0] = "changed"
		*d.Accounts[0].PersonID = 99
		*d.Accounts[0].PasswordStatus = "unknown"
		return errors.New("abort")
	})
	s.Read(func(d *Document) {
		if d.Persons[0].Emails[0] != "a@x" || *d.Accounts[0].PersonID != 1 || *d.Accounts[0].PasswordStatus != "known" {
			t.Fatal("aborted update mutated shared memory")
		}
	})
	snap := s.Snapshot()
	snap.Persons[0].Emails[0] = "mut"
	s.Read(func(d *Document) {
		if d.Persons[0].Emails[0] != "a@x" {
			t.Fatal("Snapshot shares memory")
		}
	})
}

func TestCloneDeep(t *testing.T) {
	now := time.Now()
	d := NewDocument()
	d.Users = []User{{ID: 1, TOTP: TOTP{RecoveryCodes: []string{"x"}}}}
	d.Providers = []Provider{{ID: 1, CategoryID: ptr(int64(1))}}
	d.Shares = []Share{{ID: 1, AccountID: ptr(int64(1)), ExpiresAt: &now, MaxViews: ptr(3), LastViewedAt: &now}}
	d.Vault = &VaultMeta{V: 1}
	d.Audit = []AuditEvent{{UserID: ptr(int64(1))}}
	d.Settings.CompletenessIgnore = []string{"owner"}
	c := d.Clone()
	c.Users[0].TOTP.RecoveryCodes[0] = "y"
	*c.Providers[0].CategoryID = 2
	*c.Shares[0].MaxViews = 9
	*c.Shares[0].ExpiresAt = now.Add(time.Hour)
	c.Vault.V = 2
	*c.Audit[0].UserID = 5
	c.Settings.CompletenessIgnore[0] = "x"
	if d.Users[0].TOTP.RecoveryCodes[0] != "x" || *d.Providers[0].CategoryID != 1 || *d.Shares[0].MaxViews != 3 ||
		!d.Shares[0].ExpiresAt.Equal(now) || d.Vault.V != 1 || *d.Audit[0].UserID != 1 || d.Settings.CompletenessIgnore[0] != "owner" {
		t.Fatal("Clone is not deep")
	}
	if (*Document)(nil).Clone() != nil {
		t.Fatal("nil clone")
	}
}

func TestConcurrentUpdateRead(t *testing.T) {
	s := openTest(t, t.TempDir())
	const workers, perWorker = 8, 15
	var wg sync.WaitGroup
	for w := 0; w < workers; w++ {
		wg.Add(2)
		go func() {
			defer wg.Done()
			for i := 0; i < perWorker; i++ {
				err := s.Update(func(d *Document) error {
					d.Categories = append(d.Categories, Category{ID: d.NextID("category"), Name: "c"})
					return nil
				})
				if err != nil {
					t.Error(err)
					return
				}
			}
		}()
		go func() {
			defer wg.Done()
			for i := 0; i < perWorker; i++ {
				s.Read(func(d *Document) {
					seen := map[int64]bool{}
					for _, c := range d.Categories {
						if seen[c.ID] {
							t.Error("duplicate id")
						}
						seen[c.ID] = true
					}
				})
				_ = s.Snapshot()
			}
		}()
	}
	wg.Wait()
	s.Read(func(d *Document) {
		if len(d.Categories) != workers*perWorker {
			t.Fatalf("got %d categories", len(d.Categories))
		}
		if d.NextID("category") != workers*perWorker+1 {
			t.Fatal("NextID wrong")
		}
	})
}

func TestHourlySnapshotsAndRotation(t *testing.T) {
	dir := t.TempDir()
	s := openTest(t, dir)
	clock := time.Date(2026, 12, 31, 0, 30, 0, 0, time.UTC)
	s.now = func() time.Time { return clock }

	// Two writes in the same hour → one snapshot.
	for i := 0; i < 2; i++ {
		if err := s.Update(func(d *Document) error { d.Settings.AppName = fmt.Sprint("a", i); return nil }); err != nil {
			t.Fatal(err)
		}
	}
	names, _ := s.snapshotNames()
	if len(names) != 1 || names[0] != "store-20261231-00.fam" {
		t.Fatalf("snapshots: %v", names)
	}
	// The snapshot holds the state before the first write of the hour and is decryptable.
	raw, _ := os.ReadFile(filepath.Join(dir, "snapshots", names[0]))
	plain, err := openEnvelope(s.storeKey, storeMagic, raw, nil)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Contains(plain, []byte(`"appName":"Family Accounts"`)) {
		t.Fatalf("snapshot has wrong state: %s", plain)
	}
	if fi, _ := os.Stat(filepath.Join(dir, "snapshots", names[0])); fi.Mode().Perm() != 0o600 {
		t.Fatal("snapshot mode")
	}

	for h := 1; h <= 60; h++ {
		clock = clock.Add(time.Hour)
		if err := s.Update(func(d *Document) error { d.Settings.AppName = "x"; return nil }); err != nil {
			t.Fatal(err)
		}
	}
	names, _ = s.snapshotNames()
	if len(names) != 48 {
		t.Fatalf("kept %d snapshots, want 48", len(names))
	}
	if names[len(names)-1] != clock.Format("store-20060102-15.fam") {
		t.Fatalf("newest snapshot %s", names[len(names)-1])
	}

	// Snapshot failure does not block the write.
	clock = clock.Add(time.Hour)
	s.failHook = func(st string) error {
		if st == "snapshot" {
			return errors.New("no space for snapshot")
		}
		return nil
	}
	if err := s.Update(func(d *Document) error { d.Settings.AppName = "y"; return nil }); err != nil {
		t.Fatalf("write failed because of snapshot: %v", err)
	}
	s.failHook = nil
	if err := s.Update(func(d *Document) error { d.Settings.AppName = "z"; return nil }); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(dir, "snapshots", clock.Format("store-20060102-15.fam"))); err != nil {
		t.Fatal("snapshot not retried after failure")
	}
}

func TestMediaRoundtrip(t *testing.T) {
	dir := t.TempDir()
	s := openTest(t, dir)
	img := pngBytes(t)
	id, err := s.PutMedia(img, "image/png")
	if err != nil {
		t.Fatal(err)
	}
	if !ValidMediaID(id) {
		t.Fatalf("bad id %q", id)
	}
	raw, _ := os.ReadFile(filepath.Join(dir, "media", id))
	if !bytes.HasPrefix(raw, []byte("FAMMEDIA\x01")) || bytes.Contains(raw, img[:16]) {
		t.Fatal("media not encrypted with FAMMEDIA envelope")
	}
	data, mime, err := s.GetMedia(id)
	if err != nil || mime != "image/png" || !bytes.Equal(data, img) {
		t.Fatalf("GetMedia: %v %s", err, mime)
	}
	// Swapping two media files is detected (AAD binds id).
	id2, _ := s.PutMedia(img, "image/png")
	raw2, _ := os.ReadFile(filepath.Join(dir, "media", id2))
	_ = os.WriteFile(filepath.Join(dir, "media", id), raw2, 0o600)
	if _, _, err := s.GetMedia(id); !errors.Is(err, ErrCorrupt) {
		t.Fatalf("swapped media: %v", err)
	}

	for _, bad := range []string{"", "../store.fam", strings.Repeat("A", 32), "nonexistent"} {
		if _, _, err := s.GetMedia(bad); !errors.Is(err, ErrNotFound) {
			t.Errorf("GetMedia(%q): %v", bad, err)
		}
	}
	if _, err := s.PutMedia([]byte("<html>not an image</html>"), "image/png"); !errors.Is(err, ErrInvalidMedia) {
		t.Fatalf("html accepted: %v", err)
	}
	if _, err := s.PutMedia(img, "image/gif"); !errors.Is(err, ErrInvalidMedia) {
		t.Fatal("mime mismatch accepted")
	}
	big := append(append([]byte{}, img...), make([]byte, MaxMediaSize)...)
	if _, err := s.PutMedia(big, "image/png"); !errors.Is(err, ErrInvalidMedia) {
		t.Fatal("oversized accepted")
	}
}

func TestExportMediaCorruptIsError(t *testing.T) {
	dir := t.TempDir()
	s := openTest(t, dir)
	id, _ := s.PutMedia(pngBytes(t), "image/png")
	all, err := s.ExportMedia()
	if err != nil || len(all) != 1 {
		t.Fatalf("export: %v %d", err, len(all))
	}
	_ = os.WriteFile(filepath.Join(dir, "media", id), []byte("FAMMEDIA\x01xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"), 0o600)
	if _, err := s.ExportMedia(); !errors.Is(err, ErrCorrupt) {
		t.Fatalf("want ErrCorrupt, got %v", err)
	}
}

func TestPutMediaWriteFailureCleansUp(t *testing.T) {
	dir := t.TempDir()
	s := openTest(t, dir)
	calls := 0
	s.failHook = func(st string) error {
		if st == "rename" {
			calls++
			if calls >= 2 { // first rename: media file; then snapshot (non-fatal) and store
				return errors.New("fail")
			}
		}
		return nil
	}
	if _, err := s.PutMedia(pngBytes(t), "image/png"); err == nil {
		t.Fatal("expected error")
	}
	entries, _ := os.ReadDir(filepath.Join(dir, "media"))
	if len(entries) != 0 {
		t.Fatalf("media file left behind: %v", entries)
	}
	s.Read(func(d *Document) {
		if len(d.Media) != 0 {
			t.Fatal("media entry left behind")
		}
	})
}

func TestGCMedia(t *testing.T) {
	dir := t.TempDir()
	s := openTest(t, dir)
	img := pngBytes(t)
	used, _ := s.PutMedia(img, "image/png")
	orphan, _ := s.PutMedia(img, "image/png")
	_ = s.Update(func(d *Document) error {
		d.Persons = append(d.Persons, Person{ID: 1, Avatar: used})
		return nil
	})
	// Stray file without entry (interrupted upload) with an old mtime.
	stray := crypt.RandomHex(16)
	strayPath := filepath.Join(dir, "media", stray)
	_ = os.WriteFile(strayPath, []byte("x"), 0o600)
	old := time.Now().Add(-2 * time.Hour)
	_ = os.Chtimes(strayPath, old, old)

	// Nothing is old enough yet except the stray file.
	n, err := s.GCMedia()
	if err != nil || n != 1 {
		t.Fatalf("GC #1: n=%d err=%v", n, err)
	}

	later := time.Now().Add(2 * time.Hour)
	s.now = func() time.Time { return later }
	fresh, _ := s.PutMedia(img, "image/png") // created "now" → kept
	n, err = s.GCMedia()
	if err != nil || n != 1 {
		t.Fatalf("GC #2: n=%d err=%v", n, err)
	}
	if _, err := os.Stat(filepath.Join(dir, "media", orphan)); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("orphan file not deleted")
	}
	for _, id := range []string{used, fresh} {
		if _, _, err := s.GetMedia(id); err != nil {
			t.Fatalf("media %s lost: %v", id, err)
		}
	}
	if _, _, err := s.GetMedia(orphan); !errors.Is(err, ErrNotFound) {
		t.Fatal("orphan entry kept")
	}
	// Idempotent, no write when nothing changes.
	if n, err := s.GCMedia(); err != nil || n != 0 {
		t.Fatalf("GC #3: n=%d err=%v", n, err)
	}
}

func TestReplace(t *testing.T) {
	dir := t.TempDir()
	s := openTest(t, dir)
	img := pngBytes(t)
	oldID, _ := s.PutMedia(img, "image/png")
	_ = s.Update(func(d *Document) error {
		d.Accounts = append(d.Accounts, Account{ID: 1, Name: "old"})
		return nil
	})

	newID := crypt.RandomHex(16)
	nd := NewDocument()
	nd.Accounts = []Account{{ID: 42, Name: "new"}}
	nd.Persons = []Person{{ID: 7, Avatar: newID}}
	nd.Persons[0].Emails = nil
	if err := s.Replace(nd, map[string][]byte{newID: img}); err != nil {
		t.Fatal(err)
	}
	s.Read(func(d *Document) {
		if d.AccountByID(42) == nil || d.AccountByID(1) != nil || d.MediaByID(newID) == nil || d.Persons[0].Emails == nil {
			t.Fatal("replace did not swap document")
		}
	})
	if _, err := os.Stat(filepath.Join(dir, "media", oldID)); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("old media not removed")
	}
	if data, mime, err := s.GetMedia(newID); err != nil || mime != "image/png" || !bytes.Equal(data, img) {
		t.Fatalf("new media: %v", err)
	}
	names, _ := s.snapshotNames()
	found := false
	for _, n := range names {
		if strings.HasSuffix(n, "-replace.fam") {
			found = true
		}
	}
	if !found {
		t.Fatalf("no pre-replace snapshot: %v", names)
	}

	// Invalid media rejects the whole replace.
	if err := s.Replace(NewDocument(), map[string][]byte{"../x": img}); !errors.Is(err, ErrInvalidMedia) {
		t.Fatalf("bad id: %v", err)
	}
	if err := s.Replace(NewDocument(), map[string][]byte{crypt.RandomHex(16): []byte("<svg/>")}); !errors.Is(err, ErrInvalidMedia) {
		t.Fatalf("svg: %v", err)
	}

	// Write failure keeps old state and removes the newly written media.
	failID := crypt.RandomHex(16)
	renames := 0
	s.failHook = func(st string) error {
		if st == "rename" {
			renames++
			if renames == 3 { // media, snapshot, store
				return errors.New("fail")
			}
		}
		return nil
	}
	if err := s.Replace(NewDocument(), map[string][]byte{failID: img}); err == nil {
		t.Fatal("expected failure")
	}
	s.failHook = nil
	if _, err := os.Stat(filepath.Join(dir, "media", failID)); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("media of failed replace left behind")
	}
	s.Read(func(d *Document) {
		if d.AccountByID(42) == nil {
			t.Fatal("state lost after failed replace")
		}
	})
	if _, _, err := s.GetMedia(newID); err != nil {
		t.Fatal("existing media lost after failed replace")
	}
}

func TestClosed(t *testing.T) {
	s := openTest(t, t.TempDir())
	_ = s.Close()
	if err := s.Update(func(*Document) error { return nil }); !errors.Is(err, ErrClosed) {
		t.Fatalf("got %v", err)
	}
	if err := s.Close(); err != nil {
		t.Fatal("double close")
	}
}

func TestSchemaMigrationAndNewer(t *testing.T) {
	// Version 0 (no field) migrates to 1.
	d, migrated, err := decodeDocument([]byte(`{"settings":{"appName":"x"},"accounts":null}`))
	if err != nil || !migrated || d.SchemaVersion != 1 || d.Accounts == nil {
		t.Fatalf("migration: %v %v %+v", err, migrated, d)
	}
	if _, err := DecodeDocument([]byte(`{"schemaVersion":99}`)); !errors.Is(err, ErrNewerSchema) {
		t.Fatalf("newer: %v", err)
	}
	if _, err := DecodeDocument([]byte(`not json`)); !errors.Is(err, ErrCorrupt) {
		t.Fatalf("garbage: %v", err)
	}

	// A migrated file on disk is rewritten and a pre-migration snapshot is kept.
	dir := t.TempDir()
	s := openTest(t, dir)
	sealed, _ := sealEnvelope(s.storeKey, storeMagic, []byte(`{"settings":{"appName":"legacy"}}`), nil)
	_ = s.Close()
	_ = os.WriteFile(filepath.Join(dir, "store.fam"), sealed, 0o600)
	s2 := openTest(t, dir)
	s2.Read(func(d *Document) {
		if d.Settings.AppName != "legacy" || d.SchemaVersion != 1 {
			t.Fatal("legacy doc not loaded")
		}
	})
	names, _ := s2.snapshotNames()
	if len(names) != 1 || !strings.HasSuffix(names[0], "-premigrate.fam") {
		t.Fatalf("snapshots: %v", names)
	}
}

func TestDocumentHelpers(t *testing.T) {
	d := NewDocument()
	if d.NextID("account") != 1 || d.NextID("bogus") != 0 {
		t.Fatal("NextID on empty")
	}
	d.Users = []User{{ID: 3, Username: "Admin"}}
	d.Categories = []Category{{ID: 5}}
	d.Persons = []Person{{ID: 2}}
	d.Providers = []Provider{{ID: 9}}
	d.Shares = []Share{{ID: 4}}
	d.Accounts = []Account{{ID: 10}, {ID: 2}}
	if d.NextID("account") != 11 || d.NextID("user") != 4 || d.NextID("category") != 6 ||
		d.NextID("person") != 3 || d.NextID("provider") != 10 || d.NextID("share") != 5 {
		t.Fatal("NextID")
	}
	if d.UserByName(" admin ") == nil || d.UserByName("ADMIN").ID != 3 || d.UserByName("") != nil || d.UserByName("x") != nil {
		t.Fatal("UserByName")
	}
	d.AccountByID(2).Name = "via pointer"
	if d.Accounts[1].Name != "via pointer" {
		t.Fatal("pointer not into document")
	}
	if d.UserByID(3) == nil || d.CategoryByID(5) == nil || d.PersonByID(2) == nil || d.ProviderByID(9) == nil ||
		d.ShareByID(4) == nil || d.AccountByID(99) != nil || d.ShareByID(1) != nil {
		t.Fatal("ByID")
	}
	for i := 0; i < MaxAuditEvents+10; i++ {
		d.AddAudit(AuditEvent{Event: fmt.Sprint(i)})
	}
	if len(d.Audit) != MaxAuditEvents || d.Audit[0].Event != "10" || d.Audit[len(d.Audit)-1].At.IsZero() {
		t.Fatalf("audit trim: len=%d first=%s", len(d.Audit), d.Audit[0].Event)
	}
}

func TestSniffImage(t *testing.T) {
	if m, ok := SniffImage(pngBytes(t)); !ok || m != "image/png" {
		t.Fatal("png")
	}
	gif := []byte("GIF89a\x01\x00\x01\x00\x00\x00\x00;")
	if m, ok := SniffImage(gif); !ok || m != "image/gif" {
		t.Fatal("gif")
	}
	for _, bad := range [][]byte{nil, []byte("<svg xmlns='http://www.w3.org/2000/svg'/>"), []byte("%PDF-1.4")} {
		if _, ok := SniffImage(bad); ok {
			t.Fatalf("accepted %q", bad)
		}
	}
}
