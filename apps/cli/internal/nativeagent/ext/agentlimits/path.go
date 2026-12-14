package writelimits

import (
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

// unusualSpaces are the ones PiG's file tools replace.
var unusualSpaces = regexp.MustCompile(`[\x{A0}\x{2000}-\x{200A}\x{202F}\x{205F}\x{3000}]`)

// resolve returns the file PiG's file tools take input for: a leading "@" is
// dropped, "~" is the home folder, a file:// URL is its path, and unusual
// spaces are plain ones. isLiteral is whether none of this applied.
func resolve(input, cwd string) (path string, isLiteral bool, err error) {
	path = unusualSpaces.ReplaceAllLiteralString(strings.TrimPrefix(input, "@"), " ")
	switch {
	case path == "~" || strings.HasPrefix(path, "~/"):
		home, err := os.UserHomeDir()
		if err != nil {
			return "", false, fmt.Errorf("find the home folder: %w", err)
		}
		path = filepath.Join(home, strings.TrimPrefix(path, "~"))
	case strings.HasPrefix(path, "file://"):
		parsed, err := url.Parse(path)
		if err != nil || parsed.Host != "" && parsed.Host != "localhost" {
			return "", false, errors.New("not a URL of a file here: " + input)
		}
		path = parsed.Path
	}
	isLiteral = path == input
	if !filepath.IsAbs(path) {
		path = filepath.Join(cwd, path)
	}
	return filepath.Clean(path), isLiteral, nil
}
