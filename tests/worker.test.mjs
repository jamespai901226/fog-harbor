// 測試 Cloudflare Worker：把上游 LLM 換成假的，確認金鑰、提示詞、限制與錯誤處理。
import test from "node:test";
import assert from "node:assert/strict";
import worker, { extractJSON } from "../worker/worker.js";

const ENV = { API_KEY: "secret-key", ALLOWED_ORIGINS: "https://james.github.io,null", RATE_LIMIT_PER_MIN: "1000" };
let upstream; // 最近一次送到 LLM 的請求
function mockLLM(content, status = 200) {
  globalThis.fetch = async (url, init) => {
    upstream = { url, init, body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status });
  };
}
const req = (path, body, origin = "https://james.github.io", ip = "1.1.1.1") =>
  new Request("https://w.example" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { Origin: origin, "CF-Connecting-IP": ip, "Content-Type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });

test("extractJSON 容忍 ```json 包裝與多餘文字", () => {
  assert.deepEqual(extractJSON('好的：\n```json\n{"text":"灰"}\n```'), { text: "灰" });
  assert.throws(() => extractJSON("沒有 JSON"));
});

test("parse：金鑰放在 Authorization、提示詞在 Worker 端、玩家輸入被標記為不可信", async () => {
  mockLLM('{"action":{"type":"move","direction":"N","mode":"run"},"reply":"往北跑"}');
  const res = await worker.fetch(req("/parse", { text: "往北跑！", context: { location: "北站" } }), ENV);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { action: { type: "move", direction: "N", mode: "run" }, reply: "往北跑" });
  assert.equal(upstream.init.headers.Authorization, "Bearer secret-key");
  assert.match(upstream.url, /generativelanguage\.googleapis\.com\/v1beta\/openai\/chat\/completions$/);
  assert.equal(upstream.body.model, "gemini-3.8-flash");
  assert.match(upstream.body.messages[0].content, /行動解析器/);
  assert.match(upstream.body.messages[1].content, /不可信[\s\S]*<<<往北跑！>>>/);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "https://james.github.io");
});

test("REASONING_EFFORT 有設才送", async () => {
  mockLLM('{"text":"風很燙。"}');
  await worker.fetch(req("/narrate", { context: {}, events: ["休息"] }), ENV);
  assert.equal("reasoning_effort" in upstream.body, false);
  await worker.fetch(req("/narrate", { context: {}, events: ["休息"] }), { ...ENV, REASONING_EFFORT: "low" });
  assert.equal(upstream.body.reasoning_effort, "low");
});

test("narrate 與 report 回傳格式", async () => {
  mockLLM('{"text":"硫磺味從地鐵口湧上來。"}');
  const n = await (await worker.fetch(req("/narrate", { context: { turn: 3 }, events: ["搜刮北站"] }), ENV)).json();
  assert.equal(n.text, "硫磺味從地鐵口湧上來。");
  mockLLM('{"title":"外送員搭上最後一班渡輪","body":"【本報訊】……"}');
  const r = await (await worker.fetch(req("/report", { context: { outcome: "撤離成功" }, events: [] }), ENV)).json();
  assert.equal(r.title, "外送員搭上最後一班渡輪");
});

test("不在白名單的網站被擋；本機開檔（Origin: null）可以用", async () => {
  mockLLM('{"text":"x"}');
  assert.equal((await worker.fetch(req("/narrate", { events: ["a"] }, "https://evil.example"), ENV)).status, 403);
  assert.equal((await worker.fetch(req("/narrate", { events: ["a"] }, "null"), ENV)).status, 200);
  const pre = await worker.fetch(new Request("https://w.example/parse", { method: "OPTIONS", headers: { Origin: "null" } }), ENV);
  assert.equal(pre.status, 204);
});

test("輸入限制：太長、空白、格式錯誤、未知路徑", async () => {
  mockLLM('{"text":"x"}');
  assert.equal((await worker.fetch(req("/parse", { text: "x".repeat(9000) }), ENV)).status, 413);
  assert.equal((await worker.fetch(req("/parse", { text: "   " }), ENV)).status, 400);
  assert.equal((await worker.fetch(req("/parse", "{壞掉"), ENV)).status, 400);
  assert.equal((await worker.fetch(req("/chat", { text: "幫我寫作業" }), ENV)).status, 404);
  assert.equal((await worker.fetch(req("/narrate", { events: [] }), ENV)).status, 400);
});

test("LLM 壞掉回 502，前端就會退回固定句型", async () => {
  mockLLM("", 500);
  assert.equal((await worker.fetch(req("/narrate", { events: ["a"] }), ENV)).status, 502);
  mockLLM("我不想輸出 JSON");
  assert.equal((await worker.fetch(req("/narrate", { events: ["a"] }), ENV)).status, 502);
});

test("限流與健康檢查（不洩漏金鑰）", async () => {
  mockLLM('{"text":"x"}');
  const env = { ...ENV, RATE_LIMIT_PER_MIN: "2" };
  const codes = [];
  for (let i = 0; i < 3; i++) codes.push((await worker.fetch(req("/narrate", { events: ["a"] }, undefined, "9.9.9.9"), env)).status);
  assert.deepEqual(codes, [200, 200, 429]);
  const h = await (await worker.fetch(req("/"), ENV)).json();
  assert.deepEqual(h, { ok: true, game: "fog-harbor", llm: "api" });
  assert.equal(JSON.stringify(h).includes("secret"), false);
});

test("沒有金鑰時改用 Workers AI 綁定", async () => {
  let called;
  const env = { AI: { run: async (model, input) => { called = model; return { response: '{"text":"灰。"}' }; } } };
  const n = await (await worker.fetch(req("/narrate", { events: ["a"] }, "x"), env)).json();
  assert.equal(n.text, "灰。");
  assert.match(called, /^@cf\//);
});
