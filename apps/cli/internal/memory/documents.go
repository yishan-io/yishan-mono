package memory

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"

	"yishan/apps/cli/internal/apperror"
)

// ErrDocumentNotFound marks a path that is not an indexed document of the
// caller's scopes.
var ErrDocumentNotFound = apperror.NewSentinel(apperror.NotFound, "memory document not found")

// ReadDocumentRequest names an indexed document: a .my-context document, a
// task document or a linked folder's document. ProjectID and RemoteHost
// limit it to a session's scopes, as SearchRequest does.
type ReadDocumentRequest struct {
	Path       string
	ProjectID  string
	RemoteHost bool
}

// DocumentView is a document read from disk. Folder is the linked folder it
// came from.
type DocumentView struct {
	Path   string `json:"path"`
	Source string `json:"source"`
	Folder string `json:"folder,omitempty"`
	Body   string `json:"body"`
}

// ReadDocument reads an indexed document from disk. Only indexed paths are
// read, so it never opens an arbitrary file.
func (s *Service) ReadDocument(_ context.Context, req ReadDocumentRequest) (DocumentView, error) {
	path := filepath.Clean(req.Path)
	doc, found, err := s.db.DocumentAt(path)
	if err != nil {
		return DocumentView{}, fmt.Errorf("look up memory document: %w", err)
	}
	visible := found && (doc.User && !req.RemoteHost ||
		!doc.User && (req.ProjectID == "" || doc.ProjectID == req.ProjectID))
	if !visible {
		return DocumentView{}, fmt.Errorf("%w: %s", ErrDocumentNotFound, path)
	}
	body, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return DocumentView{}, fmt.Errorf("%w: %s", ErrDocumentNotFound, path)
	}
	if err != nil {
		return DocumentView{}, fmt.Errorf("read memory document: %w", err)
	}
	return DocumentView{Path: path, Source: doc.Source, Folder: doc.Folder, Body: string(body)}, nil
}
