// project.js：B9（qemu_cortex_m3 / samples/subsys/tracing/basic，TRACING=n），Zephyr commit f6d6c71e94a。
// #if 灰化依 ~/zephyrproject/build-work/zephyr/.config。沒有額外手動 flag。
'use strict';
const lib = require('/Users/robert/.claude/skills/code-walkthrough/scripts/gen-lib.js');
module.exports = lib.project({
  root: '/Users/robert/zephyrproject',
  config: '/Users/robert/zephyrproject/build-work/zephyr/.config',
});
