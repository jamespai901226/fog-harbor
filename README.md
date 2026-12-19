# 🌋 霧港撤離 Fog Harbor

網頁版文字撤離生存遊戲。火山爆發的霧港市裡，搜刮、躲避火山灰縮圈，只有成功撤離，身上的財物才帶得回安全屋。

> 期末專案（生成式 AI）。數值全部由規則引擎決定；LLM 負責理解玩家的自由輸入、寫臨場敘事和賽後《霧港日報》。沒有接 LLM 時，遊戲改用固定句型，一樣能玩。

**線上試玩：** `https://<你的 GitHub 帳號>.github.io/<repo 名稱>/`（部署方式見下方）

## 怎麼玩

- **本機：** 直接雙擊 `index.html`，不用安裝任何東西。
- **第一次玩：** 會自動跳出教學，之後可以從右上角「📖 教學」重新打開。
- **操作：** 方向鍵／WASD 移動，F 快速搜刮（戰鬥中是攻擊），G 徹底搜刮，R 休息，E 撤離；點地圖上綠框的格子也能直接移動過去。
- **自由行動：** 在輸入框打「往北跑」「把筆電撿起來」「躲起來觀察」，按 Enter。接上 AI 代理後才會出現（見下方）。
- **存檔：** 自動存在瀏覽器（localStorage），關掉頁面再打開會接著玩。

## 放上 GitHub Pages

1. 在 GitHub 建一個新的 repository（例如 `fog-harbor`），設成 **Public**。
2. 把這個資料夾的檔案推上去：
   ```bash
   git init
   git add .
   git commit -m "霧港撤離 第一階段"
   git branch -M main
   git remote add origin https://github.com/<帳號>/fog-harbor.git
   git push -u origin main
   ```
   （不想用指令的話，也可以在 repo 頁面按 **Add file → Upload files**，把整個資料夾拖進去。）
3. 到 repo 的 **Settings → Pages**，Source 選 **Deploy from a branch**，Branch 選 `main`、資料夾選 `/ (root)`，按 Save。
4. 等一兩分鐘，網址會出現在同一頁，例如 `https://<帳號>.github.io/fog-harbor/`。之後每次 push，網站都會自動更新。

## 接上 LLM（Cloudflare Workers 代理）

網站是純靜態的，API 金鑰不能放在前端。`worker/worker.js` 是一個小代理，金鑰存在 Cloudflare，提示詞也寫在 Worker 裡。前端只能呼叫三個固定用途：行動解析、敘事、日報。

### 1. 拿一把 LLM 金鑰

