package daemon

import (
	"fmt"
	"os"
	"runtime"
)

// credentialKeyEnv picks where the Yishan agent keeps its credential
// encryption key: "keyring" or "file".
const credentialKeyEnv = "YISHAN_CREDENTIAL_KEY"

// agentCredentialKeyring says whether the Yishan agent keeps its credential
// key in the system keyring, from YISHAN_CREDENTIAL_KEY.
func agentCredentialKeyring() (bool, error) {
	return credentialKeyInKeyring(os.Getenv(credentialKeyEnv), runtime.GOOS)
}

// credentialKeyInKeyring reads a YISHAN_CREDENTIAL_KEY value. Unset, macOS and
// Windows use the keyring and other systems a file: on Linux the Secret
// Service waits without limit on an unlock prompt nobody may see, and with no
// D-Bus session one is started just to ask.
func credentialKeyInKeyring(value, goos string) (bool, error) {
	switch value {
	case "":
		return goos == "darwin" || goos == "windows", nil
	case "keyring":
		return true, nil
	case "file":
		return false, nil
	}
	return false, fmt.Errorf("%s=%q: want keyring or file", credentialKeyEnv, value)
}
