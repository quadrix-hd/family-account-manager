package auth

import (
	"context"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/quadrix-hd/family-account-manager/internal/audit"
	"github.com/quadrix-hd/family-account-manager/internal/crypt"
	"github.com/quadrix-hd/family-account-manager/internal/store"
)

// Limits (docs/dev/v2-design.md).
const (
	MinPasswordLength = 12
	MaxPasswordLength = 1024 // bytes; bounds hashing cost of attacker-supplied input
	MaxUsernameLength = 64

	failWindow     = 15 * time.Minute
	maxFailsPerIP  = 5
	maxFailsByUser = 10
	challengeTTL   = 5 * time.Minute
	maxChallenges  = 1000
	touchInterval  = time.Minute
	maxSessions    = 50 // per user; oldest are dropped
	hashSlots      = 2
)

// Options configure the service.
type Options struct {
	SessionMaxAge time.Duration
	SessionIdle   time.Duration
	CookieSecure  string // auto | true | false
	ProxyHops     int
	Logger        *slog.Logger
}

// Service bundles session handling, login and brute-force protection. Safe for concurrent use.
type Service struct {
	st   *store.Store
	opt  Options
	log  *slog.Logger
	now  func() time.Time
	sem  Semaphore
	pen  *Penalty
	ipL  *Limiter
	usrL *Limiter
	infl *Inflight

	chMu       sync.Mutex
	challenges map[string]challenge // key: sha256(challenge)

	touchMu sync.Mutex
	touched map[string]time.Time // session id → last persisted lastSeenAt
}

type challenge struct {
	userID  int64
	ip      string
	expires time.Time
}

// New creates the service.
func New(st *store.Store, opt Options) *Service {
	if opt.Logger == nil {
		opt.Logger = slog.Default()
	}
	if opt.SessionMaxAge <= 0 {
		opt.SessionMaxAge = 168 * time.Hour
	}
	if opt.SessionIdle <= 0 || opt.SessionIdle > opt.SessionMaxAge {
		opt.SessionIdle = min(24*time.Hour, opt.SessionMaxAge)
	}
	return &Service{
		st:         st,
		opt:        opt,
		log:        opt.Logger,
		now:        time.Now,
		sem:        NewSemaphore(hashSlots),
		pen:        NewPenalty(failWindow),
		ipL:        NewLimiter(maxFailsPerIP, failWindow),
		usrL:       NewLockoutLimiter(maxFailsByUser, failWindow),
		infl:       NewInflight(),
		challenges: make(map[string]challenge),
		touched:    make(map[string]time.Time),
	}
}

// ClientIP returns the client IP of r according to the configured proxy hops.
func (s *Service) ClientIP(r *http.Request) string { return ClientIP(r, s.opt.ProxyHops) }

// IsHTTPS reports whether r arrived over HTTPS (directly or via a trusted proxy).
func (s *Service) IsHTTPS(r *http.Request) bool { return IsHTTPS(r, s.opt.ProxyHops) }

// HashPassword hashes with bounded concurrency.
func (s *Service) HashPassword(ctx context.Context, pw string) (string, error) {
	if err := s.sem.Acquire(ctx); err != nil {
		return "", err
	}
	defer s.sem.Release()
	return crypt.HashPassword(pw)
}

// VerifyPassword verifies pw against hash with bounded concurrency. An empty hash (unknown user)
// burns the same CPU time and returns false, so timing does not reveal whether a user exists.
func (s *Service) VerifyPassword(ctx context.Context, pw, hash string) bool {
	ok, _ := s.verifyPassword(ctx, pw, hash)
	return ok
}

// verifyPassword is VerifyPassword that also reports whether the hash uses outdated parameters.
func (s *Service) verifyPassword(ctx context.Context, pw, hash string) (bool, bool) {
	if err := s.sem.Acquire(ctx); err != nil {
		return false, false
	}
	defer s.sem.Release()
	if len(pw) > MaxPasswordLength {
		pw = pw[:MaxPasswordLength]
	}
	if hash == "" {
		crypt.DummyVerify(pw)
		return false, false
	}
	ok, rehash, err := crypt.VerifyPassword(pw, hash)
	if err != nil {
		crypt.DummyVerify(pw)
		return false, false
	}
	return ok, ok && rehash
}

