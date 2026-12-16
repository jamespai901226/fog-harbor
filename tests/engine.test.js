// 執行：node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
require("../js/data.js");
require("../js/engine.js");
require("../js/safehouse.js");

const { Game, ActionError, RNG, inv, zone, generateSquares, contains, safehouse: SH } = globalThis.FH;
const D = globalThis.FH_DATA;

// 測試用：不放 NPC、AI 倖存者與路邊載具，結果才固定
const QUIET = { npcs: false, survivors: 0, worldVehicles: false };
function newGame(profession = "police", seed = 42) {
  const g = Game.create({ profession, seed, ...QUIET });
  g.player.x = 2; g.player.y = 2;
  g.player.inventory = [];
  return g;
}
function place(g, name) {
  const c = Object.values(g.cells).find((c) => c.name === name);
  g.player.x = c.x; g.player.y = c.y;
  return c;
}
const actor = (...stacks) => {
  const a = { inventory: [], profession: null };
  for (const [id, q] of stacks) inv.add(a.inventory, id, q);
  return a;
};

// ---------------------------------------------------------------- 背包
test("金幣 100 枚一格", () => {
  const a = actor(["gold", 250]);
  assert.equal(inv.slotsUsed(a.inventory), 3);
  assert.equal(inv.weight(a.inventory), 2.5);
});

test("背包決定容量，本身不佔格；拾荒者 +4 格", () => {
  const a = actor(["laptop", 1]);
  a.backpack = "small_backpack";
  assert.equal(inv.capacity(a), 16);
  assert.equal(inv.slotsUsed(a.inventory), 2);
  assert.equal(inv.capacity({ inventory: [], profession: "scavenger" }), 14);
});

test("maxFit 依格數計算；remove 數量不足不改動", () => {
  assert.equal(inv.maxFit(actor(), "laptop", 8), 5); // 基本 10 格，筆電一台 2 格
  const s = [{ item_id: "bandage", qty: 2 }];
  assert.equal(inv.remove(s, "bandage", 3), false);
  assert.equal(s[0].qty, 2);
});

// ---------------------------------------------------------------- 縮圈
test("每一圈都在上一圈裡面並包含最終撤離點", () => {
  for (let seed = 0; seed < 300; seed++) {
    const rng = new RNG(seed), final = [rng.int(0, 6), rng.int(0, 6)];
    const sq = generateSquares(rng, 7, [5, 3, 1], final);
    for (let i = 1; i < sq.length; i++) {
      const o = sq[i - 1], n = sq[i];
      assert.ok(o.x0 <= n.x0 && n.x0 + n.size <= o.x0 + o.size && o.y0 <= n.y0 && n.y0 + n.size <= o.y0 + o.size);
    }
    assert.ok(sq.every((s) => contains(s, ...final)));
  }
});

test("縮圈時程與傷害", () => {
  const sq = generateSquares(new RNG(1), 7, [5, 3, 1], [3, 3]);
  assert.deepEqual([1, 12, 13, 20, 21, 26, 29, 33].map((t) => zone.damage(t)), [0, 0, 3, 3, 6, 12, 25, 25]);
  assert.equal(zone.current(sq, 9).size, 7);
  assert.equal(zone.current(sq, 13).size, 5);
  assert.equal(zone.current(sq, 29).size, 1);
  assert.equal(zone.announcedNext(sq, 10).size, 5);
  assert.equal(zone.announcedNext(sq, 9), null);
  assert.equal(zone.current(sq, 34), null);
});

// ---------------------------------------------------------------- 移動
test("步行 1 格扣 5 體力；跑步 2 格；太重不能跑", () => {
  const g = newGame();
  g.act({ type: "move", direction: "S" });
  assert.deepEqual([g.player.x, g.player.y, g.player.stamina, g.turn], [2, 3, 95, 2]);
  g.act({ type: "move", direction: "E", mode: "run" });
  assert.deepEqual([g.player.x, g.player.y], [4, 3]);
  inv.add(g.player.inventory, "wood_board", 5);
  assert.throws(() => g.act({ type: "move", direction: "E", mode: "run" }), ActionError);
});

test("超重不能移動，也不會浪費回合；地圖邊緣不能走", () => {
  const g = newGame();
  inv.add(g.player.inventory, "wood_board", 7);
  assert.throws(() => g.act({ type: "move", direction: "S" }), ActionError);
  assert.equal(g.turn, 1);
  g.player.inventory = [];
  place(g, "舊港碼頭");
  assert.throws(() => g.act({ type: "move", direction: "N" }), ActionError);
});

