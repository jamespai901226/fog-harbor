// 測試 Cloudflare Worker：把上游 LLM 換成假的，確認金鑰、提示詞、限制與錯誤處理。
import test from "node:test";
import assert from "node:assert/strict";
import worker, { extractJSON } from "../worker/worker.js";

const ENV = { API_KEY: "secret-key", ALLOWED_ORIGINS: "https://james.github.io,null", RATE_LIMIT_PER_MIN: "1000" };
let upstream; // 最近一次送到 LLM 的請求
// 依網址回傳 Gemini 原生或 OpenAI 相容的格式
function mockLLM(content, status = 200, { thought = null } = {}) {
  globalThis.fetch = async (url, init) => {
    upstream = { url, init, body: JSON.parse(init.body) };
    if (status !== 200) return new Response(JSON.stringify({ error: { message: "API key not valid", status: "INVALID_ARGUMENT" } }), { status });
    const body = url.includes(":generateContent")
      ? { candidates: [{ content: { parts: [...(thought ? [{ text: thought, thought: true }] : []), { text: content }] }, finishReason: "STOP" }] }
      : { choices: [{ message: { content } }] };
    return new Response(JSON.stringify(body), { status });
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

test("parse：預設走 Gemini 原生 API，金鑰放在 x-goog-api-key、提示詞在 Worker 端、玩家輸入被標記為不可信", async () => {
  mockLLM('{"action":{"type":"move","direction":"N","mode":"run"},"reply":"往北跑"}');
  const res = await worker.fetch(req("/parse", { text: "往北跑！", context: { location: "北站" } }), ENV);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { action: { type: "move", direction: "N", mode: "run" }, reply: "往北跑" });
  assert.equal(upstream.init.headers["x-goog-api-key"], "secret-key");
  assert.equal(upstream.init.headers.Authorization, undefined);
  assert.match(upstream.url, /generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.5-flash-lite:generateContent$/);
  assert.match(upstream.body.systemInstruction.parts[0].text, /行動解析器/);
  assert.match(upstream.body.contents[0].parts[0].text, /不可信[\s\S]*<<<往北跑！>>>/);
  assert.equal(upstream.body.generationConfig.responseMimeType, "application/json");
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "https://james.github.io");
});

test("Gemini 思考程度預設 MINIMAL，可以改；思考內容不會混進回覆", async () => {
  mockLLM('{"text":"風很燙。"}', 200, { thought: "我先想一下……" });
  const n = await (await worker.fetch(req("/narrate", { context: {}, events: ["休息"] }), ENV)).json();
  assert.equal(n.text, "風很燙。");
  assert.deepEqual(upstream.body.generationConfig.thinkingConfig, { thinkingLevel: "MINIMAL" });
  await worker.fetch(req("/narrate", { context: {}, events: ["休息"] }), { ...ENV, THINKING_LEVEL: "low" });
  assert.deepEqual(upstream.body.generationConfig.thinkingConfig, { thinkingLevel: "LOW" });
  await worker.fetch(req("/narrate", { context: {}, events: ["休息"] }), { ...ENV, THINKING_LEVEL: "" });
  assert.equal(upstream.body.generationConfig.thinkingConfig, undefined);
});

test("PROVIDER=openai 時走 OpenAI 相容端點（Bearer 金鑰、REASONING_EFFORT 有設才送）", async () => {
  mockLLM('{"text":"風很燙。"}');
  const env = { ...ENV, PROVIDER: "openai", API_BASE: "https://api.example.com/v1/", MODEL: "gpt-x" };
  const n = await (await worker.fetch(req("/narrate", { context: {}, events: ["休息"] }), env)).json();
  assert.equal(n.text, "風很燙。");
  assert.equal(upstream.url, "https://api.example.com/v1/chat/completions");
  assert.equal(upstream.init.headers.Authorization, "Bearer secret-key");
  assert.equal("reasoning_effort" in upstream.body, false);
  await worker.fetch(req("/narrate", { context: {}, events: ["休息"] }), { ...env, REASONING_EFFORT: "low" });
  assert.equal(upstream.body.reasoning_effort, "low");
});

