package cmdutil

import (
	"slices"
	"testing"

	"github.com/spf13/cobra"
)

func TestFlagValuesAreTrimmedOnce(t *testing.T) {
	command := &cobra.Command{Use: "test"}
	command.Flags().String("title", "", "")
	command.Flags().StringArray("tag", nil, "")
	if err := command.ParseFlags([]string{"--title", "  hello  ", "--tag", " a ", "--tag", " "}); err != nil {
		t.Fatal(err)
	}
	title, err := FlagString(command, "title")
	if err != nil || title != "hello" {
		t.Fatalf("FlagString = %q, %v", title, err)
	}
	tags, err := FlagStringArray(command, "tag")
	if err != nil || !slices.Equal(tags, []string{"a", ""}) {
		t.Fatalf("FlagStringArray = %#v, %v", tags, err)
	}
	if kept := NonEmptyValues(tags); !slices.Equal(kept, []string{"a"}) {
		t.Fatalf("NonEmptyValues = %#v", kept)
	}
}
