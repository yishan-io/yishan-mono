#!/usr/bin/env pwsh
# yishan memory for an agent's session start: prints the session's <memory>
# block, which the agent adds to its context. Outside a Yishan terminal, or
# without the yishan CLI, it prints nothing. It never fails the session.

if ([string]::IsNullOrEmpty([string]$env:YISHAN_WORKSPACE_ID)) { exit 0 }
$cli = [string]$env:YISHAN_CLI_PATH
if ([string]::IsNullOrEmpty($cli)) { $cli = "yishan" }
if (-not (Get-Command $cli -ErrorAction SilentlyContinue)) { exit 0 }
try { & $cli memory render 2>$null } catch { }
exit 0
