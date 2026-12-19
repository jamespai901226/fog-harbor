// 遭遇、戰鬥、裝填、觀察、聲音、難度、載具刷新
const test = require("node:test");
const assert = require("node:assert/strict");
require("../js/config.js");
require("../js/data.js");
require("../js/engine.js");
require("../js/safehouse.js");
require("../js/llm.js");

const { Game, ActionError, inv, item, safehouse: SH, llm } = globalThis.FH;
const QUIET = { npcs: false, survivors: 0, worldVehicles: false };

function setup(profession = "police", opts = {}) {
  const g = Game.create({ profession, seed: 11, ...QUIET, ...opts });
  const p = g.player;
  p.x = 3; p.y = 3; p.inventory = []; p.loaded = {};
  return { g, p };
}
// 放一個 NPC 到指定位置
function npc(g, type, x, y) {
  const def = globalThis.FH_DATA.npcs.find((n) => n.id === type);
  const a = g.newActor(`t_${type}_${Object.keys(g.actors).length}`, def.name, x, y, { kind: "npc", npcType: type, maxHp: def.hp });
  for (const [id, q] of def.items) inv.add(a.inventory, id, q);
  Object.assign(a.loaded, def.loaded || {});
  return a;
}
const always = (g) => { g.detects = () => true; };
const never = (g) => { g.detects = () => false; };

// ---------------------------------------------------------------- 裝填（問題 #3）
test("裝填以彈匣為單位：一鍵裝滿，彈匣從背包扣掉（重量變輕），不打仗時不佔回合", () => {
  const { g, p } = setup();
  inv.add(p.inventory, "pistol", 1);
  inv.add(p.inventory, "ammo_9mm", 35); // 2 匣 + 5 發
  const before = g.weightOf(p);
  g.act({ type: "load", item_id: "pistol" });
  assert.equal(p.loaded.pistol, 15);
  assert.equal(inv.count(p.inventory, "ammo_9mm"), 20);
  assert.ok(Math.abs(before - g.weightOf(p) - 15 * item("ammo_9mm").weight) < 1e-9);
  assert.equal(g.turn, 1);
  assert.throws(() => g.act({ type: "load", item_id: "pistol" }), ActionError); // 已經滿了
  // 打掉 12 發後換彈匣：剩下的 3 發退回，再裝滿
  p.loaded.pistol = 3;
  g.act({ type: "load", item_id: "pistol" });
  assert.equal(p.loaded.pistol, 15);
  assert.equal(inv.count(p.inventory, "ammo_9mm"), 8);
  g.act({ type: "unload", item_id: "pistol" });
  assert.equal(inv.count(p.inventory, "ammo_9mm"), 23);
  assert.equal(p.loaded.pistol, undefined);
  // 畫面顯示：1 匣 + 8 發，槍標註 9mm
  const v = g.view().player.inventory;
  const ammo = v.find((x) => x.id === "ammo_9mm"), gun = v.find((x) => x.id === "pistol");
  assert.deepEqual([ammo.mags, ammo.loose, ammo.caliber], [1, 8, "9mm"]);
  assert.equal(gun.caliber, "9mm");
});

test("每把槍都對應一種彈匣；搜到的子彈都是整匣", () => {
  for (const [gun, cal] of [["pistol", "9mm"], ["shotgun", "12 號霰彈"], ["rifle", "5.56"], ["sniper_rifle", "7.62"]]) {
    const w = item(gun).effects.weapon;
    assert.equal(item(w.ammo).effects.caliber, cal);
    assert.equal(item(w.ammo).effects.rounds, w.mag, `${gun} 的彈匣容量要等於一匣`);
  }
  const rng = new globalThis.FH.RNG(1);
  for (let i = 0; i < 500; i++) {
    const c = globalThis.FH.drawCard(rng, "military");
    if (item(c.item_id).category === "ammo") assert.equal(c.qty % item(c.item_id).effects.rounds, 0);
  }
});