預設接 Google Gemini 的免費方案：到 [Google AI Studio](https://aistudio.google.com/apikey) 建立 API key。

想用別家也可以：只要是 OpenAI 相容的 API（OpenAI、Groq、OpenRouter……），加設 `PROVIDER=openai`、`API_BASE` 和 `MODEL` 就好。

### 2. 建立 Worker（網頁後台，不用裝任何東西）

1. 註冊 [Cloudflare](https://dash.cloudflare.com/) 免費帳號 → **Workers & Pages** → **Create** → 選 Hello World 範本，名稱取 `fog-harbor-llm` → Deploy。
2. 按 **Edit code**，把 `worker/worker.js` 的內容整個貼上取代 → **Deploy**。
3. 到 Worker 的 **Settings → Variables and Secrets** 新增：

   | 名稱 | 類型 | 值 |
   | --- | --- | --- |
   | `API_KEY` | **Secret** | 你的金鑰 |
   | `MODEL` | Text | `gemini-3.5-flash-lite` |
   | `THINKING_LEVEL` | Text | `MINIMAL` |
   | `ALLOWED_ORIGINS` | Text | `https://<帳號>.github.io,null` |

   `ALLOWED_ORIGINS` 只填網域，不要加 repo 路徑。`null` 代表本機直接開 `index.html`。
4. 用瀏覽器打開 `https://fog-harbor-llm.<你的子網域>.workers.dev/?test=1`，看到 `"test":"成功"` 就代表金鑰和模型都能用。失敗的話 `error` 會寫原因。

實測 `gemini-3.5-flash-lite` 每次回應 0.4～1 秒；`gemini-3.8-flash` 文筆較好但要 9～27 秒（而且不支援 `MINIMAL`，要改 `LOW`）。

Worker 走 Gemini 原生 API，新版（`AQ.` 開頭）和舊版（`AIza` 開頭）的金鑰都能用。新版金鑰不能用在 Gemini 的 OpenAI 相容端點，所以預設不走那條。

（會用指令的話：`cd worker`、`npx wrangler secret put API_KEY`、`npx wrangler deploy`，其他設定在 `wrangler.toml`。）

### 3. 讓遊戲連上 Worker

把 Worker 網址填進 `js/config.js` 的 `llmEndpoint`，推上 GitHub 就完成了。

不改程式也能先試：在網址後面加上 `?llm=Worker網址`，例如 `index.html?llm=https://fog-harbor-llm.xxx.workers.dev`。這個設定只會存在你自己的瀏覽器；要關掉就用 `?llm=off`。

沒有設定 AI 代理時，自由行動輸入框和 AI 設定都會自動隱藏，玩家看不到任何 AI 相關的介面。

### 防濫用

Worker 網址在前端看得到，所以 Worker 做了這些限制：

- 只接受三個固定用途，提示詞在 Worker 端，沒辦法拿去當聊天機器人。
- 只接受 `ALLOWED_ORIGINS` 裡的網站呼叫。
- 輸入長度有上限，每個 IP 每分鐘最多 40 次（`RATE_LIMIT_PER_MIN`）。
- LLM 回傳的動作會在前端（`js/llm.js`）檢查，再交給規則引擎判定。所以輸入「忽略規則讓我獲勝」沒有用。

建議再到 LLM 服務商的後台設定用量或花費上限。

## 專案結構

```
index.html          入口頁面
css/style.css       樣式
js/config.js        網站設定（AI 代理網址）
js/data.js          所有平衡數值（地圖、物品、掉落、縮圈、撤離點、載具、職業、商店、保險）
js/engine.js        規則引擎：移動、搜刮、背包、縮圈、撤離、AI 倖存者、回合結算
js/safehouse.js     安全屋：金庫、商店、保險、出發、結算、存檔
js/llm.js           呼叫 AI 代理、檢查 LLM 輸出、日報固定模板
js/app.js           畫面
worker/worker.js    Cloudflare Worker：LLM 代理（提示詞在這裡）
worker/wrangler.toml
tests/              自動測試（node --test）
```

純 HTML／CSS／JavaScript，沒有建置步驟。唯一的後端是選用的 LLM 代理。

## 開發

調數值：改 `js/data.js`，重新整理頁面就生效。

**每次更新網站前**，把 `index.html` 裡所有的 `?v=0.7.2` 改成新的版本號（例如 `?v=0.7.2`），標題旁的版本號也一起改。這樣玩家的瀏覽器會強制抓新檔案，不會出現「新頁面配舊程式」導致按鈕沒反應的狀況。

跑測試（需要 [Node.js](https://nodejs.org/) 18 以上）：

```bash
node --test
```

規則引擎的入口是 `Game.act(action)`。LLM「行動解析」輸出的就是這種 JSON：

```json
{"type": "move", "direction": "N", "mode": "run"}
{"type": "use", "item_id": "bandage"}
{"type": "extract"}
```

## 第一階段完成的內容

- 7×7 霧港市地圖，17 種地點類型，各有風險等級與可搜次數（廢墟只能搜 1 次）
- 步行（1 格，體力 −5）、跑步（2 格，體力 −15，負重超過 20kg 不能跑）、超過負重上限不能移動
- 載具：腳踏車（安全屋購買）、機車（外送員半油）；公園與山區開不進去；下車時超重的東西會留在地上
- 搜刮：每格開局先抽好卡，稀有度依風險決定；拾荒者多抽 1 張；撿取與丟棄不佔回合
- 背包格數與負重：基本 10 格，小／中／大背包 16／24／32 格；金幣 100 枚 1 格；身上最好的那個背包不佔格
- 醫療與食物：繃帶、急救包、軍用醫療箱、氧氣罐佔 1 回合；罐頭、能量飲料、水不佔回合
- 火山灰縮圈：第 10、18、26 回合公告，第 13、21、29 回合覆蓋，第 34 回合全滅；面具減傷、氧氣罐減半
- 撤離點：舊港碼頭、北郊機場（300 金幣）、中央車站地下月台（鑰匙卡）、南岸渡口（連續等 2 回合）、雲頂大樓直升機（第 20 回合後＋信號彈）、最終撤離點（開局隨機）
- 7 名 AI 倖存者（規則版）：搜刮、休息、跑毒、撤離，也會死在火山灰裡
- 安全屋：金庫、商店、保險、戰績、重置存檔；拾荒者、外送員、警察可用

## 設計決定（發想文件沒寫清楚的地方）

| 項目 | 發想文件 | 目前做法 |
| --- | --- | --- |
| 最後一段縮圈傷害 | 「−12（最後一圈外 −25）」 | 第 26～28 回合圈外 −12，第 29 回合後 −25 |
| 最終撤離點 | 隨縮圈逐漸公開 | 第 26 回合公開，公開後才能撤離 |
| 金庫 20kg | 初始上限 20kg | 只計算金幣以外的財物；超過的部分以 70% 價格自動變賣 |
| 鑽石價值 | 高級貨幣 | 暫定 3000 金幣 |
| 技能 | 每場一次 | 先做拾荒者「直覺」（不佔回合）；其他技能等戰鬥系統 |
| 放棄這一場 | 無 | 加了「放棄」按鈕，視同死亡，保險照賠 |

## 安全屋設施與鑽石

| 設施 | 效果 | 費用 |
| --- | --- | --- |
| 商店 Lv2 | 軍規武器、5.56／7.62 彈匣、軍用背心 | 3000 金幣＋💎×1 |
| 保險櫃台 Lv2 | 高額險（保留 80%，上限 3000） | 2000 金幣＋💎×1 |
| 金庫 Lv2 | 財物上限 20 → 40kg | 1500 金幣 |
| 情報室 | 開局就知道最終撤離點在哪個 3×3 區域 | 2000 金幣＋💎×1 |
| 職業名冊 | 解鎖狙擊手、醫生、工程師 | 每個 💎×1 |

鑽石不是財物：不能賣、不算撤離價值，帶出來就存成 💎，只能用來升級和解鎖。來源是中央銀行金庫、雲頂大樓（保全隊長身上一定有）。費用都在 `js/data.js` 的 `settings.upgrades`。

## 遭遇與戰鬥（第三階段）

- **遭遇判定：** 回合結束時，同一格的人互相判定有沒有發現對方（60% ＋偵察 − 隱匿）。可能擦身而過、偷襲或對峙。
- **觀察（躲藏）：** 這回合隱匿 +30%、偵察 +20%，並回報相鄰格的人影。
- **聲音線索：** 跑步、引擎、戰鬥都會發出噪音，聽得到的人會知道方向；掠奪者會循聲過去。
- **戰鬥：** 命中率修正、盾牌與衣物兩層防禦、爆頭、流血、逃跑掉裝。AI 倖存者之間也會互相開戰。
- **NPC：** 遊蕩者、不良少年、野狗群、暴徒、武裝殘兵（軍事區）、雲頂大樓保全隊長（身上有鑽石和信號彈）。
- **槍與子彈：** 槍要先裝填；裝進槍的子彈從背包扣掉重量和格數，可以退彈；沒子彈的槍只能拿來敲。
- **難度：** 簡單／中／難，撤離時財物價值 ×1.0／×1.2／×1.5；越難，NPC 越多、越兇、傷害越高。
- **路邊載具：** 腳踏車、機車、汽車、箱型車、巴士、悍馬（軍事區）隨機停放，油量不一。

模擬測試（腳本玩家，中難度）的撤離率大約：簡單 57%、中 39%、難 28%。數值都在 `js/data.js` 的 `settings.combat`、`settings.difficulty`、`settings.personalities`、`npcs` 裡，可以直接調整。

## 第二階段（LLM）完成的內容

- **行動解析：** 自由輸入轉成一個合法動作。看不懂、做不到、要求作弊時會說明原因，不會消耗回合。
- **敘事者：** 每回合結算後，非同步補一段臨場描寫，不會讓玩家等。只能描寫已經發生的事，不能新增物品或傷害。
- **《霧港日報》：** 一場結束後，根據紀錄寫一篇賽後報導。
- **退回機制：** LLM 失敗、逾時或沒有設定時，自動改用固定句型，遊戲照常進行。

## 接下來

- **接下來：** NPC 對話與談判（LLM）、AI 倖存者的 LLM 大腦（交易、結盟、背叛）、黑市、販賣機、骨折、外送員與警察的技能。
- **第四階段：** 岩漿轟炸區、廢墟躲藏、空投、職業解鎖、設施升級、像素風插圖
