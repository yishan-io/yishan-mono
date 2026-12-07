package github

import (
	"bufio"
	"bytes"
	"errors"
	"io"
	"net/textproto"
	"strconv"
	"strings"
)

// ghResponse is the HTTP response `gh api -i` prints on stdout: the status
// line, the headers and the body. gh prints it for every status, including
// 304 and errors, while exiting non-zero for anything but 2xx.
type ghResponse struct {
	Status int
	Header textproto.MIMEHeader
	Body   []byte
}

// parseGHResponse reads a `gh api -i` stdout. It reports false when stdout
// holds no HTTP response, as when gh failed before sending the request.
func parseGHResponse(stdout []byte) (ghResponse, bool) {
	reader := bufio.NewReader(bytes.NewReader(stdout))
	headers := textproto.NewReader(reader)
	statusLine, err := headers.ReadLine()
	if err != nil {
		return ghResponse{}, false
	}
	status, ok := parseStatusLine(statusLine)
	if !ok {
		return ghResponse{}, false
	}
	header, err := headers.ReadMIMEHeader()
	if err != nil && !errors.Is(err, io.EOF) {
		return ghResponse{}, false
	}
	body, err := io.ReadAll(reader)
	if err != nil {
		return ghResponse{}, false
	}
	return ghResponse{Status: status, Header: header, Body: body}, true
}

// parseStatusLine reads the code of a status line such as "HTTP/2.0 304 Not Modified".
func parseStatusLine(line string) (int, bool) {
	protocol, rest, ok := strings.Cut(line, " ")
	if !ok || !strings.HasPrefix(protocol, "HTTP/") {
		return 0, false
	}
	code, _, _ := strings.Cut(rest, " ")
	status, err := strconv.Atoi(code)
	if err != nil {
		return 0, false
	}
	return status, true
}
