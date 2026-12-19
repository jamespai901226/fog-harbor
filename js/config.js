// 霧港撤離：網站設定。
// 部署好 Cloudflare Worker 之後，把它的網址填在 llmEndpoint（例如 https://fog-harbor-llm.你的帳號.workers.dev）。
// 留空 = 不用 LLM，敘事改用固定句型，遊戲一樣能玩。
// 玩家也可以在安全屋的「AI 設定」暫時換成別的網址（只存在自己的瀏覽器）。
(function (root) {
  root.FH_CONFIG = {
    llmEndpoint: "https://fog-harbor-llm.hoshikawanekochan.workers.dev",
    timeoutMs: 40000,
  };
})(typeof window !== "undefined" ? window : globalThis);
