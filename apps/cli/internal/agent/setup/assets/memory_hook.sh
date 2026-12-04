#!/usr/bin/env bash
# yishan memory for an agent's session start: prints the session's <memory>
# block, which the agent adds to its context. Outside a Yishan terminal, or
# without the yishan CLI, it prints nothing. It never fails the session.

set -u

[ -n "${YISHAN_WORKSPACE_ID:-}" ] || exit 0
cli="${YISHAN_CLI_PATH:-yishan}"
command -v "$cli" >/dev/null 2>&1 || exit 0
"$cli" memory render 2>/dev/null
exit 0