test("沒子彈的槍只能當鈍器（自動選擇會改用拳頭）；裝了子彈就用槍", () => {
  const { g, p } = setup();
  inv.add(p.inventory, "pistol", 1);
  assert.equal(g.weaponFor(p).name, "拳頭"); // 空槍敲人比拳頭還弱
  g.equip(p, "pistol");
  assert.equal(g.weaponFor(p).bash, true);
  inv.add(p.inventory, "ammo_9mm", 3);
  g.load(p, "pistol");
  assert.equal(g.weaponFor(p).gun, true);
});

test("丟掉槍時，彈匣裡的子彈一起留在地上", () => {
  const { g, p } = setup();
  inv.add(p.inventory, "pistol", 1); p.loaded.pistol = 7;
  g.drop("pistol");
  assert.equal(inv.count(g.cell(3, 3).ground, "ammo_9mm"), 7);
});

// ---------------------------------------------------------------- 戰鬥（問題 #5）
test("開槍會消耗彈匣，打倒 NPC 後東西掉在地上", () => {
  const { g, p } = setup();
  inv.add(p.inventory, "rifle", 1); p.loaded.rifle = 30;
  const thug = npc(g, "thug", 3, 3);
  thug.hp = 1;
  g.seen[thug.id] = true;
  g.rng.random = () => 0.01; // 必中
  g.act({ type: "attack", target: thug.id });
  assert.equal(thug.status, "dead");
  assert.ok(p.loaded.rifle < 30);
  const ground = g.cell(3, 3).ground.map((s) => s.item_id);
  assert.ok(ground.includes("pistol") && ground.includes("ammo_9mm"));
  assert.equal(p.combat, null);
});

test("傷害先被盾牌吸收，再由防彈背心減傷", () => {
  const { g, p } = setup();
  inv.add(p.inventory, "wood_board", 1);
  inv.add(p.inventory, "police_vest", 1);
  const enemy = npc(g, "thug", 3, 3);
  g.rng.random = () => 0.99; // 不爆頭、不流血
  const r = g.applyHit(enemy, p, 30, { bleed: true });
  // 木板吸 20，剩 10 × 0.7 = 7（發想文件的範例）
  assert.equal(r.dmg, 7);
  assert.equal(inv.count(p.inventory, "wood_board"), 0); // 木板碎了
  assert.equal(p.hp, 93);
});

test("看不到對方就不能攻擊；只有你發現對方時可以偷襲", () => {
  const { g, p } = setup();
  const w = npc(g, "wanderer", 3, 3);
  assert.throws(() => g.act({ type: "attack", target: w.id }), ActionError);
  // 你發現他、他沒發現你
  g.detects = (a, b) => a.isPlayer;
  g.act({ type: "rest" });
  const person = g.view().people.find((o) => o.id === w.id);
  assert.ok(person && person.ambushable);
});

test("被敵人先發現可能被偷襲，進入戰鬥", () => {
  const { g, p } = setup();
  npc(g, "dogs", 3, 3); // 野狗攻擊性 100%
  g.detects = (a) => !a.isPlayer;
  g.act({ type: "rest" });
  assert.ok(p.combat);
  assert.ok(g.log.some((l) => /偷襲你/.test(l.text)));
  assert.throws(() => g.act({ type: "search" }), ActionError); // 戰鬥中不能搜刮
});

test("逃跑成功會換一格並結束戰鬥；戰鬥中按方向鍵 = 逃跑", () => {
  const { g, p } = setup();
  const d = npc(g, "wanderer", 3, 3);
  g.startCombat = g.startCombat.bind(g);
  p.combat = d.id; d.combat = p.id;
  g.rng.random = () => 0.01;
  g.act({ type: "move", direction: "N" });
  assert.equal(p.combat, null);
  assert.notDeepEqual([p.x, p.y], [3, 3]);
});

