# RO Survivors 跨裝置存檔設定

本網站已設定專屬的雲端服務，玩家須自行登入並選擇進度才會開始同步。使用者可直接閱讀第 5 節。自行架站者請先清空 cloud-config.js 的兩項公開設定，並依下列步驟換成自己的專案。設定後，每台裝置都能在選角畫面用同一個 Google 帳號連線。使用自己的 Supabase 專案，和遊戲聊天、組隊服務分開。只有在資料庫設定的 Google 帳號能讀寫存檔。專案管理員有權讀取資料，存檔沒有端對端加密。

## 1　先備份各裝置

請在每台裝置進入選角畫面，按「匯出存檔」→「下載 JSON」。用裝置名稱和日期分別保存。決定哪份進度要先上傳。不同的角色、倉庫、卡片與點數不能合併。

## 2　建立自己的 Supabase 專案

1. 登入 [Supabase](https://supabase.com/dashboard)，按 New project。選擇自己的組織和地區，妥善保存資料庫密碼。建立前確認方案與費用。
2. 在 SQL Editor 按 New query，貼上套件內 [server/google-cloud-save.sql](../server/google-cloud-save.sql) 的完整內容。**只在 SQL Editor** 把 YOUR_GOOGLE_EMAIL 換成自己的 Google 登入信箱，保留兩側單引號。按 Run。不要把填好的私人信箱提交到公開儲存庫。
3. 在 Authentication → URL Configuration，把 Site URL 和 Redirect URLs 都設成下方遊戲網址，保留最後的斜線。

       https://maxwang0219.github.io/ro-survivors-github-page/

4. 在 Authentication 的登入供應商設定打開 Google，複製畫面顯示的 Callback URL。通常是 https://專案代碼.supabase.co/auth/v1/callback 。留著這頁稍後填入 Google 資料。
5. 在專案的 Connect 或 Settings → API Keys 找到 Project URL 和 Publishable key。只需要以 sb_publishable_ 開頭的公開金鑰。保持 Data API 開啟，只需預設 public，不要把 ro_private 加進公開的資料表結構。第一次使用 Google 登入須允許新使用者註冊，其他不使用的登入方式可以關閉。

## 3　設定 Google 登入

1. 進入 [Google Cloud](https://console.cloud.google.com/)，建立或選擇自己的專案。在 Google Auth Platform 設定 Branding、Audience 及聯絡信箱。個人 Gmail 選 External，若處於 Testing，將自己的 Gmail 加入 Test users。
2. Data Access 只需基本身分、信箱和個人資料（openid、email、profile）。不需讀寫 Google Drive。
3. 進入 Clients → Create client，選 Web application。iPhone、iPad 和電腦都使用此網頁用戶端。
4. Authorized JavaScript origins 填入 `https://maxwang0219.github.io`。Authorized redirect URIs 貼上第 2 步複製的 Supabase Callback URL。這兩個欄位的用途不同。
5. 建立後，把 Client ID 和 Client Secret 填入 **Supabase 的 Google 登入供應商設定**，啟用並儲存。Client Secret、資料庫密碼、service_role、sb_secret_ 金鑰都請留在管理介面，不要貼到對話、遊戲程式或 GitHub。

## 4　啟用並部署

編輯遊戲目錄 ro-survivors-frontend-2026-12-02/cloud-config.js。把兩個設定改成自己的值，網址結尾不加斜線。

```js
export const cloudConfig = {
  url: "https://你的專案代碼.supabase.co",
  publishableKey: "sb_publishable_你的公開金鑰",
};
```

此套件基於 main 的 522d9ef。若使用更新的遊戲，請合併 save-transfer.js 的變更，保留上游新內容。將套件中遊戲資料夾下的檔案按原路徑加入儲存庫，保留其他檔案，更新 main 和 published 並等候 GitHub Pages 完成。SQL 僅需在 Supabase 執行。若要暫停入口，把兩個設定清空後重新部署。這不會刪除本機或資料庫存檔。

## 5　首次同步與日常使用

1. **先在主要裝置**開啟遊戲，進入選角 → 雲端存檔 → 使用 Google 登入。在同一瀏覽器完成登入，返回後進入選角。核對信箱、角色、等級、卡普拉點數與庫存卡片，選「使用本機進度」。第一次只在選定來源的裝置上傳。
2. 等顯示「已同步」，再在第二台裝置登入同一帳號，選「使用雲端進度」。這會先在本機存檔紀錄備份，再取代整份本機進度。若兩邊完全相同，選「啟用同步」。
3. 在第二台遊玩並正常儲存退出，回到選角，等「已同步」再換機。先用小幅度的進度變更確認其他裝置能讀到，再開始長時間遊玩。請勿在兩台裝置或多個分頁同時操作同一份存檔。
4. 選角畫面開啟、回到前景、網路恢復及停留選角畫面每 30 秒會檢查。請關閉其他遊戲對話框。戰鬥中不會用雲端進度取代本機，直接關閉網頁也不能保證上傳。離線可照常遊玩，連線後請回到選角。需要再次確認時，可點選同步按鈕看雲端時間。
5. 若兩邊都改過，系統會顯示「請比對」。先分別匯出 JSON，再決定哪份取代另一份。若要還原，點同步按鈕 → 預覽指定時間的紀錄 → 確認。雲端保存最近五版，含目前版本。原遊戲本機存檔紀錄仍保留三份。
6. 同步範圍沿用原版 JSON，包含角色、共用倉庫、卡片、點數、寵物、成就、外觀及已儲存的遠征。裝置設定、卡普拉預設配裝、其他本機備份不會同步。登出不會清除本機進度，請只在自己的裝置使用。

## 常見問題

- 沒有雲端按鈕時，先確認設定和部署已完成，重新開啟網頁或更新已安裝的遊戲。請勿為了更新而清除網站資料。
- 登入後未返回時，檢查 Google 的 Callback URL、Supabase 的 Site URL 及 Redirect URLs。請使用同一個一般瀏覽器分頁完成登入。若 iOS 主畫面捷徑把登入切換到 Safari，改從 Safari 直接開遊戲並登入。不同瀏覽器的本機存檔可能不同，先備份。
- 沒有存取權時，核對 SQL 中的信箱、Google 供應商與登入帳號。同步失敗時請保留本機資料和 JSON，先不要換裝置繼續玩。檢查 Supabase 專案是否運作、配額與本機空間是否足夠。
- 官方參考：[Google 登入](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)、[Supabase 金鑰](https://supabase.com/docs/guides/api/api-keys)、[PKCE 回傳流程](https://supabase.com/docs/guides/auth/sessions/pkce-flow)。
