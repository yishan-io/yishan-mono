// Package collect owns the token-usage collection pipeline: it schedules
// agent-transcript scans into local hourly rows and backfills historical cost
// estimates. Usage is only stored and queried locally; nothing is uploaded. The
// Collector type is the single lifecycle owner of every timer and background loop in this package; nothing
// else starts or stops a collection process.
package collect
