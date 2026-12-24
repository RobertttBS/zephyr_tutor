// 各回共用的設定
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-pm-app/zephyr/.config' });
module.exports = {
  P,
  series: __dirname + '/series.json',
  r: (id, h) => `<span data-ref="${id}">${h}</span>`,
  IDLE: 'zephyr/kernel/idle.c',
  PM: 'zephyr/subsys/pm/pm.c',
  POL: 'zephyr/subsys/pm/policy/policy_default.c',
  LOCK: 'zephyr/subsys/pm/policy/policy_state_lock.c',
  LAT: 'zephyr/subsys/pm/policy/policy_latency.c',
  DR: 'zephyr/subsys/pm/device_runtime.c',
  TO: 'zephyr/kernel/timeout.c',
  APP: 'apps/pm/src/main.c',
  SOC: 'apps/pm/src/soc_pm.c',
  DTS: 'apps/pm/app.overlay',
};
