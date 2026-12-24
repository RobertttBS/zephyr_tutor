// 各頁共用：標頭字串、和 GDB 實測比對
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const VARIANT = 'B11：qemu_cortex_m3 / 本 repo 的 apps/ipc，Zephyr 4.5.99（commit f6d6c71e94a），#if 依 build-ipc/zephyr/.config 灰化';
function checker(file) {
  const exp = fs.readFileSync(path.join(__dirname, '../../verify/' + file), 'utf8').split('\n');
  return (prefix, got) => {
    const l = exp.find((x) => x.startsWith('ch8 ' + prefix + ':'));
    assert(l, 'expected 檔沒有這一行：' + prefix);
    for (const [k, v] of Object.entries(got)) assert((l + ' ').includes(`${k}=${v} `), `${prefix}：port 算出 ${k}=${v}，GDB 是「${l}」`);
  };
}
module.exports = { VARIANT, checker };
