// 岩漿轟炸區、熔岩格、空投
const test = require("node:test");
const assert = require("node:assert/strict");
require("../js/config.js");
require("../js/data.js");
require("../js/engine.js");
const { Game, ActionError, inv, item, contains } = globalThis.FH;
const QUIET = { npcs: false, survivors: 0, worldVehicles: false };

function setup() {
  const g = Game.create({ profession: "police", seed: 5, ...QUIET });
  g.player.inventory = [];
  g.squares = g.squares.map(() => ({ x0: 0, y0: 0, size: 7 })); // 不讓火山灰干擾
  return { g, p: g.player };
}
const place = (g, name) => { const c = Object.values(g.cells).find((x) => x.name === name); g.player.x = c.x; g.player.y = c.y; return c; };
const restUntil = (g, t) => { while (g.turn < t && !g.over) g.act({ type: "rest" }); };

test("第 7 回合公告紅區，第 8 回合落下；之後每 5 回合一次", () => {
  const { g } = setup();
  place(g, "中央車站"); // 室內，不會受傷
  restUntil(g, 7);
  assert.equal(g.bomb.turn, 8);
  assert.ok(g.log.some((l) => /岩漿彈.*下一回合/.test(l.text)));
  restUntil(g, 8);
  assert.ok(g.log.some((l) => /【岩漿彈】/.test(l.text)));
  assert.equal(g.bomb, null);
  restUntil(g, 12);
  assert.equal(g.bomb.turn, 13);
});

test("紅區內：室外 60% 被打中 −40；室內免疫；車內、防火毯各減半", () => {
  const hit = (where, opts = {}) => {
    const { g, p } = setup();
    const c = place(g, where);
    if (opts.blanket) inv.add(p.inventory, "fire_blanket", 1);
    if (opts.car) { const v = g.spawnVehicle("car", c.x, c.y, 0.5); v.driverId = p.id; p.vehicleId = v.id; }
    g.bomb = { x0: c.x, y0: c.y, size: 1, turn: g.turn };
    g.rng.random = () => 0.1; // 必中、也會變熔岩
    g.resolveBomb();
    return { hp: p.hp, blanket: inv.count(p.inventory, "fire_blanket") };
  };
  assert.equal(hit("市民大道").hp, 60);              // 街區（室外）
  assert.equal(hit("中央車站").hp, 100);             // 車站（室內）
  assert.equal(hit("市民大道", { car: true }).hp, 80);
  const b = hit("市民大道", { blanket: true });
  assert.equal(b.hp, 80); assert.equal(b.blanket, 0); // 防火毯用掉
});

test("熔岩格：過不去、地上的東西燒光、停著的車報廢，2 回合後恢復", () => {
  const { g, p } = setup();
  const c = place(g, "市民大道");
  const target = g.cell(c.x, c.y - 1); // 北邊
  target.ground = [{ item_id: "laptop", qty: 1 }];
  const v = g.spawnVehicle("car", target.x, target.y, 0.5);
  g.bomb = { x0: target.x, y0: target.y, size: 1, turn: g.turn };
  g.rng.random = () => 0.1;
  g.resolveBomb();
  assert.ok(g.isLava(target.x, target.y));
  assert.deepEqual(target.ground, []);
  assert.equal(g.vehicles[v.id], undefined);
  delete g.rng.random;
  assert.throws(() => g.act({ type: "move", direction: "N" }), /熔岩/);
  g.act({ type: "rest" }); g.act({ type: "rest" });
  assert.equal(g.isLava(target.x, target.y), false);
  g.act({ type: "move", direction: "N" });
  assert.deepEqual([p.x, p.y], [target.x, target.y]);
});

test("玩家被岩漿彈打死會結束遊戲", () => {
  const { g, p } = setup();
  const c = place(g, "市民大道");
  p.hp = 30;
  g.bomb = { x0: c.x, y0: c.y, size: 1, turn: g.turn + 1 };
  g.rng.random = () => 0.1;
  g.act({ type: "rest" });
  assert.equal(g.result.outcome, "dead");
  assert.match(g.result.cause, /岩漿彈/);
});

test("空投：第 12 回合投放，紫色框包含空投點，靠近才看得到確切位置", () => {
  const { g, p } = setup();
  place(g, "舊港碼頭");
  restUntil(g, 12);
  assert.equal(g.airdrops.length, 1);
  const d = g.airdrops[0];
  assert.ok(contains(d.area, d.x, d.y));
  assert.equal(d.area.size, 3);
  // 物品必定是史詩以上（彈匣是附贈的）
  for (const s of d.items) {
    const it = item(s.item_id);
    assert.ok(["epic", "legendary"].includes(it.rarity) || it.category === "ammo", it.id);
  }
  const far = Math.max(Math.abs(d.x - p.x), Math.abs(d.y - p.y)) > 1;
  if (far) assert.equal(g.view().airdrops[0].x, undefined);
  p.x = d.x; p.y = d.y;
  g.act({ type: "rest" });
  assert.equal(g.view().airdrops[0].x, d.x);
  assert.equal(g.view().airdropHere, true);
});

test("撬開空投（或在那格搜刮）會把東西放在地上，花 1 回合", () => {
  for (const type of ["open_airdrop", "search"]) {
    const { g, p } = setup();
    const c = place(g, "市民大道");
    g.airdrops.push({ x: c.x, y: c.y, area: { x0: 0, y0: 0, size: 3 }, items: [{ item_id: "rifle", qty: 1 }, { item_id: "ammo_556", qty: 30 }], opened: false, known: true, turn: 1 });
    const t = g.turn;
    g.act({ type });
    assert.equal(g.turn, t + 1);
    assert.equal(inv.count(c.ground, "rifle"), 1);
    assert.equal(c.draws.length, 3); // 搜刮次數沒被用掉
    assert.throws(() => g.act({ type: "open_airdrop" }), ActionError);
  }
});

test("AI 倖存者會去搶空投，也會避開紅區", () => {
  let grabbed = 0, fled = 0;
  for (let seed = 0; seed < 30; seed++) {
    const g = Game.create({ profession: "police", seed, npcs: false, worldVehicles: false });
    g.player.hp = 1e6; g.playerEncounter = () => {};
    g.squares = g.squares.map(() => ({ x0: 0, y0: 0, size: 7 }));
    restUntil(g, 12);
    const d = g.airdrops[0];
    for (let i = 0; i < 8 && !d.opened; i++) { try { g.act({ type: "rest" }); } catch { g.act({ type: "wait" }); } }
    if (d.opened) grabbed++;
    // 紅區：站在室外紅區的 AI 下一回合會離開
    const bot = Object.values(g.actors).find((a) => a.kind === "survivor" && a.status === "alive" && !a.combat);
    if (!bot) continue;
    const street = Object.values(g.cells).find((c) => c.name === "市民大道");
    bot.x = street.x; bot.y = street.y; bot.leaveTurn = 99; bot.wantsDrop = null;
    g.bomb = { x0: street.x, y0: street.y, size: 1, turn: g.turn + 5 };
    g.botTurn(bot);
    if (!g.inBomb(bot.x, bot.y)) fled++;
  }
  assert.ok(grabbed >= 10, `搶到空投的場數：${grabbed}`);
  assert.ok(fled >= 25, `離開紅區的次數：${fled}`);
});