test("流血每回合扣血，用繃帶止血", () => {
  const { g, p } = setup();
  p.bleeding = true;
  inv.add(p.inventory, "bandage", 1);
  g.act({ type: "rest" });
  assert.equal(p.hp, 96);
  g.act({ type: "use", item_id: "bandage" });
  assert.equal(p.bleeding, false);
});

test("AI 倖存者之間會開打，也會有人死", () => {
  let fights = 0;
  for (let seed = 0; seed < 20; seed++) {
    const g = Game.create({ profession: "police", seed, npcs: false, worldVehicles: false });
    g.player.hp = 1e6;
    g.playerEncounter = () => {}; // 玩家不參與
    while (!g.over) { try { g.act({ type: g.player.combat ? "flee" : "rest" }); } catch { g.act({ type: "wait" }); } }
    fights += Object.values(g.actors).filter((a) => a.kind === "survivor" && /殺死/.test(a.deathCause || "")).length;
  }
  assert.ok(fights > 0);
});

// ---------------------------------------------------------------- 觀察與聲音（問題 #2）
test("觀察：躲起來，並看到相鄰格的人影", () => {
  const { g, p } = setup();
  npc(g, "dogs", 4, 3);
  g.rng.random = () => 0.01;
  never(g);
  g.act({ type: "wait" });
  assert.ok(g.log.some((l) => /東邊的.*野狗群/.test(l.text)));
});

test("同一格被發現的人會列在「這裡的人」", () => {
  const { g } = setup();
  const w = npc(g, "wanderer", 3, 3);
  w.npcType = "wanderer";
  g.fireChance = () => 0;
  always(g);
  g.act({ type: "rest" });
  assert.deepEqual(g.view().people.map((o) => o.id), [w.id]);
});

test("聽得到附近的槍聲與方向", () => {
  const { g } = setup();
  const a = npc(g, "soldier", 5, 1), b = npc(g, "wanderer", 5, 1); // 東北方 2 格
  a.combat = b.id; b.combat = a.id;
  g.act({ type: "rest" });
  assert.ok(g.log.some((l) => l.kind === "sound" && /東北方傳來.*槍聲/.test(l.text)));
});

// ---------------------------------------------------------------- 難度（問題 #4）
test("難度：撤離財物加成 1.0／1.2／1.5", () => {
  for (const [diff, mult] of [["easy", 1.0], ["normal", 1.2], ["hard", 1.5]]) {
    const { g, p } = setup("police", { difficulty: diff });
    const c = Object.values(g.cells).find((x) => x.name === "舊港碼頭");
    p.x = c.x; p.y = c.y;
    inv.add(p.inventory, "laptop", 1); // 700
    g.act({ type: "extract" });
    assert.equal(g.result.bonusGold, Math.floor(700 * (mult - 1)));
    const prof = SH.defaultProfile();
    SH.applyResult(prof, g.result);
    assert.equal(prof.gold, 500 + Math.floor(700 * (mult - 1)));
  }
});

test("難度：困難的敵人傷害較高、NPC 較多", () => {
  const easy = Game.create({ profession: "police", seed: 3, difficulty: "easy", survivors: 0, worldVehicles: false });
  const hard = Game.create({ profession: "police", seed: 3, difficulty: "hard", survivors: 0, worldVehicles: false });
  const count = (g) => Object.values(g.actors).filter((a) => a.kind === "npc").length;
  assert.ok(count(hard) > count(easy));
  const hit = (diff) => {
    const { g, p } = setup("police", { difficulty: diff });
    g.rng.random = () => 0.99;
    return g.applyHit(npc(g, "thug", 3, 3), p, 20, {}).dmg;
  };
  assert.ok(hit("hard") > hit("easy"));
});

test("安全屋出發時帶入難度", () => {
  const prof = SH.defaultProfile();
  const g = SH.startRaid(prof, { profession: "police", difficulty: "hard" });
  assert.equal(g.difficulty, "hard");
  assert.throws(() => SH.startRaid(SH.defaultProfile(), { profession: "police", difficulty: "nightmare" }), ActionError);
});

