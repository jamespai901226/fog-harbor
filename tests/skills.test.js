// C 組：職業技能、被動、戰術道具、金庫鎖
const test = require("node:test");
const assert = require("node:assert/strict");
require("../js/config.js");
require("../js/data.js");
require("../js/engine.js");
const { Game, inv, ActionError } = globalThis.FH;
const QUIET = { npcs: false, survivors: 0, worldVehicles: false };

function setup(profession, where = "市民大道") {
  const g = Game.create({ profession, seed: 5, ...QUIET });
  g.squares = g.squares.map(() => ({ x0: 0, y0: 0, size: 7 }));
  const c = Object.values(g.cells).find((x) => x.name === where);
  Object.assign(g.player, { x: c.x, y: c.y, inventory: [], loaded: {} });
  return { g, p: g.player, c };
}
function npc(g, type) {
  const def = globalThis.FH_DATA.npcs.find((n) => n.id === type);
  const a = g.newActor(`n${Object.keys(g.actors).length}`, def.name, g.player.x, g.player.y, { kind: "npc", npcType: type, maxHp: def.hp });
  for (const [id, q] of def.items) inv.add(a.inventory, id, q);
  g.seen[a.id] = true;
  return a;
}

test("技能不佔回合，每場只能用一次", () => {
  const { g } = setup("doctor");
  g.player.hp = 20;
  g.act({ type: "skill" });
  assert.equal(g.turn, 1);
  assert.equal(g.player.hp, 80);
  assert.throws(() => g.act({ type: "skill" }), /已經用過/);
});

test("外送員【抄小路】：這回合移動不發出聲音、不會被發現", () => {
  const { g, p } = setup("courier");
  g.act({ type: "skill" });
  assert.equal(g.detects({ isPlayer: false }, p), false);
  g.act({ type: "move", direction: "S", mode: "run" });
  assert.equal(p.noise, null);
});

test("警察【舉起手來】：C～A 級 NPC 連同夥投降，東西全掉在地上；殘兵、保全隊長不吃這套", () => {
  const { g, p, c } = setup("police");
  const a = npc(g, "punk"), b = npc(g, "punk");
  g.startCombat = g.startCombat.bind(g);
  g.rng.random = () => 0.99;
  g.startCombat(a, p, false);
  g.act({ type: "skill" });
  assert.equal(p.combat, null);
  assert.ok(a.peace && b.peace && a.surrendered);
  assert.equal(inv.count(c.ground, "bat"), 2);
  assert.equal(a.inventory.length, 0);
  const { g: g2 } = setup("police");
  npc(g2, "soldier");
  assert.throws(() => g2.act({ type: "skill" }), /不會乖乖投降/);
});

test("狙擊手【一擊必殺】必中、傷害 ×2；被動狙擊命中 +15%", () => {
  const { g, p } = setup("sniper");
  inv.add(p.inventory, "sniper_rifle", 1); p.loaded.sniper_rifle = 5;
  const t = npc(g, "thug");
  g.act({ type: "skill" });
  g.rng.random = () => 0.999; // 平常一定打不中
  g.act({ type: "attack", target: t.id });
  assert.ok(g.log.some((l) => /一擊必殺】命中/.test(l.text)));
  assert.equal(p.oneShot, false);
});

test("醫生被動：醫療用品效果 +50%（急救包 40 → 60）", () => {
  const { g, p } = setup("doctor");
  p.hp = 10;
  inv.add(p.inventory, "first_aid", 1);
  const heal = globalThis.FH_DATA.items.find((i) => i.id === "first_aid").effects.heal;
  g.act({ type: "use", item_id: "first_aid" });
  assert.equal(p.hp, Math.min(100, 10 + Math.round(heal * 1.5)));
});

