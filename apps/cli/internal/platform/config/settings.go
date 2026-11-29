package config

import (
	"os"
	"path/filepath"

	"github.com/spf13/viper"
)

const settingsFileName = "settings.yaml"

// KeyDefaultOrgID is the YAML key for the default org in settings.yaml.
const KeyDefaultOrgID = "default_org_id"

func SettingsFilePath(profileDir string) string {
	return filepath.Join(profileDir, settingsFileName)
}

// LoadSettings reads user preferences from settings.yaml; a missing file means
// defaults. The file is created on the first UpdateSettings write.
func LoadSettings(settingsPath string) (SettingsConfig, error) {
	v := viper.New()
	v.SetConfigFile(settingsPath)
	v.SetConfigType("yaml")

	if err := v.ReadInConfig(); err != nil {
		if os.IsNotExist(err) {
			return SettingsConfig{}, nil
		}
		return SettingsConfig{}, err
	}

	return SettingsConfig{
		DefaultOrgID: v.GetString(KeyDefaultOrgID),
		Memory: MemoryConfig{
			SummarizerEnabled:   v.GetBool("memory.summarizer.enabled"),
			SummarizerAgentKind: v.GetString("memory.summarizer.agent_kind"),
			SummarizerModel:     v.GetString("memory.summarizer.model"),
		},
	}, nil
}

func UpdateSettings(settingsPath string, update func(cfg *viper.Viper)) error {
	return UpdateFile(settingsPath, update)
}
