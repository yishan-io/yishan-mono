package memory

import (
	"context"

	"yishan/apps/cli/internal/rpc"
)

// SetFoldersParams replaces the folders linked to one scope.
type SetFoldersParams struct {
	TargetParams
	Paths []string `json:"paths"`
}

// FoldersResult lists every linked folder.
type FoldersResult struct {
	Folders []FolderView `json:"folders"`
}

// ReadDocumentParams reads an indexed document; see ReadDocumentRequest.
type ReadDocumentParams struct {
	Path       string `json:"path"`
	ProjectID  string `json:"projectId,omitempty"`
	RemoteHost bool   `json:"remoteHost,omitempty"`
}

// registerFolders binds the linked folder and document methods. They stay
// local: a linked folder is a path on this machine.
func (s *Service) registerFolders(router *rpc.Router) {
	rpc.RegisterNoParams(router, rpc.MethodMemoryListFolders, s.listFoldersRPC)
	rpc.Register(router, rpc.MethodMemorySetFolders, s.setFoldersRPC)
	rpc.Register(router, rpc.MethodMemoryReadDocument, s.readDocumentRPC)
}

func (s *Service) listFoldersRPC(context.Context) (FoldersResult, error) {
	if s == nil {
		return FoldersResult{}, errUnavailable
	}
	return FoldersResult{Folders: s.Folders()}, nil
}

func (s *Service) setFoldersRPC(ctx context.Context, p SetFoldersParams) (FoldersResult, error) {
	if s == nil {
		return FoldersResult{}, errUnavailable
	}
	folders, err := s.SetFolders(ctx, p.target(), p.Paths)
	return FoldersResult{Folders: folders}, err
}

func (s *Service) readDocumentRPC(ctx context.Context, p ReadDocumentParams) (DocumentView, error) {
	if s == nil {
		return DocumentView{}, errUnavailable
	}
	return s.ReadDocument(ctx, ReadDocumentRequest{Path: p.Path, ProjectID: p.ProjectID, RemoteHost: p.RemoteHost})
}
