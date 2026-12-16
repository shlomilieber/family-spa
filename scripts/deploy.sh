#!/usr/bin/env bash
# פריסה מלאה של ספאדום מ-main: בדיקות → git push → clasp push → clasp deploy לאותה פריסה → אימות.
#
#   scripts/deploy.sh ["תיאור קצר לגרסה"]
#
# דורש: ענף main, עץ עבודה נקי (הכל כבר ב-commit), gh ו-clasp מחוברים.
# הקוד של Apps Script עובר רק דרך תיקיית ה-clasp הקנונית (CLASP_DIR), שה-.clasp.json שלה נשאר מחוץ לריפו.
# לעולם לא יוצר פריסה חדשה: תמיד מעדכן את DEPLOYMENT_ID, כך שכתובת ה-exec נשארת זהה.
set -euo pipefail

REPO_SLUG='shlomilieber/family-spa'
SITE_URL='https://shlomilieber.github.io/family-spa/'
SCRIPT_ID='1BJL99y0kbiqlFlYQlc5E73Bqf0fWpEIrvwGSAGd5R0UXwHEhP4HBSSv7'
DEPLOYMENT_ID='AKfycbw51RnPCK-pHkZ-N8WdXzZPfLbZQCigecd6GFUE6QbrXqjb5ZbDLTBj0ZZp9a0eg0UqCw'
EXEC_URL="https://script.google.com/macros/s/${DEPLOYMENT_ID}/exec"
CLASP_DIR='/workspace/spa-golive'
# קבצי האתר שמושווים מול הגרסה החיה
LIVE_FILES=(index.html feedback.html app.js config.js style.css assets/js/common.js assets/js/feedback.js assets/js/hebrew-date.js)

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

STEP=0
step() { STEP=$((STEP + 1)); printf '\n==> [%d] %s\n' "$STEP" "$*"; }
ok() { printf '    ✓ %s\n' "$*"; }
die() { printf '\n✗ DEPLOY FAILED: %s\n' "$*" >&2; exit 1; }
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# ---------------------------------------------------------------------------
step "Preflight: tools, branch, clean tree"
for tool in git node clasp gh curl python3; do
  command -v "$tool" >/dev/null || die "missing tool: $tool"
done
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
[ "$BRANCH" = main ] || die "must run on main (currently on '$BRANCH')"
[ -z "$(git status --porcelain)" ] || { git status --short; die "working tree is not clean; commit or stash first (deploy.sh never commits)"; }
git fetch --quiet origin main
git merge-base --is-ancestor origin/main HEAD || die "origin/main has commits that local main lacks; pull first"
SHA="$(git rev-parse HEAD)"
DESC="${1:-$(git log -1 --format=%s | cut -c1-80)}"
ok "main @ ${SHA:0:7} — \"$DESC\""
gh auth status >/dev/null 2>&1 || die "gh is not logged in"
[ "$(clasp --json show-authorized-user 2>/dev/null | python3 -c 'import sys,json; print(json.load(sys.stdin).get("loggedIn"))')" = True ] \
  || die "clasp is not logged in"
ok "gh and clasp are logged in"

