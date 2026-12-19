// NPC 對話與談判：好感度、停火、送禮、交易、背叛
const test = require("node:test");
const assert = require("node:assert/strict");
require("../js/config.js");
require("../js/data.js");
require("../js/engine.js");
require("../js/llm.js");
const { Game, inv } = globalThis.FH;
const LLM = globalThis.FH.llm;
const QUIET = { npcs: false, survivors: 0, worldVehicles: false };

function setup() {
  const g = Game.create({ profession: "police", seed: 4, ...QUIET });
  g.squares = g.squares.map(() => ({ x0: 0, y0: 0, size: 7 }));
  const c = Object.values(g.cells).find((x) => x.name === "市民大道");
  Object.assign(g.player, { x: c.x, y: c.y, inventory: [] });
  return { g, p: g.player, c };
}
function npc(g, type) {
  const def = globalThis.FH_DATA.npcs.find((n) => n.id === type);
  const a = g.newActor(`n${Object.keys(g.actors).length}`, def.name, g.player.x, g.player.y, { kind: "npc", npcType: type, maxHp: def.hp });
  for (const [id, q] of def.items) inv.add(a.inventory, id, q);
  g.seen[a.id] = true;
  return a;
}
const calm = (g) => { g.rng.random = () => 0.99; }; // 不會開打

test("打起來以前說話不佔回合，每人每回合最多 2 句；對方回話寫進紀錄；好感度依 attitude 改變", () => {
  const { g } = setup(); calm(g);
  const w = npc(g, "wanderer");
  g.act({ type: "talk", target: w.id, message: "別怕，我沒有惡意", reply: "……你、你是誰？", attitude: 1 });
  assert.equal(g.turn, 1);
  g.act({ type: "talk", target: w.id, message: "我叫阿明", reply: "喔。", attitude: 0 });
  assert.throws(() => g.act({ type: "talk", target: w.id, message: "還有", reply: "", attitude: 0 }), /不耐煩/);
  g.act({ type: "rest" });
  g.act({ type: "talk", target: w.id, message: "又是我", reply: "嗯。", attitude: 0 });
  assert.equal(w.talkLog.length, 6);
  w.talkLog = w.talkLog.slice(0, 2);
  assert.equal(w.mood, 1);
  assert.ok(g.log.some((l) => l.kind === "talk" && /你是誰/.test(l.text)));
  assert.equal(w.talkLog.length, 2);
});

test("好感度到 2 就談和：不會再主動攻擊你", () => {
  const { g, p } = setup();
  const w = npc(g, "wanderer");
  calm(g);
  g.act({ type: "talk", target: w.id, message: "我們一起逃吧", reply: "好……", attitude: 2 });
  assert.ok(w.peace);
  assert.equal(g.fireChanceAt(w, p), 0);
  assert.equal(g.view().people[0].attitude, "友善");
});

test("好感度影響開火機率：越討厭你越容易開打", () => {
  const { g, p } = setup();
  const t = npc(g, "thug");
  const base = g.fireChance(t);
  t.mood = 2; assert.ok(g.fireChanceAt(t, p) < base);
  t.mood = -3; assert.ok(g.fireChanceAt(t, p) > g.fireChance(t) * 1.2);
});

test("挑釁到敵意 −3 以下：談判破裂直接開打", () => {
  const { g, p } = setup(); calm(g);
  const s = npc(g, "soldier"); // 起始 −2
  g.act({ type: "talk", target: s.id, message: "滾開廢物", reply: "找死。", attitude: -1 });
  assert.equal(p.combat, s.id);
  assert.ok(g.log.some((l) => /談判破裂/.test(l.text)));
});

test("戰鬥中談判：好感度到 1 就停火，休戰期間不會再打", () => {
  const { g, p } = setup(); calm(g);
  const pk = npc(g, "punk"); // 起始 −1
  g.startCombat(pk, p, false);
  assert.equal(p.combat, pk.id);
  g.act({ type: "talk", target: pk.id, message: "我把錶給你，放我走", reply: "早說嘛。", attitude: 2 });
  assert.equal(g.turn, 2); // 戰鬥中談判會用掉這回合
  assert.equal(p.combat, null);
  assert.equal(pk.combat, null);
  assert.equal(g.fireChanceAt(pk, p), 0);
  assert.ok(g.log.some((l) => /停火/.test(l.text)));
});

test("保全隊長不可能被說服；野狗聽不懂人話", () => {
  const { g, p } = setup(); calm(g);
  const b = npc(g, "boss");
  g.startCombat(b, p, false);
  g.act({ type: "talk", target: b.id, message: "拜託放過我", reply: "沒有通行證就去死。", attitude: 2 });
  assert.equal(p.combat, b.id);
  const { g: g2 } = setup();
  const d = npc(g2, "dogs");
  assert.throws(() => g2.act({ type: "talk", target: d.id, message: "乖狗狗" }), /聽不懂人話/);
});

