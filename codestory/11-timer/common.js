// Ch11 共用：B12（qemu_cortex_m3 / apps/timeout）
const S = require('../../tools/code-story/scripts/story-lib.js');
exports.P = S.project({ root: require('os').homedir() + '/zephyrproject',
                        config: require('os').homedir() + '/zephyrproject/build-timeout/zephyr/.config' });
exports.r = (id, h) => `<span data-ref="${id}">${h}</span>`;
exports.APP = 'apps/timeout/src/main.c';
exports.TO = 'zephyr/kernel/timeout.c';
exports.LS = 'zephyr/kernel/timeout/list.h';
exports.TM = 'zephyr/kernel/timer.c';
exports.ST = 'zephyr/drivers/timer/cortex_m_systick.c';
exports.CORE = 'zephyr/drivers/timer/system_timer_generic.h';
exports.CLK = 'zephyr/include/zephyr/sys/clock.h';
