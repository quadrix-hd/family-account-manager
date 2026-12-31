package auth

import (
	"net"
	"net/http"
	"net/netip"
	"strings"
)

// ClientIP returns the client address of r. With hops == 0 the socket address is used. Otherwise
// X-Forwarded-For is read from the right: each trusted proxy appends the address it received the
// request from, so the entry at position len-hops is the address seen by the outermost trusted proxy.
// Anything further left is client controlled and ignored. If the header has fewer entries than
// hops or contains an invalid entry at that position, the socket address is used.
func ClientIP(r *http.Request, hops int) string {
	remote := remoteIP(r.RemoteAddr)
	if hops <= 0 {
		return remote
	}
	var parts []string
	for _, h := range r.Header.Values("X-Forwarded-For") {
		for _, p := range strings.Split(h, ",") {
			if p = strings.TrimSpace(p); p != "" {
				parts = append(parts, p)
			}
		}
	}
	if len(parts) < hops {
		return remote
	}
	if ip, ok := parseIP(parts[len(parts)-hops]); ok {
		return ip
	}
	return remote
}

// IsHTTPS reports whether the original request used HTTPS: TLS on the socket, or (only with trusted
// proxies) X-Forwarded-Proto set to https by the nearest proxy (rightmost value).
func IsHTTPS(r *http.Request, hops int) bool {
	if r.TLS != nil {
		return true
	}
	if hops <= 0 {
		return false
	}
	vals := r.Header.Values("X-Forwarded-Proto")
	if len(vals) == 0 {
		return false
	}
	last := vals[len(vals)-1]
	if i := strings.LastIndexByte(last, ','); i >= 0 {
		last = last[i+1:]
	}
	return strings.EqualFold(strings.TrimSpace(last), "https")
}

func remoteIP(addr string) string {
	host, _, err := net.SplitHostPort(addr)
	if err != nil {
		host = addr
	}
	if ip, ok := parseIP(host); ok {
		return ip
	}
	return "unknown"
}

func parseIP(s string) (string, bool) {
	s = strings.TrimSpace(s)
	// some proxies add ports ("1.2.3.4:5678", "[::1]:80")
	if ap, err := netip.ParseAddrPort(s); err == nil {
		return ap.Addr().Unmap().String(), true
	}
	s = strings.TrimSuffix(strings.TrimPrefix(s, "["), "]")
	a, err := netip.ParseAddr(s)
	if err != nil {
		return "", false
	}
	return a.Unmap().WithZone("").String(), true
}
