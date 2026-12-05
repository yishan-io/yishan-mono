package toolschema

import (
	"testing"
	"testing/fstest"
)

func TestCheckFindsEachKindOfProblem(t *testing.T) {
	files := func(content string) fstest.MapFS {
		return fstest.MapFS{"schemas/a.json": {Data: []byte(content)}}
	}
	valid := `{"type": "object", "required": ["x"], "properties": {"x": {"type": "string"}}}`
	if err := Check(files(valid), []string{"a"}); err != nil {
		t.Fatalf("a valid schema: %v", err)
	}
	for name, test := range map[string]struct {
		files fstest.MapFS
		tools []string
	}{
		"missing schema":    {files(valid), []string{"a", "b"}},
		"schema of no tool": {files(valid), nil},
		"not json":          {files(`{`), []string{"a"}},
		"not an object":     {files(`{"type": "string"}`), []string{"a"}},
		"unknown required":  {files(`{"type": "object", "required": ["y"], "properties": {}}`), []string{"a"}},
	} {
		if err := Check(test.files, test.tools); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
	if Load(files(valid), "a") == nil {
		t.Fatal("Load returned nothing")
	}
}
