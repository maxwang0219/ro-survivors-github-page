# 共用存檔的遊戲入口

正式網站根目錄為自訂版，upstream.html 為上游玩法。兩版沿用同一網站的本機資料、Google 登入、Supabase 同步與歷史紀錄。在選角的存檔工具列切換。換裝置前先回到選角，確認已同步。若兩端各自有進度，先比對再選擇要保留的版本。兩版不會分別計算消耗品或商店購物。

## 更新 Published

1. 先將已檢查的 upstream-sync 版本合併至 main，再整合到 published。保持上游分支乾淨。存檔格式、角色資料、共用道具編號和獎勵規則變更需先核對。
2. 在整合後的分支執行 `node scripts/shared-editions.mjs origin/upstream-sync`。使用已合併的上游提交產生遊戲、商店和相互引用的繪圖模組。兩版共用其餘相同的模組及資源。檢查 editions.json 及產生的檔案，若上游更換模組名稱，清理已不使用的上游副本。
3. 執行 `node --test tests/shared-editions.test.mjs tests/cloud-state.test.mjs tests/save-transfer.test.mjs`。透過 `node scripts/stage-pages.mjs` 產生雙入口網站，使用測試存檔驗證切換與同步。直接開發用的原始 index.html 僅含自訂版。
4. 最後由 published 部署並確認兩個網址及版本標籤。單獨部署 main 會取代整站，應接續發佈已整合的 published。

跨分頁使用 Web Locks，適用同一瀏覽器的同一儲存空間。跨裝置使用雲端版本檢查，不提供遊戲進行中的接管。
