package cmd

import (
	"context"
	"errors"
	"testing"

	"yishan/apps/cli/internal/account"
	"yishan/apps/cli/internal/daemonctl"
	"yishan/apps/cli/internal/rpc"
)

type fakeAccessTokenDaemon struct {
	method string
}

func (f *fakeAccessTokenDaemon) Call(_ context.Context, method string, _ any, out any) error {
	f.method = method
	*out.(*account.AccessTokenResult) = account.AccessTokenResult{AccessToken: "from-daemon"}
	return nil
}

func TestCurrentAccessToken(t *testing.T) {
	daemon := &fakeAccessTokenDaemon{}
	for _, tc := range []struct {
		name      string
		daemonErr error
		localErr  error
		want      string
		wantErr   bool
	}{
		{name: "running daemon", want: "from-daemon"},
		{name: "no daemon", daemonErr: daemonctl.ErrNotRunning, want: "local"},
		{name: "no daemon, signed out", daemonErr: daemonctl.ErrNotRunning, localErr: errors.New("x"), wantErr: true},
		{name: "daemon state unreadable", daemonErr: errors.New("bad state"), wantErr: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			local := func() (account.AccessTokenResult, error) {
				return account.AccessTokenResult{AccessToken: "local"}, tc.localErr
			}

			got, err := currentAccessToken(context.Background(), daemon, tc.daemonErr, local)
			if (err != nil) != tc.wantErr || got.AccessToken != tc.want {
				t.Fatalf("token = %q, err = %v; want %q, error %v", got.AccessToken, err, tc.want, tc.wantErr)
			}
			if tc.want == "from-daemon" && daemon.method != rpc.MethodAppGetAccessToken {
				t.Fatalf("daemon method = %q", daemon.method)
			}
		})
	}
}
