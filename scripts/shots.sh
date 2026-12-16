#!/usr/bin/env bash
# מגיש את האתר מקומית ומצלם 4 צילומים ל-/workspace/spa-previews/ (פורט 8795, אפשר לשנות עם SHOTS_PORT).
set -euo pipefail
cd "$(dirname "$0")/.."
exec node scripts/shots.js
