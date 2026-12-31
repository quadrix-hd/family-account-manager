package migrate

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

// rowsServer serves the same results for every table/page (first page only, next=null).
func rowsServer(t *testing.T, results func(page int) any) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var page int
		_, _ = fmt.Sscanf(r.URL.Query().Get("page"), "%d", &page)
		_ = json.NewEncoder(w).Encode(results(page))
	}))
	t.Cleanup(srv.Close)
	return srv
}

func hOpts(srv *httptest.Server) Options {
	return Options{URL: srv.URL, Token: "t", HTTPClient: &http.Client{Transport: &http.Transport{Proxy: nil}},
		Tables: map[string]int64{"categories": 1, "persons": 2, "providers": 3, "accounts": 4}}
}

// Row IDs beyond 2^53-1 cannot be represented in JavaScript (the vault AAD "account:<id>" would be
// computed for a different id) and make NextID overflow. They must be rejected.
func TestRejectsUnsafeRowIDs(t *testing.T) {
	for _, id := range []string{"9007199254740992", "9223372036854775807"} {
		srv := rowsServer(t, func(int) any {
			return json.RawMessage(`{"next":null,"results":[{"id":` + id + `,"Name":"x"}]}`)
		})
		if _, err := FromBaserow(context.Background(), hOpts(srv)); !errors.Is(err, ErrResponse) {
			t.Errorf("id %s accepted: %v", id, err)
		}
	}
}

// A page with more rows than requested is a protocol violation (memory DoS vector).
func TestRejectsOversizedPage(t *testing.T) {
	srv := rowsServer(t, func(int) any {
		rows := make([]map[string]any, pageSize+1)
		for i := range rows {
			rows[i] = map[string]any{"id": i + 1}
		}
		return map[string]any{"next": nil, "results": rows}
	})
	if _, err := FromBaserow(context.Background(), hOpts(srv)); !errors.Is(err, ErrResponse) {
		t.Errorf("oversized page accepted: %v", err)
	}
}

// The total amount of data read from Baserow is bounded.
func TestTotalResponseBudget(t *testing.T) {
	big := strings.Repeat("x", 1<<20)
	var pages atomic.Int32
	srv := rowsServer(t, func(page int) any {
		pages.Add(1)
		rows := make([]map[string]any, 0, 20)
		for i := range 20 {
			rows = append(rows, map[string]any{"id": page*100 + i + 1, "Name": big})
		}
		return map[string]any{"next": "x", "results": rows}
	})
	o := hOpts(srv)
	if _, err := FromBaserow(context.Background(), o); !errors.Is(err, ErrResponse) {
		t.Fatalf("unbounded response accepted: %v", err)
	}
	if n := pages.Load(); int64(n)*20<<20 > maxTotalBytes+(64<<20) {
		t.Errorf("read %d pages (%d MiB) before giving up", n, n*20)
	}
}

// Image URLs from Baserow rows must not make the server fetch arbitrary hosts (SSRF); only the
// configured Baserow host is contacted.
func TestImageFetchStaysOnBaseHost(t *testing.T) {
	var foreign atomic.Int32
	other := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { foreign.Add(1) }))
	t.Cleanup(other.Close)
	f := newFake(t, "de")
	f.rows[tPersons] = []jrow{{"id": 3, "Name": "A", "Avatar": []jrow{{"name": "avatar_1.png", "url": other.URL + "/internal/admin"}}}}
	res, err := FromBaserow(context.Background(), f.opts("de"))
	if err != nil {
		t.Fatal(err)
	}
	if foreign.Load() != 0 {
		t.Errorf("server fetched a foreign host %d times", foreign.Load())
	}
	if res.Persons[0].Avatar == "" {
		t.Error("avatar not fetched from base host fallback")
	}
}

// Overlong text values are truncated so a malicious Baserow cannot plant multi-megabyte fields.
func TestLongFieldsTruncated(t *testing.T) {
	f := newFake(t, "de")
	f.rows[tCategories][0]["Name"] = strings.Repeat("ä", maxFieldRunes+100)
	res, err := FromBaserow(context.Background(), f.opts("de"))
	if err != nil {
		t.Fatal(err)
	}
	if n := len([]rune(res.Categories[0].Name)); n != maxFieldRunes {
		t.Errorf("name has %d runes", n)
	}
}
