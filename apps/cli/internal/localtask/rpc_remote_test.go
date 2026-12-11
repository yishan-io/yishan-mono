package localtask_test

import (
	"strings"
	"testing"

	domain "yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/rpc"
)

// The phone reads tasks through the relay; no write may be reachable from it.
func TestRegister_OnlyReadMethodsAllowRemote(t *testing.T) {
	router := rpc.NewRouter()
	domain.NewService(domain.Deps{}).Register(router)
	wantRemote := map[string]bool{
		rpc.MethodLocalTaskGet:            true,
		rpc.MethodLocalTaskGetDetails:     true,
		rpc.MethodLocalTaskList:           true,
		rpc.MethodLocalTaskListProjection: true,
		rpc.MethodLocalTaskReadDocument:   true,
	}
	seen := 0
	for _, method := range router.Methods() {
		if !strings.HasPrefix(method.Name, "localTask.") {
			continue
		}
		seen++
		if method.Remote != wantRemote[method.Name] {
			t.Errorf("%s remote = %v, want %v", method.Name, method.Remote, wantRemote[method.Name])
		}
	}
	if seen == 0 {
		t.Fatal("no localTask methods registered")
	}
}