// ---------------------------------------------------------------- 載具（問題 #6）與背包（問題 #7）
test("地圖上會刷出載具，悍馬只在軍事區", () => {
  const g = Game.create({ profession: "police", seed: 8 });
  const vs = Object.values(g.vehicles);
  assert.ok(vs.length >= 10);
  for (const v of vs.filter((x) => x.type === "humvee")) assert.equal(g.cell(v.x, v.y).type, "military");
});

test("背包容量：基本 10 格，小／中／大 16／24／32", () => {
  const cap = (bp) => inv.capacity({ inventory: [], backpack: bp, profession: null });
  assert.deepEqual([cap(null), cap("small_backpack"), cap("tactical_backpack"), cap("hiking_backpack")], [10, 16, 24, 32]);
});

// ---------------------------------------------------------------- LLM 解析的新動作
test("LLM 動作檢查：攻擊、逃跑、裝填", () => {
  const { g, p } = setup();
  inv.add(p.inventory, "pistol", 1);
  const w = npc(g, "wanderer", 3, 3);
  g.seen[w.id] = true;
  assert.deepEqual(llm.validate(g, { type: "attack" }).action, { type: "attack", target: w.id });
  assert.equal(llm.validate(g, { type: "attack", target: "bot_fake" }).action.target, w.id); // 只有一人時自動指定
  assert.equal(llm.validate(g, { type: "flee" }).ok, false); // 沒在戰鬥
  assert.deepEqual(llm.validate(g, { type: "load", item_id: "pistol", qty: "8" }).action, { type: "load", item_id: "pistol", qty: 8 });
  assert.equal(llm.validate(g, { type: "load", item_id: "rifle" }).ok, false);
});

test("舊版本的進行中存檔會被丟掉，不會讓遊戲壞掉", () => {
  const g = Game.create({ profession: "police", seed: 1, ...QUIET });
  const old = JSON.parse(JSON.stringify(g));
  delete old.version;
  for (const a of Object.values(old.actors)) { delete a.loaded; delete a.wear; }
  SH.useStorage({ m: new Map(), getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }, setItem(k, v) { this.m.set(k, v); }, removeItem(k) { this.m.delete(k); } });
  SH.saveRaid(old);
  assert.equal(SH.loadRaid(), null);
  SH.saveRaid(g);
  assert.equal(SH.loadRaid().turn, 1);
});

// ---------------------------------------------------------------- 第二輪回饋：載具、背包、槍
test("出生點旁邊保證有一台腳踏車或機車，並且標在地圖上", () => {
  for (let seed = 0; seed < 30; seed++) {
    const g = Game.create({ profession: "police", seed });
    const p = g.player;
    const near = g.view().knownVehicles.filter((v) => Math.abs(v.x - p.x) + Math.abs(v.y - p.y) <= 1);
    assert.ok(near.some((v) => ["bicycle", "motorcycle"].includes(v.type)), `seed ${seed}`);
  }
});

test("觀察會看到相鄰格的載具", () => {
  const { g, p } = setup();
  g.spawnVehicle("car", 4, 3, 0.5);
  g.rng.random = () => 0.99; // 不看到人，只看載具
  g.act({ type: "wait" });
  assert.ok(g.view().knownVehicles.some((v) => v.type === "car" && v.x === 4));
  assert.ok(g.log.some((l) => /東邊.*汽車/.test(l.text)));
});

