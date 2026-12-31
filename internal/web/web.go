// Package web serves the embedded single page application (the build output of web/, copied to
// internal/web/dist by the Docker build before `go build`).
package web

import (
	"bytes"
	"embed"
	"io/fs"
	"mime"
	"net/http"
	"path"
	"strings"
	"time"
)

//go:embed all:dist
var dist embed.FS

// placeholder is served when the SPA was not built into the binary.
const placeholder = `<!doctype html><html><head><meta charset="utf-8"><title>Family Account Manager</title></head>` +
	`<body><p>The web UI is not included in this build. Build web/ and copy web/dist to internal/web/dist.</p></body></html>`

// Handler serves static files from the embedded dist directory. Files under /assets/ (content
// hashed by Vite) are cached for a year; everything else, including index.html, is revalidated.
// Unknown paths without a file extension get index.html (client side routes). /api/* is never
// handled here.
func Handler() http.Handler { return newHandler(dist) }

func newHandler(fsys fs.FS) http.Handler {
	sub, err := fs.Sub(fsys, "dist")
	if err != nil {
		panic(err)
	}
	index, err := fs.ReadFile(sub, "index.html")
	if err != nil {
		index = []byte(placeholder)
	}
	return &spa{fs: sub, index: index}
}

type spa struct {
	fs    fs.FS
	index []byte
}

var startTime = time.Now()

func (h *spa) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	p := path.Clean("/" + r.URL.Path)
	if p == "/api" || strings.HasPrefix(p, "/api/") {
		http.NotFound(w, r)
		return
	}
	name := strings.TrimPrefix(p, "/")
	if name != "" && name != "index.html" && fs.ValidPath(name) {
		if b, err := fs.ReadFile(h.fs, name); err == nil {
			h.serveFile(w, r, name, b)
			return
		}
		// Missing static files must not be answered with index.html (wrong MIME, cache poisoning).
		if strings.HasPrefix(name, "assets/") || path.Ext(name) != "" {
			http.NotFound(w, r)
			return
		}
	}
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	http.ServeContent(w, r, "index.html", startTime, bytes.NewReader(h.index))
}

func (h *spa) serveFile(w http.ResponseWriter, r *http.Request, name string, b []byte) {
	if strings.HasPrefix(name, "assets/") {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	} else {
		w.Header().Set("Cache-Control", "no-cache")
	}
	if ct := mime.TypeByExtension(path.Ext(name)); ct != "" {
		w.Header().Set("Content-Type", ct)
	} else {
		w.Header().Set("Content-Type", "application/octet-stream")
	}
	http.ServeContent(w, r, name, startTime, bytes.NewReader(b))
}