test("工程師【改裝】：載具移動 +1 格、加滿油；不用撬棍就能開金庫，其他人要撬棍", () => {
  const { g, p } = setup("engineer");
  const v = g.spawnVehicle("motorcycle", p.x, p.y, 0.2);
  const before = g.vehicleSteps(p, v);
  g.act({ type: "skill" });
  assert.equal(g.vehicleSteps(p, v), before + 1);
  assert.equal(v.fuel, globalThis.FH_DATA.vehicles.vehicles.motorcycle.fuel_max);
  const bank = setup("engineer", "中央銀行");
  bank.g.act({ type: "search" });
  const other = setup("scavenger", "中央銀行");
  assert.throws(() => other.g.act({ type: "search" }), /撬棍/);
  inv.add(other.p.inventory, "crowbar", 1);
  other.g.act({ type: "search" });
});

test("大型紙箱：躲 2 回合很難被發現，用掉就沒了", () => {
  const { g, p } = setup("scavenger");
  inv.add(p.inventory, "cardboard_box", 1);
  g.act({ type: "use", item_id: "cardboard_box" });
  assert.equal(inv.count(p.inventory, "cardboard_box"), 0);
  g.rng.random = () => 0.5;
  assert.equal(g.detects({ isPlayer: false }, p), false);
  assert.throws(() => { const { g: g2, p: p2 } = setup("scavenger"); inv.add(p2.inventory, "cardboard_box", 1); p2.combat = "x"; g2.useItem(p2, "cardboard_box"); }, /太遲/);
});

test("煙霧彈：戰鬥中保證逃跑成功、不掉東西；不在戰鬥中不能丟", () => {
  const { g, p } = setup("scavenger");
  inv.add(p.inventory, "smoke_grenade", 1); inv.add(p.inventory, "watch", 1);
  assert.throws(() => g.act({ type: "use", item_id: "smoke_grenade" }), /戰鬥中/);
  const t = npc(g, "thug");
  g.rng.random = () => 0.99;
  g.startCombat(t, p, false);
  const [x, y] = [p.x, p.y];
  g.act({ type: "use", item_id: "smoke_grenade" });
  assert.notDeepEqual([p.x, p.y], [x, y]);
  assert.equal(p.combat, null);
  assert.equal(inv.count(p.inventory, "watch"), 1);
});

test("閃光彈：對手這回合動不了", () => {
  const { g, p } = setup("scavenger");
  inv.add(p.inventory, "flashbang", 1);
  const t = npc(g, "thug");
  g.rng.random = () => 0.5;
  g.startCombat(p, t, false);
  const hp = p.hp;
  g.act({ type: "use", item_id: "flashbang" });
  assert.equal(p.hp, hp); // 對方被閃到，沒打你
  assert.ok(g.log.some((l) => /睜不開眼/.test(l.text)));
});

test("嗎啡：3 回合內傷害 −30%、流血不扣血", () => {
  const { g, p } = setup("scavenger");
  inv.add(p.inventory, "morphine", 1);
  p.hp = 50; p.bleeding = true;
  g.act({ type: "use", item_id: "morphine" });
  const hp = p.hp;
  g.act({ type: "rest" });
  assert.equal(p.hp, hp);
  const r = g.applyHit({ isPlayer: false }, p, 100, { bleed: false });
  assert.ok(r.dmg <= 70 * 1.0 + 0.5 || /爆頭/.test(r.text));
});

test("試玩修正：背叛者在翻臉前看起來是「熱情的倖存者」、搜刮訊息的子彈用匣數、金庫上鎖會顯示在畫面上", () => {
  const { g, p } = setup("police");
  const t = g.newActor("botT", "阿芳", p.x, p.y, { kind: "survivor", personality: "traitor", leaveTurn: 99 });
  assert.equal(g.label(t), "熱情的倖存者");
  assert.equal(g.fmt([{ item_id: "ammo_9mm", qty: 30 }]), "9mm 彈匣 2 匣");
  const bank = setup("police", "中央銀行");
  assert.equal(bank.g.view().location.locked, true);
  assert.ok(globalThis.FH_DATA.shop.some((s) => s.id === "crowbar"));
});
