package main

import (
	"fmt"
	"reflect"
	"regexp"
	"sort"
	"strings"
)

// reservedNames cannot be used for a generated type: they are emitted by the
// generator itself or are TypeScript globals the output relies on.
var reservedNames = map[string]bool{
	"DaemonMethods": true, "Record": true, "Date": true, "Array": true, "Promise": true,
}

var identifierPattern = regexp.MustCompile(`^[A-Za-z_$][A-Za-z0-9_$]*$`)

func propertyName(name string) string {
	if identifierPattern.MatchString(name) {
		return name
	}
	return fmt.Sprintf("%q", name)
}

// assignNames gives every discovered struct a TS name. The name is the Go
// type name. When several types share one, each of them is prefixed with the
// last element of its package path ("git.Result" and "rpc.Result" become
// GitResult and RpcResult); if that still collides, more path elements are
// added. A collision that cannot be resolved is an error.
func (g *generator) assignNames() error {
	groups := map[string][]reflect.Type{}
	for _, t := range g.structs {
		groups[baseName(t)] = append(groups[baseName(t)], t)
	}
	for base, group := range groups {
		if len(group) == 1 {
			g.names[group[0]] = base
			continue
		}
		if err := g.nameCollision(base, group); err != nil {
			return err
		}
	}
	return g.checkNames()
}

func (g *generator) nameCollision(base string, group []reflect.Type) error {
	for depth := 1; depth <= 8; depth++ {
		names := map[string]bool{}
		for _, t := range group {
			names[qualifiedName(t, depth)] = true
		}
		if len(names) < len(group) {
			continue
		}
		for _, t := range group {
			g.names[t] = qualifiedName(t, depth)
		}
		return nil
	}
	return fmt.Errorf("cannot give the types named %s distinct TS names", base)
}

// qualifiedName prefixes the type name with the last `depth` package path
// elements, each in PascalCase.
func qualifiedName(t reflect.Type, depth int) string {
	parts := strings.Split(t.PkgPath(), "/")
	parts = parts[max(0, len(parts)-depth):]
	var b strings.Builder
	for _, part := range parts {
		b.WriteString(pascal(part))
	}
	return b.String() + baseName(t)
}

// baseName is the Go type name with an upper-case first letter, because an
// unexported Go type (gitChange) can still be part of the wire shape.
func baseName(t reflect.Type) string {
	name := t.Name()
	return strings.ToUpper(name[:1]) + name[1:]
}

func pascal(s string) string {
	var b strings.Builder
	upper := true
	for _, r := range s {
		if r == '-' || r == '_' || r == '.' {
			upper = true
			continue
		}
		if upper {
			b.WriteString(strings.ToUpper(string(r)))
			upper = false
			continue
		}
		b.WriteRune(r)
	}
	return b.String()
}

// checkNames rejects reserved names and names two types ended up sharing.
func (g *generator) checkNames() error {
	seen := map[string]reflect.Type{}
	for _, t := range g.structs {
		name := g.names[t]
		if reservedNames[name] {
			return fmt.Errorf("type %s: the name %q is reserved", t, name)
		}
		if other, dup := seen[name]; dup {
			return fmt.Errorf("types %s and %s both map to TS name %s", other, t, name)
		}
		seen[name] = t
	}
	return nil
}

// sortedStructs lists the discovered structs ordered by TS name.
func (g *generator) sortedStructs() []reflect.Type {
	list := append([]reflect.Type(nil), g.structs...)
	sort.Slice(list, func(i, j int) bool { return g.names[list[i]] < g.names[list[j]] })
	return list
}
