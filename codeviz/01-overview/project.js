// project.js：B7（qemu_cortex_m3 / samples/synchronization），Zephyr commit f6d6c71e94a。
// #if 灰化依 ~/zephyrproject/build-sync/zephyr/.config。沒有額外手動 flag。
// encoding 用預設 latin1（同 Ch4，check.js 以 latin1 重讀原始碼）。
'use strict';
const lib = require('../../tools/code-walkthrough/scripts/gen-lib.js');
module.exports = lib.project({
  root: require('os').homedir() + '/zephyrproject',
  config: require('os').homedir() + '/zephyrproject/build-sync/zephyr/.config',
});
