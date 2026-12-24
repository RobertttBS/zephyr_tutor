// project.js：B6（qemu_cortex_m3 / 本 repo 的 apps/debug），Zephyr commit f6d6c71e94a。
// #if 灰化依 ~/zephyrproject/build-debug/zephyr/.config。沒有額外手動 flag。
'use strict';
const lib = require('../../tools/code-walkthrough/scripts/gen-lib.js');
module.exports = lib.project({
  root: require('os').homedir() + '/zephyrproject',
  config: require('os').homedir() + '/zephyrproject/build-debug/zephyr/.config',
});
