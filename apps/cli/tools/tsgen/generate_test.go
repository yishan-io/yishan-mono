package main

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
	"time"

	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/tools/tsgen/fixtures/alpha"
	"yishan/apps/cli/tools/tsgen/fixtures/beta"
)

type base struct {
	ID   string `json:"id"`
	Kind string `json:"kind"`
}

type embeddedPtr struct {
	Extra string `json:"extra"`
}

type shapes struct {
	base
	*embeddedPtr
	Kind     string            `json:"kind"` // shadows base.Kind
	Name     *string           `json:"name"`
	Nick     *string           `json:"nick,omitempty"`
	Count    int               `json:"count,omitempty"`
	Zero     time.Time         `json:"zero,omitzero"`
	Hidden   string            `json:"-"`
	Renamed  string            `json:"other_name"`
	Tags     []string          `json:"tags"`
	Matrix   [][]int           `json:"matrix"`
	Labels   map[string]string `json:"labels"`
	ByNumber map[int]bool      `json:"byNumber"`
	Data     []byte            `json:"data"`
	When     time.Time         `json:"when"`
	Wait     time.Duration     `json:"wait"`
	Raw      json.RawMessage   `json:"raw"`
	Any      any               `json:"any"`
	Maybe    []*string         `json:"maybe"`
	Inline   struct {
		X int `json:"x"`
	} `json:"inline"`
	unexported string
}

type gitLike struct{ N int }

func generate(t *testing.T, params, result reflect.Type) (string, error) {
	t.Helper()
	return Generate([]rpc.MethodInfo{{Name: "test.method", Params: params, Result: result}})
}

func mustGenerate(t *testing.T, params, result reflect.Type) string {
	t.Helper()
	out, err := generate(t, params, result)
	if err != nil {
		t.Fatalf("Generate: %v", err)
	}
	return out
}

func TestGenerate_StructMappingRules(t *testing.T) {
	_ = shapes{unexported: ""} // the field exists to prove unexported fields are skipped
	out := mustGenerate(t, nil, reflect.TypeFor[shapes]())
	for _, want := range []string{
		"  id: string;",                        // embedded struct flattened
		"  extra?: string;",                    // nil-able embedded pointer: its fields are optional
		"  kind: string;",                      // the shallower field wins
		"  name: string | null;",               // pointer without omitempty
		"  nick?: string;",                     // pointer with omitempty: absent, not null
		"  count?: number;",                    // omitempty
		"  zero?: string;",                     // omitzero
		"  other_name: string;",                // name override
		"  tags: string[];",                    // slice
		"  matrix: number[][];",                // nested slice
		"  labels: Record<string, string>;",    // map
		"  byNumber: Record<string, boolean>;", // integer keys are written as text
		"  data: string;",                      // []byte is base64
		"  when: string;",                      // time.Time
		"  wait: number;",                      // time.Duration
		"  raw: unknown;",                      // json.RawMessage
		"  any: unknown;",                      // interface
		"  maybe: (string | null)[];",          // pointer elements are parenthesized
		"  inline: { x: number; };",            // anonymous struct
	} {
		if !strings.Contains(out, want) {
			t.Errorf("output lacks %q:\n%s", want, out)
		}
	}
	for _, unwanted := range []string{"Hidden", "hidden", "unexported", "  kind: string;\n  kind"} {
		if strings.Contains(out, unwanted) {
			t.Errorf("output has %q:\n%s", unwanted, out)
		}
	}
	if strings.Count(out, "  kind:") != 1 {
		t.Errorf("kind must appear once:\n%s", out)
	}
}

