package main

import (
	"fmt"
	"reflect"
	"sort"
	"strings"
)

// field is one JSON property of a struct as encoding/json sees it.
type field struct {
	name     string
	override string
	typ      reflect.Type
	optional bool // omitted from the output in some cases (omitempty, omitzero, nil embedded pointer)
	depth    int
	tagged   bool
	index    int
}

// jsonTag is the parsed `json:"..."` tag of one struct field.
type jsonTag struct {
	name     string
	skip     bool
	optional bool
}

// parseTag reads the json tag. Options the generator cannot express are an
// error rather than a guess.
func parseTag(sf reflect.StructField) (jsonTag, error) {
	if _, hasFormat := sf.Tag.Lookup("format"); hasFormat {
		return jsonTag{}, fmt.Errorf("field %s: `format` tags are not supported", sf.Name)
	}
	raw, ok := sf.Tag.Lookup("json")
	if !ok {
		return jsonTag{}, nil
	}
	if raw == "-" {
		return jsonTag{skip: true}, nil
	}
	name, options, _ := strings.Cut(raw, ",")
	tag := jsonTag{name: name}
	for _, option := range strings.Split(options, ",") {
		switch option {
		case "omitempty", "omitzero":
			tag.optional = true
		case "", "inline", "case:ignore", "case:strict":
		default:
			return jsonTag{}, fmt.Errorf("field %s: json option %q is not supported", sf.Name, option)
		}
	}
	return tag, nil
}

// structFields returns the JSON properties of t, flattening embedded structs
// and resolving name conflicts the way encoding/json does: the shallowest
// field wins; at equal depth a tagged field wins; otherwise all are dropped.
func structFields(t reflect.Type) ([]field, error) {
	var all []field
	if err := collectFields(t, 0, false, map[reflect.Type]bool{}, &all); err != nil {
		return nil, err
	}
	return dominantFields(all), nil
}

func collectFields(t reflect.Type, depth int, optional bool, visiting map[reflect.Type]bool, out *[]field) error {
	if visiting[t] {
		return nil
	}
	visiting[t] = true
	defer delete(visiting, t)
	for i := range t.NumField() {
		sf := t.Field(i)
		tag, err := parseTag(sf)
		if err != nil {
			return fmt.Errorf("%s: %w", t, err)
		}
		if tag.skip {
			continue
		}
		if err := collectField(sf, tag, depth, optional, visiting, out); err != nil {
			return err
		}
	}
	return nil
}

func collectField(
	sf reflect.StructField, tag jsonTag, depth int, optional bool, visiting map[reflect.Type]bool, out *[]field,
) error {
	if sf.Anonymous && tag.name == "" {
		embedded := sf.Type
		isPtr := embedded.Kind() == reflect.Pointer
		if isPtr {
			embedded = embedded.Elem()
		}
		if embedded.Kind() == reflect.Struct {
			return collectFields(embedded, depth+1, optional || isPtr, visiting, out)
		}
	}
	if !sf.IsExported() {
		return nil
	}
	name := tag.name
	if name == "" {
		name = sf.Name
	}
	*out = append(*out, field{
		name: name, typ: sf.Type, override: sf.Tag.Get("ts"), optional: optional || tag.optional,
		depth: depth, tagged: tag.name != "", index: len(*out),
	})
	return nil
}

func dominantFields(all []field) []field {
	byName := map[string][]field{}
	for _, f := range all {
		byName[f.name] = append(byName[f.name], f)
	}
	var result []field
	for _, group := range byName {
		if winner, ok := dominant(group); ok {
			result = append(result, winner)
		}
	}
	sort.Slice(result, func(i, j int) bool { return result[i].index < result[j].index })
	return result
}

func dominant(group []field) (field, bool) {
	minDepth := group[0].depth
	for _, f := range group {
		minDepth = min(minDepth, f.depth)
	}
	var shallow, tagged []field
	for _, f := range group {
		if f.depth != minDepth {
			continue
		}
		shallow = append(shallow, f)
		if f.tagged {
			tagged = append(tagged, f)
		}
	}
	switch {
	case len(shallow) == 1:
		return shallow[0], true
	case len(tagged) == 1:
		return tagged[0], true
	}
	return field{}, false
}
