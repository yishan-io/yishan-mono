package cmd

import (
	"os"

	"github.com/spf13/cobra"

	"yishan/apps/cli/internal/sandbox/netproxy"
)

// newNetworkProxyConnectCommand builds SSH's ProxyCommand for an agent's Git
// while its network is limited or recorded.
func newNetworkProxyConnectCommand() *cobra.Command {
	return &cobra.Command{
		Use:    netproxy.ConnectCommandName + " <host> <port>",
		Hidden: true,
		Short:  "Connect SSH through Yishan's network proxy",
		Args:   cobra.ExactArgs(2),
		// ssh shows what this prints to the agent: the logged error is enough.
		SilenceUsage:  true,
		SilenceErrors: true,
		RunE: func(cmd *cobra.Command, args []string) error {
			return netproxy.Connect(
				cmd.Context(),
				os.Getenv(netproxy.URLVariable),
				args[0],
				args[1],
				os.Stdin,
				os.Stdout,
			)
		},
	}
}