// RunHashed runs fn while holding a hashing slot (for other CPU heavy KDF work, e.g. backups).
func (s *Service) RunHashed(ctx context.Context, fn func() error) error {
	if err := s.sem.Acquire(ctx); err != nil {
		return err
	}
	defer s.sem.Release()
	return fn()
}

// Attempt is a rate-limited, pre-counted authentication attempt (login, TOTP step, setup token).
type Attempt struct {
	s       *Service
	ip      string
	userKey string
	done    bool
}

// UserKey normalizes a username for the per-username limiter.
func UserKey(username string) string {
	u := strings.ToLower(strings.TrimSpace(username))
	if len(u) > MaxUsernameLength {
		u = u[:MaxUsernameLength]
	}
	return "u:" + u
}

// BeginAttempt checks the limits for ip (and userKey, if not empty), allows only one attempt per IP
// at a time, counts the attempt as failed BEFORE any verification (so parallel requests cannot
// bypass the limit) and applies the global progressive delay. Call End when done and Succeed on
// success.
func (s *Service) BeginAttempt(ctx context.Context, ip, userKey string) (*Attempt, error) {
	ip = LimitKey(ip)
	if ok, wait := s.ipL.Check(ip); !ok {
		return nil, rateLimited(wait)
	}
	if userKey != "" {
		if ok, wait := s.usrL.Check(userKey); !ok {
			return nil, locked(wait)
		}
	}
	if !s.infl.Acquire(ip) {
		return nil, rateLimited(time.Second)
	}
	s.ipL.Hit(ip)
	a := &Attempt{s: s, ip: ip}
	if userKey != "" {
		a.addUser(userKey)
	}
	s.pen.Fail()
	if err := s.pen.Wait(ctx); err != nil {
		a.End()
		return nil, err
	}
	return a, nil
}

// addUser counts the attempt against a username as well. Returns true when this attempt reached the
// per-username lockout threshold.
func (a *Attempt) addUser(userKey string) bool {
	a.userKey = userKey
	return a.s.usrL.Hit(userKey) == maxFailsByUser
}

// Succeed resets the counters of this attempt.
func (a *Attempt) Succeed() {
	a.s.ipL.Reset(a.ip)
	if a.userKey != "" {
		a.s.usrL.Reset(a.userKey)
	}
	a.s.pen.Undo()
}

// End releases the in-flight slot.
func (a *Attempt) End() {
	if !a.done {
		a.done = true
		a.s.infl.Release(a.ip)
	}
}

// Prune drops expired limiter buckets and challenges (called periodically).
func (s *Service) Prune() {
	s.ipL.Prune()
	s.usrL.Prune()
	now := s.now()
	s.chMu.Lock()
	for k, c := range s.challenges {
		if now.After(c.expires) {
			delete(s.challenges, k)
		}
	}
	s.chMu.Unlock()
}

// sanitizeUA keeps the user agent short and free of control characters.
func sanitizeUA(ua string) string {
	if !utf8.ValidString(ua) {
		ua = strings.ToValidUTF8(ua, "")
	}
	ua = strings.Map(func(r rune) rune {
		if r < 0x20 || r == 0x7f {
			return -1
		}
		return r
	}, ua)
	if len(ua) > 200 {
		ua = ua[:200]
		ua = strings.ToValidUTF8(ua, "")
	}
	return ua
}

// recordAudit writes an audit event in its own transaction; failures are logged, not returned.
func (s *Service) recordAudit(event string, userID *int64, ip, detail string) {
	if err := audit.Log(s.st, event, userID, ip, detail); err != nil {
		s.log.Error("audit write failed", "event", event, "err", err)
	}
}
