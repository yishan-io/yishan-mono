package home

import (
	"os/exec"
)

var execCommandContext = exec.CommandContext
var managedPiEnvBase = DefaultManagedPiEnvBase

func managedPiEnv() ([]string, error) { return WithManagedPi(managedPiEnvBase()) }
