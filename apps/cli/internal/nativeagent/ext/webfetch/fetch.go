package webfetch

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"mime"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"

	htmltomarkdown "github.com/JohannesKaufmann/html-to-markdown/v2"
	"github.com/JohannesKaufmann/html-to-markdown/v2/converter"
	"golang.org/x/net/html/charset"
)

const (
	fetchTimeout = 30 * time.Second
	maxRedirects = 5
	// maxBodyBytes bounds what is read of one response.
	maxBodyBytes = 5 << 20
	userAgent    = "Mozilla/5.0 (compatible; YishanAgent/1.0)"
)

// ErrUnsupportedContent is returned for a response that is not text, such as
// an image or a PDF.
var ErrUnsupportedContent = errors.New("the response is not text")

// fetcher reads pages over HTTP, refusing addresses that allow rejects.
type fetcher struct {
	client  *http.Client
	permit  func(ctx context.Context, host string) error // nil permits every host
	allow   func(net.IP) bool
	resolve func(ctx context.Context, host string) ([]net.IP, error)
	proxies map[string]bool
}

func newFetcher(allow func(net.IP) bool) *fetcher {
	f := &fetcher{allow: allow, proxies: proxyAddresses()}
	f.resolve = func(ctx context.Context, host string) ([]net.IP, error) {
		return net.DefaultResolver.LookupIP(ctx, "ip", host)
	}
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.Proxy = http.ProxyFromEnvironment
	transport.DialContext = f.dial
	f.client = &http.Client{Transport: transport, Timeout: fetchTimeout, CheckRedirect: f.checkRedirect}
	return f
}

func (f *fetcher) checkRedirect(req *http.Request, via []*http.Request) error {
	if len(via) >= maxRedirects {
		return fmt.Errorf("stopped after %d redirects", maxRedirects)
	}
	return f.checkURL(req.Context(), req.URL)
}

// page is what one fetch reports in the result's details.
type page struct {
	URL         string `json:"url"`
	FinalURL    string `json:"finalUrl,omitempty"`
	Status      int    `json:"status,omitempty"`
	ContentType string `json:"contentType,omitempty"`
	Truncated   bool   `json:"truncated,omitempty"`
	Error       string `json:"error,omitempty"`
}

// fetch reads rawURL as Markdown (HTML) or as text.
func (f *fetcher) fetch(ctx context.Context, rawURL string) (string, page, error) {
	report := page{URL: rawURL}
	target, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil {
		return "", report, fmt.Errorf("parse the URL: %w", err)
	}
	if err := f.checkURL(ctx, target); err != nil {
		return "", report, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, target.String(), nil)
	if err != nil {
		return "", report, fmt.Errorf("build the request: %w", err)
	}
	req.Header.Set("User-Agent", userAgent)
	req.Header.Set("Accept", "text/html,application/xhtml+xml,text/plain;q=0.9,application/json;q=0.9,*/*;q=0.5")
	resp, err := f.client.Do(req)
	if err != nil {
		return "", report, err
	}
	defer resp.Body.Close()
	report.FinalURL, report.Status = resp.Request.URL.String(), resp.StatusCode
	report.ContentType = resp.Header.Get("Content-Type")
	if resp.StatusCode >= http.StatusBadRequest {
		return "", report, fmt.Errorf("HTTP %s", resp.Status)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxBodyBytes+1))
	if err != nil {
		return "", report, fmt.Errorf("read the response: %w", err)
	}
	report.Truncated = len(body) > maxBodyBytes
	text, err := toText(body[:min(len(body), maxBodyBytes)], report.ContentType, report.FinalURL)
	return text, report, err
}

// toText decodes body to UTF-8 and turns HTML into Markdown, with links made
// absolute against pageURL.
func toText(body []byte, contentType, pageURL string) (string, error) {
	if contentType == "" {
		contentType = http.DetectContentType(body)
	}
	mediaType, _, _ := mime.ParseMediaType(contentType)
	isHTML := mediaType == "text/html" || mediaType == "application/xhtml+xml"
	if !isHTML && !isText(mediaType) {
		return "", fmt.Errorf("%s: %w", mediaType, ErrUnsupportedContent)
	}
	reader, err := charset.NewReader(bytes.NewReader(body), contentType)
	if err != nil {
		reader = bytes.NewReader(body)
	}
	decoded, err := io.ReadAll(reader)
	if err != nil {
		return "", fmt.Errorf("decode the response: %w", err)
	}
	text := strings.ToValidUTF8(string(decoded), "�")
	if !isHTML {
		return text, nil
	}
	markdown, err := htmltomarkdown.ConvertString(text, converter.WithDomain(pageURL))
	if err != nil {
		return "", fmt.Errorf("convert the page to Markdown: %w", err)
	}
	return strings.TrimSpace(markdown), nil
}

func isText(mediaType string) bool {
	return strings.HasPrefix(mediaType, "text/") || mediaType == "application/json" ||
		mediaType == "application/xml" || strings.HasSuffix(mediaType, "+json") ||
		strings.HasSuffix(mediaType, "+xml") || mediaType == "application/javascript"
}