// ---------------------------------------------------------------- 搜刮與物品
test("每格搜 3 次、廢墟 1 次", () => {
  const g = newGame();
  const c = place(g, "中央車站");
  for (let i = 0; i < 3; i++) g.act({ type: "search" });
  assert.equal(c.searched, 3);
  assert.ok(c.ground.length > 0);
  assert.throws(() => g.act({ type: "search" }), ActionError);
  const ruin = place(g, "廢墟A");
  g.act({ type: "search" });
  assert.equal(ruin.searched, 1);
  assert.throws(() => g.act({ type: "search" }), ActionError);
});

test("拾取與丟棄不佔回合，放不下的留在地上", () => {
  const g = newGame();
  const c = place(g, "中央車站");
  c.ground = [{ item_id: "laptop", qty: 6 }];
  g.pickup("laptop");
  assert.equal(inv.count(g.player.inventory, "laptop"), 5);
  assert.equal(inv.count(c.ground, "laptop"), 1);
  g.drop("laptop", 1);
  assert.equal(inv.count(c.ground, "laptop"), 2);
  assert.equal(g.turn, 1);
});

test("罐頭不佔回合，繃帶佔 1 回合", () => {
  const g = newGame();
  g.player.stamina = 50; g.player.hp = 50;
  inv.add(g.player.inventory, "canned_food", 1);
  inv.add(g.player.inventory, "bandage", 1);
  g.act({ type: "use", item_id: "canned_food" });
  assert.deepEqual([g.player.stamina, g.player.hp, g.turn], [75, 60, 1]); // 罐頭也補 10 血
  g.act({ type: "use", item_id: "bandage" });
  assert.deepEqual([g.player.hp, g.turn], [70, 2]);
});

// ---------------------------------------------------------------- 撤離
test("舊港碼頭撤離，只帶走財物", () => {
  const g = newGame();
  place(g, "舊港碼頭");
  inv.add(g.player.inventory, "laptop", 1);
  inv.add(g.player.inventory, "pistol", 1);
  g.act({ type: "extract" });
  assert.equal(g.result.outcome, "extracted");
  assert.deepEqual(g.result.valuables.map((v) => v.item_id), ["laptop"]);
});

test("南岸渡口要連續等 2 回合，中斷重算", () => {
  const g = newGame();
  place(g, "南岸渡口");
  g.act({ type: "extract" });
  assert.equal(g.player.extractProgress, 1);
  g.act({ type: "rest" });
  g.act({ type: "extract" });
  assert.equal(g.over, false);
  g.act({ type: "extract" });
  assert.equal(g.over, true);
});

test("北郊機場付 300 金幣", () => {
  const g = newGame();
  place(g, "北郊機場");
  assert.throws(() => g.act({ type: "extract" }), ActionError);
  inv.add(g.player.inventory, "gold", 350);
  g.act({ type: "extract" });
  assert.equal(inv.count(g.player.inventory, "gold"), 50);
  assert.equal(g.over, true);
});

test("直升機第 20 回合後、要信號彈", () => {
  const g = newGame();
  place(g, "雲頂大樓");
  inv.add(g.player.inventory, "flare", 1);
  assert.throws(() => g.act({ type: "extract" }), ActionError);
  g.turn = 20;
  g.squares = g.squares.map(() => g.squares[0]); // 不讓縮圈蓋到雲頂大樓
  g.act({ type: "extract" });
  assert.equal(g.over, true);
});

// ---------------------------------------------------------------- 火山灰與死亡
test("圈外扣血，面具減傷", () => {
  const g = newGame();
  g.turn = 21;
  const sq = zone.current(g.squares, 21);
  const out = Object.values(g.cells).find((c) => !contains(sq, c.x, c.y));
  g.player.x = out.x; g.player.y = out.y;
  g.act({ type: "wait" });
  assert.equal(g.player.hp, 94);
  inv.add(g.player.inventory, "gas_mask", 1);
  g.act({ type: "wait" });
  assert.equal(g.player.hp, 94 - Math.round(6 * 0.4));
});

test("第 34 回合沒撤離就死亡", () => {
  const g = newGame();
  const last = g.squares[3];
  g.player.x = last.x0; g.player.y = last.y0; g.player.hp = 1e5;
  g.turn = 33;
  g.act({ type: "rest" });
  assert.equal(g.result.outcome, "dead");
});

test("死亡時保險理賠", () => {
  const g = Game.create({ profession: "police", gold: 1000, insurance: "basic", seed: 1, ...QUIET });
  g.abandon();
  assert.equal(g.result.insurancePayout, 300);
});

// ---------------------------------------------------------------- 載具與職業
function courierAt(x, y) {
  const g = Game.create({ profession: "courier", seed: 3, ...QUIET });
  g.player.x = x; g.player.y = y; g.player.inventory = [];
  for (const v of Object.values(g.vehicles)) { v.x = x; v.y = y; }
  g.act({ type: "enter_vehicle" });
  return g;
}

