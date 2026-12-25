# T01：`verify/run.sh` 搬家後重跑（A1）

## 目標
在 `~/orca/projects/zephyr_tutor` 執行 `verify/run.sh`（不帶參數，會連同 `verify/ch14-run.sh` 一起執行），確認全部 59 組量測仍與 `*.expected` 一致。

## 驗證指令
```sh
verify/run.sh
```

## 驗收條件
- 回傳碼為 0。
- 輸出含全部 59 組 `ok`（0 個 `FAIL`）。
- 記錄完整 `ok`/`FAIL` 統計與 log 路徑。
- 若有 `FAIL`，先查明原因（例如路徑變更、port 衝突、QEMU 時序抖動），不要直接改弱 `*.expected`。
