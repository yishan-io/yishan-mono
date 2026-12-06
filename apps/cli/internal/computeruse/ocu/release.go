package ocu

import "fmt"

// Version is the OCU release this Yishan build installs.
const Version = "1.1.6"

const releaseBaseURL = "https://github.com/iFurySt/open-computer-use/releases/download"

type archiveFormat int

const (
	formatZip archiveFormat = iota
	formatTarGz
)

// asset is one downloadable file of the pinned release.
type asset struct {
	name   string
	sha256 string
	format archiveFormat
}

// Checksums come from the release's SHA256SUMS.
var (
	macUniversal = asset{
		name:   "Open-Computer-Use-1.1.6-macOS-universal.app.zip",
		sha256: "4089e1fe9a5268c2e4545e4334e31293a286d10f377674ab4fdd0d09948ecbb3",
		format: formatZip,
	}
	assets = map[string]asset{
		"darwin/amd64": macUniversal,
		"darwin/arm64": macUniversal,
		"linux/amd64": {
			name:   "open-computer-use-cli-1.1.6-linux-amd64.tar.gz",
			sha256: "d37d23228d0efae27ccec1e3a8132440b4217cee9914e03cf52fe29a481ca6de",
			format: formatTarGz,
		},
		"linux/arm64": {
			name:   "open-computer-use-cli-1.1.6-linux-arm64.tar.gz",
			sha256: "aaef4f11b240392a0deab373816455f03c9e6467299590c6e8f9d0e87921ca4b",
			format: formatTarGz,
		},
		"windows/amd64": {
			name:   "open-computer-use-cli-1.1.6-windows-amd64.zip",
			sha256: "4e2af5b1711f170c03d5843cbaa045e0947fca0f0e288214adddad45ad1b7564",
			format: formatZip,
		},
		"windows/arm64": {
			name:   "open-computer-use-cli-1.1.6-windows-arm64.zip",
			sha256: "e481fa3e2b4d7115a0c6e616a22adb016859d71db797c84b57929a76daf844e6",
			format: formatZip,
		},
	}
)

// Supported reports whether the pinned release has a build for goos/goarch.
func Supported(goos, goarch string) bool {
	_, ok := assets[goos+"/"+goarch]
	return ok
}

func assetFor(goos, goarch string) (asset, error) {
	found, ok := assets[goos+"/"+goarch]
	if !ok {
		return asset{}, fmt.Errorf("%s/%s: %w", goos, goarch, ErrUnsupported)
	}
	return found, nil
}

func (a asset) url(baseURL string) string {
	return fmt.Sprintf("%s/v%s/%s", baseURL, Version, a.name)
}
