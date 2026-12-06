package mcptools

import (
	"testing"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func TestMCPContentKeepsTextAndDecodesImages(t *testing.T) {
	content := mcpContent([]ai.ToolResultMessageContent{
		ai.TextContent{Text: "Screenshot of tab t1."},
		ai.ImageContent{Data: "aGVsbG8=", MimeType: "image/png"},
		ai.ImageContent{Data: "not base64!", MimeType: "image/png"},
	})
	if len(content) != 3 {
		t.Fatalf("content = %d blocks, want 3", len(content))
	}
	if text, ok := content[0].(*mcp.TextContent); !ok || text.Text != "Screenshot of tab t1." {
		t.Fatalf("first = %#v", content[0])
	}
	image, ok := content[1].(*mcp.ImageContent)
	if !ok || string(image.Data) != "hello" || image.MIMEType != "image/png" {
		t.Fatalf("second = %#v", content[1])
	}
	if text, ok := content[2].(*mcp.TextContent); !ok || text.Text != "(an image could not be decoded)" {
		t.Fatalf("third = %#v", content[2])
	}
}
