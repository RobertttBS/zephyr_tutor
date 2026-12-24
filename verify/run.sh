#!/bin/sh
# 用法：verify/run.sh [名稱…]        重跑 GDB 量測，跟 *.expected 比對
#       UPDATE=1 verify/run.sh 名稱   把這次的輸出存成新的 expected（先確認差異合理）
# 每個 .gdb 第一行「# build: <目錄>」指定 ~/zephyrproject 底下的 build。全部平行執行。
# 第二行可以寫「# qemu: <參數>」，加在 QEMU 命令列後面。預設不帶 west 用的 -icount。
cd "$(dirname "$0")" || exit 1
ZP=${ZEPHYR_ROOT:-$HOME/zephyrproject}
GDB=${GDB:-$HOME/zephyr-sdk-1.0.1/gnu/arm-zephyr-eabi/bin/arm-zephyr-eabi-gdb}
tmp=$(mktemp -d); port=${PORT:-23450}
all=; [ $# -gt 0 ] || all=1
[ $# -gt 0 ] || set -- $(ls *.gdb | sed 's/\.gdb$//')
one() {
  elf=$ZP/$(sed -n '1s/^# build: //p' "$1.gdb")/zephyr/zephyr.elf
  extra=$(sed -n '2s/^# qemu: //p' "$1.gdb")
  # shellcheck disable=SC2086
  qemu-system-arm -cpu cortex-m3 -machine lm3s6965evb -display none -monitor none -serial null $extra \
    -kernel "$elf" -gdb tcp:127.0.0.1:$2 -S </dev/null >/dev/null 2>"$tmp/$1.qemu" & q=$!
  sleep 1
  "$GDB" -batch -ex 'set pagination off' -ex "target remote 127.0.0.1:$2" -x "$1.gdb" "$elf" >"$tmp/$1.log" 2>&1 & g=$!
  # GDB 停不到中斷點時不會自己結束：30 秒後收掉
  ( i=0; while [ $i -lt 30 ] && kill -0 $g 2>/dev/null; do sleep 1; i=$((i+1)); done; kill $g 2>/dev/null ) &
  wait $g; kill $q 2>/dev/null
  grep -E '^ch[0-9]|^Error|error' "$tmp/$1.log" >"$tmp/$1.out"
  if [ -n "$UPDATE" ]; then cp "$tmp/$1.out" "$1.expected"; fi
  if diff "$1.expected" "$tmp/$1.out" >"$tmp/$1.diff" 2>&1 && [ -s "$1.expected" ]; then echo "ok    $1"
  else echo "FAIL  $1"; cat "$tmp/$1.diff"; touch "$tmp/fail"; fi
}
for n in "$@"; do port=$((port+1)); one "$n" $port & done
wait
# A53 的量測另有腳本：不帶名稱（跑全部）時一起跑
[ -n "$all" ] && { PORT=$((port+100)) ./ch14-run.sh || touch "$tmp/fail"; }
echo "log: $tmp"; [ ! -e "$tmp/fail" ]
