//go:build !unix

package store

// lockDir is a no-op on platforms without flock (the server only runs on Linux).
func lockDir(string) (func() error, error) { return func() error { return nil }, nil }
