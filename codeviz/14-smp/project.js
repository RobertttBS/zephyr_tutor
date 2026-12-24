// project.js：B17（qemu_cortex_a53/qemu_cortex_a53/smp / 本 repo 的 apps/smp），Zephyr commit f6d6c71e94a。
// #if 灰化依 ~/zephyrproject/build-smp-app/zephyr/.config。沒有額外手動 flag。
'use strict';
const lib = require('../../tools/code-walkthrough/scripts/gen-lib.js');
module.exports = lib.project({
  root: require('os').homedir() + '/zephyrproject',
  config: require('os').homedir() + '/zephyrproject/build-smp-app/zephyr/.config',
});
