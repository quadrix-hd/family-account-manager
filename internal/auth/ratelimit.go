package auth

import (
	"context"
	"sync"
	"time"
)

// Limiter counts events per key in a fixed window that starts with the first event.
// It is used for failed logins (count before verifying) and for public endpoints.
type Limiter struct {
	mu     sync.Mutex
	max    int
	window time.Duration
	now    func() time.Time
	m      map[string]*bucket
	// failClosed: when the table is full of blocked keys, unknown keys are treated as blocked
	// instead of dropping state (used for the per-username lockout, see makeRoom).
	failClosed bool
	maxKeys    int
}

type bucket struct {
	count int
	first time.Time
}

// defaultMaxKeys bounds memory under attack (see makeRoom).
const defaultMaxKeys = 10_000

// NewLimiter allows max events per window and key. When the key table is full and only blocked keys
// are left, it fails open (forgets everything); use NewLockoutLimiter where that must not happen.
func NewLimiter(max int, window time.Duration) *Limiter {
	return &Limiter{max: max, window: window, now: time.Now, m: make(map[string]*bucket), maxKeys: defaultMaxKeys}
}

// NewLockoutLimiter is a Limiter that never forgets a blocked key to make room: if the table is full
// of blocked keys, new keys are blocked too until entries expire. Flooding it with junk keys can
// therefore not lift an existing lockout.
func NewLockoutLimiter(max int, window time.Duration) *Limiter {
	l := NewLimiter(max, window)
	l.failClosed = true
	return l
}

// Check reports whether another event is allowed, and otherwise how long to wait. It records nothing.
func (l *Limiter) Check(key string) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.check(key, l.now())
}

func (l *Limiter) check(key string, now time.Time) (bool, time.Duration) {
	b := l.m[key]
	if b == nil || now.Sub(b.first) >= l.window {
		if b == nil && l.failClosed && len(l.m) >= l.maxKeys && !l.makeRoom(now) {
			return false, l.window
		}
		return true, 0
	}
	if b.count >= l.max {
		return false, b.first.Add(l.window).Sub(now)
	}
	return true, 0
}

// Hit records an event and returns the new count within the window.
func (l *Limiter) Hit(key string) int {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.hit(key, l.now())
}

func (l *Limiter) hit(key string, now time.Time) int {
	b := l.m[key]
	if b == nil || now.Sub(b.first) >= l.window {
		if b == nil && len(l.m) >= l.maxKeys && !l.makeRoom(now) {
			// fail closed: the key is not tracked, check() reports it as blocked
			return l.max + 1
		}
		b = &bucket{first: now}
		l.m[key] = b
	}
	b.count++
	return b.count
}

// makeRoom frees space when the key table is full (distributed attack). It first drops expired
// buckets, then the buckets with the fewest events (keys an attacker created by the thousand with a
// single attempt each), but never a blocked bucket: evicting those would let a flood of junk keys lift
// a lockout. Reports whether there is room for a new key afterwards. A fail-open limiter forgets
// everything as a last resort (the per-username lockout and the global delay still apply).
func (l *Limiter) makeRoom(now time.Time) bool {
	target := l.maxKeys * 9 / 10
	for k, b := range l.m {
		if now.Sub(b.first) >= l.window {
			delete(l.m, k)
		}
	}
	for c := 1; c < l.max && len(l.m) > target; c++ {
		for k, b := range l.m {
			if b.count <= c {
				delete(l.m, k)
			}
		}
	}
	if len(l.m) < l.maxKeys {
		return true
	}
	if l.failClosed {
		return false
	}
	clear(l.m)
	return true
}

// Take atomically checks and records an event. It returns false (and records nothing) when the limit
// is reached.
func (l *Limiter) Take(key string) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	if ok, wait := l.check(key, now); !ok {
		return false, wait
	}
	l.hit(key, now)
	return true, 0
}

// Reset forgets the key (e.g. after a successful login).
func (l *Limiter) Reset(key string) {
	l.mu.Lock()
	delete(l.m, key)
	l.mu.Unlock()
}

// Prune removes expired buckets.
func (l *Limiter) Prune() {
	l.mu.Lock()
	l.prune(l.now())
	l.mu.Unlock()
}

func (l *Limiter) prune(now time.Time) {
	for k, b := range l.m {
		if now.Sub(b.first) >= l.window {
			delete(l.m, k)
		}
	}
}

// Penalty implements the global progressive delay: when many failures happen within the window
// (from any IP), every login attempt is delayed by up to max. This slows distributed attacks without
// locking the legitimate user out.
type Penalty struct {
	mu     sync.Mutex
	window time.Duration
	now    func() time.Time
	fails  []time.Time
}

// NewPenalty creates a tracker with the given window.
func NewPenalty(window time.Duration) *Penalty {
	return &Penalty{window: window, now: time.Now}
}

const (
	penaltyFree = 10
	penaltyStep = 250 * time.Millisecond
	penaltyMax  = 5 * time.Second
	maxFails    = 100_000
)

func (p *Penalty) trim(now time.Time) {
	i := 0
	for i < len(p.fails) && now.Sub(p.fails[i]) >= p.window {
		i++
	}
	if i > 0 {
		p.fails = append(p.fails[:0], p.fails[i:]...)
	}
}

// Fail records a failure.
func (p *Penalty) Fail() {
	p.mu.Lock()
	defer p.mu.Unlock()
	now := p.now()
	p.trim(now)
	if len(p.fails) < maxFails {
		p.fails = append(p.fails, now)
	}
}

// Undo removes the most recent failure (a pre-counted attempt that turned out to be successful).
func (p *Penalty) Undo() {
	p.mu.Lock()
	defer p.mu.Unlock()
	if n := len(p.fails); n > 0 {
		p.fails = p.fails[:n-1]
	}
}

// Delay returns the current delay (0 … 5 s).
func (p *Penalty) Delay() time.Duration {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.trim(p.now())
	n := len(p.fails)
	if n < penaltyFree {
		return 0
	}
	return min(penaltyMax, time.Duration(n-penaltyFree+1)*penaltyStep)
}

// Wait sleeps for Delay() or until ctx is done.
func (p *Penalty) Wait(ctx context.Context) error {
	d := p.Delay()
	if d <= 0 {
		return nil
	}
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-t.C:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

// Inflight allows one operation at a time per key (one in-flight login per IP).
type Inflight struct {
	mu sync.Mutex
	m  map[string]struct{}
}

// NewInflight creates an empty set.
func NewInflight() *Inflight { return &Inflight{m: make(map[string]struct{})} }

// Acquire returns false if key is already in flight.
func (f *Inflight) Acquire(key string) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	if _, ok := f.m[key]; ok {
		return false
	}
	f.m[key] = struct{}{}
	return true
}

// Release frees key.
func (f *Inflight) Release(key string) {
	f.mu.Lock()
	delete(f.m, key)
	f.mu.Unlock()
}

// Semaphore bounds concurrent CPU-heavy work (password hashing).
type Semaphore chan struct{}

// NewSemaphore allows n concurrent holders.
func NewSemaphore(n int) Semaphore { return make(Semaphore, n) }

// Acquire blocks until a slot is free or ctx is done.
func (s Semaphore) Acquire(ctx context.Context) error {
	select {
	case s <- struct{}{}:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

// Release frees a slot.
func (s Semaphore) Release() { <-s }
