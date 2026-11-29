package daemon

import (
	"strings"

	"github.com/rs/zerolog/log"
	"github.com/spf13/viper"
	"yishan/apps/cli/internal/adapter/cloud/session"
	"yishan/apps/cli/internal/platform/config"
)

// ensureUserIDForAccountResolution backfills a missing user_id in
// credential.yaml from WhoAmI when tokens are present (env-var credentials
// carry no cached user_id), and revalidates a user_id
// that was backfilled from env-var credentials: env tokens are never
// persisted to the file, so a stale user_id from a previous env account would
// otherwise pin the current env account to the wrong data dir. Errors are
// swallowed so boot proceeds with the env-root fallback; the backfill is
// retried on the next boot.
func ensureUserIDForAccountResolution(runtime *session.Session, configPath string) {
	if runtime == nil || !runtime.APIConfigured() {
		return
	}
	// A known user_id is authoritative only when the credential file itself
	// holds tokens (normal login). With no stored tokens the account came from
	// env-var credentials, which must be revalidated against the live token.
	if config.ReadUserIDFromConfig(configPath) != "" && hasStoredFileTokens(configPath) {
		return
	}
	resolveAndPersistUserID(runtime, configPath)
}

func resolveAndPersistUserID(runtime *session.Session, configPath string) {
	me, err := runtime.APIClient().WhoAmI()
	if err != nil {
		log.Warn().Err(err).Msg("could not resolve user id for account data dir; falling back to profile root")
		return
	}
	if me.User.ID == "" {
		return
	}

	if err := config.UpdateFile(configPath, func(cfg *viper.Viper) {
		cfg.Set(config.KeyUserID, me.User.ID)
	}); err != nil {
		log.Warn().Err(err).Msg("could not persist resolved user id; falling back to profile root")
		return
	}
	log.Info().Str("userId", me.User.ID).Msg("backfilled user_id for account data resolution")
}

// hasStoredFileTokens reports whether credential.yaml itself (not the
// environment) holds auth tokens. Env-var credentials never touch the file, so
// a user_id with no stored tokens must be revalidated on every boot.
func hasStoredFileTokens(configPath string) bool {
	if strings.TrimSpace(configPath) == "" {
		return false
	}
	v := viper.New()
	v.SetConfigFile(configPath)
	v.SetConfigType("yaml")
	if err := v.ReadInConfig(); err != nil {
		return false
	}
	return strings.TrimSpace(v.GetString(config.KeyAPIToken)) != "" ||
		strings.TrimSpace(v.GetString(config.KeyAPIRefreshToken)) != ""
}
