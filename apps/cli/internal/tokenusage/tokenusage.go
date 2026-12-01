// Package tokenusage defines the hourly usage model and collector contract.
package tokenusage

// Service is the token-usage collector contract the composition root and RPC
// layer use: startup scan, immediate scans, recovery scans, and close.
type Service interface {
	StartStartupScan()
	ScanNow(source string)
	Trigger(agentKind string, source string)
	RequestRecentRecoveryScan(source string)
	Close()
}
