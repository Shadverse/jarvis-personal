#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $# != 2 || ! $1 =~ ^[0-9a-f]{40}$ || $2 != /* ]]; then
  printf '%s\n' 'Usage: bash pack.sh FULL_COMMIT /absolute/new-directory' >&2
  exit 2
fi

repo=$(git -C "$(dirname -- "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)
commit=$(git -C "$repo" rev-parse --verify "$1^{commit}")
[[ $1 == "$commit" ]]
dest=$2
product=deploy/shadverse/product
product_files=()
while IFS= read -r -d '' entry; do
  case "$entry" in
    *.mjs|*.md|document-worker.py|meeting-audio-worker.py|local-process-sandbox.py) product_files+=("$product/$entry") ;;
  esac
done < <(git -C "$repo" ls-tree -z --name-only "$commit:$product")
[[ ${#product_files[@]} -gt 0 ]]

continuity_files=()
for file in MASTER_PRODUCT_SPEC.md DEVELOPMENT_CHECKPOINT.md; do
  if git -C "$repo" cat-file -e "$commit:$file" 2>/dev/null; then continuity_files+=("$file"); fi
done

mkdir -m 0700 -- "$dest"
(
  cd -- "$dest"
  git -C "$repo" archive --format=tar --prefix=jarvis/ "$commit" -- \
    LICENSE package.json pnpm-lock.yaml pnpm-workspace.yaml \
    F06_LIVE_SECURITY_GATE.md MASTER_STATUS.md PRODUCT_READINESS.md SECURITY_STATUS.md LIVE_ACCEPTANCE_QUEUE.md CREATOR_DECISIONS.md VISUAL_DESIGN_PLAN.md VISUAL_RECOVERY_BACKLOG.md UPSTREAM_CAPABILITY_MAP.md \
    "${continuity_files[@]}" "${product_files[@]}" "$product/web" "$product/tests" "$product/release-template" \
    | gzip -n > jarvis-source.tar.gz
  sha256sum jarvis-source.tar.gz > SHA256SUMS
  printf '%s\n' "$commit" > SOURCE_COMMIT
)
