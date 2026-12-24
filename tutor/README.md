# 蘇格拉底家教

每節先探底、再講解、最後確認。規格看 [SPEC.md](SPEC.md)。目前只有 Ch5 第 5 回。

## 只看選擇題

打開 `codestory/05-sched/05-mq-best.html` 就可以作答，不需要金鑰。

## 在自己的電腦上用語音家教

目前在 `tutor` branch。需要 Node 22 以上（`node -v` 可以查），不用安裝其他套件。

1. 先不用金鑰，試一次流程。這時的家教是假的，只有字幕：

   ```bash
   node tutor/server.js --mock
   ```

2. 用 Chrome 打開 http://localhost:4173/ ，選第 5 回，按右下角「語音家教」。

3. 要用真的語音時，先建立設定檔：

   ```bash
   cp tutor/.env.example tutor/.env
   ```

4. 到 https://aistudio.google.com/apikey 申請金鑰，填進 `tutor/.env` 的 `GEMINI_API_KEY=` 後面。

5. 回到終端機按 Ctrl+C 停掉示範，再啟動一次，並允許瀏覽器使用麥克風：

   ```bash
   node tutor/server.js
   ```

建議戴耳機，避免家教聽到自己的聲音。筆記預設存在 `tutor/notes/`，要改位置就設定 `NOTES_DIR`。

免費層的對話內容，Google 可能拿去改進產品。不想這樣，就用付費層的金鑰。

## 教材重建之後

`build.js` 和 `tools/build-all.sh` 都會覆寫 HTML，所以要再加一次題目：

```bash
node tutor/inject.js
node tutor/check.js
```

`check.js` 如果說找不到依據，代表正文改過，那一題要跟著改。

## 新增一回的題庫

1. 在 `tutor/bank/<章>/` 新增 `<回>.json`，欄位照 `05-sched/05-mq-best.json`。
2. 執行上面兩個指令。

## 測試

```bash
node --test tutor/test/*.test.js
```
