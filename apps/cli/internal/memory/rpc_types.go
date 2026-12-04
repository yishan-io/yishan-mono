package memory

import (
	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/memory/store"
)

// TargetParams names the memory directory of a call on the wire.
type TargetParams struct {
	Scope     Scope  `json:"scope"`
	OrgID     string `json:"orgId,omitempty"`
	ProjectID string `json:"projectId,omitempty"`
}

func (p TargetParams) target() Target {
	return Target{Scope: p.Scope, OrgID: p.OrgID, ProjectID: p.ProjectID}
}

// OriginParams says who makes a change; an empty actor means the user.
type OriginParams struct {
	Actor   string `json:"actor,omitempty"`
	BatchID string `json:"batchId,omitempty"`
}

func (p OriginParams) origin() Origin {
	if p.Actor == "" {
		p.Actor = ActorUser
	}
	return Origin{Actor: p.Actor, BatchID: p.BatchID}
}

// ListParams lists the entries of one directory.
type ListParams struct {
	TargetParams
	IncludeSuperseded bool `json:"includeSuperseded,omitempty"`
}

// EntryParams names one entry.
type EntryParams struct {
	TargetParams
	Slug string `json:"slug"`
}

// SaveParams creates an entry, or updates the entry Slug names.
type SaveParams struct {
	TargetParams
	OriginParams
	Slug   string     `json:"slug,omitempty"`
	Type   entry.Type `json:"type"`
	Title  string     `json:"title"`
	Body   string     `json:"body"`
	Source string     `json:"source,omitempty"`
	Pinned bool       `json:"pinned,omitempty"`
}

// SupersedeParams marks the entry Slug as replaced by the entry By.
type SupersedeParams struct {
	TargetParams
	OriginParams
	Slug string `json:"slug"`
	By   string `json:"by"`
}

// DeleteParams removes one entry.
type DeleteParams struct {
	TargetParams
	OriginParams
	Slug string `json:"slug"`
}

// SearchParams searches entries and documents; see SearchRequest.
type SearchParams struct {
	Query             string `json:"query"`
	ProjectID         string `json:"projectId,omitempty"`
	OrgID             string `json:"orgId,omitempty"`
	RemoteHost        bool   `json:"remoteHost,omitempty"`
	IncludeSuperseded bool   `json:"includeSuperseded,omitempty"`
	Limit             int    `json:"limit,omitempty"`
}

// RenderParams selects the memory a session starts with; see RenderRequest.
type RenderParams struct {
	ProjectID  string `json:"projectId,omitempty"`
	OrgID      string `json:"orgId,omitempty"`
	RemoteHost bool   `json:"remoteHost,omitempty"`
	Budget     int    `json:"budget,omitempty"`
}

// RenderResult is the rendered memory block; empty when there is no memory.
type RenderResult struct {
	Text string `json:"text"`
}

// HistoryParams pages back through the changes of one directory.
type HistoryParams struct {
	TargetParams
	BeforeID int64 `json:"beforeId,omitempty"`
	Limit    int   `json:"limit,omitempty"`
}

// UndoParams names the batch to undo.
type UndoParams struct {
	BatchID string `json:"batchId"`
}

// UndoResult names the batch that recorded the undo.
type UndoResult struct {
	BatchID string `json:"batchId"`
}

// ReconcileResult counts what a full reconcile changed in the index.
type ReconcileResult struct {
	Inserted int `json:"inserted"`
	Updated  int `json:"updated"`
	Deleted  int `json:"deleted"`
	Invalid  int `json:"invalid"`
}

// EntryView is an entry on the wire.
type EntryView struct {
	Slug         string       `json:"slug"`
	Type         entry.Type   `json:"type"`
	Title        string       `json:"title"`
	Created      string       `json:"created"`
	Updated      string       `json:"updated"`
	Source       string       `json:"source,omitempty"`
	Status       entry.Status `json:"status"`
	SupersededBy string       `json:"supersededBy,omitempty"`
	Pinned       bool         `json:"pinned"`
	Body         string       `json:"body"`
}

func entryView(e entry.Entry) EntryView {
	return EntryView{
		Slug: e.Slug, Type: e.Type, Title: e.Title, Created: e.Created, Updated: e.Updated, Source: e.Source,
		Status: e.Status, SupersededBy: e.SupersededBy, Pinned: e.Pinned, Body: e.Body,
	}
}

// ChangeView is one recorded change on the wire. At is in Unix milliseconds;
// Before and After are whole entry files, empty when the file did not exist.
type ChangeView struct {
	ID       int64    `json:"id"`
	BatchID  string   `json:"batchId"`
	At       int64    `json:"at"`
	Actor    string   `json:"actor"`
	Op       store.Op `json:"op"`
	Slug     string   `json:"slug"`
	Before   string   `json:"before"`
	After    string   `json:"after"`
	Undoes   int64    `json:"undoes,omitempty"`
	UndoneBy int64    `json:"undoneBy,omitempty"`
}

func changeView(c store.Change) ChangeView {
	return ChangeView{
		ID: c.ID, BatchID: c.BatchID, At: c.At.UnixMilli(), Actor: c.Actor, Op: c.Op, Slug: c.Slug,
		Before: c.Before, After: c.After, Undoes: c.Undoes, UndoneBy: c.UndoneBy,
	}
}