# ---------------------------------------------------------------------------
step "Tests and syntax checks"
for t in tests/*.test.js; do
  node "$t" >"$TMP/test.log" 2>&1 || { cat "$TMP/test.log"; die "test failed: $t"; }
  ok "$t"
done
cp apps-script/Code.gs "$TMP/Code.check.js"
for f in "$TMP/Code.check.js" app.js assets/js/*.js; do
  node --check "$f" || die "syntax error in $f"
done
ok "node --check: apps-script/Code.gs, app.js, assets/js/*.js"

# ---------------------------------------------------------------------------
step "Check the canonical clasp folder ($CLASP_DIR)"
[ -f "$CLASP_DIR/.clasp.json" ] || die "$CLASP_DIR/.clasp.json not found"
BOUND_ID="$(python3 -c 'import sys,json; print(json.load(open(sys.argv[1])).get("scriptId",""))' "$CLASP_DIR/.clasp.json")"
[ "$BOUND_ID" = "$SCRIPT_ID" ] || die "$CLASP_DIR is bound to '$BOUND_ID', expected $SCRIPT_ID"
ROOT_DIR_REL="$(python3 -c 'import sys,json; print(json.load(open(sys.argv[1])).get("rootDir") or ".")' "$CLASP_DIR/.clasp.json")"
[ "$ROOT_DIR_REL" = "." ] || die "unexpected rootDir '$ROOT_DIR_REL' in $CLASP_DIR/.clasp.json (expected '.')"
# The project's single server file keeps its existing name (e.g. קוד.js). Copying it in as Code.gs
# would add a second file to the project and define every function twice.
shopt -s nullglob
SCRIPT_FILES=("$CLASP_DIR"/*.js "$CLASP_DIR"/*.gs)
shopt -u nullglob
[ "${#SCRIPT_FILES[@]}" -eq 1 ] || die "expected exactly one .js/.gs file in $CLASP_DIR, found ${#SCRIPT_FILES[@]}"
TARGET="${SCRIPT_FILES[0]}"
TARGET_NAME="$(basename "$TARGET")"
ok "bound to $SCRIPT_ID; server file: $TARGET_NAME"
# clasp must push exactly the manifest and that one file (no stray copies in subfolders).
PUSH_SET="$(cd "$CLASP_DIR" && clasp --json status | python3 -c 'import sys,json; print("\n".join(sorted(json.load(sys.stdin)["filesToPush"])))')"
EXPECTED_SET="$(printf '%s\n' appsscript.json "$TARGET_NAME" | sort)"
[ "$PUSH_SET" = "$EXPECTED_SET" ] || { printf 'clasp would push:\n%s\n' "$PUSH_SET"; die "unexpected files in $CLASP_DIR would be pushed; remove them first"; }
ok "clasp would push only: $(echo $PUSH_SET)"

# ---------------------------------------------------------------------------
step "Push main to origin (GitHub Pages)"
git push origin main
[ "$(git ls-remote origin refs/heads/main | cut -f1)" = "$SHA" ] || die "origin/main is not at $SHA after push"
ok "origin/main = ${SHA:0:7}"

# ---------------------------------------------------------------------------
step "clasp push (Apps Script code)"
cp apps-script/Code.gs "$TARGET"
cp apps-script/appsscript.json "$CLASP_DIR/appsscript.json"
(cd "$CLASP_DIR" && clasp push --force)
ok "pushed Code.gs → $TARGET_NAME and appsscript.json"

# ---------------------------------------------------------------------------
step "clasp deploy to the existing deployment (exec URL unchanged)"
(cd "$CLASP_DIR" && clasp deploy -i "$DEPLOYMENT_ID" -d "$DESC")
ok "deployment $DEPLOYMENT_ID updated"

# ---------------------------------------------------------------------------
step "Verify: deployed code matches the repo (clasp pull into a temp dir)"
mkdir -p "$TMP/pull"
cp "$CLASP_DIR/.clasp.json" "$TMP/pull/.clasp.json"
(cd "$TMP/pull" && clasp pull >/dev/null)
cmp -s "$TMP/pull/$TARGET_NAME" apps-script/Code.gs || die "pulled $TARGET_NAME differs from apps-script/Code.gs"
python3 -c 'import sys,json; sys.exit(json.load(open(sys.argv[1])) != json.load(open(sys.argv[2])))' \
  "$TMP/pull/appsscript.json" apps-script/appsscript.json || die "pulled appsscript.json differs from the repo"
ok "remote project matches the repo"

# ---------------------------------------------------------------------------
step "Verify: GitHub Pages workflow for ${SHA:0:7}"
RUN_ID=''
for _ in $(seq 1 36); do
  RUN_ID="$(gh run list -R "$REPO_SLUG" --workflow deploy.yml --commit "$SHA" -L 1 --json databaseId -q '.[0].databaseId' 2>/dev/null || true)"
  [ -n "$RUN_ID" ] && break
  sleep 5
done
[ -n "$RUN_ID" ] || die "no Deploy workflow run found for $SHA"
gh run watch "$RUN_ID" -R "$REPO_SLUG" --exit-status --interval 10 >/dev/null || die "workflow run $RUN_ID failed (gh run view $RUN_ID -R $REPO_SLUG --log-failed)"
ok "workflow run $RUN_ID succeeded"

# ---------------------------------------------------------------------------
step "Verify: live site serves the new files (retrying for CDN delay)"
for f in "${LIVE_FILES[@]}"; do
  for attempt in $(seq 1 30); do
    if curl -fsS --max-time 30 -H 'Cache-Control: no-cache' "${SITE_URL}${f}?v=${SHA}" -o "$TMP/live" 2>/dev/null && cmp -s "$TMP/live" "$f"; then
      break
    fi
    [ "$attempt" -eq 30 ] && die "live $f does not match the repo after 30 attempts"
    sleep 20
  done
  ok "$f"
done

# ---------------------------------------------------------------------------
step "Verify: exec URL catalog"
for attempt in $(seq 1 6); do
  if curl -fsSL --max-time 60 "${EXEC_URL}?action=catalog" -o "$TMP/catalog.json" 2>/dev/null \
     && python3 - "$TMP/catalog.json" <<'PY'
import json, re, sys
raw = open(sys.argv[1], encoding='utf-8').read()
data = json.loads(raw)
assert data.get('ok') is True, 'ok is not true'
items = data.get('treatments') or []
assert items, 'no treatments'
for t in items:
    assert 'therapist' in t, 'treatment without a therapist field'
    assert re.fullmatch(r'row-\d+', str(t.get('id', ''))), 'unexpected treatment id %r' % t.get('id')
# The only address allowed out is the public contact field settings.email (empty today).
# Anything else (e.g. the notification recipients) must never appear.
public = str((data.get('settings') or {}).get('email') or '')
leftover = raw.replace(public, '') if public else raw
found = re.findall(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', leftover)
assert not found, '%d email address(es) in the public catalog' % len(found)
print('    ✓ ok:true, %d treatments with therapist + row ids, no private email addresses' % len(items))
PY
  then
    break
  fi
  [ "$attempt" -eq 6 ] && die "exec catalog check failed"
  sleep 15
done

printf '\n✓ Deployed %s: site %s and Apps Script deployment %s.\n' "${SHA:0:7}" "$SITE_URL" "${DEPLOYMENT_ID:0:12}…"
