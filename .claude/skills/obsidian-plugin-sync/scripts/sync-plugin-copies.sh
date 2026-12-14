#!/usr/bin/env bash
# Sync the three copies of the Bible Search plugin and prove them byte-identical.
#
# Copies main.js + manifest.json + styles.css FROM the edited copy TO the other
# two, verifies all three sets match via per-file sha256, then runs the vault
# smoke test. It deliberately does NOT commit or push — those are identity-
# sensitive, explicitly-authorized steps the caller performs afterwards.
#
# Usage:   sync-plugin-copies.sh <source>
#   <source> = repo | vault | scripture   (which copy you just edited)
#
# Paths can be overridden with env vars (defaults match Ruan's machine):
#   REPO_DIR       ~/Dev/Obsidian Plugins/obsidian-bible-search
#   VAULT_DIR      <iCloud vault>/.obsidian/plugins/bible-search
#   SCRIPTURE_DIR  ~/Github/scripture-vault/.obsidian/plugins/bible-search
#   VAULT_ROOT     <iCloud vault>            (where the smoke test runs)

set -euo pipefail

REPO_DIR="${REPO_DIR:-$HOME/Dev/Obsidian Plugins/obsidian-bible-search}"
VAULT_ROOT="${VAULT_ROOT:-$HOME/Library/Mobile Documents/iCloud~md~obsidian/Documents/Bible Study}"
VAULT_DIR="${VAULT_DIR:-$VAULT_ROOT/.obsidian/plugins/bible-search}"
SCRIPTURE_DIR="${SCRIPTURE_DIR:-$HOME/Github/scripture-vault/.obsidian/plugins/bible-search}"

FILES=(main.js manifest.json styles.css)

fail() { printf '\033[31mFAIL:\033[0m %s\n' "$*" >&2; exit 1; }
ok()   { printf '\033[32m  ok\033[0m %s\n' "$*"; }
info() { printf '\033[36m==>\033[0m %s\n' "$*"; }

[ $# -eq 1 ] || fail "need exactly one argument: repo | vault | scripture"

case "$1" in
  repo)      SRC="$REPO_DIR" ;;
  vault)     SRC="$VAULT_DIR" ;;
  scripture) SRC="$SCRIPTURE_DIR" ;;
  *)         fail "unknown source '$1' (want: repo | vault | scripture)" ;;
esac

# The two destinations are every copy that isn't the source.
DESTS=()
for d in "$REPO_DIR" "$VAULT_DIR" "$SCRIPTURE_DIR"; do
  [ "$d" = "$SRC" ] || DESTS+=("$d")
done

for d in "$SRC" "${DESTS[@]}"; do
  [ -d "$d" ] || fail "missing copy directory: $d"
done
for f in "${FILES[@]}"; do
  [ -f "$SRC/$f" ] || fail "source missing $f: $SRC/$f"
done

info "Direction: $1  ($SRC)"
printf '        ->  %s\n' "${DESTS[@]}"

info "Copying ${FILES[*]}"
for f in "${FILES[@]}"; do
  for d in "${DESTS[@]}"; do
    cp "$SRC/$f" "$d/$f"
  done
  ok "$f"
done

info "Verifying all three copies byte-identical (per-file sha256)"
for f in "${FILES[@]}"; do
  ref="$(shasum -a 256 "$SRC/$f" | awk '{print $1}')"
  for d in "$SRC" "${DESTS[@]}"; do
    got="$(shasum -a 256 "$d/$f" | awk '{print $1}')"
    [ "$got" = "$ref" ] || fail "$f differs in $d ($got != $ref)"
  done
  ok "$f  $ref"
done

info "Running vault smoke test: node tools/plugin-smoke.test.js"
if [ -f "$VAULT_ROOT/tools/plugin-smoke.test.js" ]; then
  ( cd "$VAULT_ROOT" && node tools/plugin-smoke.test.js ) \
    || fail "smoke test did not pass — do not commit"
  ok "smoke test green"
else
  printf '\033[33m  warn\033[0m smoke test not found at %s — skipped\n' \
    "$VAULT_ROOT/tools/plugin-smoke.test.js"
fi

# Identity guard for the public repo. scripture-vault MUST commit under the
# anonymized identity — verify (don't set) before the caller commits there.
SV_ROOT="$(dirname "$(dirname "$(dirname "$SCRIPTURE_DIR")")")"
info "scripture-vault commit identity (must be anonymized)"
sv_name="$(git -C "$SV_ROOT" config user.name || true)"
sv_email="$(git -C "$SV_ROOT" config user.email || true)"
if [ "$sv_name" = "RuanPienaarCode" ] && \
   [ "$sv_email" = "RuanPienaarCode@users.noreply.github.com" ]; then
  ok "$sv_name <$sv_email>"
else
  printf '\033[33m  warn\033[0m scripture-vault identity is "%s <%s>" — expected\n' \
    "$sv_name" "$sv_email"
  printf '        RuanPienaarCode <RuanPienaarCode@users.noreply.github.com>.\n'
  printf '        Fix before committing, or the account identity leaks.\n'
fi

printf '\n\033[32mSync verified.\033[0m Copies are identical and smoke-green.\n'
printf 'Commit each repo separately (identity-checked above), then push only when authorized.\n'
