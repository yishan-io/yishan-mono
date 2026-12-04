package cmd

import (
	"os"
	"strings"

	"github.com/spf13/cobra"
)

// orgIDEnvKey is set by the daemon in Yishan terminals and agent sessions.
const orgIDEnvKey = "YISHAN_ORG_ID"

// projectIDEnvKey is set by the daemon in Yishan terminals and agent sessions.
const projectIDEnvKey = "YISHAN_PROJECT_ID"

// addOrgIDFlag registers the --org-id flag on a command. Use this helper for
// every subcommand that accepts an organization ID so the description and flag
// name stay consistent.
func addOrgIDFlag(cmd *cobra.Command) {
	cmd.Flags().String("org-id", "", "organization ID (defaults to $YISHAN_ORG_ID)")
}

// resolveOrgID returns --org-id, falling back to YISHAN_ORG_ID.
func resolveOrgID(cmd *cobra.Command) (string, error) {
	orgID, err := flagString(cmd, "org-id")
	if err != nil {
		return "", err
	}
	if orgID != "" {
		return orgID, nil
	}
	if orgID = strings.TrimSpace(os.Getenv(orgIDEnvKey)); orgID != "" {
		return orgID, nil
	}
	return "", newUsageError("no organization: pass --org-id or run inside a Yishan terminal")
}
