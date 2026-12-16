// 安全屋設施升級、職業解鎖、鑽石
const test = require("node:test");
const assert = require("node:assert/strict");
require("../js/config.js");
require("../js/data.js");
require("../js/engine.js");
require("../js/safehouse.js");
const { Game, ActionError, inv, contains, safehouse: SH } = globalThis.FH;
const QUIET = { npcs: false, survivors: 0, worldVehicles: false };

const rich = () => Object.assign(SH.defaultProfile(), { gold: 20000, diamonds: 5 });

test("商店升到 Lv2：扣 3000 金幣＋1 鑽石，之後可以買軍規裝備；不能再升", () => {
  const p = rich();
  assert.throws(() => SH.buy(p, "rifle"), ActionError);
  SH.upgrade(p, "shop");
  assert.deepEqual([p.gold, p.diamonds, p.levels.shop], [17000, 4, 2]);
  SH.buy(p, "rifle");
  SH.buy(p, "ammo_556");
  assert.throws(() => SH.upgrade(p, "shop"), /最高等級/);
});

test("錢或鑽石不夠就不能升級，也不會被扣錢", () => {
  const p = Object.assign(SH.defaultProfile(), { gold: 5000, diamonds: 0 });
  assert.throws(() => SH.upgrade(p, "shop"), /鑽石不夠/);
  assert.equal(p.gold, 5000);
  const q = Object.assign(SH.defaultProfile(), { gold: 100, diamonds: 3 });
  assert.throws(() => SH.upgrade(q, "insurance"), /金幣不夠/);
  assert.equal(q.diamonds, 3);
});

test("保險櫃台 Lv2 解鎖高額險", () => {
  const p = rich();
  assert.throws(() => SH.startRaid(p, { profession: "police", insurance: "premium" }), ActionError);
  SH.upgrade(p, "insurance");
  const g = SH.startRaid(p, { profession: "police", insurance: "premium" });
  assert.equal(g.insurance, "premium");
});

test("金庫升級後容量 40kg（金庫升級不用鑽石）", () => {
  const p = Object.assign(SH.defaultProfile(), { gold: 2000, diamonds: 0 });
  assert.equal(SH.vaultCap(p), 20);
  SH.upgrade(p, "vault");
  assert.equal(SH.vaultCap(p), 40);
  SH.applyResult(p, { outcome: "extracted", turn: 20, valuables: [{ item_id: "jade", qty: 13 }] }); // 39kg
  assert.deepEqual(p.vault, [{ item_id: "jade", qty: 13 }]);
});

test("情報室：開局就標出包含最終撤離點的 3×3 區域", () => {
  const p = rich();
  SH.upgrade(p, "intel");
  const g = SH.startRaid(p, { profession: "police" });
  const a = g.view().intelArea;
  assert.equal(a.size, 3);
  assert.ok(contains(a, ...g.final));
  assert.ok(g.log.some((l) => /情報室/.test(l.text)));
  const plain = SH.startRaid(SH.defaultProfile(), { profession: "police" });
  assert.equal(plain.view().intelArea, null);
});

test("用鑽石解鎖職業，解鎖後可以出發", () => {
  const p = rich();
  assert.throws(() => SH.startRaid(p, { profession: "sniper" }), ActionError);
  SH.unlockProfession(p, "sniper");
  assert.equal(p.diamonds, 4);
  const g = SH.startRaid(p, { profession: "sniper" });
  assert.equal(inv.count(g.player.inventory, "sniper_rifle"), 1);
  assert.throws(() => SH.unlockProfession(p, "sniper"), /已經解鎖/);
  assert.throws(() => SH.unlockProfession(Object.assign(SH.defaultProfile(), { diamonds: 0 }), "doctor"), /鑽石不夠/);
});

test("鑽石：帶出來存成 💎，不算財物價值、不吃難度加成、不能賣", () => {
  const g = Game.create({ profession: "police", seed: 3, difficulty: "hard", ...QUIET });
  const dock = Object.values(g.cells).find((c) => c.name === "舊港碼頭");
  g.player.x = dock.x; g.player.y = dock.y;
  inv.add(g.player.inventory, "diamond", 2);
  inv.add(g.player.inventory, "laptop", 1);
  g.act({ type: "extract" });
  assert.equal(g.result.diamonds, 2);
  assert.equal(g.result.totalValue, 700);
  assert.equal(g.result.bonusGold, 350);
  const p = SH.defaultProfile();
  SH.applyResult(p, g.result);
  assert.equal(p.diamonds, 2);
  assert.ok(!p.vault.some((e) => e.item_id === "diamond"));
  assert.throws(() => SH.sell(p, "diamond"), ActionError);
});

test("舊存檔：金庫裡的鑽石搬到 💎，缺的欄位補上", () => {
  const old = { gold: 900, vault: [{ item_id: "diamond", qty: 3 }, { item_id: "watch", qty: 1 }], stash: [], stashVehicles: [],
    levels: { shop: 1, insurance: 1, vault: 1 }, unlocked: ["scavenger", "courier", "police"], history: [] };
  const p = SH.migrate(old);
  assert.equal(p.diamonds, 3);
  assert.deepEqual(p.vault, [{ item_id: "watch", qty: 1 }]);
  assert.equal(p.levels.intel, 0);
});
