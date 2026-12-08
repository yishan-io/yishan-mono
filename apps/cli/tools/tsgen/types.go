package main

import (
	"encoding"
	"encoding/json"
	jsonv2 "encoding/json/v2"
	"fmt"
	"reflect"
	"strings"
	"time"

	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
)

// knownTypes are the types with a custom encoding the generator understands.
// Any other type with a marshaller is an error: add it here, with the TS type
// that matches its wire form, after reading its MarshalJSON.
var knownTypes = map[reflect.Type]string{
	reflect.TypeFor[time.Time]():       "string", // RFC 3339 text
	reflect.TypeFor[time.Duration]():   "number", // nanoseconds (v1 semantics)
	reflect.TypeFor[json.RawMessage](): "unknown",
	// A tagged union of session events; packages/core keeps the event types next
	// to the event contract (packages/core/src/daemon/agentSession.ts).
	reflect.TypeFor[nativeagentsvc.SessionEventEnvelope](): "unknown",
}

var marshalerTypes = []reflect.Type{
	reflect.TypeFor[json.Marshaler](),
	reflect.TypeFor[encoding.TextMarshaler](),
	reflect.TypeFor[jsonv2.MarshalerTo](),
}

// generator turns Go types into TypeScript type expressions. It runs twice
// over the same types: the first pass discovers the named structs so they can
// be given names; the second renders them with those names.
type generator struct {
	named   bool // second pass: names are assigned
	names   map[reflect.Type]string
	structs []reflect.Type
	seen    map[reflect.Type]bool
}

func newGenerator() *generator {
	return &generator{names: map[reflect.Type]string{}, seen: map[reflect.Type]bool{}}
}

// typeExpr is the TS type of a value of Go type t on the wire.
func (g *generator) typeExpr(t reflect.Type) (string, error) {
	if t.Kind() == reflect.Pointer {
		inner, err := g.typeExpr(t.Elem())
		return inner + " | null", err
	}
	if known, ok := knownTypes[t]; ok {
		return known, nil
	}
	if err := checkMarshaler(t); err != nil {
		return "", err
	}
	switch t.Kind() {
	case reflect.Bool:
		return "boolean", nil
	case reflect.String:
		return "string", nil
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64,
		reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64,
		reflect.Float32, reflect.Float64:
		return "number", nil
	case reflect.Interface:
		return "unknown", nil
	case reflect.Slice, reflect.Array:
		return g.listExpr(t)
	case reflect.Map:
		return g.mapExpr(t)
	case reflect.Struct:
		return g.structExpr(t)
	}
	return "", fmt.Errorf("type %s (kind %s) has no JSON mapping", t, t.Kind())
}

func checkMarshaler(t reflect.Type) error {
	for _, marshaler := range marshalerTypes {
		if t.Implements(marshaler) || reflect.PointerTo(t).Implements(marshaler) {
			return fmt.Errorf("type %s has a custom marshaller (%s); add it to knownTypes", t, marshaler.Name())
		}
	}
	return nil
}

func (g *generator) listExpr(t reflect.Type) (string, error) {
	elem := t.Elem()
	if elem.Kind() == reflect.Uint8 {
		if t.Kind() == reflect.Array {
			return "", fmt.Errorf("type %s: byte arrays are not supported", t)
		}
		return "string", nil // []byte is base64 text
	}
	inner, err := g.typeExpr(elem)
	if err != nil {
		return "", err
	}
	return parenthesize(inner) + "[]", nil
}

func (g *generator) mapExpr(t reflect.Type) (string, error) {
	switch t.Key().Kind() {
	case reflect.String, reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64,
		reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		// JSON object keys are always strings, integer keys are written as text.
	default:
		return "", fmt.Errorf("type %s: map keys of kind %s are not supported", t, t.Key().Kind())
	}
	if err := checkMarshaler(t.Key()); err != nil {
		return "", err
	}
	value, err := g.typeExpr(t.Elem())
	if err != nil {
		return "", err
	}
	return "Record<string, " + value + ">", nil
}

func parenthesize(expr string) string {
	if strings.Contains(expr, " | ") {
		return "(" + expr + ")"
	}
	return expr
}

// structExpr is a reference to a named struct, or the inline body of an
// anonymous one.
func (g *generator) structExpr(t reflect.Type) (string, error) {
	if t.Name() == "" {
		return g.structBody(t, " ", "{ ", " }")
	}
	if strings.Contains(t.Name(), "[") {
		return "", fmt.Errorf("type %s: generic types are not supported", t)
	}
	if !g.seen[t] {
		g.seen[t] = true
		g.structs = append(g.structs, t)
	}
	if !g.named {
		return "?", nil
	}
	return g.names[t], nil
}

// structBody renders the properties of t, separated by sep, between open and
// closing. A struct without properties is an empty record.
func (g *generator) structBody(t reflect.Type, sep, open, closing string) (string, error) {
	fields, err := structFields(t)
	if err != nil {
		return "", err
	}
	if len(fields) == 0 {
		return "Record<string, never>", nil
	}
	var b strings.Builder
	props := make([]string, 0, len(fields))
	for _, f := range fields {
		prop, err := g.property(f)
		if err != nil {
			return "", fmt.Errorf("%s.%s: %w", t, f.name, err)
		}
		props = append(props, prop)
	}
	b.WriteString(open + strings.Join(props, ";"+sep) + ";" + closing)
	return b.String(), nil
}

// property renders `name?: type`. A ts tag replaces the complete type expression;
// JSON tags still control the property name and whether it is optional.
func (g *generator) property(f field) (string, error) {
	expr := f.override
	if expr == "" {
		typ := f.typ
		if f.optional && typ.Kind() == reflect.Pointer {
			typ = typ.Elem() // absent instead of null
		}
		var err error
		expr, err = g.typeExpr(typ)
		if err != nil {
			return "", err
		}
	}
	mark := ""
	if f.optional {
		mark = "?"
	}
	return propertyName(f.name) + mark + ": " + expr, nil
}
