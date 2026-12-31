package auth

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"
)

// A flood of junk keys (e.g. thousands of usernames from rotating IPs) must not lift an existing
// lockout. Before the fix the limiter cleared its whole table when it reached maxKeys.
func TestLockoutSurvivesKeyFlood(t *testing.T) {
	for _, failClosed := range []bool{false, true} {
		l := NewLimiter(3, time.Minute)
		l.failClosed = failClosed
		l.maxKeys = 100
		for i := 0; i < 3; i++ {
			l.Hit("u:admin")
		}
		for i := 0; i < 5000; i++ {
			l.Hit(fmt.Sprintf("u:junk%d", i))
		}
		if ok, _ := l.Check("u:admin"); ok {
			t.Fatalf("failClosed=%v: lockout lifted by key flood", failClosed)
		}
		if len(l.m) > l.maxKeys {
			t.Fatalf("table grew to %d", len(l.m))
		}
		// a not yet blocked key with several failures is not the first to be evicted either
		l2 := NewLimiter(10, time.Minute)
		l2.failClosed = failClosed
		l2.maxKeys = 100
		for i := 0; i < 9; i++ {
			l2.Hit("u:admin")
		}
		for i := 0; i < 5000; i++ {
			l2.Hit(fmt.Sprintf("u:junk%d", i))
		}
		if l2.Hit("u:admin") != 10 {
			t.Fatalf("failClosed=%v: counter of the target was evicted", failClosed)
		}
	}
}

// When the table consists only of blocked keys, the lockout limiter blocks unknown keys (fail
// closed) instead of forgetting the existing lockouts; expiry frees it again.
func TestLockoutLimiterFailsClosedWhenFull(t *testing.T) {
	now := time.Unix(1000, 0)
	l := NewLockoutLimiter(2, time.Minute)
	l.now = func() time.Time { return now }
	l.maxKeys = 50
	for i := 0; i < 50; i++ {
		k := fmt.Sprintf("u:%d", i)
		l.Hit(k)
		l.Hit(k)
	}
	if ok, _ := l.Check("u:new"); ok {
		t.Fatal("unknown key allowed although the table is full of lockouts")
	}
	if n := l.Hit("u:new"); n <= l.max {
		t.Fatalf("hit on full table returned %d", n)
	}
	if ok, _ := l.Check("u:0"); ok {
		t.Fatal("existing lockout dropped")
	}
	now = now.Add(time.Minute)
	if ok, _ := l.Check("u:new"); !ok {
		t.Fatal("expired entries must make room")
	}
	// the fail-open variant keeps working for new keys
	o := NewLimiter(2, time.Minute)
	o.maxKeys = 10
	for i := 0; i < 10; i++ {
		k := fmt.Sprintf("ip:%d", i)
		o.Hit(k)
		o.Hit(k)
	}
	if ok, _ := o.Take("ip:new"); !ok {
		t.Fatal("fail-open limiter must accept new keys")
	}
}

func TestLimitKey(t *testing.T) {
	cases := map[string]string{
		"192.0.2.1":                 "192.0.2.1",
		"2001:db8:1:2:aaaa::1":      "2001:db8:1:2::/64",
		"2001:db8:1:2:ffff:ffff::9": "2001:db8:1:2::/64",
		"2001:db8:1:3::1":           "2001:db8:1:3::/64",
		"unknown":                   "unknown",
	}
	for in, want := range cases {
		if got := LimitKey(in); got != want {
			t.Errorf("LimitKey(%q) = %q, want %q", in, got, want)
		}
	}
}

// Rotating addresses inside one IPv6 /64 must not bypass the per-IP limit.
func TestIPv6PrefixSharesIPLimit(t *testing.T) {
	s := New(nil, Options{})
	for i := 0; i < maxFailsPerIP; i++ {
		a, err := s.BeginAttempt(context.Background(), fmt.Sprintf("2001:db8:0:1::%x", i+1), "")
		if err != nil {
			t.Fatalf("attempt %d: %v", i, err)
		}
		a.End()
	}
	_, err := s.BeginAttempt(context.Background(), "2001:db8:0:1:dead:beef::1", "")
	var ae *Error
	if !errors.As(err, &ae) || ae.Code != "rate_limited" {
		t.Fatalf("expected rate_limited for the same /64, got %v", err)
	}
	a, err := s.BeginAttempt(context.Background(), "2001:db8:0:2::1", "")
	if err != nil {
		t.Fatalf("other /64 must not be limited: %v", err)
	}
	a.End()
}
