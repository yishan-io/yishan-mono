package overview

import (
	"context"
	"encoding/json"
	"errors"
	"reflect"
	"testing"
	"time"

	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/rpc"
)

var testNow = time.Date(2026, 11, 20, 12, 0, 0, 0, time.UTC)

type fakeStore struct {
	filter      sqlite.OverviewFilter
	granularity sqlite.OverviewGranularity
	calls       []string
}

func (f *fakeStore) GetTokenUsageSeries(
	_ context.Context,
	filter sqlite.OverviewFilter,
	granularity sqlite.OverviewGranularity,
) (sqlite.OverviewTokenUsageResult, error) {
	f.filter, f.granularity = filter, granularity
	f.calls = append(f.calls, "tokenUsage")
	return sqlite.OverviewTokenUsageResult{GrandTotal: 1}, nil
}

func (f *fakeStore) GetModelBreakdown(
	_ context.Context,
	filter sqlite.OverviewFilter,
) (sqlite.OverviewModelBreakdownResult, error) {
	f.filter = filter
	f.calls = append(f.calls, "modelBreakdown")
	return sqlite.OverviewModelBreakdownResult{}, nil
}

func (f *fakeStore) GetWorkspaceInsights(
	_ context.Context,
	filter sqlite.OverviewFilter,
) (sqlite.OverviewWorkspaceInsightsResult, error) {
	f.filter = filter
	f.calls = append(f.calls, "workspaceInsights")
	return sqlite.OverviewWorkspaceInsightsResult{}, nil
}

func newTestRouter() (*rpc.Router, *fakeStore) {
	store := &fakeStore{}
	service := NewService(Deps{Store: store, Now: func() time.Time { return testNow }})
	router := rpc.NewRouter()
	service.Register(router)
	return router, store
}

func call(t *testing.T, router *rpc.Router, method, params string) error {
	t.Helper()
	_, err := router.Call(context.Background(), nil, method, json.RawMessage(params))
	return err
}

func TestOverview_FilterFromRangeAndScope(t *testing.T) {
	router, store := newTestRouter()
	err := call(
		t,
		router,
		rpc.MethodOverviewTokenUsage,
		`{"range":"30d","projectId":" p1 ","organizationId":"o1","granularity":"hour"}`,
	)
	if err != nil {
		t.Fatal(err)
	}
	want := sqlite.OverviewFilter{
		Since:          testNow.AddDate(0, 0, -30),
		Until:          testNow,
		ProjectID:      "p1",
		OrganizationID: "o1",
	}
	if store.filter != want || store.granularity != sqlite.OverviewGranularityHour {
		t.Fatalf("filter = %+v granularity = %s", store.filter, store.granularity)
	}
}

func TestOverview_GranularityDefaultsToDay(t *testing.T) {
	router, store := newTestRouter()
	if err := call(t, router, rpc.MethodOverviewTokenUsage, `{"range":"7d"}`); err != nil {
		t.Fatal(err)
	}
	if store.granularity != sqlite.OverviewGranularityDay || store.filter.ProjectID != "" ||
		store.filter.OrganizationID != "" {
		t.Fatalf("store = %+v", store)
	}
}

func TestOverview_RoutesEveryMethod(t *testing.T) {
	router, store := newTestRouter()
	methods := router.Methods()
	if len(methods) != 3 {
		t.Fatalf("registered methods = %d, want 3", len(methods))
	}
	for _, method := range methods {
		if method.Params == nil || method.Result == nil {
			t.Fatalf("missing types for %s: %+v", method.Name, method)
		}
	}
	for _, method := range []string{
		rpc.MethodOverviewTokenUsage,
		rpc.MethodOverviewModelBreakdown,
		rpc.MethodOverviewWorkspaceInsights,
	} {
		if err := call(t, router, method, `{"range":"90d"}`); err != nil {
			t.Fatalf("%s: %v", method, err)
		}
	}
	if len(store.calls) != 3 || store.calls[1] != "modelBreakdown" || store.calls[2] != "workspaceInsights" {
		t.Fatalf("calls = %v", store.calls)
	}
}

func TestOverview_ReturnsTypedStoreResults(t *testing.T) {
	router, _ := newTestRouter()
	for _, test := range []struct {
		method string
		want   any
	}{
		{rpc.MethodOverviewTokenUsage, sqlite.OverviewTokenUsageResult{GrandTotal: 1}},
		{rpc.MethodOverviewModelBreakdown, sqlite.OverviewModelBreakdownResult{}},
		{rpc.MethodOverviewWorkspaceInsights, sqlite.OverviewWorkspaceInsightsResult{}},
	} {
		t.Run(test.method, func(t *testing.T) {
			got, err := router.Call(context.Background(), nil, test.method, json.RawMessage(`{"range":"7d"}`))
			if err != nil || !reflect.DeepEqual(got, test.want) {
				t.Fatalf("result = %#v, %v; want %#v", got, err, test.want)
			}
		})
	}
}

func TestOverview_RejectsInvalidParams(t *testing.T) {
	router, store := newTestRouter()
	cases := []struct {
		method, params string
		code           int
	}{
		{rpc.MethodOverviewTokenUsage, `{"range":"1d"}`, rpc.CodeInvalidParams},
		{rpc.MethodOverviewTokenUsage, `{"range":"7d","granularity":"week"}`, rpc.CodeInvalidParams},
		{rpc.MethodOverviewModelBreakdown, `{}`, rpc.CodeInvalidParams},
		{rpc.MethodOverviewWorkspaceInsights, `not json`, rpc.CodeInvalidParams},
		{"overview.agentKindBreakdown", `{"range":"7d"}`, rpc.CodeMethodNotFound},
	}
	for _, tc := range cases {
		err := call(t, router, tc.method, tc.params)
		var rpcErr *rpc.Error
		if !errors.As(err, &rpcErr) || rpcErr.Code != tc.code {
			t.Fatalf("%s %s: err = %v", tc.method, tc.params, err)
		}
	}
	if len(store.calls) != 0 {
		t.Fatalf("store called: %v", store.calls)
	}
}