test("健康檢查 ?test=1 會實際呼叫一次 LLM，金鑰錯了會顯示原因", async () => {
  mockLLM('{"ok":true,"msg":"你好，霧港！"}');
  const ok = await (await worker.fetch(req("/?test=1"), ENV)).json();
  assert.equal(ok.test, "成功");
  assert.equal(ok.reply, "你好，霧港！");
  mockLLM("", 400);
  const res = await worker.fetch(req("/?test=1"), ENV);
  const bad = await res.json();
  assert.equal(res.status, 502);
  assert.equal(bad.test, "失敗");
  assert.match(bad.error, /400.*API key not valid/);
  assert.equal(JSON.stringify(bad).includes("secret-key"), false);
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
  assert.equal((await worker.fetch(req("/parse", { text: "x".repeat(13000) }), ENV)).status, 413);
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
  assert.equal(h.ok, true); assert.equal(h.llm, "api"); assert.equal(h.provider, "gemini");
  assert.equal(JSON.stringify(h).includes("secret"), false);
});

test("沒有金鑰時改用 Workers AI 綁定", async () => {
  let called;
  const env = { AI: { run: async (model, input) => { called = model; return { response: '{"text":"灰。"}' }; } } };
  const n = await (await worker.fetch(req("/narrate", { events: ["a"] }, "x"), env)).json();
  assert.equal(n.text, "灰。");
  assert.match(called, /^@cf\//);
});

test("直接在網址列打開（沒有 Origin）可以用 ?test=1；別的網站的網頁照樣被擋", async () => {
  mockLLM('{"ok":true,"msg":"你好"}');
  const direct = new Request("https://w.example/?test=1", { headers: { "CF-Connecting-IP": "2.2.2.2" } });
  const res = await worker.fetch(direct, ENV);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).test, "成功");
  assert.equal((await worker.fetch(req("/narrate", { events: ["a"] }, "https://evil.example"), ENV)).status, 403);
});

test("talk：扮演 NPC，態度夾在 −2～+2，台詞標記為不可信", async () => {
  mockLLM('{"reply":"……好吧，你走吧。","attitude":5,"gift":null,"deal":{"player_gives":{"item_id":"bandage","qty":1},"npc_gives":{"item_id":"ammo_9mm","qty":15}}}');
  const res = await worker.fetch(req("/talk", { message: "別開槍，我用繃帶換你的子彈", context: { npc: { name: "遊蕩者" } } }), ENV);
  assert.equal(res.status, 200);
  const out = await res.json();
  assert.equal(out.reply, "……好吧，你走吧。");
  assert.equal(out.attitude, 2);
  assert.equal(out.deal.npc_gives.item_id, "ammo_9mm");
  assert.match(upstream.body.systemInstruction.parts[0].text, /扮演一個角色/);
  assert.match(upstream.body.contents[0].parts[0].text, /不可信[\s\S]*<<<別開槍/);
  const empty = await worker.fetch(req("/talk", { message: "  ", context: {} }), ENV);
  assert.equal(empty.status, 400);
});

test("模型忙線（503）會自動重試，還是不行才換 FALLBACK_MODEL", async () => {
  let calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    if (calls.length < 3) return new Response(JSON.stringify({ error: { message: "high demand" } }), { status: 503 });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"text":"灰"}' }] } }] }), { status: 200 });
  };
  const env = { ...ENV, RETRY_DELAY_MS: "1" };
  const r = await worker.fetch(req("/narrate", { context: {}, events: ["休息"] }), env);
  assert.equal(r.status, 200);
  assert.equal(calls.length, 3);
  calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    if (!url.includes("backup-model")) return new Response("{}", { status: 503 });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"text":"灰"}' }] } }] }), { status: 200 });
  };
  const r2 = await worker.fetch(req("/narrate", { context: {}, events: ["休息"] }), { ...env, FALLBACK_MODEL: "backup-model" });
  assert.equal(r2.status, 200);
  assert.equal(calls.length, 4);
  mockLLM("", 400); // 400 這種設定錯誤不重試
  calls = 0;
  const f = globalThis.fetch; globalThis.fetch = async (...a) => { calls++; return f(...a); };
  assert.equal((await worker.fetch(req("/narrate", { context: {}, events: ["休息"] }), env)).status, 502);
  assert.equal(calls, 1);
});
