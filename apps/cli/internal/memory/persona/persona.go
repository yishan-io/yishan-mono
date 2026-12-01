// Package persona manages the user's persona document and daily extraction.
package persona

import (
	"errors"
	"path/filepath"
	"sync"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/agent/transcript"
	"yishan/apps/cli/internal/memory/summarize"
	"yishan/apps/cli/internal/platform/config"
)

// FilePath returns the canonical path to the user's global PERSONA.md file.
func FilePath() (string, error) {
	yishanHome, err := config.HomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(yishanHome, "memory", "PERSONA.md"), nil
}

// BuildEmptyMarkdown returns an empty PERSONA.md with all five section headings.
// Used by `yishan setup` to initialise the persona file.
func BuildEmptyMarkdown() string {
	return buildMarkdown(sections{})
}

// sessionDateReader reads the session transcripts for one calendar date; the
// transcript reader implements it, and tests substitute a stub.
type sessionDateReader interface {
	ReadSessionsForDate(agent string, date time.Time) ([]*transcript.Session, error)
}

// Extractor manages the daily persona batch extraction state. The
// LLM-backed extraction itself lives in summarizer (summarizer.go).
type Extractor struct {
	summarizer         *summarizer
	dbReader           sessionDateReader
	mu                 sync.Mutex
	lastExtractionDate string // "YYYY-MM-DD" UTC, empty = never run
}

// NewExtractor creates the daily persona batch extractor.
func NewExtractor(cfg summarize.Config, runAgent summarize.RunAgentFunc) *Extractor {
	return &Extractor{
		summarizer: newSummarizer(cfg, runAgent),
		dbReader:   transcript.NewReader(),
	}
}

// Enabled reports whether the persona summarizer can run.
func (p *Extractor) Enabled() bool {
	return p.summarizer.Enabled()
}

// UpdateConfig applies the current summarizer configuration.
func (p *Extractor) UpdateConfig(cfg summarize.Config) {
	p.summarizer.UpdateConfig(cfg)
}

// MaybeRunBatch starts the daily batch goroutine when the calendar day has
// advanced past lastExtractionDate. Guards against concurrent runs with a mutex.
func (p *Extractor) MaybeRunBatch(agent string) {
	today := time.Now().UTC().Format("2006-01-02")

	p.mu.Lock()
	if today == p.lastExtractionDate {
		p.mu.Unlock()
		return
	}
	p.lastExtractionDate = today
	p.mu.Unlock()

	// Skip the goroutine entirely if the summarizer isn't configured, but still
	// advance the date so we don't re-trigger on every subsequent session stop.
	if !p.summarizer.Enabled() {
		return
	}

	// Extract for yesterday's sessions.
	yesterday := time.Now().UTC().AddDate(0, 0, -1)
	go p.runBatch(agent, yesterday)
}

// runBatch performs the actual extraction for the given date. Runs in a goroutine.
func (p *Extractor) runBatch(agent string, date time.Time) {
	sessions, err := p.dbReader.ReadSessionsForDate(agent, date)
	if err != nil {
		log.Debug().Err(err).Str("agent", agent).Msg("persona batch: read sessions failed")
		return
	}
	if len(sessions) == 0 {
		log.Debug().Str("agent", agent).Str("date", date.Format("2006-01-02")).Msg("persona batch: no sessions found")
		return
	}

	result, err := p.summarizer.Summarize(agent, sessions)
	if err != nil {
		if errors.Is(err, summarize.ErrAgentNotFound) {
			log.Debug().Err(err).Str("agent", agent).Msg("persona batch: agent binary not found, skipping")
		} else {
			log.Warn().Err(err).Str("agent", agent).Msg("persona batch: extraction failed")
		}
		return
	}
	if result.Skipped {
		log.Debug().Str("agent", agent).Msg("persona batch: skipped")
		return
	}
	log.Info().Str("agent", agent).Str("path", result.WrittenPath).Msg("persona batch: written")
}
