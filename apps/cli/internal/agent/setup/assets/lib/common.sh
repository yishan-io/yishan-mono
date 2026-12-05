#!/usr/bin/env bash
# Shared generic helpers for yishan agent CLI wrappers.

set -u

resolve_managed_bin_dir() {
  if [ -n "${MANAGED_BIN_DIR:-}" ]; then
    printf '%s\n' "${MANAGED_BIN_DIR%/}"
    return
  fi

  if [ -n "${YISHAN_HOME:-}" ]; then
    printf '%s\n' "${YISHAN_HOME%/}/bin"
    return
  fi

  if [ -n "${HOME:-}" ]; then
    printf '%s\n' "${HOME%/}/.yishan/bin"
    return
  fi

  printf '%s\n' ""
}

sanitized_path() {
  local wrapper_bin_dir="$1"
  local managed_bin_dir="${2:-}"
  local original_path="${PATH:-}"
  local sanitized=""
  local segment=""

  IFS=':' read -r -a _yishan_path_segments <<<"$original_path"
  for segment in "${_yishan_path_segments[@]}"; do
    [ -z "$segment" ] && continue
    segment="${segment%/}"
    if [ "$segment" = "${wrapper_bin_dir%/}" ]; then
      continue
    fi
    if [ -n "$managed_bin_dir" ] && [ "$segment" = "${managed_bin_dir%/}" ]; then
      continue
    fi

    if [ -z "$sanitized" ]; then
      sanitized="$segment"
    else
      sanitized="${sanitized}:$segment"
    fi
  done

  printf '%s\n' "$sanitized"
}

# is_yishan_wrapper reports whether file is a Yishan wrapper script: its second
# line starts with "# yishan ". Read without a fork, so it costs nothing per
# PATH entry.
is_yishan_wrapper() {
  local first_line=""
  local second_line=""
  { IFS= read -r first_line && IFS= read -r second_line; } <"$1" 2>/dev/null || return 1
  case "$second_line" in
    "# yishan "*) return 0 ;;
  esac
  return 1
}

# resolve_real_binary finds the command the wrapper stands for: the first
# executable of that name on PATH that is not a Yishan wrapper. Wrappers of
# every Yishan home are skipped, not only this one's: a dev home's wrapper and
# the released app's would otherwise call each other without end.
resolve_real_binary() {
  local command_name="$1"
  local wrapper_bin_dir="$2"
  local managed_bin_dir="${3:-}"
  local resolved_path
  local segment
  local candidate

  resolved_path="$(sanitized_path "$wrapper_bin_dir" "$managed_bin_dir")"
  IFS=':' read -r -a _yishan_real_segments <<<"$resolved_path"
  for segment in "${_yishan_real_segments[@]}"; do
    [ -z "$segment" ] && continue
    candidate="${segment%/}/${command_name}"
    if [ -f "$candidate" ] && [ -x "$candidate" ] && ! is_yishan_wrapper "$candidate"; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  return 1
}
