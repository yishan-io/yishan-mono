// Package tokenusage defines the hourly usage model and collector contract.
package tokenusage

// Service is the token-usage collector contract the composition root and RPC
// layer use: startup scan, sync triggers, recovery scans, and close.
type Service interface {
	StartStartupScan()
	SyncNow(source string)
	Trigger(agentKind string, source string)
	RequestRecentRecoveryScan(source string)
	Close()
}
