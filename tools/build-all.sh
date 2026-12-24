#!/bin/sh
# 平行重建全部章節並檢查。先 codeviz，再 codestory（連載頁要讀圖解頁的標題）。任何一章失敗就回傳 1。
cd "$(dirname "$0")/.." || exit 1
log=$(mktemp -d); rc=0
run() { # <產生器> <資料夾…>
  tool=$1; shift
  for d in "$@"; do ( node "$tool" "$d" >"$log/$(echo "$d" | tr / _)" 2>&1 || touch "$log/fail" ) & done
  wait
}
run tools/code-walkthrough/scripts/build.js codeviz/*/
run tools/code-story/scripts/build.js codestory/*/
# 重建會洗掉家教題庫，建完要加回去
node tutor/inject.js >"$log/tutor_inject" 2>&1 || { cat "$log/tutor_inject"; touch "$log/fail"; }
grep -hE 'FAIL|failed|Error|warn |^check:|^build:' "$log"/code* ; [ -e "$log/fail" ] && rc=1
echo "log: $log  exit: $rc"; exit $rc
