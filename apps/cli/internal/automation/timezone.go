package automation

import (
	"os"
	"path/filepath"
	"strings"
	"time"
)

// LocalTimezone is the IANA name of this machine's time zone, the zone a schedule
// created without one runs in; UTC when it cannot be told.
func LocalTimezone() string {
	if zone := strings.TrimPrefix(os.Getenv("TZ"), ":"); validZone(zone) {
		return zone
	}
	if zone := time.Local.String(); validZone(zone) {
		return zone
	}
	if target, err := filepath.EvalSymlinks("/etc/localtime"); err == nil {
		if _, zone, found := strings.Cut(target, "zoneinfo/"); found && validZone(zone) {
			return zone
		}
	}
	return "UTC"
}

func validZone(zone string) bool {
	if zone == "" || zone == "Local" || filepath.IsAbs(zone) {
		return false
	}
	_, err := time.LoadLocation(zone)
	return err == nil
}
