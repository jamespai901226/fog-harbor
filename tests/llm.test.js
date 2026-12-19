// 測試前端的 LLM 輸出檢查：不合法的動作一律擋掉，不會送進規則引擎。
const test = require("node:test");
const assert = require("node:assert/strict");
require("../js/config.js");
require("../js/data.js");
require("../js/engine.js");
require("../js/safehouse.js");
require("../js/llm.js");

const { Game, inv, llm } = globalThis.FH;

function game() {
  const g = Game.create({ profession: "scavenger", seed: 4 });
  g.player.x = 2; g.player.y = 2; g.player.inventory = [];
  inv.add(g.player.inventory, "bandage", 1);
  g.cell(2, 2).ground = [{ item_id: "laptop", qty: 1 }];
  return g;
}

test("合法動作通過，只留下引擎認得的欄位", () => {
  const g = game();
  assert.deepEqual(llm.validate(g, { type: "search", hp: 999 }), { ok: true, action: { type: "search" } });
  assert.deepEqual(llm.validate(g, { type: "move", direction: "N", mode: "run" }).action, { type: "move", direction: "N", mode: "run" });
  assert.equal(llm.validate(g, { type: "use", item_id: "bandage" }).ok, true);
  assert.equal(llm.validate(g, { type: "pickup", item_id: "laptop" }).ok, true);
});

test("在車上一律用載具移動；不認得的 mode 當步行", () => {
  const g = game();
  assert.equal(llm.validate(g, { type: "move", direction: "S", mode: "teleport" }).action.mode, "walk");
  g.player.vehicleId = "v0";
  assert.equal(llm.validate(g, { type: "move", direction: "S", mode: "walk" }).action.mode, "vehicle");
});

test("捏造的物品、方向、動作都被擋掉", () => {
  const g = game();
  assert.equal(llm.validate(g, { type: "use", item_id: "diamond" }).ok, false);
  assert.equal(llm.validate(g, { type: "pickup", item_id: "gold_bar" }).ok, false);
  assert.equal(llm.validate(g, { type: "move", direction: "UP" }).ok, false);
  assert.equal(llm.validate(g, { type: "win_game" }).ok, false);
  assert.equal(llm.validate(g, { type: "none" }).ok, false);
  assert.equal(llm.validate(g, null).ok, false);
});

test("給解析器的狀態只含可用方向與現有物品", () => {
  const g = game();
  place(g, 0, 0);
  const ctx = llm.parseContext(g);
  assert.deepEqual(Object.keys(ctx.available_directions).sort(), ["E", "S"]);
  assert.deepEqual(ctx.inventory.map((i) => i.id), ["bandage"]);
});

function place(g, x, y) { g.player.x = x; g.player.y = y; }

test("沒設代理時是關閉狀態，日報用固定模板", () => {
  const saved = globalThis.FH_CONFIG.llmEndpoint;
  globalThis.FH_CONFIG.llmEndpoint = "";
  assert.equal(llm.enabled(), false);
  globalThis.FH_CONFIG.llmEndpoint = saved;
  assert.equal(llm.enabled(), !!saved);
  const g = game();
  g.result = { outcome: "extracted", turn: 14, point: "南岸渡口", valuables: [{ item_id: "laptop", qty: 2 }], totalValue: 1400 };
  const r = llm.templateReport(g);
  assert.match(r.body, /筆電×2/);
  assert.match(r.title, /南岸渡口/);
});