test("送禮：東西真的交出去，價值 30 以上好感 +1", () => {
  const { g, p } = setup(); calm(g);
  const w = npc(g, "wanderer");
  inv.add(p.inventory, "gold_necklace", 1);
  g.act({ type: "talk", target: w.id, message: "這條項鍊給你", reply: "哇……", attitude: 1, gift: { item_id: "gold_necklace", qty: 1 } });
  assert.equal(inv.count(p.inventory, "gold_necklace"), 0);
  assert.equal(inv.count(w.inventory, "gold_necklace"), 1);
  assert.equal(w.mood, 2);
  assert.ok(w.peace);
});

test("交易：引擎依好感度判斷划不划算，成交才交換", () => {
  const { g, p } = setup(); calm(g);
  const t = npc(g, "thug"); // 9mm 15 發（價值 60）、手槍
  inv.add(p.inventory, "bandage", 1); // 價值 20
  g.act({ type: "talk", target: t.id, message: "繃帶換你的子彈", reply: "你在開玩笑？", attitude: 0,
    deal: { player_gives: { item_id: "bandage", qty: 1 }, npc_gives: { item_id: "ammo_9mm", qty: 15 } } });
  assert.equal(inv.count(p.inventory, "ammo_9mm"), 0);
  assert.ok(g.log.some((l) => /交易沒成立/.test(l.text)));
  inv.add(p.inventory, "watch", 1);
  g.act({ type: "talk", target: t.id, message: "那用名錶換", reply: "成交。", attitude: 0,
    deal: { player_gives: { item_id: "watch", qty: 1 }, npc_gives: { item_id: "ammo_9mm", qty: 15 } } });
  assert.equal(inv.count(p.inventory, "ammo_9mm"), 15);
  assert.equal(inv.count(t.inventory, "watch"), 1);
});

test("攻擊談和的人會讓對方翻臉", () => {
  const { g, p } = setup(); calm(g);
  const w = npc(g, "wanderer");
  w.peace = true;
  g.act({ type: "attack", target: w.id });
  assert.equal(w.peace, false);
  assert.equal(w.mood, -5);
});

test("背叛者：談和之後還是可能突然偷襲", () => {
  const { g, p } = setup();
  const b = g.newActor("botT", "阿哲", p.x, p.y, { kind: "survivor", personality: "traitor", leaveTurn: 99 });
  for (const [id, q] of globalThis.FH_DATA.settings.personalities.traitor.loadout) inv.add(b.inventory, id, q);
  b.peace = true;
  g.rng.random = () => 0.01;
  g.playerEncounter(b, true, true);
  assert.equal(b.peace, false);
  assert.equal(p.combat, b.id);
});

test("LLM 判讀會被檢查：物品必須真的在對方或自己身上", () => {
  const { g, p } = setup();
  const t = npc(g, "thug");
  inv.add(p.inventory, "bandage", 1);
  const v = LLM.validateTalk(g, t.id, { reply: "嗯", attitude: 9, gift: { item_id: "laptop" },
    deal: { player_gives: { item_id: "bandage", qty: 1 }, npc_gives: { item_id: "rifle", qty: 1 } } });
  assert.equal(v.attitude, 2);
  assert.equal(v.gift, null);
  assert.equal(v.deal, null);
  const ok = LLM.validateTalk(g, t.id, { reply: "嗯", attitude: 0, deal: { player_gives: { item_id: "bandage" }, npc_gives: { item_id: "pistol" } } });
  assert.deepEqual(ok.deal.npc_gives, { item_id: "pistol", qty: 1 });
});

test("離線模板用關鍵字判斷語氣；自由輸入「跟他說…」會解析成對話", () => {
  const { g } = setup();
  const w = npc(g, "wanderer");
  assert.equal(LLM.templateTalk(g, w.id, "別開槍，我們合作").attitude, 1);
  assert.equal(LLM.templateTalk(g, w.id, "滾開廢物").attitude, -1);
  const r = LLM.validate(g, { type: "talk", target: w.id, message: "你好" });
  assert.deepEqual(r.action, { type: "talk", target: w.id, message: "你好" });
  const d = npc(g, "dogs");
  assert.equal(LLM.validate(g, { type: "talk", target: d.id, message: "乖" }).ok, false);
});

test("talkInfo 帶上個性、態度、雙方背包與對話紀錄", () => {
  const { g, p } = setup();
  const t = npc(g, "thug");
  inv.add(p.inventory, "watch", 1);
  const info = g.talkInfo(t.id);
  assert.match(info.npc.persona, /暴徒/);
  assert.equal(info.npc.attitude, "戒備");
  assert.ok(info.npc.inventory.some((x) => x.id === "pistol"));
  assert.equal(info.player.inventory[0].value_each, 600);
  assert.ok(JSON.stringify(info).length < 5000);
});

