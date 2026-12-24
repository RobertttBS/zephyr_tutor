// project.js：B13（qemu_cortex_m3 / 本 repo 的 apps/heap），Zephyr commit f6d6c71e94a。
// #if 灰化依 ~/zephyrproject/build-heap-app/zephyr/.config。沒有額外手動 flag。
'use strict';
const lib = require('../../tools/code-walkthrough/scripts/gen-lib.js');
module.exports = lib.project({
  root: require('os').homedir() + '/zephyrproject',
  config: require('os').homedir() + '/zephyrproject/build-heap-app/zephyr/.config',
});
