#!/bin/sh
# 用法：verify/ch14-run.sh [名稱…]        重跑 Ch14 的 GDB 量測（Cortex-A53 雙核），跟 *.expected 比對
#       UPDATE=1 verify/ch14-run.sh 名稱   把這次的輸出存成新的 expected（先確認差異合理）
# 跟 run.sh 同樣的比對方式，只是改用 qemu-system-aarch64 -smp 2 和 aarch64 的 GDB。
# 腳本副檔名是 .gdb64，避免 run.sh 掃到。第一行「# build: <目錄>」指定 ~/zephyrproject 底下的 build。
# GDB 的 thread 1 是 CPU0，thread 2 是 CPU1。
cd "$(dirname "$0")" || exit 1
ZP=${ZEPHYR_ROOT:-$HOME/zephyrproject}
GDB=${GDB64:-$HOME/zephyr-sdk-1.0.1/gnu/aarch64-zephyr-elf/bin/aarch64-zephyr-elf-gdb}
tmp=$(mktemp -d); port=${PORT:-25400}
[ $# -gt 0 ] || set -- $(ls ch14-*.gdb64 | sed 's/\.gdb64$//')
one() {
  elf=$ZP/$(sed -n '1s/^# build: //p' "$1.gdb64")/zephyr/zephyr.elf
  # 第二行是「# serial: <結束字串>」時不接 GDB，只比對序列埠輸出
  end=$(sed -n '2s/^# serial: //p' "$1.gdb64")
  if [ -n "$end" ]; then
    qemu-system-aarch64 -cpu cortex-a53 -machine virt,gic-version=3 -smp cpus=2 -net none -display none -monitor none \
      -serial file:"$tmp/$1.serial" -kernel "$elf" </dev/null >/dev/null 2>"$tmp/$1.qemu" & q=$!
    i=0; while [ $i -lt 60 ] && ! grep -q "$end" "$tmp/$1.serial" 2>/dev/null; do sleep 1; i=$((i+1)); done
    kill $q 2>/dev/null
    tr -d '\r' <"$tmp/$1.serial" | grep -v '^\*\*\*' | sed "/$end/q" >"$tmp/$1.out"
    compare "$1"; return
  fi
  qemu-system-aarch64 -cpu cortex-a53 -machine virt,gic-version=3 -smp cpus=2 -net none -display none -monitor none \
    -serial file:"$tmp/$1.serial" -kernel "$elf" -gdb tcp:127.0.0.1:$2 -S </dev/null >/dev/null 2>"$tmp/$1.qemu" & q=$!
  sleep 1
  "$GDB" -batch -ex 'set pagination off' -ex "target remote 127.0.0.1:$2" -x "$1.gdb64" "$elf" >"$tmp/$1.log" 2>&1 & g=$!
  # GDB 停不到中斷點時不會自己結束：60 秒後收掉
  ( i=0; while [ $i -lt 60 ] && kill -0 $g 2>/dev/null; do sleep 1; i=$((i+1)); done; kill $g 2>/dev/null ) &
  wait $g; kill $q 2>/dev/null
  grep -E '^ch[0-9]|^Error|error' "$tmp/$1.log" >"$tmp/$1.out"
  compare "$1"
}
compare() {
  if [ -n "$UPDATE" ]; then cp "$tmp/$1.out" "$1.expected"; fi
  if diff "$1.expected" "$tmp/$1.out" >"$tmp/$1.diff" 2>&1 && [ -s "$1.expected" ]; then echo "ok    $1"
  else echo "FAIL  $1"; cat "$tmp/$1.diff"; touch "$tmp/fail"; fi
}
for n in "$@"; do port=$((port+1)); one "$n" $port & done
wait
echo "log: $tmp"; [ ! -e "$tmp/fail" ]
