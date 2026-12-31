package store

// Document helpers. Pointers returned point into d and are only valid inside Read/Update.
// Bodies marked TODO(store-agent) are implemented by the store agent.

// NextID returns max(id)+1 for the given kind: "category","person","provider","account","share","user".
func (d *Document) NextID(kind string) int64 { panic("TODO(store-agent)") }

func (d *Document) AccountByID(id int64) *Account   { panic("TODO(store-agent)") }
func (d *Document) PersonByID(id int64) *Person     { panic("TODO(store-agent)") }
func (d *Document) CategoryByID(id int64) *Category { panic("TODO(store-agent)") }
func (d *Document) ProviderByID(id int64) *Provider { panic("TODO(store-agent)") }
func (d *Document) ShareByID(id int64) *Share       { panic("TODO(store-agent)") }
func (d *Document) UserByID(id int64) *User         { panic("TODO(store-agent)") }

// UserByName finds a user case-insensitively.
func (d *Document) UserByName(name string) *User { panic("TODO(store-agent)") }

// AddAudit appends an event and trims the log to MaxAuditEvents.
func (d *Document) AddAudit(e AuditEvent) { panic("TODO(store-agent)") }

// Clone returns a deep copy.
func (d *Document) Clone() *Document { panic("TODO(store-agent)") }

// NewDocument returns an empty document with default settings.
func NewDocument() *Document { panic("TODO(store-agent)") }
