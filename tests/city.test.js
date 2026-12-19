// 廢墟躲藏、骨折、販賣機、黑市
const test = require("node:test");
const assert = require("node:assert/strict");
require("../js/config.js");
require("../js/data.js");
require("../js/engine.js");
const { Game, ActionError, inv } = globalThis.FH;
const QUIET = { npcs: false, survivors: 0, worldVehicles: false };

function setup(where) {
  const g = Game.create({ profession: "police", seed: 9, ...QUIET });
  g.squares = g.squares.map(() => ({ x0: 0, y0: 0, size: 7 }));
  const c = Object.values(g.cells).find((x) => x.name === where);
  g.player.x = c.x; g.player.y = c.y; g.player.inventory = [];
  return { g, p: g.player, c };
}
const npc = (g, type, x, y) => {
  const def = globalThis.FH_DATA.npcs.find((n) => n.id === type);
  const a = g.newActor(`t${Object.keys(g.actors).length}`, def.name, x, y, { kind: "npc", npcType: type, maxHp: def.hp });
  for (const [id, q] of def.items) inv.add(a.inventory, id, q);
  return a;
};

// ---------------------------------------------------------------- 廢墟
test("躲進廢墟：只待 1 回合，下回合自動出來，同一個廢墟隔 3 回合才能再躲", () => {
  const { g, p } = setup("廢墟A");
  g.rng.random = () => 0.99; // 不會餘震
  g.act({ type: "hide_ruin" });
  assert.ok(p.inRuin);
  g.act({ type: "rest" });
  assert.equal(p.inRuin, false);
  assert.throws(() => g.act({ type: "hide_ruin" }), /還要等/);
  g.act({ type: "rest" }); g.act({ type: "rest" });
  g.act({ type: "hide_ruin" });
  assert.ok(p.inRuin);
});

test("不是廢墟不能躲；在車上要先下車", () => {
  const { g } = setup("中央車站");
  assert.throws(() => g.act({ type: "hide_ruin" }), /不是廢墟/);
  const { g: g2, p, c } = setup("廢墟A");
  const v = g2.spawnVehicle("car", c.x, c.y, 0.5); v.driverId = p.id; p.vehicleId = v.id;
  assert.throws(() => g2.act({ type: "hide_ruin" }), /下車/);
});

test("躲在廢墟裡：不會被發現、免疫岩漿彈與火山灰", () => {
  const { g, p, c } = setup("廢墟A");
  npc(g, "dogs", c.x, c.y); // 野狗一定會攻擊看到的人
  g.squares = g.squares.map(() => ({ x0: 6, y0: 6, size: 1 })); // 整片都是火山灰
  g.turn = 21;
  g.bomb = { x0: c.x, y0: c.y, size: 1, turn: 22 };
  g.rng.random = () => 0.5; // 不餘震；岩漿彈會打中沒躲的人
  g.act({ type: "hide_ruin" });
  assert.equal(p.combat, null);
  assert.equal(p.hp, 100); // 沒被火山灰、岩漿彈打到
  assert.ok(g.log.some((l) => /瓦礫堆裡，岩漿彈/.test(l.text)));
});

test("餘震崩塌：−15 HP，可能骨折；骨折不能跑，軍用醫療箱治好", () => {
  const { g, p } = setup("廢墟A");
  g.rng.random = () => 0.05; // 必定餘震、必定骨折
  g.act({ type: "hide_ruin" });
  assert.equal(p.hp, 85);
  assert.ok(p.fractured);
  delete g.rng.random;
  g.act({ type: "rest" });
  assert.throws(() => g.act({ type: "move", direction: "N", mode: "run" }), /骨折/);
  assert.equal(g.view().player.canRun, false);
  inv.add(p.inventory, "med_kit", 1);
  g.act({ type: "use", item_id: "med_kit" });
  assert.equal(p.fractured, false);
});

test("兩人同時躲進同一個廢墟：直接近距離遭遇，近戰與霰彈槍命中 +20%", () => {
  const { g, p, c } = setup("廢墟A");
  const w = npc(g, "wanderer", c.x, c.y);
  w.inRuin = `${c.x},${c.y}`;
  g.fireChance = () => 0;
  g.rng.random = () => 0.99;
  g.act({ type: "hide_ruin" });
  assert.ok(g.seen[w.id]);
  assert.equal(p.closeTurn, 1);
  assert.ok(g.log.some((l) => /同一個廢墟/.test(l.text)));
});

test("AI 在廢墟格遇到岩漿彈會躲進去", () => {
  const { g, c } = setup("中央車站");
  const ruin = Object.values(g.cells).find((x) => x.name === "廢墟A");
  const b = g.newActor("botX", "小雨", ruin.x, ruin.y, { kind: "survivor", personality: "rat", leaveTurn: 99 });
  g.bomb = { x0: ruin.x, y0: ruin.y, size: 1, turn: g.turn + 1 };
  g.rng.random = () => 0.99;
  g.botTurn(b);
  assert.ok(b.inRuin);
});

