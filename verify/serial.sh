#!/bin/sh
# 用法：verify/serial.sh [elf]   不接 GDB 直接跑 3 秒，印出序列埠輸出（預設是 B10）
elf=${1:-${ZEPHYR_ROOT:-$HOME/zephyrproject}/build-lab/zephyr/zephyr.elf}; out=$(mktemp)
qemu-system-arm -cpu cortex-m3 -machine lm3s6965evb -display none -monitor none -serial file:"$out" -kernel "$elf" </dev/null >/dev/null 2>&1 & q=$!
sleep 3; kill $q; cat "$out"
