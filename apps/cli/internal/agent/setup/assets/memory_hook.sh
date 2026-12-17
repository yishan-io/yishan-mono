#!/usr/bin/env bash
# yishan memory hooks for an agent session.
#   memory_hook.sh        at session start: print the session's <memory> block,
#                         which the agent adds to its context, and let the
#                         daemon record it for the session in the hook input.
#   memory_hook.sh stop   when a turn ends: pass the hook's input (stdin) to
#                         the daemon, which reads the session into memory.
# Outside a Yishan terminal, or without the yishan CLI, it does nothing. It
# never fails the session.

set -u

[ -n "${YISHAN_WORKSPACE_ID:-}" ] || exit 0
# YISHAN_CLI_PATH: what a daemon before YISHAN_DAEMON_CLI_PATH exported.
cli="${YISHAN_DAEMON_CLI_PATH:-${YISHAN_CLI_PATH:-yishan}}"
command -v "$cli" >/dev/null 2>&1 || exit 0
if [ "${1:-}" = "stop" ]; then
  "$cli" memory extract --claude-hook >/dev/null 2>&1
else
  # --claude-hook reads the session id from stdin; a CLI without the flag
  # still renders.
  "$cli" memory render --claude-hook 2>/dev/null || "$cli" memory render 2>/dev/null
fi
exit 0
