package sandbox

import (
	"fmt"
	"net/netip"
	"regexp"
	"slices"
	"strings"

	"golang.org/x/net/idna"
)

// subdomains starts a rule for every domain under another one; the domain
// itself needs a rule of its own.
const subdomains = "*."

// domainName is a normalized domain: labels of letters, digits, hyphens and
// underscores. A single label is a host of the local network.
var domainName = regexp.MustCompile(`^[a-z0-9_-]+(\.[a-z0-9_-]+)*$`)

// normalizeDomain returns a domain or an IP address in the one form the rules
// compare: lower case, without a trailing dot, non-ASCII names as Punycode.
func normalizeDomain(domain string) (string, error) {
	if ip, isIP := parseIP(domain); isIP {
		return ip.String(), nil
	}
	name, err := idna.ToASCII(strings.ToLower(strings.TrimSuffix(domain, ".")))
	if err != nil || len(name) > 253 || !domainName.MatchString(name) {
		return "", fmt.Errorf("%q is not a domain", domain)
	}
	return name, nil
}

// normalizeRule is normalizeDomain for an entry of the allowed domains: a
// domain, *.domain or an IP address.
func normalizeRule(rule string) (string, error) {
	name, isWildcard := strings.CutPrefix(rule, subdomains)
	name, err := normalizeDomain(name)
	if err != nil {
		return "", fmt.Errorf("the allowed domain %q is not a domain, *.domain or an IP address", rule)
	}
	if isWildcard {
		return subdomains + name, nil
	}
	return name, nil
}

func normalizeRules(rules []string) ([]string, error) {
	var normalized []string
	for _, rule := range rules {
		name, err := normalizeRule(rule)
		if err != nil {
			return nil, err
		}
		if !slices.Contains(normalized, name) {
			normalized = append(normalized, name)
		}
	}
	return normalized, nil
}

// domainAllowed reports whether a rule names domain; both are normalized. An
// IP address needs a rule of its own.
func domainAllowed(rules []string, domain string) bool {
	_, isIP := parseIP(domain)
	return slices.ContainsFunc(rules, func(rule string) bool {
		parent, isWildcard := strings.CutPrefix(rule, subdomains)
		if isWildcard {
			return !isIP && strings.HasSuffix(domain, "."+parent)
		}
		return rule == domain
	})
}

// isThisComputer reports whether a normalized domain is this computer, which
// the network limits always leave reachable.
func isThisComputer(domain string) bool {
	if ip, isIP := parseIP(domain); isIP {
		return ip.IsLoopback() || ip.IsUnspecified()
	}
	return domain == "localhost" || strings.HasSuffix(domain, ".localhost")
}

func parseIP(host string) (netip.Addr, bool) {
	if strings.HasPrefix(host, "[") && strings.HasSuffix(host, "]") {
		host = host[1 : len(host)-1]
	}
	ip, err := netip.ParseAddr(host)
	return ip.Unmap().WithZone(""), err == nil
}
