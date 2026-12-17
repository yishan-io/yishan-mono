#!/usr/bin/env pwsh
# yishan memory hooks for an agent session.
#   memory_hook.ps1        at session start: print the session's <memory> block,
#                          which the agent adds to its context, and let the
#                          daemon record it for the session in the hook input.
#   memory_hook.ps1 stop   when a turn ends: pass the hook's input (stdin) to
#                          the daemon, which reads the session into memory.
# Outside a Yishan terminal, or without the yishan CLI, it does nothing. It
# never fails the session.

if ([string]::IsNullOrEmpty([string]$env:YISHAN_WORKSPACE_ID)) { exit 0 }
# YISHAN_CLI_PATH: what a daemon before YISHAN_DAEMON_CLI_PATH exported.
$cli = [string]$env:YISHAN_DAEMON_CLI_PATH
if ([string]::IsNullOrEmpty($cli)) { $cli = [string]$env:YISHAN_CLI_PATH }
if ([string]::IsNullOrEmpty($cli)) { $cli = "yishan" }
if (-not (Get-Command $cli -ErrorAction SilentlyContinue)) { exit 0 }
try {
  if ($args.Length -gt 0 -and $args[0] -eq "stop") {
    $input | & $cli memory extract --claude-hook *> $null
  } else {
    # --claude-hook reads the session id from stdin; a CLI without the flag
    # still renders.
    $input | & $cli memory render --claude-hook 2>$null
    if ($LASTEXITCODE -ne 0) { & $cli memory render 2>$null }
  }
} catch { }
exit 0