func TestGenerate_MethodsEntries(t *testing.T) {
	out, err := Generate([]rpc.MethodInfo{
		{Name: "a.noParams", Result: reflect.TypeFor[string]()},
		{Name: "a.noResult", Params: reflect.TypeFor[alpha.Result]()},
		{Name: "a.list", Params: reflect.TypeFor[[]string](), Result: reflect.TypeFor[map[string]int]()},
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{
		`"a.noParams": { params: undefined; result: string };`,
		`"a.noResult": { params: Result; result: Record<string, never> };`,
		`"a.list": { params: string[]; result: Record<string, number> };`,
	} {
		if !strings.Contains(out, want) {
			t.Errorf("output lacks %q:\n%s", want, out)
		}
	}
}

func TestGenerate_NameCollisionFailsAndNamesBothTypes(t *testing.T) {
	_, err := Generate([]rpc.MethodInfo{
		{Name: "a.one", Result: reflect.TypeFor[alpha.Result]()},
		{Name: "a.two", Result: reflect.TypeFor[beta.Result]()},
	})
	if err == nil {
		t.Fatal("expected a collision error")
	}
	for _, want := range []string{"fixtures/alpha.Result", "fixtures/beta.Result", "tsNames"} {
		if !strings.Contains(err.Error(), want) {
			t.Errorf("error lacks %q: %v", want, err)
		}
	}
}

func TestGenerate_TsNamesOverrideResolvesACollision(t *testing.T) {
	tsNames[goKey(reflect.TypeFor[alpha.Result]())] = "AlphaThing"
	defer delete(tsNames, goKey(reflect.TypeFor[alpha.Result]()))
	out, err := Generate([]rpc.MethodInfo{
		{Name: "a.one", Result: reflect.TypeFor[alpha.Result]()},
		{Name: "a.two", Result: reflect.TypeFor[beta.Result]()},
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"export type AlphaThing = {", "export type Result = {", "result: AlphaThing"} {
		if !strings.Contains(out, want) {
			t.Errorf("output lacks %q:\n%s", want, out)
		}
	}
}

func TestGenerate_UnexportedTypeNameIsCapitalized(t *testing.T) {
	out := mustGenerate(t, nil, reflect.TypeFor[gitLike]())
	if !strings.Contains(out, "export type GitLike = {") {
		t.Errorf("unexpected output:\n%s", out)
	}
}

type marshalled struct{}

func (marshalled) MarshalJSON() ([]byte, error) { return []byte(`"x"`), nil }

type textMarshalled struct{}

func (textMarshalled) MarshalText() ([]byte, error) { return []byte("x"), nil }

type genericBox[T any] struct{ V T }

func TestGenerate_RejectsWhatItCannotMap(t *testing.T) {
	cases := map[string]reflect.Type{
		"MarshalJSON": reflect.TypeFor[struct{ V marshalled }](),
		"MarshalText": reflect.TypeFor[struct{ V *textMarshalled }](),
		"map keys":    reflect.TypeFor[map[struct{ A int }]string](),
		"generic":     reflect.TypeFor[genericBox[int]](),
		"channel":     reflect.TypeFor[struct{ C chan int }](),
		"byte arrays": reflect.TypeFor[struct{ B [4]byte }](),
		"unknown option": reflect.TypeFor[struct {
			N int `json:"n,string"`
		}](),
		"format tag": reflect.TypeFor[struct {
			N int `json:"n" format:"base64"`
		}](),
		"func":             reflect.TypeFor[struct{ F func() }](),
		"complex":          reflect.TypeFor[struct{ C complex128 }](),
		"unsupported root": reflect.TypeFor[marshalled](),
	}
	for name, typ := range cases {
		if _, err := generate(t, nil, typ); err == nil {
			t.Errorf("%s: Generate succeeded, want an error", name)
		}
	}
}

func TestGenerate_RejectsReservedName(t *testing.T) {
	type DaemonMethods struct{ A int }
	if _, err := generate(t, nil, reflect.TypeFor[DaemonMethods]()); err == nil {
		t.Fatal("a type named DaemonMethods must be rejected")
	}
}

func TestGenerate_SelfReferenceTerminates(t *testing.T) {
	type node struct {
		Children []*node `json:"children"`
	}
	out := mustGenerate(t, nil, reflect.TypeFor[node]())
	if !strings.Contains(out, "children: (Node | null)[];") {
		t.Errorf("unexpected output:\n%s", out)
	}
}

func TestGenerate_TypeTag(t *testing.T) {
	type taggedBase struct {
		Filter *string `json:"filter,omitempty" ts:"string | string[]"`
		Hidden string  `json:"-"                ts:"never"`
	}
	type taggedFields struct {
		taggedBase
		Payload marshalled `json:"payload" ts:"string"`
		Count   *int       `json:"renamed" ts:"number | null"`
		Plain   bool       `json:"plain"`
	}
	out := mustGenerate(t, reflect.TypeFor[taggedFields](), nil)
	for _, want := range []string{
		"filter?: string | string[];", "payload: string;", "renamed: number | null;", "plain: boolean;",
	} {
		if !strings.Contains(out, want) {
			t.Errorf("output lacks %q:\n%s", want, out)
		}
	}
	if strings.Contains(out, "Hidden:") || strings.Contains(out, "hidden:") {
		t.Errorf("JSON-excluded field must not be generated:\n%s", out)
	}
}

func TestGenerate_ScheduledJobNullableUpdates(t *testing.T) {
	out := mustGenerate(t, reflect.TypeFor[rpc.ScheduledJobUpdateParams](), nil)
	for _, want := range []string{"model?: string | null;", "command?: string | null;"} {
		if !strings.Contains(out, want) {
			t.Errorf("output lacks %q:\n%s", want, out)
		}
	}
	if strings.Contains(out, "OptionalNullable") {
		t.Errorf("internal nullable-field tracking leaked into the contract:\n%s", out)
	}
}

func TestGenerate_LocalTaskStatusFilter(t *testing.T) {
	for _, typ := range []reflect.Type{
		reflect.TypeFor[localtask.LocalTaskListParams](),
		reflect.TypeFor[localtask.LocalTaskSearchParams](),
		reflect.TypeFor[localtask.LocalTaskListProjectionParams](),
	} {
		out := mustGenerate(t, typ, nil)
		if !strings.Contains(out, "status?: string | string[];") {
			t.Errorf("%s: missing scalar-or-array status:\n%s", typ, out)
		}
	}
}