test("外送員騎機車 3+1 格，油耗減半", () => {
  const g = courierAt(0, 3);
  g.act({ type: "move", direction: "E", mode: "vehicle" });
  assert.deepEqual([g.player.x, g.player.y], [4, 3]);
  assert.equal(g.vehicles[g.player.vehicleId].fuel, 13.5);
});

test("車子進不了公園；下車時超重的東西留在地上", () => {
  const g = courierAt(2, 4); // 中央銀行，東邊是紀念公園
  assert.throws(() => g.act({ type: "move", direction: "E", mode: "vehicle" }), ActionError);
  inv.add(g.player.inventory, "wood_board", 8);
  g.act({ type: "exit_vehicle" });
  assert.ok(inv.weight(g.player.inventory) <= 30);
});

test("拾荒者直覺：看相鄰 8 格，不佔回合，只能用一次", () => {
  const g = Game.create({ profession: "scavenger", seed: 5, ...QUIET });
  g.player.x = 3; g.player.y = 3;
  g.act({ type: "skill" });
  assert.equal(Object.keys(g.intuition).length, 8);
  assert.equal(g.turn, 1);
  assert.throws(() => g.act({ type: "skill" }), ActionError);
});

test("完整一場（含 NPC、戰鬥、載具）跑完不出錯，倖存者之間會有人死亡", () => {
  let deaths = 0;
  for (let seed = 0; seed < 40; seed++) {
    const g = Game.create({ profession: "scavenger", seed });
    const last = g.squares[3];
    g.player.x = last.x0; g.player.y = last.y0; g.player.hp = 1e6;
    let guard = 0;
    while (!g.over && guard++ < 300) {
      try { g.act({ type: g.player.combat ? "attack" : "rest" }); }
      catch (e) { if (!(e instanceof ActionError)) throw e; g.act({ type: "wait" }); }
    }
    assert.ok(g.over);
    const c = g.view().counts;
    assert.equal(c.alive + c.extracted + c.dead, 8); // 只算玩家＋7 名倖存者，不含 NPC
    deaths += Object.values(g.actors).filter((a) => a.kind === "survivor" && a.status === "dead").length;
  }
  assert.ok(deaths / 40 >= 1.5, `平均每場死亡太少：${deaths / 40}`);
});

test("存檔後讀回可以接著玩，亂數也接得上", () => {
  const a = Game.create({ profession: "scavenger", seed: 9 });
  for (let i = 0; i < 5; i++) { try { a.act({ type: a.player.combat ? "attack" : "rest" }); } catch { /* 戰鬥中 */ } }
  a.act({ type: "search" });
  const b = Game.load(JSON.parse(JSON.stringify(a)));
  const next = { type: a.player.combat ? "attack" : "rest" };
  a.act(next); b.act(next);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
});

// ---------------------------------------------------------------- 安全屋
test("買裝備、出發扣錢、撤離存金庫", () => {
  const p = SH.defaultProfile();
  SH.buy(p, "bandage", 2);
  assert.equal(p.gold, 460);
  assert.throws(() => SH.buy(p, "rifle"), ActionError); // 需要商店 Lv2
  const g = SH.startRaid(p, { profession: "police", gold: 200, insurance: "basic" });
  assert.equal(p.gold, 160);
  assert.deepEqual(p.stash, []);
  assert.equal(inv.count(g.player.inventory, "bandage"), 2);
  assert.throws(() => SH.startRaid(SH.defaultProfile(), { profession: "sniper" }), ActionError);
  SH.applyResult(p, { outcome: "extracted", turn: 14, totalValue: 1600,
    valuables: [{ item_id: "laptop", qty: 2 }, { item_id: "gold", qty: 200 }] });
  assert.equal(p.gold, 360);
  assert.deepEqual(p.vault, [{ item_id: "laptop", qty: 2 }]);
});

test("金庫超過 20kg 的財物以 70% 變賣", () => {
  const p = SH.defaultProfile();
  SH.applyResult(p, { outcome: "extracted", turn: 14, valuables: [{ item_id: "jade", qty: 8 }] });
  assert.deepEqual(p.vault, [{ item_id: "jade", qty: 6 }]);
  assert.equal(p.gold, 500 + Math.floor(1200 * 2 * 0.7));
});

test("存檔寫入與讀取", () => {
  const p = SH.defaultProfile();
  p.gold = 1234;
  SH.save(p);
  assert.equal(SH.load().gold, 1234);
  const g = Game.create({ profession: "police", seed: 2, ...QUIET });
  SH.saveRaid(g);
  assert.equal(SH.loadRaid().turn, 1);
  SH.saveRaid(null);
  assert.equal(SH.loadRaid(), null);
});