test("鑰匙卡、信號彈在背包裡會顯示用途", () => {
  const { g, p } = setup();
  inv.add(p.inventory, "keycard", 1);
  assert.match(g.view().player.inventory.find((x) => x.id === "keycard").hint, /中央車站地下月台/);
});

test("試玩修正：起始槍已上膛、上下車不佔回合、說過話的人不會變成「還沒發現你」", () => {
  const g = Game.create({ profession: "police", seed: 3, ...QUIET });
  assert.equal(g.player.loaded.pistol, 15);
  assert.ok(!g.log.some((l) => /彈匣/.test(l.text)));
  const v = g.spawnVehicle("bicycle", g.player.x, g.player.y, 1);
  g.act({ type: "enter_vehicle", vehicle_id: v.id });
  assert.equal(g.turn, 1);
  g.act({ type: "exit_vehicle" });
  assert.equal(g.turn, 1);
  const { g: g2, p } = setup();
  const w = npc(g2, "wanderer");
  w.talkLog = ["玩家：嗨", "遊蕩者：嗯"]; w.peace = true;
  g2.detects = (a) => a.isPlayer; // 只有玩家判定成功
  g2.encounters();
  assert.notEqual(g2.ambushable[w.id], g2.turn + 1);
  assert.match(g2.talkInfo(w.id).npc.trade_rule, /0\.64|0\.80/);
});

test("一夥人一起遵守：跟其中一個不良少年談好，同一格的同夥也停火、不會再偷襲", () => {
  const { g, p } = setup(); calm(g);
  const a = npc(g, "punk"), b = npc(g, "punk");
  g.startCombat(a, p, false);
  g.act({ type: "talk", target: a.id, message: "錢給你", reply: "滾吧。", attitude: 2 });
  assert.ok((b.truceUntil || 0) > g.turn);
  assert.equal(g.fireChanceAt(b, p), 0);
  assert.ok(g.log.some((l) => /同夥也跟著收手/.test(l.text)));
  g.act({ type: "attack", target: b.id }); // 打其中一個，整夥翻臉
  assert.equal(a.mood, -5);
});

test("HP 和體力都滿的時候吃東西會被擋下來（不浪費）", () => {
  const { g, p } = setup();
  inv.add(p.inventory, "canned_food", 1);
  assert.throws(() => g.act({ type: "use", item_id: "canned_food" }), /已經是滿的/);
  assert.equal(inv.count(p.inventory, "canned_food"), 1);
  p.hp = 50;
  g.act({ type: "use", item_id: "canned_food" });
  assert.equal(inv.count(p.inventory, "canned_food"), 0);
});

test("自由輸入「去某地」：走路只能到旁邊 4 格，太遠會提示旁邊有什麼；跑步可以到同一直線 2 格", () => {
  const { g, p } = setup(); // 市民大道 F3
  const far = LLM.validate(g, { type: "goto", place: "廢墟C" }); // F6，太遠
  assert.equal(far.ok, false);
  assert.match(far.reason, /到不了[\s\S]*旁邊/);
  const near = LLM.validate(g, { type: "goto", place: "紀念館" }); // F4，正南
  assert.deepEqual(near.action, { type: "move", direction: "S", mode: "walk" });
  const two = LLM.validate(g, { type: "goto", place: "影城百貨" }); // F5，跑 2 格
  assert.deepEqual(two.action, { type: "move", direction: "S", mode: "run" });
  assert.equal(LLM.validate(g, { type: "goto", place: "火星" }).ok, false);
});

test("重禮：送價值 500 以上的東西好感 +2，加上說得好可以讓殘兵停火", () => {
  const { g, p } = setup(); calm(g);
  const s = npc(g, "soldier"); // 起始 −2，停火要到 1
  g.startCombat(s, p, false);
  inv.add(p.inventory, "jade", 1);
  g.act({ type: "talk", target: s.id, message: "這個古董玉器給你，放我走吧", reply: "……算你識相。", attitude: 1, gift: { item_id: "jade", qty: 1 } });
  assert.equal(s.mood, 1);
  assert.equal(p.combat, null);
  const { g: g2 } = setup(); calm(g2);
  const w = npc(g2, "wanderer");
  inv.add(g2.player.inventory, "canned_food", 1);
  g2.act({ type: "talk", target: w.id, message: "給你罐頭", reply: "謝謝", attitude: 0, gift: { item_id: "canned_food", qty: 1 } });
  assert.equal(w.mood, 0); // 罐頭價值 10，不到 30，不加
});