test("換大背包：東西直接繼承，舊背包留在地上", () => {
  assert.deepEqual(["small_backpack", "tactical_backpack", "hiking_backpack"].map((id) => item(id).name), ["小背包", "中背包", "大背包"]);
  const { g, p } = setup();
  p.backpack = "small_backpack";
  inv.add(p.inventory, "laptop", 7); // 14 格
  g.cell(3, 3).ground = [{ item_id: "hiking_backpack", qty: 1 }];
  g.pickup("hiking_backpack");
  assert.equal(p.backpack, "hiking_backpack");
  assert.equal(inv.capacity(p), 32);
  assert.equal(inv.count(p.inventory, "laptop"), 7); // 東西還在
  assert.equal(inv.count(g.cell(3, 3).ground, "small_backpack"), 1);
  assert.equal(g.turn, 1); // 換背包不佔回合
});

test("換小背包：裝不下要先丟東西", () => {
  const { g, p } = setup();
  p.backpack = "hiking_backpack";
  inv.add(p.inventory, "laptop", 10); // 20 格
  g.cell(3, 3).ground = [{ item_id: "small_backpack", qty: 1 }];
  assert.throws(() => g.pickup("small_backpack"), /先丟掉 4 格/);
  g.drop("laptop", 2); // 剩 16 格
  g.pickup("small_backpack");
  assert.equal(p.backpack, "small_backpack");
});

test("卸下背包要先放得進 10 格；背包本身算重量；死亡時背包也掉", () => {
  const { g, p } = setup();
  p.backpack = "hiking_backpack";
  assert.equal(g.weightOf(p), item("hiking_backpack").weight);
  inv.add(p.inventory, "laptop", 6); // 12 格
  assert.throws(() => g.drop("hiking_backpack"), ActionError);
  g.drop("laptop", 1);
  g.drop("hiking_backpack");
  assert.equal(p.backpack, null);
  p.backpack = "small_backpack";
  g.abandon();
  assert.equal(inv.count(g.cell(3, 3).ground, "small_backpack"), 1);
});

test("開局：職業或商店給的背包直接穿上，多的放在腳邊", () => {
  const g = Game.create({ profession: "scavenger", seed: 2, ...QUIET, stashItems: [["tactical_backpack", 1]] });
  assert.equal(g.player.backpack, "tactical_backpack");
  assert.equal(inv.count(g.player.inventory, "small_backpack"), 0);
  assert.equal(inv.count(g.cell(g.player.x, g.player.y).ground, "small_backpack"), 1);
});

test("吃東西會補一點血（能量飲料最多），而且不佔回合", () => {
  const { g, p } = setup();
  p.hp = 50;
  for (const id of ["energy_drink", "canned_food", "water"]) inv.add(p.inventory, id, 1);
  g.act({ type: "use", item_id: "energy_drink" });
  assert.equal(p.hp, 65);
  g.act({ type: "use", item_id: "canned_food" });
  g.act({ type: "use", item_id: "water" });
  assert.equal(p.hp, 80);
  assert.equal(g.turn, 1);
});

test("上車後只能用載具移動，下車後恢復步行", () => {
  const { g, p } = setup();
  const v = g.spawnVehicle("car", 3, 3, 0.5);
  g.act({ type: "enter_vehicle", vehicle_id: v.id });
  g.act({ type: "move", direction: "W", mode: "run" }); // 選單送了 run 也會用車
  assert.equal(g.vehicles[v.id].x, p.x);
  assert.ok(p.x <= 2);
  g.act({ type: "exit_vehicle" });
  assert.equal(p.vehicleId, null);
});

test("槍和子彈的掉落率：搜 10 次，多數情況能拿到一把槍", () => {
  let got = 0;
  for (let seed = 0; seed < 300; seed++) {
    const g = Game.create({ profession: "police", seed, ...QUIET });
    const cells = Object.values(g.cells).sort(() => g.rng.random() - 0.5).slice(0, 4);
    const draws = cells.flatMap((c) => c.draws).slice(0, 10).flat();
    if (draws.some((s) => ["pistol", "shotgun", "rifle"].includes(s.item_id))) got++;
  }
  assert.ok(got / 300 > 0.6, `${got / 300}`);
});