// ---------------------------------------------------------------- 販賣機
test("飲料販賣機（車站）10 金幣，醫療販賣機（醫院）50 金幣，只收金幣", () => {
  const { g, p, c } = setup("中央車站");
  assert.throws(() => g.act({ type: "vend" }), /金幣不夠/);
  inv.add(p.inventory, "gold", 10);
  g.rng.weighted = () => "normal";
  g.act({ type: "vend" });
  assert.equal(inv.count(p.inventory, "gold"), 0);
  assert.ok(["water", "energy_drink", "canned_food"].includes(c.ground[0].item_id));
  const h = setup("中央醫院");
  inv.add(h.p.inventory, "gold", 50);
  h.g.rng.weighted = () => "normal";
  h.g.act({ type: "vend" });
  assert.ok(["bandage", "first_aid"].includes(h.c.ground[0].item_id));
  assert.throws(() => setup("市民大道").g.act({ type: "vend" }), /沒有販賣機/);
});

test("投幣結果：卡住、吃錢沒東西；故障掉兩個；機率 80/10/5/5", () => {
  for (const [roll, n] of [["stuck", 0], ["eat", 0], ["double", 2]]) {
    const { g, p, c } = setup("中央車站");
    inv.add(p.inventory, "gold", 10);
    g.rng.weighted = () => roll;
    g.act({ type: "vend" });
    assert.equal(c.ground.reduce((s, x) => s + x.qty, 0), n, roll);
  }
  assert.deepEqual(globalThis.FH_DATA.settings.vending.outcomes, { normal: 80, stuck: 10, double: 5, eat: 5 });
});

test("敲爛販賣機：要近戰武器，噪音 3，掉 2～4 樣，之後不能用", () => {
  const { g, p, c } = setup("中央車站");
  assert.throws(() => g.act({ type: "smash_vending" }), /近戰武器/);
  inv.add(p.inventory, "pistol", 1); // 槍不算近戰武器
  assert.throws(() => g.act({ type: "smash_vending" }), /近戰武器/);
  inv.add(p.inventory, "iron_pipe", 1);
  g.act({ type: "smash_vending" });
  const n = c.ground.reduce((s, x) => s + x.qty, 0);
  assert.ok(n >= 2 && n <= 4);
  assert.ok(c.vending.broken);
  assert.throws(() => g.act({ type: "vend" }), /敲爛/);
});

// ---------------------------------------------------------------- 黑市
test("黑市只在中央車站、西町商圈、師範夜市", () => {
  const g = Game.create({ profession: "police", seed: 1, ...QUIET });
  assert.deepEqual(Object.values(g.cells).filter((c) => c.market).map((c) => c.name).sort(), ["中央車站", "師範夜市", "西町商圈"].sort());
  const { g: g2 } = setup("市民大道");
  assert.throws(() => g2.marketBuy("bandage"), /沒有黑市/);
});

test("黑市買東西：原價 150%，不佔回合；金幣不夠會用財物付、找零", () => {
  const { g, p } = setup("中央車站");
  inv.add(p.inventory, "gold", 30);
  g.marketBuy("bandage"); // 20 × 1.5 = 30
  assert.equal(inv.count(p.inventory, "bandage"), 1);
  assert.equal(inv.count(p.inventory, "gold"), 0);
  assert.equal(g.turn, 1);
  // 手槍 300 × 1.5 = 450：用名錶（600）付，找回 150
  inv.add(p.inventory, "watch", 1);
  g.marketBuy("pistol");
  assert.equal(inv.count(p.inventory, "pistol"), 1);
  assert.equal(inv.count(p.inventory, "watch"), 0);
  assert.equal(inv.count(p.inventory, "gold"), 150);
  // 子彈一次買一匣
  inv.add(p.inventory, "gold", 100);
  g.marketBuy("ammo_9mm");
  assert.equal(inv.count(p.inventory, "ammo_9mm"), 15);
  assert.throws(() => g.marketBuy("diamond"), /沒有賣/);
});

test("錢和財物都不夠就買不了；鑽石不能拿來付", () => {
  const { g, p } = setup("中央車站");
  inv.add(p.inventory, "diamond", 1);
  assert.throws(() => g.marketBuy("bandage"), /不夠/);
});

test("賣給黑市：裝備 40% 換金幣（彈匣裡的子彈先退出），財物不收", () => {
  const { g, p } = setup("中央車站");
  inv.add(p.inventory, "rifle", 1); p.loaded.rifle = 12;
  g.marketSell("rifle");
  assert.equal(inv.count(p.inventory, "gold"), 400); // 1000 × 0.4
  assert.equal(inv.count(p.inventory, "ammo_556"), 12);
  inv.add(p.inventory, "laptop", 1);
  assert.throws(() => g.marketSell("laptop"), /財物/);
  assert.equal(g.turn, 1);
});
