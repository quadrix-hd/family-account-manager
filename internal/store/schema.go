package store

import (
	"encoding/json"
	"fmt"
)

// migration upgrades a raw document from version v to v+1. Migrations work on the raw JSON object
// so they can rename or restructure fields that no longer exist in the Go types.
type migration func(doc map[string]json.RawMessage) error

// migrations[v] upgrades schema version v to v+1. Version 0 means "no schemaVersion field"
// (pre-release documents), which is structurally identical to version 1.
var migrations = map[int]migration{
	0: func(map[string]json.RawMessage) error { return nil },
}

// DecodeDocument parses a plaintext JSON document (e.g. from a backup), applies schema
// migrations and normalizes it (empty slices instead of nil). It returns an error wrapping
// ErrCorrupt for malformed JSON and ErrNewerSchema for documents from a newer version.
func DecodeDocument(plain []byte) (*Document, error) {
	d, _, err := decodeDocument(plain)
	return d, err
}

func decodeDocument(plain []byte) (*Document, bool, error) {
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(plain, &raw); err != nil || raw == nil {
		return nil, false, fmt.Errorf("%w: invalid document JSON", ErrCorrupt)
	}
	version := 0
	if v, ok := raw["schemaVersion"]; ok {
		if err := json.Unmarshal(v, &version); err != nil {
			return nil, false, fmt.Errorf("%w: invalid schemaVersion", ErrCorrupt)
		}
	}
	if version > SchemaVersion {
		return nil, false, fmt.Errorf("%w: document version %d, supported %d", ErrNewerSchema, version, SchemaVersion)
	}
	if version < 0 {
		return nil, false, fmt.Errorf("%w: invalid schemaVersion %d", ErrCorrupt, version)
	}
	migrated := false
	for v := version; v < SchemaVersion; v++ {
		m, ok := migrations[v]
		if !ok {
			return nil, false, fmt.Errorf("store: no migration from schema version %d", v)
		}
		if err := m(raw); err != nil {
			return nil, false, fmt.Errorf("store: migrate schema %d→%d: %w", v, v+1, err)
		}
		migrated = true
	}
	if migrated {
		b, err := json.Marshal(raw)
		if err != nil {
			return nil, false, fmt.Errorf("store: re-encode migrated document: %w", err)
		}
		plain = b
	}
	var d Document
	if err := json.Unmarshal(plain, &d); err != nil {
		return nil, false, fmt.Errorf("%w: %v", ErrCorrupt, err)
	}
	d.SchemaVersion = SchemaVersion
	d.normalize()
	return &d, migrated, nil
}
