package hooks

import (
	"fmt"
	"os"
	"runtime"
)

type Config struct {
	NotifyScriptPath string
	// MemoryHookScriptPath prints a session's memory when an agent session
	// starts; empty installs no memory hook.
	MemoryHookScriptPath string
	HomeDir              string
	XDGConfigHome        string
	GOOS                 string
}

type installContext struct {
	notifyScriptPath     string
	memoryHookScriptPath string
	homeDir              string
	configHome           string
	goos                 string
}

type installer interface {
	Install(ctx installContext) error
}

type remover interface {
	Remove(ctx installContext) error
}

// Ensure installs managed Claude, Gemini, and OpenCode hook integrations.
func Ensure(cfg Config) error {
	ctx, err := buildHookContext(cfg)
	if err != nil {
		return err
	}

	installers := []installer{
		claudeInstaller{},
		geminiInstaller{},
		codexInstaller{},
		openCodeInstaller{},
		cursorInstaller{},
	}

	var setupErr error
	for _, installer := range installers {
		if err := installer.Install(ctx); err != nil {
			if setupErr != nil {
				setupErr = fmt.Errorf("%v; %w", setupErr, err)
			} else {
				setupErr = err
			}
		}
	}

	return setupErr
}

// Remove removes managed hook entries from all agent configs.
func Remove(cfg Config) error {
	ctx, err := buildHookContext(cfg)
	if err != nil {
		return err
	}

	removers := []remover{
		claudeInstaller{},
		geminiInstaller{},
		codexInstaller{},
		openCodeInstaller{},
		cursorInstaller{},
	}

	var removeErr error
	for _, remover := range removers {
		if err := remover.Remove(ctx); err != nil {
			if removeErr != nil {
				removeErr = fmt.Errorf("%v; %w", removeErr, err)
			} else {
				removeErr = err
			}
		}
	}

	return removeErr
}

func buildHookContext(cfg Config) (installContext, error) {
	notifyScriptPath := cfg.NotifyScriptPath

	homeDir, err := resolveHookHomeDir(cfg.HomeDir)
	if err != nil {
		return installContext{}, err
	}
	configHome := resolveHookConfigHome(homeDir, cfg.XDGConfigHome)
	goos := cfg.GOOS
	if goos == "" {
		goos = runtime.GOOS
	}

	return installContext{
		notifyScriptPath:     notifyScriptPath,
		memoryHookScriptPath: cfg.MemoryHookScriptPath,
		homeDir:              homeDir,
		configHome:           configHome,
		goos:                 goos,
	}, nil
}

func removeManagedCommandsFromConfig(path string, eventNames []string, markers ...string) error {
	config, err := readJSONObject(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}

	hooksValue, ok := config["hooks"].(map[string]any)
	if !ok {
		return nil
	}

	changed := false
	for _, eventName := range eventNames {
		definitions, _ := hooksValue[eventName].([]any)
		filtered := make([]any, 0, len(definitions))
		for _, definition := range definitions {
			cleaned, keep := definition, true
			for _, marker := range markers {
				cleaned, keep = removeManagedHookCommands(cleaned, marker)
				if !keep {
					break
				}
			}
			if keep {
				filtered = append(filtered, cleaned)
			}
		}
		if len(filtered) != len(definitions) {
			changed = true
		}
		if len(filtered) == 0 {
			delete(hooksValue, eventName)
		} else {
			hooksValue[eventName] = filtered
		}
	}

	if !changed {
		return nil
	}

	if len(hooksValue) == 0 {
		delete(config, "hooks")
	}

	return writeJSONObject(path, config)
}
