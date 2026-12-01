package cmd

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
	title, err := flagString(command, "title")
	if err != nil || title != "hello" {
		t.Fatalf("flagString = %q, %v", title, err)
	}
	tags, err := flagStringArray(command, "tag")
	if err != nil || !slices.Equal(tags, []string{"a", ""}) {
		t.Fatalf("flagStringArray = %#v, %v", tags, err)
	}
	if kept := nonEmptyValues(tags); !slices.Equal(kept, []string{"a"}) {
		t.Fatalf("nonEmptyValues = %#v", kept)
	}
}
