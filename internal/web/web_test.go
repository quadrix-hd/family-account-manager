package web

import (
	"net/http/httptest"
	"testing"
	"testing/fstest"
)

func TestSPA(t *testing.T) {
	fsys := fstest.MapFS{
		"dist/index.html":      {Data: []byte("<html>app</html>")},
		"dist/assets/app-1.js": {Data: []byte("console.log(1)")},
		"dist/theme-init.js":   {Data: []byte("x")},
	}
	h := newHandler(fsys)
	tests := []struct {
		method, path string
		status       int
		cache, ctype string
	}{
		{"GET", "/", 200, "no-cache", "text/html; charset=utf-8"},
		{"GET", "/accounts/12", 200, "no-cache", "text/html; charset=utf-8"},
		{"GET", "/assets/app-1.js", 200, "public, max-age=31536000, immutable", "text/javascript; charset=utf-8"},
		{"GET", "/theme-init.js", 200, "no-cache", "text/javascript; charset=utf-8"},
		{"GET", "/assets/missing.js", 404, "", ""},
		{"GET", "/missing.png", 404, "", ""},
		{"GET", "/api/x", 404, "", ""},
		{"GET", "/../../etc/passwd", 200, "no-cache", "text/html; charset=utf-8"}, // cleaned, falls back to index
		{"POST", "/", 405, "", ""},
	}
	for _, tt := range tests {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(tt.method, tt.path, nil))
		if w.Code != tt.status {
			t.Errorf("%s %s: status %d", tt.method, tt.path, w.Code)
			continue
		}
		if tt.cache != "" && w.Header().Get("Cache-Control") != tt.cache {
			t.Errorf("%s: cache %q", tt.path, w.Header().Get("Cache-Control"))
		}
		if tt.ctype != "" && w.Header().Get("Content-Type") != tt.ctype {
			t.Errorf("%s: content type %q", tt.path, w.Header().Get("Content-Type"))
		}
	}
}

func TestPlaceholderWithoutBuild(t *testing.T) {
	h := newHandler(fstest.MapFS{"dist/.gitkeep": {}})
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", "/", nil))
	if w.Code != 200 {
		t.Fatal(w.Code)
	}
}
