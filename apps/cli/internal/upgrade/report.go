package upgrade

import (
	"fmt"
	"strings"

	"github.com/rs/zerolog/log"
)

// Status says what Run did to a home.
type Status string

const (
	// StatusUpToDate is a home that has the current layout.
	StatusUpToDate Status = "up-to-date"
	// StatusFresh is a home without older data: only the marker was written.
	StatusFresh Status = "fresh"
	// StatusUpgraded is a home whose older data was backed up and converted.
	StatusUpgraded Status = "upgraded"
	// StatusRetried is an upgraded home whose not converted files were tried
	// again.
	StatusRetried Status = "retried"
)

// Report is what an upgrade did.
type Report struct {
	Home   string
	Status Status
	// Backup is the backup directory, for an upgraded home.
	Backup   string
	Done     []string
	Warnings []string
	// Failed are the conversions that did not stop the upgrade but did not
	// happen, such as a MEMORY.md that could not be read.
	Failed []string
	// Err is the error that stopped the upgrade, if any.
	Err error
}

func (r *Report) addDone(format string, args ...any) {
	line := fmt.Sprintf(format, args...)
	r.Done = append(r.Done, line)
	log.Info().Msg("upgrade: " + line)
}

func (r *Report) addFailed(format string, args ...any) {
	line := fmt.Sprintf(format, args...)
	r.Failed = append(r.Failed, line)
	log.Warn().Msg("upgrade: not converted: " + line)
}

func (r *Report) addWarning(format string, args ...any) {
	line := fmt.Sprintf(format, args...)
	r.Warnings = append(r.Warnings, line)
	log.Warn().Msg("upgrade: " + line)
}

// stepReport is the Report as the layout steps write to it.
type stepReport struct{ r *Report }

func (s stepReport) Done(format string, args ...any) { s.r.addDone(format, args...) }
func (s stepReport) Warn(format string, args ...any) { s.r.addWarning(format, args...) }
func (s stepReport) Fail(format string, args ...any) { s.r.addFailed(format, args...) }

// Markdown renders the report for the backup directory.
func (r Report) Markdown() string {
	var b strings.Builder
	fmt.Fprintf(&b, "# Yishan home upgrade\n\nHome: %s\n\nBackup: %s\n\n", r.Home, r.Backup)
	if r.Err != nil {
		fmt.Fprintf(&b, "**Failed:** %v\n\nThe home marker was not written: the next start tries again. "+
			"`yishan upgrade restore %s` puts the backed-up files back.\n\n", r.Err, r.Backup)
	} else {
		fmt.Fprintf(&b, "Result: %s.\n\n", r.Status)
	}
	if len(r.Failed) > 0 {
		b.WriteString("Some files were not converted; they are unchanged. " +
			"`yishan upgrade --retry` tries them again.\n\n")
	}
	writeList(&b, "Not converted", r.Failed)
	writeList(&b, "Warnings", r.Warnings)
	writeList(&b, "Done", r.Done)
	return b.String()
}

func writeList(b *strings.Builder, title string, lines []string) {
	if len(lines) == 0 {
		return
	}
	fmt.Fprintf(b, "## %s\n\n", title)
	for _, line := range lines {
		fmt.Fprintf(b, "- %s\n", line)
	}
	b.WriteString("\n")
}
