// project.js：B1（qemu_cortex_m3 / samples/hello_world），Zephyr commit f6d6c71e94a。
// #if 灰化依 ~/zephyrproject/build/zephyr/.config（Zephyr 的 .config 格式與 Linux 相同）。沒有額外手動 flag。
// encoding 用預設 latin1：check.js 以 latin1 重讀原始碼；utf8 會讓含非 ASCII 註解的行（thread.c 的 don’t）被判為 stale。
'use strict';
const lib = require('../../tools/code-walkthrough/scripts/gen-lib.js');
module.exports = lib.project({
  root: require('os').homedir() + '/zephyrproject',
  config: require('os').homedir() + '/zephyrproject/build/zephyr/.config',
});
