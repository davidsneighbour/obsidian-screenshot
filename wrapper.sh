#!/bin/bash
set -euo pipefail

show_help() {
  cat <<EOF2
$(basename "${BASH_SOURCE[0]}") --url <url> --out-dir <absDir> [--width N] [--height N] [--format png|jpeg] [--quality 1-100] [--delay-ms N] [--timeout-ms N] [--file-name name] [--full-page]
EOF2
}

url=""
out_dir=""
width="1800"
height="900"
format="png"
quality="90"
delay_ms="0"
timeout_ms="30000"
file_name=""
full_page="false"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --help) show_help; exit 0 ;;
    --url) url="${2:-}"; shift 2 ;;
    --out-dir|--outDir) out_dir="${2:-}"; shift 2 ;;
    --width) width="${2:-}"; shift 2 ;;
    --height) height="${2:-}"; shift 2 ;;
    --format) format="${2:-}"; shift 2 ;;
    --quality) quality="${2:-}"; shift 2 ;;
    --delay-ms|--delayMs) delay_ms="${2:-}"; shift 2 ;;
    --timeout-ms|--timeoutMs) timeout_ms="${2:-}"; shift 2 ;;
    --file-name|--fileName) file_name="${2:-}"; shift 2 ;;
    --full-page|--fullPage) full_page="true"; shift 1 ;;
    *) echo "Unknown param: $1" >&2; show_help; exit 1 ;;
  esac
done

if [[ -z "${url}" || -z "${out_dir}" ]]; then
  echo "Missing required params." >&2
  show_help
  exit 1
fi

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cmd=(node "${script_dir}/screenshot-cli.js" --url "${url}" --outDir "${out_dir}" --width "${width}" --height "${height}" --format "${format}" --quality "${quality}" --delayMs "${delay_ms}" --timeoutMs "${timeout_ms}")
if [[ -n "${file_name}" ]]; then cmd+=(--fileName "${file_name}"); fi
if [[ "${full_page}" == "true" ]]; then cmd+=(--fullPage); fi

exec "${cmd[@]}"
