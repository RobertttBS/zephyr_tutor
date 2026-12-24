# Ch9 實測值與製作紀錄

build：`B13`（`build-heap-app`，本 repo 的 `apps/heap`）、`B2`（`build-heap`，`samples/basic/sys_heap`）。
重跑：`PORT=24900 verify/run.sh ch09-frag ch09-bucket ch09-slab ch09-kheap`。

## 實測
- B2 序列埠：`free 196` → `allocated 156, free 36` → realloc 100：`free 92` → free：`free 196`。
- B13 序列埠：`alloc60=0`、`merge: alloc60=0x20000284`、`fifth=-12`、`slab_reuse: got=0x20001e70`、
  `slab_wait: … used=4`、`kheap_timeout: … second=0`、`kheap_wake: a=0x20000d44 b=0`、`kheap_next: b=0x20000d44`。
- 第 1、3、4、5 回與 CW 細看頁：`verify/ch09-frag.expected`（細看頁的 port 產生時比對 7 個時間點）。
- 第 4 回：`verify/ch09-bucket.expected`。第 2 回：`ch09-slab.expected`。第 6 回：`ch09-kheap.expected`。
- 「動手改」：歸還 D 取代 C，`alloc60=0`；把第一個 60 改成 52，得到 `0x20000314`。用暫存副本 build 並執行過。

## 只依原始碼、沒有實測的部分
- `HARDENING_BASIC` 實際觸發 `k_panic`（重複歸還）。寫超出範圍已實測（暫存 app）：借 40 B 寫 44 B 正常，寫 45 B 歸還時 `FATAL ERROR 4`。
- `alloc_chunk` 第一段試滿 3 次、大型 heap、aligned 配置、`k_heap_realloc` 的叫醒。

## 進度
- code-story 6 回、CW intro／overview／split-merge 完成；build、check、verify 通過；桌機與手機寬度截圖看過。
- pm-review：`layout-check.js` 在 390／1024／1440 沒有遮擋和橫向溢出；只回報產生器模板的小按鈕（高度低於 32px），全書相同。
- 手機寬度時，目錄地圖、記憶體圖和圖解頁的圖要左右滑動（模板行為，Ch7 相同）。
