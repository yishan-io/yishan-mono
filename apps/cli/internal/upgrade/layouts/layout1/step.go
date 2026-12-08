// Package layout1 is the layout step of Yishan 0.28: it turns a 0.27 home
// (layout 0) into layout 1. It moves the profile and account files into
// data/, cloud/, cache/ and logs/, migrates the database, moves the task
// contexts into data/tasks/ and converts the 0.27 memory files into entries.
// It is removed in 0.31.
package layout1

import (
	"context"
	"fmt"
	"path/filepath"

	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/upgrade/layouts"
)

// Step turns a 0.27 home (layout 0) into the 0.28 layout.
var Step = layouts.Step{
	To: 1, Release: "0.28", FromRelease: "0.27", Plan: plan, Retry: convertMemory, RunDirs: legacySourceDirs,
}

// Plan turns a 0.27 home (layout 0) into the 0.28 layout: data/,
// cloud/, run/, logs/ and cache/, task contexts in data/tasks/, and the 0.27
// memory files converted into entries.
type Plan struct {
	home string
	// Moves are the entries of the 0.27 layout that move.
	Moves []Move
	// LegacyMemoryDir is the 0.27 user memory directory, or "".
	LegacyMemoryDir string
	// MemoryFiles are the 0.27 MEMORY.md files of the projects' context
	// roots. They are listed only when the database needs no move.
	MemoryFiles []LegacyMemory
	// MemoryProblem says why MemoryFiles could not be listed, or is "".
	MemoryProblem string
	// TaskContexts are the 0.27 task context directories, which move to the
	// data directory.
	TaskContexts []string
	// absentDirs are the layout 1 directories the home does not have yet.
	absentDirs []string
}

func plan(home string) (layouts.StepPlan, error) {
	plan := &Plan{home: home}
	var err error
	if plan.Moves, err = planLayout(home); err != nil {
		return plan, err
	}
	plan.LegacyMemoryDir = legacyMemoryDir(home)
	if plan.TaskContexts, err = findLegacyTaskContexts(home); err != nil {
		return plan, err
	}
	// Opening a database of an older layout would add -wal and -shm files
	// beside it; its MEMORY.md files are listed once it has moved.
	if len(plan.Moves) == 0 {
		if plan.MemoryFiles, err = findLegacyMemory(home, filepath.Join(home, config.DataDirName)); err != nil {
			plan.MemoryProblem = err.Error()
		}
	}
	for _, name := range newLayoutDirs {
		if dir := filepath.Join(home, name); !layouts.Exists(dir) {
			plan.absentDirs = append(plan.absentDirs, dir)
		}
	}
	return plan, nil
}

func (p *Plan) Empty() bool {
	return len(p.Moves) == 0 && p.LegacyMemoryDir == "" && len(p.MemoryFiles) == 0 && p.MemoryProblem == "" &&
		len(p.TaskContexts) == 0
}

func (p *Plan) Describe() []string {
	var lines []string
	for _, move := range p.Moves {
		lines = append(lines, fmt.Sprintf("move %s -> %s", move.From[0], move.To[0]))
	}
	if p.LegacyMemoryDir != "" {
		lines = append(lines, "convert the 0.27 user memory in "+p.LegacyMemoryDir)
	}
	if len(p.Moves) > 0 {
		lines = append(lines, "after the move, convert the 0.27 MEMORY.md files of the projects' context directories")
	}
	for _, file := range p.MemoryFiles {
		lines = append(lines, "convert "+file.Path)
	}
	if len(p.TaskContexts) > 0 {
		lines = append(lines, fmt.Sprintf("move %d task context directories to data/tasks", len(p.TaskContexts)))
	}
	if p.MemoryProblem != "" {
		lines = append(lines, "cannot list the MEMORY.md files yet: "+p.MemoryProblem)
	}
	return lines
}

// apply runs the layout 1 changes in order and stops at the first that
// fails. Memory files that cannot be converted do not stop it; the marker
// lists them for a retry.
func (p *Plan) Apply(ctx context.Context, b layouts.Backup, report layouts.Report) error {
	changes := []struct {
		name string
		run  func() error
	}{
		{"back up", func() error { return p.backUp(b) }},
		{"move to the current layout", func() error { return applyLayout(p.home, p.Moves, report) }},
		{"migrate the database", func() error { return migrateDatabase(p.home, report) }},
		{"move the task contexts", func() error { return moveTaskContexts(p.home, p.TaskContexts, report) }},
	}
	for _, change := range changes {
		if err := ctx.Err(); err != nil {
			return err
		}
		if err := change.run(); err != nil {
			return fmt.Errorf("%s: %w", change.name, err)
		}
	}
	convertMemory(ctx, p.home, b, report)
	return nil
}

// backUp copies everything the later changes touch, and records what they
// create, before any of them runs.
func (p *Plan) backUp(b layouts.Backup) error {
	created := append([]string(nil), p.absentDirs...)
	for _, move := range p.Moves {
		if err := b.Save(move.From...); err != nil {
			return err
		}
		for _, to := range move.To {
			if !layouts.Exists(to) && !layouts.InsideAny(to, p.absentDirs) {
				created = append(created, to)
			}
		}
	}
	if p.LegacyMemoryDir != "" {
		if err := b.Save(p.LegacyMemoryDir); err != nil {
			return err
		}
	}
	if len(p.TaskContexts) > 0 {
		if err := b.Save(p.TaskContexts...); err != nil {
			return err
		}
		tasks := filepath.Join(p.home, config.DataDirName, localtask.TasksDirName)
		if !layouts.Exists(tasks) && !layouts.InsideAny(tasks, p.absentDirs) {
			created = append(created, tasks)
		}
	}
	return b.Created(created...)
}

// migrateDatabase applies the database migrations of this build, when the
// home has a database.
func migrateDatabase(home string, report layouts.Report) error {
	dataDir := filepath.Join(home, config.DataDirName)
	if !layouts.Exists(filepath.Join(dataDir, "yishan.db")) {
		return nil
	}
	database, err := sqlite.Open(dataDir)
	if err != nil {
		return err
	}
	defer func() { _ = database.Close() }() // migrations are committed one by one
	if err := sqlite.Migrate(database); err != nil {
		return err
	}
	report.Done("migrated the database")
	return nil
}