test("每一個出生點都能開局，附近都有一台車（含被山包圍的角落）", () => {
  for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
    const g = Game.create({ profession: "police", seed: 1 });
    // 重跑一次出生點附近的車，模擬從 (x, y) 出生
    const before = Object.keys(g.vehicles).length;
    g.spawnNearbyVehicle(x, y);
    const v = Object.values(g.vehicles)[before];
    assert.ok(Math.abs(v.x - x) + Math.abs(v.y - y) <= 2, `(${x},${y})`);
    assert.ok(globalThis.FH_DATA.map.types[g.cell(v.x, v.y).type].vehicle);
  }
});

// ---------------------------------------------------------------- v0.6：徹底搜刮、座標、載具步數
test("徹底搜刮：2 回合翻完 3 次份，比快速搜刮省 1 回合", () => {
  const { g, p } = setup();
  p.x = 4; // 新生站（E4）：一般地點可以搜 3 次（D4 是廢墟，只能搜 1 次）
  const c = g.cell(4, 3);
  assert.equal(c.draws.length, 3);
  g.act({ type: "search_all" });
  assert.equal(g.turn, 3);
  assert.equal(c.draws.length, 0);
  assert.equal(c.searched, 3);
  assert.equal(p.stamina, 100 - 15);
  assert.ok(g.log.some((l) => /徹底搜刮.*（2\/2）/.test(l.text)));
  assert.throws(() => g.act({ type: "search_all" }), ActionError);
});

test("徹底搜刮：只剩 1 次份時就是一般搜刮（1 回合）", () => {
  const { g, p } = setup();
  p.x = 4;
  g.act({ type: "search" }); g.act({ type: "search" });
  const t = g.turn;
  g.act({ type: "search_all" });
  assert.equal(g.turn, t + 1);
});

test("徹底搜刮：第一回合被打就中斷，剩下的留在原地；翻找時比較容易被發現", () => {
  const { g, p } = setup();
  p.x = 4;
  npc(g, "dogs", 4, 3);
  g.detects = (a) => !a.isPlayer; // 狗發現你、你沒發現狗 → 偷襲
  g.act({ type: "search_all" });
  assert.ok(p.combat);
  assert.equal(g.cell(4, 3).draws.length, 1);
  assert.ok(g.log.some((l) => /被打斷/.test(l.text)));
  // 隱匿懲罰
  const { g: g2, p: p2 } = setup();
  const dog = npc(g2, "wanderer", 3, 3);
  g2.rng.random = () => 0.65; // 發現機率：平常 60%（看不到）、翻找中 75%（看得到）
  p2.busy = true; assert.equal(g2.detects(dog, p2), true);
  p2.busy = false; assert.equal(g2.detects(dog, p2), false);
});

test("地圖座標：欄 A～G、列 1～7", () => {
  assert.equal(Game.coord(0, 0), "A1");
  assert.equal(Game.coord(2, 2), "C3"); // 中央車站
  assert.equal(Game.coord(6, 6), "G7");
  const { g } = setup();
  assert.equal(g.view().location.coord, "D4");
  g.act({ type: "move", direction: "N" });
  assert.ok(g.log.some((l) => /（D3）/.test(l.text)));
});

test("騎車可以選走幾格；畫面告訴你一回合最多幾格", () => {
  const { g, p } = setup("courier");
  for (const v of Object.values(g.vehicles)) { v.x = 0; v.y = 3; }
  p.x = 0; p.y = 3;
  g.act({ type: "enter_vehicle" });
  assert.equal(g.view().player.vehicleSteps, 4); // 機車 3 + 外送員 1
  g.act({ type: "move", direction: "E", mode: "vehicle", steps: 1 });
  assert.deepEqual([p.x, p.y], [1, 3]);
  g.act({ type: "move", direction: "E", mode: "vehicle", steps: 2 });
  assert.deepEqual([p.x, p.y], [3, 3]);
});
