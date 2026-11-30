package rpc

import (
	"context"
	"encoding/json"
	"errors"
	"reflect"
	"testing"
)

type tableReq struct {
	Name string `json:"name"`
}

type tableRes struct {
	Greeting string   `json:"greeting"`
	Tags     []string `json:"tags"`
}

func newTableRouter() *Router {
	router := NewRouter()
	Register(router, "demo.greet", func(_ context.Context, req tableReq) (tableRes, error) {
		return tableRes{Greeting: "hi " + req.Name}, nil
	})
	RegisterNoParams(router, "demo.ping", func(context.Context) (string, error) { return "pong", nil })
	Register(router, "demo.fail", func(context.Context, tableReq) (tableRes, error) {
		return tableRes{}, errors.New("boom")
	})
	return router
}

func TestRegister_DecodesParamsAndCallsTypedFunction(t *testing.T) {
	params := json.RawMessage(`{"name":"ann"}`)
	got, err := newTableRouter().Call(context.Background(), &Connection{}, "demo.greet", params)
	if err != nil {
		t.Fatalf("Call: %v", err)
	}
	if res, ok := got.(tableRes); !ok || res.Greeting != "hi ann" {
		t.Fatalf("result = %#v", got)
	}
}

func TestRegister_BadParamsAreInvalidParams(t *testing.T) {
	router := newTableRouter()
	for _, params := range []json.RawMessage{nil, json.RawMessage(`[1]`)} {
		_, err := router.Call(context.Background(), &Connection{}, "demo.greet", params)
		if got := MapRPCError(err); got == nil || got.Code != CodeInvalidParams {
			t.Fatalf("params %s: error = %#v, want invalid params", params, got)
		}
	}
}

func TestRegisterNoParams_IgnoresParams(t *testing.T) {
	got, err := newTableRouter().Call(context.Background(), &Connection{}, "demo.ping", nil)
	if err != nil || got != "pong" {
		t.Fatalf("Call = %v, %v", got, err)
	}
}

func TestRegisterConnNoParams_ForwardsContextAndConnection(t *testing.T) {
	router := NewRouter()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	connection := NewConnection(nil)
	defer connection.Close()
	RegisterConnNoParams(router, "demo.stream", func(gotCtx context.Context, gotConn *Connection) (bool, error) {
		return gotCtx == ctx && gotConn == connection, nil
	})
	for _, params := range []json.RawMessage{nil, json.RawMessage(`{}`), json.RawMessage(`ignored`)} {
		got, err := router.Call(ctx, connection, "demo.stream", params)
		if err != nil || got != true {
			t.Fatalf("params %s: result = %v, %v", params, got, err)
		}
	}
	methods := router.Methods()
	if methods[0].Params != nil || methods[0].Result != reflect.TypeFor[bool]() {
		t.Fatalf("method types = %+v", methods[0])
	}
}

func TestRegister_ServiceErrorsMapToServerError(t *testing.T) {
	_, err := newTableRouter().Call(context.Background(), &Connection{}, "demo.fail", json.RawMessage(`{}`))
	if got := MapRPCError(err); got == nil || got.Code != CodeServerError {
		t.Fatalf("error = %#v, want server error", got)
	}
}

func TestRouter_UnknownMethodInTableNamespaceIsNotFound(t *testing.T) {
	router := newTableRouter()
	router.Register("system", fakeCallHandler("system"))
	_, err := router.Call(context.Background(), &Connection{}, "demo.nope", nil)
	if got := MapRPCError(err); got == nil || got.Code != CodeMethodNotFound {
		t.Fatalf("error = %#v, want method not found", got)
	}
}

func TestRegister_DuplicateNamePanics(t *testing.T) {
	defer func() {
		if recover() == nil {
			t.Fatal("registering a method twice must panic")
		}
	}()
	router := newTableRouter()
	RegisterNoParams(router, "demo.ping", func(context.Context) (string, error) { return "", nil })
}

func TestRouter_MethodsExposeTypes(t *testing.T) {
	methods := newTableRouter().Methods()
	want := []MethodInfo{
		{Name: "demo.fail", Params: reflect.TypeFor[tableReq](), Result: reflect.TypeFor[tableRes]()},
		{Name: "demo.greet", Params: reflect.TypeFor[tableReq](), Result: reflect.TypeFor[tableRes]()},
		{Name: "demo.ping", Result: reflect.TypeFor[string]()},
	}
	if !reflect.DeepEqual(methods, want) {
		t.Fatalf("Methods() = %#v, want %#v", methods, want)
	}
}

func TestHandleMessage_EncodesNilListResultAsEmptyArray(t *testing.T) {
	router := NewRouter()
	RegisterNoParams(router, "demo.list", func(context.Context) (tableRes, error) { return tableRes{}, nil })
	server := &Server{Handler: router}
	resp := server.HandleMessage(
		context.Background(),
		&Connection{},
		[]byte(`{"jsonrpc":"2.0","id":1,"method":"demo.list"}`),
	)
	wire, err := json.Marshal(resp)
	if err != nil {
		t.Fatal(err)
	}
	if want := `{"jsonrpc":"2.0","id":1,"result":{"greeting":"","tags":[]}}`; string(wire) != want {
		t.Fatalf("wire = %s, want %s", wire, want)
	}
}
