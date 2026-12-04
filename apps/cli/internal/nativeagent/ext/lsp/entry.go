package lsp

import (
	"encoding/json"
	"strings"
	"time"
)

// normalizeServer validates one server entry field by field.
func normalizeServer(name string, raw json.RawMessage, label string) (serverSpec, error) {
	if !isJSONObject(raw) {
		return serverSpec{}, modelError("%s must be an object.", label)
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil {
		return serverSpec{}, modelError("%s must be an object.", label)
	}
	spec := serverSpec{name: name}
	var err error
	if spec.command, err = requireStringArray(fields["command"], label+".command"); err != nil {
		return serverSpec{}, err
	}
	if len(spec.command) == 0 {
		return serverSpec{}, modelError("%s.command must contain at least one string.", label)
	}
	extensions, err := requireStringArray(fields["extensions"], label+".extensions")
	if err != nil {
		return serverSpec{}, err
	}
	for _, extension := range extensions {
		spec.extensions = append(spec.extensions, withLeadingDot(extension))
	}
	if err := normalizeOptional(&spec, fields, label); err != nil {
		return serverSpec{}, err
	}
	return spec, nil
}

// normalizeOptional validates the optional fields of a server entry.
func normalizeOptional(spec *serverSpec, fields map[string]json.RawMessage, label string) error {
	var err error
	if spec.env, err = optionalStringMap(fields["env"], label+".env"); err != nil {
		return err
	}
	if spec.initialization, err = optionalObject(fields["initialization"], label+".initialization"); err != nil {
		return err
	}
	if spec.skipDirectories, err = optionalDirectoryNames(
		fields["skipDirectories"],
		label+".skipDirectories",
	); err != nil {
		return err
	}
	timings := []struct {
		key string
		dst *time.Duration
	}{
		{"diagnosticsSettleMs", &spec.diagnosticsSettle},
		{"pushDiagnosticsGraceMs", &spec.pushGrace},
		{"pullDiagnosticsGraceMs", &spec.pullGrace},
	}
	for _, timing := range timings {
		if raw, ok := fields[timing.key]; ok {
			if *timing.dst, err = positiveDuration(raw, label+"."+timing.key); err != nil {
				return err
			}
		}
	}
	return nil
}

// requireStringArray reads a required array of strings.
func requireStringArray(raw json.RawMessage, label string) ([]string, error) {
	var values []string
	if len(raw) == 0 || json.Unmarshal(raw, &values) != nil || values == nil {
		return nil, modelError("%s must be an array of strings.", label)
	}
	return values, nil
}

// optionalStringMap reads an optional object of string values (env overrides).
func optionalStringMap(raw json.RawMessage, label string) (map[string]string, error) {
	if len(raw) == 0 {
		return nil, nil
	}
	if !isJSONObject(raw) {
		return nil, modelError("%s must be an object.", label)
	}
	var values map[string]string
	if err := json.Unmarshal(raw, &values); err != nil {
		return nil, modelError("%s must contain only string values.", label)
	}
	return values, nil
}

// optionalObject reads an optional object (initialization options).
func optionalObject(raw json.RawMessage, label string) (map[string]any, error) {
	if len(raw) == 0 {
		return nil, nil
	}
	var values map[string]any
	if !isJSONObject(raw) || json.Unmarshal(raw, &values) != nil {
		return nil, modelError("%s must be an object.", label)
	}
	return values, nil
}

// optionalDirectoryNames reads optional directory names, rejecting separators
// and reserved names, and drops repeats.
func optionalDirectoryNames(raw json.RawMessage, label string) ([]string, error) {
	if len(raw) == 0 {
		return nil, nil
	}
	var values []string
	if json.Unmarshal(raw, &values) != nil || values == nil {
		return nil, modelError("%s must be an array of directory names.", label)
	}
	var names []string
	seen := map[string]bool{}
	for _, value := range values {
		name := strings.TrimSpace(value)
		if name == "" || name == "." || name == ".." || strings.ContainsAny(name, `/\`) {
			return nil, modelError("%s must contain non-empty directory names without path separators.", label)
		}
		if !seen[name] {
			seen[name] = true
			names = append(names, name)
		}
	}
	return names, nil
}
