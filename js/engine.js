// 霧港撤離：規則引擎（第一階段）。
// 所有數值判定都在這裡；第二階段的 LLM 只負責理解玩家輸入與敘事，不能改數值。
// 一場遊戲的狀態全是純資料，可以直接 JSON 存進 localStorage，重新整理也能接著玩。
(function (root) {
  "use strict";
  const D = () => root.FH_DATA;

  // ---------------------------------------------------------------- 亂數（可設種子，方便測試與重播）
  class RNG {
    constructor(seed) {
      this.state = seed == null ? Math.floor(Math.random() * 2 ** 32) >>> 0 : seed >>> 0;
    }
    random() { // mulberry32
      this.state = (this.state + 0x6d2b79f5) >>> 0;
      let t = this.state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    int(a, b) { return a + Math.floor(this.random() * (b - a + 1)); }
    choice(arr) { return arr[Math.floor(this.random() * arr.length)]; }
    weighted(weights) {
      const keys = Object.keys(weights).filter((k) => weights[k] > 0);
      let r = this.random() * keys.reduce((s, k) => s + weights[k], 0);
      for (const k of keys) { r -= weights[k]; if (r < 0) return k; }
      return keys[keys.length - 1];
    }
  }

  class ActionError extends Error {}

  // ---------------------------------------------------------------- 物品與背包
  function item(id) {
    const it = D().items.find((i) => i.id === id);
    if (!it) throw new Error(`未知物品：${id}`);
    return it;
  }
  const effects = (id) => item(id).effects || {};
  const round2 = (n) => Math.round(n * 1000) / 1000;

  const inv = {
    add(stacks, id, qty) {
      if (qty <= 0) return;
      const s = stacks.find((x) => x.item_id === id);
      if (s) s.qty += qty; else stacks.push({ item_id: id, qty });
    },
    remove(stacks, id, qty) {
      const i = stacks.findIndex((x) => x.item_id === id);
      if (i < 0 || stacks[i].qty < qty) return false;
      stacks[i].qty -= qty;
      if (stacks[i].qty === 0) stacks.splice(i, 1);
      return true;
    },
    count: (stacks, id) => stacks.filter((s) => s.item_id === id).reduce((n, s) => n + s.qty, 0),
    weight: (stacks) => round2(stacks.reduce((w, s) => w + item(s.item_id).weight * s.qty, 0)),
    bestBackpack(stacks) {
      let best = null, cap = -1;
      for (const s of stacks) {
        const it = item(s.item_id);
        if (it.category === "backpack" && it.effects.capacity > cap) { best = s.item_id; cap = it.effects.capacity; }
      }
      return best;
    },
    // 背包裡的東西佔幾格（穿著的背包放在 actor.backpack，不在這裡面）
    slotsUsed(stacks) {
      return stacks.reduce((used, s) => {
        const it = item(s.item_id);
        return used + Math.ceil(s.qty / it.stack) * it.slots;
      }, 0);
    },
    capacity(actor, backpack = actor.backpack) {
      let cap = backpack ? item(backpack).effects.capacity : D().settings.player.base_slots;
      if (actor.profession) cap += D().professions[actor.profession].passive.extra_slots || 0;
      return cap;
    },
    fits(actor, id, qty) {
      const trial = actor.inventory.map((s) => ({ ...s }));
      inv.add(trial, id, qty);
      return inv.slotsUsed(trial) <= inv.capacity(actor);
    },
    maxFit(actor, id, qty) {
      let lo = 0, hi = qty;
      while (lo < hi) {
        const mid = Math.floor((lo + hi + 1) / 2);
        if (inv.fits(actor, id, mid)) lo = mid; else hi = mid - 1;
      }
      return lo;
    },
  };

  // ---------------------------------------------------------------- 火山灰縮圈（正方形，往最終撤離點偏移）
  const contains = (sq, x, y) => !!sq && x >= sq.x0 && x < sq.x0 + sq.size && y >= sq.y0 && y < sq.y0 + sq.size;

  function generateSquares(rng, width, sizes, [fx, fy]) {
    const squares = [{ x0: 0, y0: 0, size: width }];
    for (const size of sizes) {
      const p = squares[squares.length - 1];
      const xlo = Math.max(p.x0, fx - size + 1), xhi = Math.min(p.x0 + p.size - size, fx);
      const ylo = Math.max(p.y0, fy - size + 1), yhi = Math.min(p.y0 + p.size - size, fy);
      squares.push({ x0: rng.int(xlo, xhi), y0: rng.int(ylo, yhi), size });
    }
    return squares;
  }

  const zone = {
    current(squares, turn) { // null = 全圖覆蓋
      const z = D().zone;
      if (turn >= z.end_turn) return null;
      let sq = squares[0];
      z.phases.forEach((ph, i) => { if (turn >= ph.apply) sq = squares[i + 1]; });
      return sq;
    },
    announcedNext(squares, turn) {
      const i = D().zone.phases.findIndex((ph) => ph.announce <= turn && turn < ph.apply);
      return i < 0 ? null : squares[i + 1];
    },
    nextApplyTurn(turn) {
      const ph = D().zone.phases.find((p) => turn < p.apply);
      return ph ? ph.apply : null;
    },
    damage(turn) {
      const z = D().zone;
      if (turn >= z.end_turn) return z.end_damage;
      let dmg = 0;
      for (const ph of z.phases) if (turn >= ph.apply) dmg = ph.damage;
      for (const e of z.escalations || []) if (turn >= e.from_turn) dmg = Math.max(dmg, e.damage);
      return dmg;
    },
    covered(squares, turn, x, y) { return !contains(zone.current(squares, turn), x, y); },
  };

  // ---------------------------------------------------------------- 搜刮抽卡
  const RARITY = ["common", "rare", "epic", "legendary"];

  function drawCard(rng, locType) {
    const risk = D().map.types[locType].risk;
    const rarity = rng.weighted(D().loot.rarity_weights[risk]);
    const fromHere = (r) => D().items.filter((it) => it.rarity === r && (it.sources.includes("*") || it.sources.includes(locType)));
    let pool = [];
    for (let i = RARITY.indexOf(rarity); i >= 0 && !pool.length; i--) pool = fromHere(RARITY[i]);
    if (!pool.length) pool = D().items.filter((it) => it.rarity === "common");
    const it = rng.choice(pool);
    if (it.loot_mags) return { item_id: it.id, qty: rng.int(it.loot_mags[0], it.loot_mags[1]) * it.effects.rounds }; // 整個彈匣
    const [lo, hi] = it.loot_qty || [1, 1];
    return { item_id: it.id, qty: rng.int(lo, hi) };
  }

  function drawSearch(rng, locType, extra = 0) {
    const [lo, hi] = D().loot.cards_per_search;
    const n = rng.int(lo, hi) + extra;
    return Array.from({ length: n }, () => drawCard(rng, locType));
  }

  // ---------------------------------------------------------------- 敘事（第二階段換成 LLM 敘事者）
  const LOCATION_LINES = {
    station: ["月台上的電子看板還在跳動，空氣裡有硫磺味。", "售票口的鐵捲門拉到一半，地上散著車票。"],
    market: ["攤位的帆布被灰燼壓垮，霓虹招牌一閃一閃。", "店家的玻璃門碎了一地，貨架被翻得亂七八糟。"],
    hospital: ["急診室的自動門卡在半開，走廊的燈忽明忽暗。"],
    electronics: ["一整排 3C 店的招牌熄了，櫥窗裡還擺著展示機。"],
    vault: ["銀行大廳的大理石地板蒙上一層灰，金庫門緊閉。"],
    temple: ["香爐倒在地上，屋簷的龍被火山灰染成灰白色。"],
    military: ["鐵絲網被撞開一個缺口，哨站裡沒有人。"],
    landmark: ["雲頂大樓高聳入灰霧，大廳裡有手電筒的光在晃。"],
    park: ["樹葉上積滿了灰，四周安靜得聽得到自己的呼吸。"],
    mountain: ["山路陡峭，往下看整座城市都被橘色的霧罩住。"],
    ruin: ["半倒的樓房還在掉碎石，鋼筋從牆裡戳出來。"],
    residential: ["公寓樓梯間堆著沒帶走的行李，門大多開著。"],
    street: ["街上停滿棄置的車，紅綠燈還在換燈號。"],
    riverside: ["河面漂著灰白的泡沫，堤防上沒有人影。"],
    dock: ["碼頭邊的起重機一動不動，海風吹來鹹味和硫磺味。"],
    civic: ["大廳的廣播重複播著撤離通知，聲音斷斷續續。"],
    campus: ["校園空蕩蕩的，教室窗戶上還貼著期末考的公告。"],
  };
  const SKY = [[0, "北邊的天空是暗橙色的。"], [10, "火山灰開始從北方飄落，像下著灰色的雪。"],
    [18, "能見度越來越低，遠處傳來悶雷般的爆裂聲。"], [26, "灰燼遮住了太陽，整座城市只剩下橘紅色的光。"]];

  const TemplateNarrator = {
    describeLocation(rng, name, type, turn) {
      const line = rng.choice(LOCATION_LINES[type] || ["四周一片寂靜。"]);
      const sky = SKY.filter(([t]) => turn >= t).pop()[1];
      return `【${name}】${line}${sky}`;
    },
  };

  // ---------------------------------------------------------------- 一場遊戲
  const DIRS = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
  const DIR_NAMES = { N: "北", S: "南", E: "東", W: "西" };
  const key = (x, y) => `${x},${y}`;
  /** 地圖座標：欄 A～G（由西到東）、列 1～7（由北到南），例如中央車站 = C3。 */
  const coord = (x, y) => String.fromCharCode(65 + x) + (y + 1);
  const C = () => D().settings.combat;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // 8 方位，用來描述聲音和人影從哪裡來
  function compass(dx, dy) {
    const ns = dy < 0 ? "北" : dy > 0 ? "南" : "", ew = dx > 0 ? "東" : dx < 0 ? "西" : "";
    return ew && ns ? ew + ns : ns || ew; // 東北、西南……
  }

  // 戰鬥中允許的動作（移動會被當成逃跑）
  const COMBAT_ACTIONS = ["attack", "flee", "use", "load", "unload", "equip", "wait", "talk"];
  const EV = () => D().settings.events;

  class Game {
    static create({ profession, gold = 0, insurance = "none", difficulty = "normal", stashItems = [], stashVehicles = [],
      seed = null, npcs = true, survivors = null, worldVehicles = true, intel = false }) {
      const d = D(), g = new Game();
      g.id = Math.random().toString(36).slice(2, 10);
      g.version = Game.VERSION;
      g.rng = new RNG(seed);
      g.turn = 1;
      g.endTurn = d.zone.end_turn;
      g.width = d.map.width; g.height = d.map.height;
      g.insurance = insurance;
      g.difficulty = d.settings.difficulty[difficulty] ? difficulty : "normal";
      g.over = false; g.result = null;
      g.log = []; g.intuition = {};
      g.actors = {}; g.vehicles = {}; g.cells = {};
      g.seen = {};        // 玩家目前看得到的同格人物 id
      g.ambushable = {};  // 玩家發現了、對方還沒發現玩家的人物 id → 回合
      g.met = {};         // 已經打過照面的人物（避免每回合重複對峙台詞）
      g.knownVehicles = {}; // 玩家看過的載具 id（地圖上會標出來）
      g.bomb = null;        // 已公告、下一回合要落下的岩漿彈紅區 { x0, y0, size, turn }
      g.airdrops = [];      // 空投 { x, y, area, items, opened, known, turn }

      for (let y = 0; y < g.height; y++) for (let x = 0; x < g.width; x++) {
        const name = d.map.cells[y][x], type = d.map.location_types[name];
        const draws = Array.from({ length: d.map.types[type].search_limit }, () => drawSearch(g.rng, type));
        g.cells[key(x, y)] = { x, y, name, type, draws, searched: 0, ground: [], corpses: [] };
        const vend = Object.entries(d.settings.vending).find(([, v]) => v.where && v.where.includes(type));
        if (vend) g.cells[key(x, y)].vending = { type: vend[0], broken: false };
        if (d.settings.blackmarket.locations.includes(name)) g.cells[key(x, y)].market = true;
      }
      const f = g.rng.choice(Object.values(g.cells).filter((c) => c.type !== "ruin"));
      g.final = [f.x, f.y];
      g.squares = generateSquares(g.rng, g.width, d.zone.phases.map((p) => p.size), g.final);
      g.intelArea = intel ? g.squares[2] : null; // 情報室：開局就知道最終撤離點在哪個 3×3 區域

      const [px, py] = g.randomCell();
      const p = g.newActor("player", "你", px, py, { isPlayer: true, profession, kind: "player" });
      const kit = d.professions[profession].kit;
      for (const [id, qty] of [...(kit.items || []), ...stashItems]) inv.add(p.inventory, id, qty);
      inv.add(p.inventory, "gold", gold);
      g.wearBestBackpack(p);
      // 帶進場的槍先裝好一個彈匣（有子彈才裝）
      for (const s of [...p.inventory]) {
        const w = item(s.item_id).effects?.weapon;
        if (w?.ammo && inv.count(p.inventory, w.ammo)) { try { g.load(p, s.item_id); } catch (e) { /* 沒子彈就算了 */ } }
      }
      g.log = [];
      for (const t of stashVehicles) g.spawnVehicle(t, px, py, 1);
      for (const kv of kit.vehicles || []) g.spawnVehicle(kv.type, px, py, kv.fuel_ratio ?? 1);

      const count = survivors ?? d.settings.survivor_count;
      d.settings.survivors.slice(0, count).forEach((s, i) => {
        const [bx, by] = g.randomCell();
        const b = g.newActor(`bot${i}`, s.name, bx, by, { kind: "survivor", personality: s.personality, leaveTurn: g.rng.int(14, 30) });
        inv.add(b.inventory, "gold", g.rng.int(20, 200));
        inv.add(b.inventory, "bandage", g.rng.int(0, 2));
        for (const [id, qty] of d.settings.personalities[s.personality].loadout || []) inv.add(b.inventory, id, qty);
        g.autoLoad(b);
      });
      if (npcs) g.spawnNpcs();
      if (worldVehicles) {
        g.spawnWorldVehicles();
        g.spawnNearbyVehicle(px, py);
      }
      g.noteVehicles([[px, py]]);

      g.say("火山爆發了！你在霧港市醒來，只有成功撤離，身上的財物才帶得回安全屋。", "system");
      g.say(`難度：${d.settings.difficulty[g.difficulty].name}（撤離時財物價值 ×${d.settings.difficulty[g.difficulty].payout}）。`, "system");
      if (g.intelArea) {
        const a = g.intelArea;
        g.say(`【情報室】最終撤離點在 ${coord(a.x0, a.y0)}～${coord(a.x0 + a.size - 1, a.y0 + a.size - 1)} 這一帶（地圖上的金色虛線框）。`, "zone");
      }
      g.lastPos = [px, py];
      g.refreshLocation();
      g.say(g.locationText);
      return g;
    }

    static load(obj) {
      const g = Object.assign(new Game(), obj);
      g.rng = Object.assign(new RNG(1), obj.rng);
      return g;
    }

    /** 把背包類物品從背包裡拿出來：穿上最大的，其他放在腳邊。 */
    wearBestBackpack(a) {
      const packs = a.inventory.filter((s) => item(s.item_id).category === "backpack");
      if (!packs.length) return;
      const c = this.cell(a.x, a.y);
      for (const { item_id: id, qty } of packs.map((s) => ({ ...s }))) { // 先複製：remove 會把原本那疊改成 0
        inv.remove(a.inventory, id, qty);
        for (let i = 0; i < qty; i++) {
          if (!a.backpack || item(id).effects.capacity > item(a.backpack).effects.capacity) {
            if (a.backpack) inv.add(c.ground, a.backpack, 1);
            a.backpack = id;
          } else inv.add(c.ground, id, 1);
        }
      }
    }

    /** 換背包：裡面的東西直接繼承；換小的時放不下就不能換。舊背包留在地上。 */
    swapBackpack(a, id) {
      const c = this.cell(a.x, a.y), it = item(id);
      const used = inv.slotsUsed(a.inventory), cap = inv.capacity(a, id);
      if (used > cap) {
        throw new ActionError(`換成${it.name}（${cap} 格）會裝不下：你現在用了 ${used} 格，先丟掉 ${used - cap} 格的東西再換。`);
      }
      inv.remove(c.ground, id, 1);
      const old = a.backpack;
      if (old) inv.add(c.ground, old, 1);
      a.backpack = id;
      if (a.isPlayer) this.say(`你換上了${it.name}（${cap} 格），東西都搬過去了` + (old ? `，${item(old).name}留在地上。` : "。"), "success");
    }

    spawnNpcs() {
      const d = D(), diff = d.settings.difficulty[this.difficulty];
      let n = 0;
      for (const def of d.npcs) {
        const cells = Object.values(this.cells).filter((c) =>
          def.where.includes("*") || def.where.includes(c.type) || def.where.includes(c.name));
        if (!cells.length) continue;
        const groups = def.fixed_count ? def.count : Math.max(1, Math.round(def.count * diff.npc_count));
        for (let gi = 0; gi < groups; gi++) {
          const c = this.rng.choice(cells);
          for (let k = 0; k < (def.group || 1); k++) {
            const a = this.newActor(`npc${n++}`, def.name, c.x, c.y, { kind: "npc", npcType: def.id, maxHp: def.hp });
            for (const [id, qty] of def.items) inv.add(a.inventory, id, qty);
            for (const [id, q, chance] of def.loot) {
              if (this.rng.random() < chance) inv.add(a.inventory, id, Array.isArray(q) ? this.rng.int(q[0], q[1]) : q);
            }
            Object.assign(a.loaded, def.loaded || {});
          }
        }
      }
    }

    /** 出生點附近保證停一台腳踏車或機車（最近的可停車格；山區、公園停不了車），地圖上直接看得到。 */
    spawnNearbyVehicle(px, py) {
      const road = Object.values(this.cells).filter((c) => D().map.types[c.type].vehicle);
      const dist = (c) => Math.abs(c.x - px) + Math.abs(c.y - py);
      const best = Math.min(...road.map(dist));
      const { x, y } = this.rng.choice(road.filter((c) => dist(c) === best));
      const v = this.spawnVehicle(this.rng.random() < 0.5 ? "bicycle" : "motorcycle", x, y, 0.4 + this.rng.random() * 0.4);
      this.knownVehicles[v.id] = true;
    }

    /** 記下這些格子裡的載具（玩家走到、觀察到時呼叫）。 */
    noteVehicles(cells) {
      for (const v of Object.values(this.vehicles)) {
        if (cells.some(([x, y]) => v.x === x && v.y === y)) this.knownVehicles[v.id] = true;
      }
    }

    spawnWorldVehicles() {
      const d = D(), [lo, hi] = d.vehicles.spawn_fuel || [0.3, 0.8];
      for (const sp of d.vehicles.spawns || []) {
        const cells = Object.values(this.cells).filter((c) => sp.where.includes(c.type));
        for (let i = 0; i < sp.count && cells.length; i++) {
          const c = this.rng.choice(cells);
          this.spawnVehicle(sp.type, c.x, c.y, lo + this.rng.random() * (hi - lo));
        }
      }
    }

    // ------------------------------------------------ 工具
    newActor(id, name, x, y, opt = {}) {
      const s = D().settings.player;
      const a = { id, name, x, y, hp: opt.maxHp || s.hp, maxHp: opt.maxHp || s.hp, stamina: s.stamina, inventory: [],
        isPlayer: !!opt.isPlayer, kind: opt.kind || "survivor", npcType: opt.npcType || null,
        profession: opt.profession || null, personality: opt.personality || null, status: "alive",
        vehicleId: null, extractPoint: null, extractProgress: 0, skillUsed: false, oxygenTurns: 0,
        leaveTurn: opt.leaveTurn ?? 99, deathCause: null, backpack: null,
        loaded: {}, wear: {}, weapon: null, bleeding: false, hidden: false, observing: false,
        combat: null, noise: null, heard: null };
      this.actors[id] = a;
      return a;
    }
    get player() { return this.actors.player; }
    cell(x, y) { return this.cells[key(x, y)]; }
    randomCell() { return [this.rng.int(0, this.width - 1), this.rng.int(0, this.height - 1)]; }
    inBounds(x, y) { return x >= 0 && x < this.width && y >= 0 && y < this.height; }
    say(text, kind = "info") { this.log.push({ turn: this.turn, text, kind }); }
    fmt(stacks) {
      const merged = [];
      for (const s of stacks) { const m = merged.find((x) => x.item_id === s.item_id); if (m) m.qty += s.qty; else merged.push({ ...s }); }
      return merged.map((s) => {
        const r = item(s.item_id).effects?.rounds;
        if (r) { const m = Math.floor(s.qty / r), l = s.qty % r; return item(s.item_id).name + " " + [m ? `${m} 匣` : "", l ? `${l} 發` : ""].filter(Boolean).join(" + "); }
        return item(s.item_id).name + (s.qty > 1 ? ` ×${s.qty}` : "");
      }).join("、");
    }
    nm(a) { return a.isPlayer ? "你" : a.name; }
    npcDef(a) { return a.kind === "npc" ? D().npcs.find((n) => n.id === a.npcType) : null; }
    label(a) {
      if (a.kind === "npc") return `${this.npcDef(a).grade} 級`;
      if (a.personality === "traitor" && !a.revealed) return "熱情的倖存者"; // 背叛前看不出來
      return D().settings.personalities[a.personality]?.label || "";
    }
    sameCell(a, b) { return a.x === b.x && a.y === b.y; }
    others(a) {
      return Object.values(this.actors).filter((o) => o !== a && o.status === "alive" && this.sameCell(o, a));
    }
    refreshLocation() {
      const c = this.cell(this.player.x, this.player.y);
      this.locationText = TemplateNarrator.describeLocation(this.rng, c.name, c.type, this.turn);
    }
    spawnVehicle(type, x, y, fuelRatio) {
      const cfg = D().vehicles.vehicles[type];
      const id = `v${Object.keys(this.vehicles).length}`;
      this.vehicles[id] = { id, type, x, y, durability: cfg.durability, driverId: null,
        fuel: cfg.fuel_max == null ? null : Math.round(cfg.fuel_max * fuelRatio * 10) / 10 };
      return this.vehicles[id];
    }
    vcfg(a) { return a.vehicleId ? D().vehicles.vehicles[this.vehicles[a.vehicleId].type] : null; }
    /** 身上總重：背包裡的東西 + 穿著的背包。 */
    weightOf(a) { return Math.round((inv.weight(a.inventory) + (a.backpack ? item(a.backpack).weight : 0)) * 1000) / 1000; }
    weightLimit(a) { return a.vehicleId ? this.vcfg(a).weight_limit : D().vehicles.on_foot.weight_limit; }
    /** 載具一回合能走幾格：車種 + 外送員被動 + 工程師改裝。 */
    vehicleSteps(a, v) {
      const passive = a.profession ? D().professions[a.profession].passive : {};
      return D().vehicles.vehicles[v.type].steps + (passive.vehicle_steps_bonus || 0) + (v.modified ? 1 : 0);
    }
    moveSteps(a) {
      if (a.vehicleId) return this.vcfg(a).steps;
      return this.weightOf(a) <= D().vehicles.on_foot.run.max_weight && a.stamina > 0 && !a.fractured ? 2 : 1;
    }
    covered(x, y) { return zone.covered(this.squares, this.turn, x, y); }
    isLava(x, y) { const c = this.cell(x, y); return !!c && (c.lavaUntil || 0) > this.turn; }
    inBomb(x, y) { return !!this.bomb && contains(this.bomb, x, y); }
    airdropAt(x, y) { return (this.airdrops || []).find((d) => !d.opened && d.x === x && d.y === y) || null; }
    extractionAt(x, y) {
      if (x === this.final[0] && y === this.final[1] && this.turn >= D().zone.final_reveal_turn) {
        return { id: "final", name: `最終撤離點（${this.cell(x, y).name}）`, location: this.final, requirement: { type: "none" } };
      }
      return D().extractions.find((p) => p.location[0] === x && p.location[1] === y) || null;
    }
    requirementText(req) {
      switch (req.type) {
        case "none": return "無條件";
        case "pay_gold": return `付 ${req.amount} 金幣`;
        case "wait": return `原地等 ${req.turns} 回合`;
        case "item": {
          const t = `需要${item(req.item).name}`;
          return req.min_turn ? `第 ${req.min_turn} 回合後開放，${t}` : t;
        }
        default: return req.type;
      }
    }

    // ------------------------------------------------ 武器與防具
    /** 這個角色能用的攻擊方式（拳頭、天生武器、近戰、上膛的槍、沒子彈當鈍器的槍）。 */
    weaponOptions(a) {
      const opts = [{ id: null, ...C().fist, shots: 1 }];
      const def = this.npcDef(a);
      if (def && def.natural) opts.push({ id: null, natural: true, shots: 1, ...def.natural });
      for (const s of a.inventory) {
        const it = item(s.item_id), w = it.effects && it.effects.weapon;
        if (!w) continue;
        if (w.ammo) {
          const loaded = a.loaded[s.item_id] || 0;
          if (loaded > 0) opts.push({ id: s.item_id, name: it.name, gun: true, ...w, shots: w.shots || 1, loaded });
          const lo = Math.max(3, Math.round(it.weight * 2)), hi = Math.max(lo + 2, Math.round(it.weight * 3));
          opts.push({ id: s.item_id, name: `${it.name}（槍托）`, dmg: [lo, hi], hit: w.hit + C().bash_hit, shots: 1, bash: true });
        } else {
          opts.push({ id: s.item_id, name: it.name, ...w, shots: 1 });
        }
      }
      return opts;
    }
    expected(w) { return ((w.dmg[0] + w.dmg[1]) / 2) * w.hit * (w.gun ? Math.min(w.shots, w.loaded) : w.shots); }
    /** 目前持用的武器：玩家選過就用選的（沒子彈的槍改用槍托），否則自動挑最強的。 */
    weaponFor(a) {
      const opts = this.weaponOptions(a);
      if (a.weapon && inv.count(a.inventory, a.weapon)) {
        const mine = opts.filter((o) => o.id === a.weapon);
        return mine.find((o) => o.gun) || mine[0];
      }
      return opts.reduce((best, o) => (this.expected(o) > this.expected(best) ? o : best));
    }
    bestWorn(a, key) {
      let best = null;
      for (const s of a.inventory) {
        const e = item(s.item_id).effects || {};
        if (!(key in e)) continue;
        const score = key === "block" ? (a.wear[s.item_id] ?? e.block) : e[key];
        if (!best || (key === "headshot" ? score < best.score : score > best.score)) best = { id: s.item_id, score, e };
      }
      return best;
    }
    breakItem(a, id, msg) {
      inv.remove(a.inventory, id, 1);
      delete a.wear[id];
      if (a.isPlayer || this.sameCell(a, this.player)) this.say(msg, "combat");
    }

    autoLoad(a) {
      for (const s of a.inventory) {
        const w = item(s.item_id).effects?.weapon;
        if (!w || !w.ammo) continue;
        const space = w.mag - (a.loaded[s.item_id] || 0), n = Math.min(space, inv.count(a.inventory, w.ammo));
        if (n > 0) { inv.remove(a.inventory, w.ammo, n); a.loaded[s.item_id] = (a.loaded[s.item_id] || 0) + n; }
      }
    }

    // ------------------------------------------------ 對外介面
    /** 玩家送出一個行動（LLM 行動解析輸出的也是這個格式）。不合法時丟 ActionError，回合不前進。 */
    act(action) {
      if (this.over) throw new ActionError("這場遊戲已經結束了。");
      const p = this.player;
      let type = action.type;
      if (p.combat && type === "move") type = "flee";

      // 不佔回合的動作
      if (type === "use" && action.item_id && effects(action.item_id).free) return this.useItem(p, action.item_id);
      if (type === "skill") return this.useSkill(p);
      if (!p.combat && type === "enter_vehicle") return this.enterVehicle(p, action.vehicle_id); // 上下車不佔回合
      if (!p.combat && type === "exit_vehicle") return this.exitVehicle(p);
      if (type === "talk" && !p.combat) return this.talk(p, action.target, action); // 打起來以前說話不佔回合
      if (type === "equip") return this.equip(p, action.item_id);
      if (!p.combat && type === "load") return this.load(p, action.item_id, action.qty);
      if (!p.combat && type === "unload") return this.unload(p, action.item_id);

      if (p.combat && !COMBAT_ACTIONS.includes(type)) throw new ActionError("戰鬥中只能攻擊、逃跑、使用物品或裝填。");
      const handlers = {
        move: () => this.move(p, action.direction, action.mode || "walk", action.steps),
        search: () => this.search(p),
        open_airdrop: () => this.openAirdrop(p),
        hide_ruin: () => this.hideInRuin(p),
        vend: () => this.vend(p),
        smash_vending: () => this.smashVending(p),
        talk: () => this.talk(p, action.target, action),
        rest: () => this.rest(p),
        use: () => this.useItem(p, action.item_id),
        extract: () => this.extract(p),
        enter_vehicle: () => this.enterVehicle(p, action.vehicle_id),
        exit_vehicle: () => this.exitVehicle(p),
        wait: () => (p.combat ? this.say("你壓低身子，等待對方的破綻。", "combat") : this.observe(p)),
        attack: () => this.playerAttack(p, action.target),
        flee: () => this.flee(p),
        load: () => this.load(p, action.item_id, action.qty),
        unload: () => this.unload(p, action.item_id),
      };
      if (type === "search_all") return this.searchAll(p);
      if (!handlers[type]) throw new ActionError(`不認得的行動：${type}`);
      this.beginTurn(p, type);
      handlers[type](); // 驗證失敗會在改動狀態前丟出
      this.finishTurn();
    }

    beginTurn(p, type) {
      this.leaveRuin(p);
      if (type !== "extract") { p.extractPoint = null; p.extractProgress = 0; }
      for (const a of Object.values(this.actors)) a.noise = null;
      p.hidden = false; p.observing = false;
    }

    /**
     * 徹底搜刮：花 2 回合把這格剩下的全部翻出來（比一次一次搜省 1 回合）。
     * 翻找期間比較容易被發現；第一回合結束時如果被捲入戰鬥，就會被打斷，剩下的留在原地。
     */
    searchAll(p) {
      const c = this.cell(p.x, p.y), total = c.draws.length;
      if (!total) throw new ActionError(`${c.name}已經被搜刮一空了。`);
      if (total === 1) return this.act({ type: "search" });
      const first = total - 1 > 1 ? total - 1 : 1; // 3 次份：第一回合翻 2 次、第二回合翻 1 次
      this.beginTurn(p, "search_all");
      p.busy = true;
      this.search(p, first, `徹底搜刮${c.name}（1/2）`);
      this.finishTurn();
      p.busy = false;
      if (this.over || p.status !== "alive") return;
      if (p.combat) { this.say("搜到一半被打斷了！剩下的東西還留在這裡。", "danger"); return; }
      this.beginTurn(p, "search_all");
      p.busy = true;
      this.search(p, c.draws.length, `徹底搜刮${c.name}（2/2）`);
      this.finishTurn();
      p.busy = false;
    }

    pickup(id, qty = null) {
      const p = this.player, c = this.cell(p.x, p.y);
      if (p.combat) throw new ActionError("戰鬥中沒空撿東西。");
      const have = inv.count(c.ground, id);
      if (!have) throw new ActionError("地上沒有這個東西。");
      if (item(id).category === "backpack") return this.swapBackpack(p, id);
      const want = qty == null ? have : Math.min(qty, have);
      const n = inv.maxFit(p, id, want);
      if (!n) throw new ActionError("背包格數不夠了。");
      inv.remove(c.ground, id, n);
      inv.add(p.inventory, id, n);
      this.say(`撿起 ${item(id).name} ×${n}` + (n < want ? "（放不下的留在地上）" : ""), "loot");
    }

    drop(id, qty = null) {
      const p = this.player;
      if (id === p.backpack && !inv.count(p.inventory, id)) {
        const base = inv.capacity(p, null), used = inv.slotsUsed(p.inventory);
        if (used > base) throw new ActionError(`卸下背包後只剩 ${base} 格，你用了 ${used} 格，先丟掉 ${used - base} 格的東西。`);
        inv.add(this.cell(p.x, p.y).ground, id, 1);
        p.backpack = null;
        this.say(`你卸下了${item(id).name}。`);
        return;
      }
      const have = inv.count(p.inventory, id);
      if (!have) throw new ActionError("你身上沒有這個東西。");
      const n = qty == null ? have : Math.min(qty, have);
      const c = this.cell(p.x, p.y);
      inv.remove(p.inventory, id, n);
      inv.add(c.ground, id, n);
      if (!inv.count(p.inventory, id)) this.dropLoaded(p, id, c);
      this.say(`丟下 ${item(id).name} ×${n}`);
    }

    /** 槍離開背包時，彈匣裡的子彈一起掉在地上。 */
    dropLoaded(a, id, c) {
      const n = a.loaded[id];
      if (!n) return;
      inv.add(c.ground, item(id).effects.weapon.ammo, n);
      delete a.loaded[id];
      if (a.weapon === id) a.weapon = null;
    }

    abandon() { if (!this.over) this.kill(this.player, "放棄任務，被留在霧港"); }

    // ------------------------------------------------ 裝填（不在戰鬥中時不佔回合）
    gunInfo(a, id) {
      if (!id || !inv.count(a.inventory, id)) throw new ActionError("你身上沒有這把槍。");
      const w = item(id).effects?.weapon;
      if (!w || !w.ammo) throw new ActionError(`${item(id).name}不用裝子彈。`);
      return w;
    }
    /** 換彈匣：槍裡剩的子彈先退回，再裝上一個滿的彈匣（不夠滿就裝剩下的）。 */
    load(a, id) {
      const w = this.gunInfo(a, id);
      const loaded = a.loaded[id] || 0, have = inv.count(a.inventory, w.ammo);
      if (loaded >= w.mag) throw new ActionError(`${item(id).name}已經裝滿了（${loaded}/${w.mag}）。`);
      if (have + loaded <= loaded || !have) throw new ActionError(`沒有${item(w.ammo).name}（${item(id).name}要用 ${this.caliber(w.ammo)}）。`);
      inv.add(a.inventory, w.ammo, loaded); // 舊彈匣退回
      const n = Math.min(w.mag, inv.count(a.inventory, w.ammo));
      inv.remove(a.inventory, w.ammo, n);
      a.loaded[id] = n;
      if (a.isPlayer) this.say(`${item(id).name}換上新彈匣（${n}/${w.mag}）。`);
    }
    caliber(ammoId) { return item(ammoId).effects?.caliber || item(ammoId).name; }
    unload(a, id) {
      const w = this.gunInfo(a, id), n = a.loaded[id] || 0;
      if (!n) throw new ActionError(`${item(id).name}裡沒有子彈。`);
      if (!inv.fits(a, w.ammo, n)) throw new ActionError("背包格數不夠放退出來的子彈。");
      delete a.loaded[id];
      inv.add(a.inventory, w.ammo, n);
      if (a.isPlayer) this.say(`從${item(id).name}卸下彈匣（${n} 發）。`);
    }
    equip(a, id) {
      if (!id) { a.weapon = null; this.say("改成自動選擇武器。"); return; }
      if (!inv.count(a.inventory, id) || !item(id).effects?.weapon) throw new ActionError("這不是你身上的武器。");
      a.weapon = id;
      this.say(`你改拿${item(id).name}。`);
    }

    // ------------------------------------------------ 一般行動
    move(a, dir, mode, steps) {
      if (!DIRS[dir]) throw new ActionError("請選擇方向（北／南／東／西）。");
      const [dx, dy] = DIRS[dir], d = D(), foot = d.vehicles.on_foot;
      const weight = this.weightOf(a);
      const v = a.vehicleId ? this.vehicles[a.vehicleId] : null;
      let maxSteps, label, fuelCost = 0, cfg = null;
      if (v) {
        cfg = d.vehicles.vehicles[v.type];
        const passive = a.profession ? d.professions[a.profession].passive : {};
        maxSteps = this.vehicleSteps(a, v);
        if (weight > cfg.weight_limit) throw new ActionError(`太重了（${weight}kg／上限 ${cfg.weight_limit}kg），${cfg.name}載不動。`);
        fuelCost = cfg.fuel_per_turn * (passive.fuel_multiplier ?? 1);
        if (v.fuel != null && v.fuel < fuelCost) throw new ActionError(`${cfg.name}沒油了。`);
        label = cfg.name;
      } else if (mode === "run" && a.fractured) {
        throw new ActionError("你骨折了，沒辦法跑（軍用醫療箱可以治好）。");
      } else if (mode === "run") {
        if (weight > foot.run.max_weight) throw new ActionError(`負重超過 ${foot.run.max_weight}kg，跑不動。`);
        if (a.stamina <= 0) throw new ActionError("體力耗盡，沒辦法跑。");
        maxSteps = foot.run.steps; label = "跑步";
      } else {
        if (weight > foot.weight_limit) throw new ActionError(`太重了（${weight}kg／上限 ${foot.weight_limit}kg），走不動。丟掉一些東西吧。`);
        maxSteps = foot.walk.steps; label = "步行";
      }
      const n = steps == null ? maxSteps : Math.max(1, Math.min(Number(steps), maxSteps));
      let x = a.x, y = a.y, moved = 0;
      for (let i = 0; i < n; i++) {
        const nx = x + dx, ny = y + dy;
        if (!this.inBounds(nx, ny)) break;
        if (v && !d.map.types[this.cell(nx, ny).type].vehicle) break;
        if (this.isLava(nx, ny)) break;
        x = nx; y = ny; moved++;
      }
      if (!moved) {
        const fx = a.x + dx, fy = a.y + dy;
        if (this.inBounds(fx, fy) && this.isLava(fx, fy)) throw new ActionError("前面是熔岩，過不去！");
        const blocked = v && this.inBounds(fx, fy);
        throw new ActionError(blocked ? "車子進不去那裡。" : "那邊沒有路了。");
      }
      if (v) {
        if (v.fuel != null) v.fuel = Math.round((v.fuel - fuelCost) * 10) / 10;
        v.x = x; v.y = y;
        if (cfg.noise && a.sneakTurn !== this.turn) a.noise = { level: cfg.noise, label: "引擎聲" };
      } else {
        a.stamina = Math.max(0, a.stamina - foot[mode === "run" ? "run" : "walk"].stamina);
        if (mode === "run" && a.sneakTurn !== this.turn) a.noise = { level: foot.run.noise, label: "急促的腳步聲" };
      }
      a.x = x; a.y = y;
      if (a.isPlayer) this.say(`${label}往${DIR_NAMES[dir]} ${moved} 格，抵達${this.cell(x, y).name}（${coord(x, y)}）。`);
    }

    search(a, count = 1, label = null) {
      if (this.airdropAt(a.x, a.y)) return this.openAirdrop(a); // 有空投箱就先開箱
      const c = this.cell(a.x, a.y);
      if (!c.draws.length) throw new ActionError(`${c.name}已經被搜刮一空了。`);
      if (c.type === "vault" && a.isPlayer && !D().professions[a.profession]?.passive?.open_vault && !inv.count(a.inventory, D().settings.vault_lock.tool))
        throw new ActionError(`${c.name}的金庫門鎖得死死的，要有撬棍（或工程師）才打得開。`);
      const extra = a.profession ? D().professions[a.profession].passive.extra_cards || 0 : 0;
      let found = [];
      for (let i = 0; i < count && c.draws.length; i++) {
        found = found.concat(c.draws.shift());
        c.searched++;
        if (extra) found = found.concat(Array.from({ length: extra }, () => drawCard(this.rng, c.type)));
        a.stamina = Math.max(0, a.stamina - D().settings.stamina.search);
      }
      if (a.isPlayer) {
        for (const s of found) inv.add(c.ground, s.item_id, s.qty);
        this.say(`${label || `搜刮${c.name}`}（剩 ${c.draws.length} 次）：找到 ${this.fmt(found)}。`, "loot");
        delete this.intuition[key(a.x, a.y)];
      } else {
        for (const s of found) {
          if (item(s.item_id).category === "backpack") {
            inv.add(c.ground, s.item_id, s.qty);
            if (!a.backpack || item(s.item_id).effects.capacity > item(a.backpack).effects.capacity) {
              try { this.swapBackpack(a, s.item_id); } catch { /* 裝不下就算了 */ }
            }
            continue;
          }
          // AI 只撿得動的量：格數放得下、而且不超過徒步負重上限
          const room = this.weightLimit(a) - this.weightOf(a), w = item(s.item_id).weight;
          const n = Math.min(inv.maxFit(a, s.item_id, s.qty), w > 0 ? Math.max(0, Math.floor(room / w)) : s.qty);
          inv.add(a.inventory, s.item_id, n);
          inv.add(c.ground, s.item_id, s.qty - n);
        }
        this.autoLoad(a);
      }
    }

    rest(a) {
      a.stamina = Math.min(D().settings.player.stamina, a.stamina + D().settings.stamina.rest_gain);
      if (a.isPlayer) this.say(`你靠著牆喘口氣，體力恢復到 ${a.stamina}。`);
    }

    /** 觀察：這回合躲在暗處（較難被發現、較容易發現別人），並回報相鄰格的人影。 */
    observe(a) {
      a.hidden = true; a.observing = true;
      const seen = {};
      for (const o of Object.values(this.actors)) {
        if (o === a || o.status !== "alive") continue;
        const dx = o.x - a.x, dy = o.y - a.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== 1 || this.rng.random() > C().observe_reveal) continue;
        const k = key(o.x, o.y);
        (seen[k] = seen[k] || { dx, dy, names: [] }).names.push(o.kind === "npc" ? o.name : "人影");
      }
      const parts = Object.values(seen).map(({ dx, dy, names }) => {
        const counts = {};
        names.forEach((n) => (counts[n] = (counts[n] || 0) + 1));
        const what = Object.entries(counts).map(([n, k]) => (n === "人影" ? `${["", "一", "兩", "三", "四", "五", "六", "七"][k] || k + " "}個人影` : k > 1 ? `${n} ×${k}` : n)).join("、");
        return `${compass(dx, dy)}邊的${this.cell(a.x + dx, a.y + dy).name}（${coord(a.x + dx, a.y + dy)}）有${what}`;
      });
      this.say(parts.length ? `你躲在暗處觀察四周：${parts.join("；")}。` : "你躲在暗處觀察四周，沒看到任何動靜。", "sound");
      const around = Object.values(DIRS).map(([dx, dy]) => [a.x + dx, a.y + dy]).filter(([x, y]) => this.inBounds(x, y));
      const before = new Set(Object.keys(this.knownVehicles));
      this.noteVehicles(around);
      const found = Object.keys(this.knownVehicles).filter((id) => !before.has(id)).map((id) => this.vehicles[id]);
      if (found.length) {
        this.say("你看到附近停著：" + found.map((v) => `${compass(v.x - a.x, v.y - a.y)}邊${this.cell(v.x, v.y).name}（${coord(v.x, v.y)}）的${D().vehicles.vehicles[v.type].name}`).join("、") + "（已標在地圖上）。", "loot");
      }
    }

    useItem(a, id) {
      if (!id || !inv.count(a.inventory, id)) throw new ActionError("你身上沒有這個東西。");
      const it = item(id), eff = it.effects || {}, maxSt = D().settings.player.stamina;
      if ("fuel" in eff) {
        const v = this.vehicleForFuel(a);
        if (!v) throw new ActionError("附近沒有需要加油的載具。");
        const cfg = D().vehicles.vehicles[v.type];
        inv.remove(a.inventory, id, 1);
        v.fuel = Math.min(cfg.fuel_max, (v.fuel || 0) + eff.fuel);
        this.say(`替${cfg.name}加油，油量 ${v.fuel}／${cfg.fuel_max}。`);
        return;
      }
      if (eff.box || eff.smoke || eff.flash) return this.useTactical(a, id, eff);
      if (!("heal" in eff || "stamina" in eff || "oxygen_turns" in eff || eff.stop_bleed || eff.cure_fracture || eff.morphine_turns)) throw new ActionError(`${it.name}現在不能使用。`);
      const useful = ("heal" in eff && a.hp < a.maxHp) || ("stamina" in eff && a.stamina < maxSt) || (eff.stop_bleed && a.bleeding)
        || (eff.cure_fracture && a.fractured) || "oxygen_turns" in eff || eff.morphine_turns;
      if (a.isPlayer && !useful) {
        const what = ["heal" in eff ? "HP" : "", "stamina" in eff ? "體力" : ""].filter(Boolean).join("和") || "狀態";
        throw new ActionError(`你的${what}已經是滿的，現在用${it.name}只是浪費。${eff.stop_bleed ? "（你也沒有在流血）" : ""}`);
      }
      inv.remove(a.inventory, id, 1);
      const parts = [];
      const hm = (it.category === "medical" && D().professions[a.profession]?.passive?.heal_multiplier) || 1; // 醫生：治療 +50%
      if ("heal" in eff) { a.hp = Math.min(a.maxHp, a.hp + Math.round(eff.heal * hm)); parts.push(`HP ${a.hp}`); }
      if (eff.morphine_turns) { a.morphineUntil = this.turn + eff.morphine_turns; parts.push(`${eff.morphine_turns} 回合內受到的傷害 −30%、流血不扣血`); }
      if (eff.cure_fracture && a.fractured) { a.fractured = false; parts.push("骨折治好了"); }
      if (eff.stop_bleed && a.bleeding) { a.bleeding = false; parts.push("止血了"); }
      if ("stamina" in eff) { a.stamina = Math.min(maxSt, a.stamina + eff.stamina); parts.push(`體力 ${a.stamina}`); }
      if ("oxygen_turns" in eff) { a.oxygenTurns = eff.oxygen_turns; parts.push(`${eff.oxygen_turns} 回合內火山灰傷害減半`); }
      if (a.isPlayer) this.say(`使用${it.name}：${parts.join("、")}。`);
      else if (this.sameCell(a, this.player)) this.say(`${a.name}用了${it.name}。`, "combat");
    }

    useTactical(a, id, eff) {
      const it = item(id), p = this.player;
      if (eff.box) {
        if (a.combat) throw new ActionError("打起來了才躲紙箱已經太遲了。");
        inv.remove(a.inventory, id, 1);
        a.boxUntil = this.turn + 1; a.hidden = true; a.observing = false;
        return this.say("你鑽進大型紙箱裡，縮成一團一動也不動。接下來 2 回合很難被發現。（紙箱用完就爛了）", "success");
      }
      if (eff.smoke) {
        if (!a.combat) throw new ActionError("煙霧彈要在戰鬥中丟，才能掩護你逃跑。");
        const o = this.actors[a.combat];
        const options = Object.values(DIRS).map(([dx, dy]) => [a.x + dx, a.y + dy]).filter(([x, y]) =>
          this.inBounds(x, y) && !this.isLava(x, y) && (!a.vehicleId || D().map.types[this.cell(x, y).type].vehicle));
        if (!options.length) throw new ActionError("四周都沒有路可以逃。");
        inv.remove(a.inventory, id, 1);
        const safe = options.filter(([x, y]) => !this.covered(x, y) && !this.inBomb(x, y));
        const [x, y] = this.rng.choice(safe.length ? safe : options);
        this.endCombat(a);
        if (a.vehicleId) { const v = this.vehicles[a.vehicleId]; v.x = x; v.y = y; }
        a.x = x; a.y = y;
        if (a.isPlayer) this.seen = {};
        return this.say(`你丟出煙霧彈，濃煙瞬間吞沒了${o ? o.name : "四周"}，你趁機逃到了${this.cell(x, y).name}！`, "success");
      }
      if (eff.flash) {
        const targets = a.combat ? [this.actors[a.combat]] : Object.keys(this.seen).map((k) => this.actors[k]).filter((o) => o && o.status === "alive" && this.sameCell(o, a));
        if (!targets.length) throw new ActionError("眼前沒有人，丟閃光彈沒有意義。");
        inv.remove(a.inventory, id, 1);
        for (const o of targets) { o.stunnedTurn = this.turn; this.ambushable[o.id] = this.turn + 1; }
        a.noise = { level: 2, label: "爆裂聲" };
        return this.say(`你丟出閃光彈！${targets.map((o) => o.name).join("、")}被閃得睜不開眼，這回合都動不了。（下回合可以偷襲）`, "success");
      }
    }

    vehicleForFuel(a) {
      if (a.vehicleId) { const v = this.vehicles[a.vehicleId]; return v.fuel != null ? v : null; }
      return Object.values(this.vehicles).find((v) => v.x === a.x && v.y === a.y && v.fuel != null) || null;
    }

    extract(a) {
      const pt = this.extractionAt(a.x, a.y);
      if (!pt) throw new ActionError("這裡沒有撤離點。");
      if (this.covered(a.x, a.y)) throw new ActionError(`${pt.name}已經被火山灰覆蓋，關閉了。`);
      const req = pt.requirement;
      if (req.type === "pay_gold") {
        if (inv.count(a.inventory, "gold") < req.amount) throw new ActionError(`需要 ${req.amount} 金幣才能上飛機。`);
        inv.remove(a.inventory, "gold", req.amount);
      } else if (req.type === "item") {
        if (req.min_turn && this.turn < req.min_turn) throw new ActionError(`${pt.name}第 ${req.min_turn} 回合後才開放。`);
        if (!inv.count(a.inventory, req.item)) throw new ActionError(`需要${item(req.item).name}。`);
        if (req.consume) inv.remove(a.inventory, req.item, 1);
      } else if (req.type === "wait") {
        if (a.extractPoint !== pt.id) { a.extractPoint = pt.id; a.extractProgress = 0; }
        a.extractProgress++;
        if (a.extractProgress < req.turns) {
          if (a.isPlayer) this.say(`你在${pt.name}等船（${a.extractProgress}／${req.turns}）……`);
          return;
        }
      }
      this.markExtracted(a, pt);
    }

    markExtracted(a, pt) {
      a.status = "extracted";
      if (a.vehicleId) { this.vehicles[a.vehicleId].driverId = null; a.vehicleId = null; }
      if (a.isPlayer) {
        this.say(`你從${pt.name}成功撤離！`, "success");
        this.finish({ outcome: "extracted", point: pt.name });
      } else {
        this.say("遠方傳來汽笛聲，有一名倖存者撤離了。");
      }
    }

    enterVehicle(a, vehicleId) {
      if (a.vehicleId) throw new ActionError("你已經在車上了。");
      let here = Object.values(this.vehicles).filter((v) => v.x === a.x && v.y === a.y && !v.driverId);
      if (vehicleId) here = here.filter((v) => v.id === vehicleId);
      if (!here.length) throw new ActionError("這裡沒有可以用的載具。");
      here[0].driverId = a.id; a.vehicleId = here[0].id;
      const cfg = D().vehicles.vehicles[here[0].type];
      this.say(`你坐上${cfg.name}` + (here[0].fuel != null ? `（油量 ${here[0].fuel}/${cfg.fuel_max}）。` : "。"));
    }

    exitVehicle(a) {
      if (!a.vehicleId) throw new ActionError("你不在車上。");
      const v = this.vehicles[a.vehicleId];
      v.driverId = null; a.vehicleId = null;
      const limit = D().vehicles.on_foot.weight_limit, c = this.cell(a.x, a.y), dropped = [];
      for (const s of [...a.inventory].reverse()) {
        const w = this.weightOf(a);
        if (w <= limit) break;
        const n = Math.min(s.qty, Math.max(1, Math.ceil((w - limit) / item(s.item_id).weight)));
        inv.remove(a.inventory, s.item_id, n);
        inv.add(c.ground, s.item_id, n);
        if (!inv.count(a.inventory, s.item_id)) this.dropLoaded(a, s.item_id, c);
        dropped.push({ item_id: s.item_id, qty: n });
      }
      let msg = `你把${D().vehicles.vehicles[v.type].name}停在${c.name}。`;
      if (dropped.length) msg += `徒步揹不動，留在地上：${this.fmt(dropped)}。`;
      this.say(msg);
    }

    useSkill(a) {
      const skill = D().professions[a.profession].skill;
      if (a.skillUsed) throw new ActionError(`「${skill.name}」這場已經用過了。`);
      if (skill.id !== "intuition") return this.useSpecialSkill(a, skill);
      a.skillUsed = true;
      const lines = [];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = a.x + dx, y = a.y + dy;
        if ((!dx && !dy) || !this.inBounds(x, y)) continue;
        const c = this.cell(x, y);
        const names = [...new Set([...c.draws.flat(), ...c.ground].map((s) => item(s.item_id).name))].sort();
        this.intuition[key(x, y)] = names;
        lines.push(`${c.name}：${names.length ? names.join("、") : "空的"}`);
      }
      this.say("【直覺】" + lines.join("；"), "loot");
    }

    /** 其他職業的技能（每場一次，不佔回合；效果在這回合或下一次行動生效）。 */
    useSpecialSkill(a, skill) {
      const p = a;
      if (skill.id === "shortcut") {
        if (p.combat) throw new ActionError("戰鬥中沒辦法抄小路，先逃跑吧。");
        p.skillUsed = true; p.sneakTurn = this.turn;
        return this.say("【抄小路】你熟門熟路地鑽進巷弄：這回合移動不會發出聲音，也不會被任何人發現。", "success");
      }
      if (skill.id === "one_shot") {
        p.skillUsed = true; p.oneShot = true;
        return this.say("【一擊必殺】你屏住呼吸瞄準：下一次攻擊必定命中、傷害 ×2。", "success");
      }
      if (skill.id === "surgery") {
        p.skillUsed = true;
        p.hp = Math.min(p.maxHp, p.hp + 60); p.bleeding = false; p.fractured = false;
        return this.say(`【急救手術】你替自己縫合傷口、固定骨頭：HP ${p.hp}，止血、骨折也治好了。`, "success");
      }
      if (skill.id === "modify") {
        const v = p.vehicleId ? this.vehicles[p.vehicleId] : Object.values(this.vehicles).find((x) => x.x === p.x && x.y === p.y && !x.driverId);
        if (!v) throw new ActionError("身邊沒有載具可以改裝（要坐在車上，或站在停著車的格子）。");
        p.skillUsed = true; v.modified = true;
        const cfg = D().vehicles.vehicles[v.type];
        if (cfg.fuel_max) v.fuel = cfg.fuel_max;
        return this.say(`【改裝】你把${cfg.name}的引擎調校了一遍：這場移動 +1 格${cfg.fuel_max ? "，油箱也加滿了" : ""}。`, "success");
      }
      if (skill.id === "hands_up") {
        const visible = Object.keys(this.seen).map((id) => this.actors[id]).filter((o) => o && o.status === "alive" && this.sameCell(o, p));
        const o = (p.combat && this.actors[p.combat]) || visible.find((x) => x.kind === "npc" && this.canTalk(x) && !D().settings.talk.stubborn.includes(x.npcType));
        if (!o) throw new ActionError("眼前沒有可以喝令投降的人。");
        if (o.kind !== "npc") throw new ActionError(`${o.name}是倖存者，不吃這一套（只對 NPC 有用）。`);
        const grade = this.npcDef(o).grade;
        if (!["C", "B", "A"].includes(grade) || !this.canTalk(o)) throw new ActionError(`${o.name}（${grade} 級）不會乖乖投降。`);
        p.skillUsed = true;
        const group = [o, ...this.groupOf(o)];
        const drop = this.cell(p.x, p.y).ground, got = [];
        for (const m of group) {
          if (p.combat === m.id || m.combat === p.id) this.endCombat(m);
          for (const s of [...m.inventory]) { inv.add(drop, s.item_id, s.qty); got.push(s); }
          m.inventory = []; m.loaded = {}; m.weapon = null;
          m.peace = true; m.mood = Math.max(this.moodOf(m), 2); m.surrendered = true;
        }
        if (p.combat && group.some((m) => m.id === p.combat)) this.endCombat(p);
        return this.say(`【舉起手來】「警察！全部舉起手來！」${o.name}${group.length > 1 ? `和同夥（共 ${group.length} 人）` : ""}丟下了東西投降。${got.length ? `地上多了：${this.fmt(got)}。` : ""}`, "success");
      }
      throw new ActionError(`「${skill.name}」還不能用。`);
    }

    // ------------------------------------------------ 遭遇判定（回合結束時同格才觸發）
    detects(a, b) {
      if (b.sneakTurn === this.turn) return false; // 抄小路
      if ((b.boxUntil || 0) >= this.turn && !a.isPlayer && this.rng.random() < 0.9) return false; // 紙箱
      if ((a.stunnedTurn || -1) === this.turn) return false; // 被閃光彈閃到
      const c = C(), cellType = D().map.types[this.cell(b.x, b.y).type];
      const scout = (a.observing ? c.observe_scout : 0) + (this.npcDef(a)?.scout || 0);
      const stealth = (b.hidden ? c.hide_stealth : 0) + (cellType.hide_bonus || 0) + (b.vehicleId ? c.vehicle_stealth : 0)
        + (b.busy ? c.busy_stealth : 0);
      return this.rng.random() < clamp(c.base_detect + scout - stealth, 0.05, 0.95);
    }
    fireChance(a) {
      const agg = D().settings.difficulty[this.difficulty].aggression;
      if (a.kind === "npc") return clamp(this.npcDef(a).aggression * agg, 0, 1);
      return clamp(D().settings.personalities[a.personality].fire_chance * agg, 0, 1);
    }

    /** 對玩家開火的機率：談和了就是 0；好感度每 +1 降低 15%，每 −1 提高 15%。 */
    fireChanceAt(a, target) {
      const base = this.fireChance(a);
      if (!target.isPlayer) return base;
      if (a.peace || (a.truceUntil || 0) > this.turn) return 0;
      return clamp(base * (1 - D().settings.talk.fire_per_mood * this.moodOf(a)), 0, 1);
    }

    encounters() {
      const groups = {};
      for (const a of Object.values(this.actors)) if (a.status === "alive") (groups[key(a.x, a.y)] = groups[key(a.x, a.y)] || []).push(a);
      const p = this.player;
      // 玩家看得到的人：還在同一格才保留
      for (const id of Object.keys(this.seen)) {
        const o = this.actors[id];
        if (!o || o.status !== "alive" || !this.sameCell(o, p)) delete this.seen[id];
      }
      for (const list of Object.values(groups)) {
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
          const a = list[i], b = list[j];
          if (this.over) return;
          if (a.status !== "alive" || b.status !== "alive") continue;
          if (a.combat || b.combat) continue;
          if (a.kind === "npc" && b.kind === "npc") continue;
          if (!!a.inRuin !== !!b.inRuin) continue; // 一個躲在廢墟裡：看不到彼此
          const close = a.inRuin && b.inRuin;
          if (close) {
            a.closeTurn = b.closeTurn = this.turn;
            if (a.isPlayer || b.isPlayer) this.say(`你和${(a.isPlayer ? b : a).name}同時躲進了同一個廢墟，在狹小的空間裡撞個正著！`, "danger");
          }
          let ab = close || this.detects(a, b), ba = close || this.detects(b, a);
          if (a.isPlayer && b.talkLog?.length && ab) { ba = true; }
          if (b.isPlayer && a.talkLog?.length && ba) { ab = true; }
          if (a.isPlayer || b.isPlayer) { this.playerEncounter(a.isPlayer ? b : a, a.isPlayer ? ab : ba, a.isPlayer ? ba : ab); continue; }
          // AI 之間：同一對人只在第一次碰面時決定要不要開打
          const pair = [a.id, b.id].sort().join("|");
          if (!(ab || ba) || this.met[pair]) continue;
          this.met[pair] = true;
          // AI 之間比較少開打（倖存者彼此多半互相迴避），不然撐不到中後期
          if (this.rng.random() < (C().bot_vs_bot ?? 1) * Math.max(ab ? this.fireChance(a) : 0, ba ? this.fireChance(b) : 0)) {
            const striker = ab && (!ba || this.fireChance(a) >= this.fireChance(b)) ? a : b;
            this.startCombat(striker, striker === a ? b : a, !(ab && ba));
          }
        }
      }
    }

    playerEncounter(o, pSees, oSees) {
      const p = this.player, first = !this.met[o.id];
      if (pSees || oSees) this.met[o.id] = true;
      if (pSees) this.seen[o.id] = true;
      const who = `${o.name}（${this.label(o)}）`;
      // 背叛者：談和之後還是可能突然翻臉
      if (o.peace && o.personality === "traitor" && (pSees || oSees) && this.rng.random() < D().settings.talk.betray_chance) {
        o.peace = false; o.mood = -5; o.revealed = true;
        this.seen[o.id] = true;
        this.say(`${o.name}突然掏出武器：「抱歉啦，你的背包比較重要。」`, "danger");
        return this.startCombat(o, p, true);
      }
      if (pSees && oSees) {
        if (first) this.say(`你和${who}四目相對。${this.standoffLine(o)}${this.canTalk(o) ? "（可以對話）" : ""}`, "combat");
        if (this.rng.random() < this.fireChanceAt(o, p)) {
          this.say(`${o.name}舉起武器衝了過來！`, "danger");
          this.startCombat(o, p, false);
        }
      } else if (oSees) {
        if (this.rng.random() < this.fireChanceAt(o, p)) {
          this.seen[o.id] = true;
          this.say(`有人從暗處偷襲你！是${who}。`, "danger");
          this.startCombat(o, p, true);
        }
      } else if (pSees) {
        this.ambushable[o.id] = this.turn + 1;
        if (first || !this.ambushable[o.id]) this.say(`你發現了${who}，對方還沒注意到你。（可以偷襲）`, "combat");
      } else if (this.rng.random() < 0.5) {
        this.say(this.rng.choice(["地上有新鮮的腳印，附近好像有人。", "牆角有還在冒煙的菸蒂。", "你聽到附近有什麼東西被踢倒的聲音。"]), "sound");
      }
    }

    standoffLine(o) {
      if (o.kind === "npc") {
        return { wanderer: "對方喃喃自語，手裡握著鐵管。", punk: "「喂，把值錢的東西交出來！」", dogs: "野狗壓低身子，發出低吼。",
          thug: "對方的手慢慢摸向腰間的槍。", soldier: "「站住！這裡是軍事管制區！」", boss: "「沒有通行證的人，一個都別想上頂樓。」" }[o.npcType] || "";
      }
      return { raider: "對方冷冷地打量你的背包。", traitor: "「嘿，要不要一起行動？人多比較安全。」",
        merchant: "「別開槍，我只是路過。」", rat: "對方嚇了一跳，往後退了幾步。" }[o.personality] || "";
    }

    // ------------------------------------------------ 戰鬥
    startCombat(striker, target, ambush) {
      striker.combat = target.id; target.combat = striker.id;
      striker.hidden = false; target.hidden = false;
      if (target.isPlayer || striker.isPlayer) this.seen[(striker.isPlayer ? target : striker).id] = true;
      this.attack(striker, target, { ambush });
    }
    endCombat(a) {
      const o = a.combat && this.actors[a.combat];
      if (o && o.combat === a.id) o.combat = null;
      a.combat = null;
    }

    playerAttack(p, targetId) {
      let o = p.combat ? this.actors[p.combat] : targetId ? this.actors[targetId] : null;
      if (!o && !p.combat) {
        const visible = Object.keys(this.seen).map((id) => this.actors[id]).filter((x) => x && x.status === "alive" && this.sameCell(x, p));
        if (visible.length === 1) o = visible[0];
      }
      if (!o || o.status !== "alive" || !this.sameCell(o, p)) throw new ActionError("這裡沒有你看得到的目標。");
      if (!p.combat && !this.seen[o.id]) throw new ActionError("你還沒發現對方在哪裡。");
      if (!p.combat) {
        if (o.combat) throw new ActionError(`${o.name}正在跟別人打。`);
        if (o.peace || (o.truceUntil || 0) > this.turn) this.say(`${o.name}不敢相信你會翻臉。`, "danger");
        for (const m of [o, ...this.groupOf(o)]) { m.peace = false; m.truceUntil = 0; m.mood = -5; }
        const ambush = this.ambushable[o.id] === this.turn;
        if (ambush) this.say(`你趁${o.name}沒注意，發動偷襲！`, "combat");
        this.startCombat(p, o, ambush);
      } else {
        this.attack(p, o, {});
      }
    }

    attack(a, b, { ambush = false } = {}) {
      const c = C(), w = this.weaponFor(a);
      a.stamina = Math.max(0, a.stamina - c.stamina_cost);
      a.noise = { level: 3, label: w.gun ? "槍聲" : "打鬥聲" };
      const passive = a.profession ? D().professions[a.profession].passive : {};
      const closeBonus = a.closeTurn === this.turn && (!w.gun || w.id === "shotgun") ? D().settings.ruin.close_hit_bonus : 0;
      let hitChance = w.hit + closeBonus + (ambush ? c.ambush_hit : 0) + (b.hidden ? c.hidden_target_hit : 0)
        + (a.stamina <= 0 ? c.no_stamina_hit : 0) + (w.id === "pistol" ? passive.pistol_hit_bonus || 0 : 0)
        + (w.id === "sniper_rifle" ? passive.sniper_hit_bonus || 0 : 0);
      if (b.vehicleId) hitChance += c.vehicle_target_hit - (this.vcfg(b).evasion || 0);
      hitChance = clamp(hitChance, 0.05, 0.95);
      const witness = a.isPlayer || b.isPlayer || this.sameCell(a, this.player);
      const results = [];
      for (let s = 0; s < w.shots; s++) {
        if (w.gun) {
          if (!a.loaded[w.id]) break;
          a.loaded[w.id]--;
        }
        const sure = a.oneShot && s === 0;
        if (!sure && this.rng.random() >= hitChance) { results.push("沒打中"); continue; }
        const r = this.applyHit(a, b, this.rng.int(w.dmg[0], w.dmg[1]) * (sure ? 2 : 1), w);
        if (sure) { a.oneShot = false; r.text = "【一擊必殺】" + r.text; }
        results.push(r.text);
        if (b.hp <= 0) break;
      }
      if (witness) {
        const tag = ambush ? "【偷襲】" : "";
        this.say(`${tag}${this.nm(a)}用${w.name}攻擊${this.nm(b)}：${results.join("，") || "子彈打光了"}。`, a.isPlayer ? "combat" : b.isPlayer ? "danger" : "combat");
      }
      if (b.hp <= 0) this.kill(b, a.isPlayer ? `被你用${w.name}擊倒` : `被${a.name}殺死`, a);
    }

    applyHit(a, b, raw, w) {
      const c = C(), notes = [];
      let dmg = raw;
      if (b.isPlayer) dmg *= D().settings.difficulty[this.difficulty].enemy_damage;
      const helmet = this.bestWorn(b, "headshot");
      if (this.rng.random() < (helmet ? helmet.e.headshot : c.headshot)) { dmg *= 2; notes.push("爆頭"); }
      const shield = this.bestWorn(b, "block");
      if (shield) {
        const left = shield.score, absorb = Math.min(left, dmg);
        b.wear[shield.id] = left - absorb; dmg -= absorb;
        notes.push(`${item(shield.id).name}擋下 ${Math.round(absorb)}`);
        if (b.wear[shield.id] <= 0) this.breakItem(b, shield.id, `${this.nm(b)}的${item(shield.id).name}碎了！`);
      }
      const armor = this.bestWorn(b, "reduction");
      if (armor && dmg > 0) {
        const left = b.wear[armor.id] ?? armor.e.durability, absorbed = Math.min(left, Math.round(dmg * armor.e.reduction));
        b.wear[armor.id] = left - absorbed; dmg -= absorbed;
        if (b.wear[armor.id] <= 0) this.breakItem(b, armor.id, `${this.nm(b)}的${item(armor.id).name}壞掉了！`);
      }
      if (b.vehicleId) dmg *= 1 - (this.vcfg(b).damage_reduction || 0);
      if ((b.morphineUntil || 0) >= this.turn) dmg *= 0.7;
      dmg = Math.max(0, Math.round(dmg));
      b.hp -= dmg;
      if (dmg > 0 && w.bleed && !b.bleeding && this.rng.random() < c.bleed_chance) { b.bleeding = true; notes.push("開始流血"); }
      return { dmg, text: `命中 −${dmg}${notes.length ? `（${notes.join("、")}）` : ""}` };
    }

    flee(a) {
      const o = a.combat ? this.actors[a.combat] : null;
      if (!o) throw new ActionError("你現在沒有在戰鬥。");
      const c = C();
      const chance = clamp(c.flee_base + (this.moveSteps(a) - this.moveSteps(o)) * c.flee_per_step + (a.vehicleId ? c.flee_vehicle : 0), 0.05, 0.95);
      const options = Object.values(DIRS).map(([dx, dy]) => [a.x + dx, a.y + dy]).filter(([x, y]) =>
        this.inBounds(x, y) && !this.isLava(x, y) && (!a.vehicleId || D().map.types[this.cell(x, y).type].vehicle));
      if (!options.length || this.rng.random() >= chance) {
        if (a.isPlayer || this.sameCell(a, this.player)) this.say(`${this.nm(a)}想逃跑，但沒能甩開${this.nm(o)}！`, a.isPlayer ? "danger" : "combat");
        return;
      }
      const from = this.cell(a.x, a.y), [x, y] = this.rng.choice(options);
      let dropped = [];
      if (this.rng.random() < c.flee_drop_chance && a.inventory.length) {
        const stacks = [...a.inventory].sort(() => this.rng.random() - 0.5).slice(0, Math.floor(a.inventory.length / 2));
        for (const s of stacks) {
          inv.remove(a.inventory, s.item_id, s.qty);
          inv.add(from.ground, s.item_id, s.qty);
          this.dropLoaded(a, s.item_id, from);
        }
        dropped = stacks;
      }
      this.endCombat(a);
      if (a.vehicleId) { const v = this.vehicles[a.vehicleId]; v.x = x; v.y = y; }
      a.x = x; a.y = y;
      a.noise = { level: 1, label: "急促的腳步聲" };
      if (a.isPlayer) {
        this.seen = {};
        this.say(`你逃到了${this.cell(x, y).name}！` + (dropped.length ? `慌亂中掉了：${this.fmt(dropped)}。` : ""), "danger");
      } else if (this.sameCell(o, this.player)) {
        this.say(`${a.name}逃走了。` + (dropped.length ? `地上留下了${this.fmt(dropped)}。` : ""), "combat");
      }
    }

    /** AI（倖存者與 NPC）在戰鬥中的一回合。 */
    combatTurn(b) {
      if (b.stunnedTurn === this.turn) { if (this.sameCell(b, this.player)) this.say(`${b.name}被閃光彈閃得睜不開眼，這回合什麼也做不了。`, "combat"); return; }
      const o = this.actors[b.combat];
      if (!o || o.status !== "alive" || !this.sameCell(o, b)) return this.endCombat(b);
      const fleeHp = b.kind === "npc" ? this.npcDef(b).flee_hp : D().settings.personalities[b.personality].flee_hp;
      const heal = b.inventory.find((s) => ["first_aid", "med_kit", "bandage"].includes(s.item_id));
      if (b.hp < 35 && heal && this.rng.random() < 0.5) return this.useItem(b, heal.item_id);
      if (fleeHp && b.hp < fleeHp && this.rng.random() < 0.7) return this.flee(b);
      const w = this.weaponFor(b);
      if (w.bash) { // 槍沒子彈：有子彈就先裝
        const gw = item(w.id).effects.weapon;
        if (inv.count(b.inventory, gw.ammo)) return this.load(b, w.id);
      }
      this.attack(b, o);
    }

    // ------------------------------------------------ AI 倖存者（非戰鬥時）
    botTurn(b) {
      const target = zone.announcedNext(this.squares, this.turn) || zone.current(this.squares, this.turn);
      if (this.turn >= b.leaveTurn) {
        const goal = this.botExtractionGoal(b);
        if (goal) {
          if (b.x === goal[0] && b.y === goal[1]) {
            try { this.extract(b); } catch (e) { if (e instanceof ActionError) b.leaveTurn = this.turn + 2; else throw e; }
          } else this.botStepToward(b, goal);
          return;
        }
      }
      if (target && !contains(target, b.x, b.y)) {
        const half = Math.floor(target.size / 2);
        return this.botStepToward(b, [target.x0 + half, target.y0 + half]);
      }
      this.leaveRuin(b);
      // 在廢墟格遇到岩漿彈或火山灰：躲進廢墟
      if (this.canHideHere(b) && (this.inBomb(b.x, b.y) || this.covered(b.x, b.y))) return this.hideInRuin(b);
      // 站在下回合要轟炸的紅區（而且不在室內）就先離開
      if (this.inBomb(b.x, b.y) && !D().map.types[this.cell(b.x, b.y).type].indoor) {
        const out = Object.values(DIRS).map(([dx, dy]) => [b.x + dx, b.y + dy])
          .filter(([x, y]) => this.inBounds(x, y) && !this.inBomb(x, y) && !this.isLava(x, y));
        if (out.length) return this.botStepToward(b, this.rng.choice(out));
      }
      // 想搶空投的人會過去開箱
      const drop = (this.airdrops || []).find((d) => !d.opened && b.wantsDrop === d.turn &&
        Math.abs(d.x - b.x) + Math.abs(d.y - b.y) <= EV().airdrop.bot_range);
      if (drop) {
        if (drop.x === b.x && drop.y === b.y) return this.openAirdrop(b);
        return this.botStepToward(b, [drop.x, drop.y]);
      }
      if (b.stamina < 20) return this.rest(b);
      // 掠奪者聽到聲音會過去找人
      if (b.personality === "raider" && b.heard && this.rng.random() < 0.7) {
        const h = b.heard; b.heard = null;
        if (!target || contains(target, h[0], h[1])) return this.botStepToward(b, h);
      }
      const c = this.cell(b.x, b.y);
      if (c.draws.length && this.rng.random() < D().settings.personalities[b.personality].search_chance) return this.search(b);
      const options = Object.entries(DIRS).filter(([, [dx, dy]]) => {
        const nx = b.x + dx, ny = b.y + dy;
        return this.inBounds(nx, ny) && !this.isLava(nx, ny) && !this.inBomb(nx, ny) && (!target || contains(target, nx, ny));
      }).map(([dir]) => dir);
      if (options.length) this.botStepToward(b, (([dx, dy]) => [b.x + dx, b.y + dy])(DIRS[this.rng.choice(options)]));
    }

    botExtractionGoal(b) {
      const cands = [];
      if (this.turn >= D().zone.final_reveal_turn) cands.push(this.final);
      for (const p of D().extractions) if (["none", "wait"].includes(p.requirement.type)) cands.push(p.location);
      const open = cands.filter(([x, y]) => !this.covered(x, y));
      if (!open.length) return null;
      return open.reduce((best, c) =>
        Math.abs(c[0] - b.x) + Math.abs(c[1] - b.y) < Math.abs(best[0] - b.x) + Math.abs(best[1] - b.y) ? c : best);
    }

    botStepToward(b, [gx, gy]) {
      const dx = gx - b.x, dy = gy - b.y;
      if (!dx && !dy) return;
      const dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? "E" : "W") : (dy > 0 ? "S" : "N");
      try { this.move(b, dir, "walk", 1); } catch (e) { if (e instanceof ActionError) this.rest(b); else throw e; }
    }

    // ------------------------------------------------ 回合結算
    finishTurn() {
      if (this.over) return; // 玩家這回合已經撤離
      for (const b of Object.values(this.actors)) {
        if (b.isPlayer || b.status !== "alive") continue;
        b.hidden = false; b.observing = false;
        if (b.combat) this.combatTurn(b);
        else if (b.kind === "survivor" && b.stunnedTurn !== this.turn) this.botTurn(b);
        if (this.over) return;
      }
      this.encounters();
      if (this.over) return;
      this.propagateNoise();
      this.applyStatus();
      if (this.over) return;
      this.turn++;
      this.announce();
      this.worldEvents();
      if (this.over) return;
      if (this.turn >= this.endTurn) {
        for (const a of Object.values(this.actors)) if (a.status === "alive") this.kill(a, "被火山灰吞沒");
        return;
      }
      const p = this.player;
      this.noteVehicles([[p.x, p.y]]);
      this.noteAirdrops();
      if (p.x !== this.lastPos[0] || p.y !== this.lastPos[1]) { // 換地點才重新描述
        this.lastPos = [p.x, p.y];
        this.refreshLocation();
        this.say(this.locationText);
      }
    }

    /** 噪音值 = 聲音能傳幾格。聽得到的人會知道方向；掠奪者會循聲過去。 */
    propagateNoise() {
      const p = this.player, heard = {};
      for (const src of Object.values(this.actors)) {
        if (!src.noise) continue;
        for (const l of Object.values(this.actors)) {
          if (l === src || l.status !== "alive") continue;
          const dx = src.x - l.x, dy = src.y - l.y, dist = Math.max(Math.abs(dx), Math.abs(dy));
          if (dist === 0 || dist > src.noise.level) continue;
          if (l.isPlayer) {
            const text = `從${compass(dx, dy)}方傳來${dist === 1 ? "清楚的" : "遠遠的"}${src.noise.label}`;
            heard[text] = true;
          } else if (l.kind === "survivor") l.heard = [src.x, src.y];
        }
      }
      const lines = Object.keys(heard);
      if (lines.length && p.status === "alive") this.say(lines.join("；") + "。", "sound");
    }

    applyStatus() {
      const dmg = zone.damage(this.turn), c = C();
      for (const a of Object.values(this.actors)) {
        if (a.oxygenTurns > 0) a.oxygenTurns--;
        if (a.status !== "alive") continue;
        if (a.bleeding && (a.morphineUntil || 0) < this.turn) {
          a.hp -= c.bleed_damage;
          if (a.isPlayer) this.say(`傷口還在流血：−${c.bleed_damage} HP（剩 ${Math.max(a.hp, 0)}）。用繃帶可以止血。`, "danger");
          if (a.hp <= 0) { this.kill(a, "失血過多"); if (this.over) return; continue; }
        }
        if (!dmg || !this.covered(a.x, a.y) || a.inRuin) continue;
        const reduction = Math.max(0, ...a.inventory.map((s) => effects(s.item_id).ash_reduction || 0));
        const taken = Math.max(1, Math.round(dmg * (1 - reduction) * (a.oxygenTurns > 0 ? 0.5 : 1)));
        a.hp -= taken;
        if (a.isPlayer) this.say(`火山灰灼痛你的喉嚨：−${taken} HP（剩 ${Math.max(a.hp, 0)}）。`, "danger");
        if (a.hp <= 0) { this.kill(a, "死在火山灰裡"); if (this.over) return; }
      }
    }

    kill(a, cause, killer = null) {
      a.status = "dead"; a.hp = 0; a.deathCause = cause;
      const c = this.cell(a.x, a.y);
      this.endCombat(a);
      if (a.vehicleId) { this.vehicles[a.vehicleId].driverId = null; a.vehicleId = null; }
      for (const [id, n] of Object.entries(a.loaded)) inv.add(c.ground, item(id).effects.weapon.ammo, n);
      a.loaded = {};
      if (a.backpack) { inv.add(c.ground, a.backpack, 1); a.backpack = null; }
      const loot = a.inventory.map((s) => ({ ...s }));
      for (const s of a.inventory) inv.add(c.ground, s.item_id, s.qty);
      a.inventory = [];
      c.corpses.push({ name: a.isPlayer ? a.name : a.name, turn: this.turn });
      delete this.seen[a.id];
      if (a.isPlayer) {
        const gold = inv.count(loot, "gold");
        this.say(`你${cause}了。身上的東西全部掉在${c.name}。`, "danger");
        this.finish({ outcome: "dead", goldAtDeath: gold, cause });
      } else if (this.sameCell(a, this.player)) {
        this.say(`${a.name}${killer && killer.isPlayer ? "被你打倒了" : "倒下了"}。東西散落一地。`, "success");
      } else if (cause === "死在火山灰裡") {
        this.say("火山灰裡傳來一聲慘叫，有人倒下了。", "danger");
      }
    }

    // ------------------------------------------------ 對話與談判
    canTalk(o) { return !D().settings.talk.mute.includes(o.npcType); }
    talkKey(o) { return o.kind === "npc" ? o.npcType : o.personality; }
    moodOf(o) {
      if (typeof o.mood === "number") return o.mood;
      const m = D().settings.talk.mood;
      return (o.kind === "npc" ? m.npc[o.npcType] : m.survivor[o.personality]) ?? 0;
    }
    moodLabel(o) {
      if (o.peace) return "友善";
      const m = this.moodOf(o);
      return m <= -3 ? "充滿敵意" : m <= -1 ? "戒備" : m >= 1 ? "還算客氣" : "中立";
    }
    valueOf(id, qty) { return (item(id).value || 0) * qty; }

    /** 給 LLM 看的對話對象資訊。 */
    talkInfo(id) {
      const o = this.actors[id], t = D().settings.talk, p = this.player;
      const list = (a) => a.inventory.filter((s) => s.qty > 0).map((s) => ({ id: s.item_id, name: item(s.item_id).name, qty: s.qty, value_each: item(s.item_id).value || 0 }));
      return {
        npc: { name: o.name, role: this.label(o), persona: t.personas[this.talkKey(o)] || "", mood: this.moodOf(o), attitude: this.moodLabel(o),
          condition: o.hp / o.maxHp > 0.75 ? "看起來沒事" : o.hp / o.maxHp > 0.4 ? "受了傷" : "傷得很重", weapon: this.weaponFor(o).name, inventory: list(o), fighting_you: p.combat === o.id,
          can_make_peace: !t.stubborn.includes(o.npcType),
          trade_rule: `只在玩家給的總價值 ≥ 你給的東西價值 × ${this.tradeRatio(p, o).toFixed(2)} 時才答應交換` },
        player: { hp: p.hp, weapon: this.weaponFor(p).name, inventory: list(p) },
        history: (o.talkLog || []).slice(-6),
      };
    }

    /**
     * 對某人說話（1 回合）。res 是 LLM（或離線模板）的判讀：
     *   reply 對方的回話、attitude −2～+2 說服程度、gift 玩家送的東西、deal 交易提議。
     * 數字與成交與否一律由這裡決定。
     */
    talk(p, id, res = {}) {
      const t = D().settings.talk;
      const o = this.actors[id];
      if (!o || o.status !== "alive" || !this.sameCell(o, p) || !(this.seen[id] || p.combat === id)) throw new ActionError("這裡沒有你看得到的這個人。");
      if (p.combat && p.combat !== id) throw new ActionError("你正在跟別人打。");
      if (!this.canTalk(o)) throw new ActionError(`${o.name}聽不懂人話，只會對你低吼。`);
      if (o.combat && o.combat !== p.id) throw new ActionError(`${o.name}正在跟別人打，沒空理你。`);
      if (!p.combat) {
        const n = o.talkTurn === this.turn ? o.talkCount || 0 : 0;
        if (n >= t.per_turn) throw new ActionError(`${o.name}不耐煩地揮揮手：先做點什麼再說吧。（每回合最多對同一個人說 ${t.per_turn} 句，下一回合再聊）`);
        o.talkTurn = this.turn; o.talkCount = n + 1;
      }
      const msg = String(res.message || "……").slice(0, 80), reply = String(res.reply || "……").slice(0, 120);
      const stubborn = t.stubborn.includes(o.npcType);
      p.hidden = false; this.seen[id] = true; this.met[id] = true; delete this.ambushable[id];
      this.say(`你對${o.name}說：「${msg}」`, "you");
      this.say(`${o.name}：「${reply}」`, "talk");
      o.talkLog = [...(o.talkLog || []), `玩家：${msg}`, `${o.name}：${reply}`].slice(-8);

      let att = clamp(Math.round(Number(res.attitude) || 0), -2, 2);
      // 送禮：東西真的交出去，價值夠高好感 +1
      const g = res.gift;
      if (g && g.item_id && inv.count(p.inventory, g.item_id) > 0) {
        const qty = clamp(Math.floor(Number(g.qty) || 1), 1, inv.count(p.inventory, g.item_id));
        this.giveItem(p, o, g.item_id, qty);
        const v = this.valueOf(g.item_id, qty);
        this.say(`你把${item(g.item_id).name}${qty > 1 ? ` ×${qty}` : ""}交給了${o.name}。`, "info");
        // 送禮：價值 30 以上好感 +1，500 以上 +2（重禮加上說得好，一句話最多 +3）
        if (v >= (t.bribe_big || 500)) att = Math.min(3, att + 2);
        else if (v >= t.bribe_min) att = Math.min(3, att + 1);
      }
      // 警察被動：談判 +20%（20% 機率多說服一點，交易要價打八折）
      const nb = D().professions[p.profession]?.passive?.negotiation_bonus || 0;
      if (nb && att >= 0 && this.rng.random() < nb) { att = Math.min(2, att + 1); this.say("（警察的談判經驗派上用場）", "info"); }
      o.mood = clamp(this.moodOf(o) + att, -5, 5);
      // 交易：引擎依好感度判斷划不划算
      const d = res.deal;
      if (d && d.player_gives?.item_id && d.npc_gives?.item_id) this.tryDeal(p, o, d);

      if (p.combat === id) {
        if (!stubborn && o.mood >= t.ceasefire_at) {
          this.endCombat(p);
          o.truceUntil = this.turn + t.truce_turns + 1;
          if (o.mood >= t.peace_at) o.peace = true;
          this.say(`${o.name}放低了武器，雙方停火。${o.peace ? "（對方不會再主動攻擊你）" : "（暫時停火，還沒完全信任你）"}`, "success");
        } else this.say(stubborn ? `${o.name}根本不打算聽你說。` : `${o.name}不為所動。`, "combat");
      } else if (!stubborn && !o.peace && o.mood >= t.peace_at) {
        o.peace = true;
        this.say(`${o.name}的態度軟化了。（不會主動攻擊你）`, "success");
      } else if (o.mood <= t.hostile_at && (att < 0 || stubborn)) {
        o.peace = false;
        this.say(`談判破裂！${o.name}舉起了武器。`, "danger");
        this.startCombat(o, p, false);
      }
      if (o.peace || (o.truceUntil || 0) > this.turn) this.syncGroup(o);
    }

    /** 同一格、同一種 NPC 算一夥（例如一群不良少年、一隊殘兵）：談好的條件全夥人一起遵守。 */
    groupOf(o) {
      if (o.kind !== "npc") return [];
      return Object.values(this.actors).filter((m) => m !== o && m.status === "alive" && m.kind === "npc" && m.npcType === o.npcType && this.sameCell(m, o));
    }
    syncGroup(o) {
      const p = this.player, group = this.groupOf(o);
      for (const m of group) {
        m.mood = Math.max(this.moodOf(m), o.mood);
        if (o.peace) m.peace = true;
        if ((o.truceUntil || 0) > (m.truceUntil || 0)) m.truceUntil = o.truceUntil;
        if ((m.peace || (m.truceUntil || 0) > this.turn) && p.combat === m.id) this.endCombat(p);
      }
      if (group.length && (o.peace || (o.truceUntil || 0) > this.turn)) this.say(`${o.name}的同夥也跟著收手了。`, "info");
    }

    giveItem(from, to, id, qty) {
      inv.remove(from.inventory, id, qty);
      if (!inv.count(from.inventory, id)) {
        if (from.loaded?.[id]) { inv.add(from.inventory, item(id).effects.weapon.ammo, from.loaded[id]); delete from.loaded[id]; }
        if (from.weapon === id) from.weapon = null;
        if (from.backpack === id) from.backpack = null;
      }
      if (to.isPlayer && !inv.fits(to, id, qty)) {
        inv.add(this.cell(to.x, to.y).ground, id, qty);
        this.say(`背包放不下，${item(id).name}放在地上。`);
      } else inv.add(to.inventory, id, qty);
    }

    tradeRatio(p, o) {
      const t = D().settings.talk, m = this.moodOf(o);
      const r = o.peace || m >= t.peace_at ? t.trade.friendly : m >= 0 ? t.trade.neutral : t.trade.hostile;
      return r * (1 - (D().professions[p.profession]?.passive?.negotiation_bonus || 0));
    }

    tryDeal(p, o, d) {
      const t = D().settings.talk;
      const give = d.player_gives, get = d.npc_gives;
      const gq = Math.max(1, Math.floor(Number(give.qty) || 1)), oq = Math.max(1, Math.floor(Number(get.qty) || 1));
      if (inv.count(p.inventory, give.item_id) < gq) return this.say(`你身上沒有那麼多${item(give.item_id).name}。`);
      if (inv.count(o.inventory, get.item_id) < oq) return this.say(`${o.name}身上沒有${item(get.item_id).name}。`);
      const ratio = this.tradeRatio(p, o);
      const offer = this.valueOf(give.item_id, gq), want = this.valueOf(get.item_id, oq);
      if (offer < want * ratio) return this.say(`（交易沒成立：${o.name}要價值 ${Math.ceil(want * ratio)} 以上的東西，你出的只值 ${offer}）`, "info");
      this.giveItem(p, o, give.item_id, gq);
      this.giveItem(o, p, get.item_id, oq);
      this.say(`成交！你用${item(give.item_id).name}${gq > 1 ? ` ×${gq}` : ""}換到${item(get.item_id).name}${oq > 1 ? ` ×${oq}` : ""}。`, "loot");
    }

    // ------------------------------------------------ 廢墟躲藏
    canHideHere(a) {
      const c = this.cell(a.x, a.y);
      return c.type === "ruin" && !a.inRuin && !a.vehicleId && !a.combat && (a.ruinCooldown?.[key(a.x, a.y)] || 0) <= this.turn;
    }

    /** 躲進廢墟：只能待 1 回合。期間不會被發現、免疫岩漿彈與火山灰；10% 機率餘震崩塌。 */
    hideInRuin(a) {
      const c = this.cell(a.x, a.y), r = D().settings.ruin;
      if (c.type !== "ruin") throw new ActionError("這裡不是廢墟，沒地方躲。");
      if (a.vehicleId) throw new ActionError("先下車才能躲進廢墟。");
      const until = a.ruinCooldown?.[key(a.x, a.y)] || 0;
      if (until > this.turn) throw new ActionError(`這個廢墟剛躲過，還要等 ${until - this.turn} 回合才能再躲。`);
      a.inRuin = key(a.x, a.y);
      if (a.isPlayer) this.say(`你鑽進${c.name}的瓦礫堆裡躲起來（只能待 1 回合）。`);
      if (this.rng.random() < r.aftershock) {
        a.hp -= r.damage;
        const broke = this.rng.random() < r.fracture;
        if (broke) a.fractured = true;
        if (a.isPlayer) this.say(`餘震！天花板崩塌下來：−${r.damage} HP${broke ? "，你骨折了，沒辦法跑" : ""}。`, "danger");
        if (a.hp <= 0) this.kill(a, "被崩塌的廢墟壓死");
      }
    }

    leaveRuin(a) {
      if (!a.inRuin) return;
      a.ruinCooldown = a.ruinCooldown || {};
      a.ruinCooldown[a.inRuin] = this.turn + D().settings.ruin.cooldown;
      a.inRuin = false;
      if (a.isPlayer) this.say("你從廢墟裡爬了出來。");
    }

    // ------------------------------------------------ 販賣機
    vending(a) {
      const c = this.cell(a.x, a.y);
      if (!c.vending) throw new ActionError("這裡沒有販賣機。");
      if (c.vending.broken) throw new ActionError("這台販賣機已經被敲爛了。");
      return { c, cfg: D().settings.vending[c.vending.type] };
    }
    vendItem(cfg) {
      for (const [id, chance] of Object.entries(cfg.bonus || {})) if (this.rng.random() < chance) return id;
      return this.rng.choice(cfg.items);
    }

    /** 投幣：80% 正常、10% 卡住、5% 掉兩個、5% 吃錢。只收金幣。 */
    vend(a) {
      const { c, cfg } = this.vending(a);
      if (inv.count(a.inventory, "gold") < cfg.price) throw new ActionError(`${cfg.name}要 ${cfg.price} 金幣，你的金幣不夠。`);
      inv.remove(a.inventory, "gold", cfg.price);
      const roll = this.rng.weighted(D().settings.vending.outcomes);
      const got = roll === "normal" ? [this.vendItem(cfg)] : roll === "double" ? [this.vendItem(cfg), this.vendItem(cfg)] : [];
      for (const id of got) inv.add(c.ground, id, 1);
      const msg = { normal: `掉出了${item(got[0] || "water").name}。`, double: `機器故障，一次掉出兩樣：${got.map((id) => item(id).name).join("、")}！`,
        stuck: "東西卡在出貨口，怎麼搖都掉不下來……", eat: "機器把錢吃掉了，什麼都沒掉出來。" }[roll];
      if (a.isPlayer) this.say(`你投了 ${cfg.price} 金幣到${cfg.name}：${msg}`, got.length ? "loot" : "info");
      return roll;
    }

    /** 敲爛販賣機：需要近戰武器，噪音很大，拿到 2～4 樣東西，之後就不能用了。 */
    smashVending(a) {
      const { c, cfg } = this.vending(a);
      const melee = a.inventory.find((s) => { const w = item(s.item_id).effects?.weapon; return w && !w.ammo; });
      if (!melee) throw new ActionError("要有近戰武器（鐵管、棒球棍、消防斧……）才敲得爛販賣機。");
      const sm = D().settings.vending.smash;
      c.vending.broken = true;
      a.noise = { level: sm.noise, label: "金屬被敲爛的巨響" };
      const got = Array.from({ length: this.rng.int(sm.items[0], sm.items[1]) }, () => this.vendItem(cfg));
      for (const id of got) inv.add(c.ground, id, 1);
      if (a.isPlayer) this.say(`你用${item(melee.item_id).name}敲爛了${cfg.name}（很大聲！）：掉出 ${got.map((id) => item(id).name).join("、")}。`, "loot");
    }

    // ------------------------------------------------ 黑市商人（不佔回合）
    marketHere() {
      const c = this.cell(this.player.x, this.player.y);
      if (!c.market) throw new ActionError("這裡沒有黑市商人。");
      if (this.player.combat) throw new ActionError("打仗中，商人早就躲起來了。");
      return c;
    }
    marketPrice(id) {
      const bm = D().settings.blackmarket, shop = D().shop.find((e) => e.id === id);
      const base = shop ? shop.price : item(id).value * (item(id).effects?.rounds || 1);
      return Math.ceil(base * bm.buy_markup);
    }
    marketQty(id) { const shop = D().shop.find((e) => e.id === id); return shop?.qty || item(id).effects?.rounds || 1; }
    /** 身上可以拿來付款的總值（金幣＋財物；鑽石不收）。 */
    wealth(a) {
      return a.inventory.reduce((n, s) => n + (s.item_id === "gold" ? s.qty : item(s.item_id).category === "valuable" ? item(s.item_id).value * s.qty : 0), 0);
    }

    /** 向黑市買：價格是原價 150%，先付金幣，不夠再用財物（從便宜的開始），多的找金幣。 */
    marketBuy(id) {
      this.marketHere();
      const p = this.player, bm = D().settings.blackmarket;
      if (!bm.stock.includes(id)) throw new ActionError("黑市沒有賣這個。");
      const price = this.marketPrice(id), qty = this.marketQty(id);
      if (this.wealth(p) < price) throw new ActionError(`要 ${price} 金幣（可以用財物抵），你身上的金幣和財物加起來不夠。`);
      if (!inv.fits(p, id, qty)) throw new ActionError("背包放不下。");
      let due = price;
      const paid = [];
      const gold = Math.min(inv.count(p.inventory, "gold"), due);
      if (gold) { inv.remove(p.inventory, "gold", gold); due -= gold; paid.push(`${gold} 金幣`); }
      const vals = p.inventory.filter((s) => item(s.item_id).category === "valuable" && s.item_id !== "gold")
        .sort((x, y) => item(x.item_id).value - item(y.item_id).value);
      for (const s of vals) {
        while (due > 0 && inv.count(p.inventory, s.item_id)) {
          inv.remove(p.inventory, s.item_id, 1); due -= item(s.item_id).value; paid.push(item(s.item_id).name);
        }
        if (due <= 0) break;
      }
      inv.add(p.inventory, id, qty);
      if (due < 0) inv.add(p.inventory, "gold", -due);
      this.say(`向黑市商人買了${item(id).name}${qty > 1 ? ` ×${qty}` : ""}，付出 ${paid.join("、")}${due < 0 ? `，找回 ${-due} 金幣` : ""}。`, "loot");
    }

    /** 賣給黑市：裝備以價值 40% 換金幣（財物、金幣、鑽石不收）。 */
    marketSell(id, qty = null) {
      this.marketHere();
      const p = this.player, it = item(id);
      if (["valuable", "diamond"].includes(it.category)) throw new ActionError("黑市只收裝備，財物請帶回安全屋。");
      const have = inv.count(p.inventory, id);
      if (!have) throw new ActionError("你身上沒有這個東西。");
      const n = qty == null ? have : Math.min(qty, have);
      const gold = Math.max(1, Math.floor(it.value * n * D().settings.blackmarket.sell_ratio));
      inv.remove(p.inventory, id, n);
      if (!inv.count(p.inventory, id)) {
        const loaded = p.loaded[id];
        if (loaded) { inv.add(p.inventory, it.effects.weapon.ammo, loaded); delete p.loaded[id]; } // 先把子彈退出來
        if (p.weapon === id) p.weapon = null;
      }
      inv.add(p.inventory, "gold", gold);
      this.say(`把${it.name}${n > 1 ? ` ×${n}` : ""}賣給黑市商人，換到 ${gold} 金幣。`, "loot");
    }

    // ------------------------------------------------ 岩漿轟炸區與空投
    /** 每回合開始時：落下已公告的岩漿彈、公告下一次紅區、投放空投。 */
    worldEvents() {
      const ev = EV(), t = this.turn;
      if (this.bomb && this.bomb.turn === t) this.resolveBomb();
      if (this.over) return;
      const b = ev.bombard;
      if (t + 1 >= b.start && (t + 1 - b.start) % b.every === 0 && t + 1 < this.endTurn) this.planBomb(t + 1);
      if (ev.airdrop.turns.includes(t)) this.spawnAirdrop();
    }

    planBomb(turn) {
      const size = EV().bombard.size;
      const cur = zone.current(this.squares, this.turn) || { x0: 0, y0: 0, size: this.width };
      const sq = cur.size >= size ? cur : { x0: 0, y0: 0, size: this.width }; // 盡量落在安全區裡，才會逼人移動
      const x0 = this.rng.int(sq.x0, sq.x0 + sq.size - size), y0 = this.rng.int(sq.y0, sq.y0 + sq.size - size);
      this.bomb = { x0, y0, size, turn };
      const p = this.player;
      this.say(`【廣播】屯岳火山即將噴發岩漿彈！下一回合會落在 ${coord(x0, y0)}～${coord(x0 + size - 1, y0 + size - 1)}（地圖紅區）。` +
        (this.inBomb(p.x, p.y) ? (D().map.types[this.cell(p.x, p.y).type].indoor ? "你在紅區裡，但待在室內可以躲過。" : "你就在紅區裡，快離開或躲進室內！") : ""), "danger");
    }

    resolveBomb() {
      const ev = EV().bombard, z = this.bomb, p = this.player;
      this.bomb = null;
      this.say(`【岩漿彈】火紅的岩漿彈砸進 ${coord(z.x0, z.y0)}～${coord(z.x0 + z.size - 1, z.y0 + z.size - 1)}！`, "danger");
      for (const a of Object.values(this.actors)) {
        if (a.status !== "alive" || !contains(z, a.x, a.y)) continue;
        const me = a.isPlayer, see = me || this.sameCell(a, p);
        if (a.inRuin) { if (me) this.say("你縮在廢墟的瓦礫堆裡，岩漿彈從頭頂掠過。", "success"); continue; }
        if (D().map.types[this.cell(a.x, a.y).type].indoor) {
          if (me) this.say("你躲在室內，岩漿彈砸在屋頂上，沒有受傷。", "success");
          continue;
        }
        if (this.rng.random() >= ev.hit_chance) {
          if (me) this.say("岩漿彈在你身邊炸開，差一點就被打中！", "danger");
          continue;
        }
        let dmg = ev.damage, notes = [];
        if (a.vehicleId) { dmg *= ev.vehicle_reduction; notes.push("車子擋掉一半"); }
        const blanket = a.inventory.find((s) => effects(s.item_id).lava_reduction);
        if (blanket) { dmg *= 1 - effects(blanket.item_id).lava_reduction; inv.remove(a.inventory, blanket.item_id, 1); notes.push("防火毯擋掉一半"); }
        dmg = Math.round(dmg);
        a.hp -= dmg;
        if (see) this.say(`${this.nm(a)}被岩漿彈擊中：−${dmg} HP${notes.length ? `（${notes.join("、")}）` : ""}${me ? `（剩 ${Math.max(a.hp, 0)}）` : ""}。`, "danger");
        if (a.hp <= 0) { this.kill(a, "被岩漿彈擊中"); if (this.over) return; }
      }
      // 被炸的格子有機會變成熔岩格：過不去、地上的東西和屍體燒毀、停著的車報廢
      const lava = [];
      for (let y = z.y0; y < z.y0 + z.size; y++) for (let x = z.x0; x < z.x0 + z.size; x++) {
        if (this.rng.random() >= ev.lava_chance) continue;
        const c = this.cell(x, y);
        c.lavaUntil = this.turn + ev.lava_turns;
        c.ground = []; c.corpses = [];
        for (const v of Object.values(this.vehicles)) if (v.x === x && v.y === y && !v.driverId) { delete this.vehicles[v.id]; delete this.knownVehicles[v.id]; }
        for (const d of this.airdrops || []) if (d.x === x && d.y === y && !d.opened) { d.opened = true; d.burned = true; }
        lava.push(`${c.name}（${coord(x, y)}）`);
      }
      if (lava.length) this.say(`${lava.join("、")}變成了熔岩，${EV().bombard.lava_turns} 回合內不能通過。`, "danger");
    }

    spawnAirdrop() {
      const ev = EV().airdrop;
      const sq = zone.announcedNext(this.squares, this.turn) || zone.current(this.squares, this.turn) || { x0: 0, y0: 0, size: this.width };
      const cells = [];
      for (let y = sq.y0; y < sq.y0 + sq.size; y++) for (let x = sq.x0; x < sq.x0 + sq.size; x++) if (!this.isLava(x, y) && !this.airdropAt(x, y)) cells.push([x, y]);
      if (!cells.length) return;
      const [x, y] = this.rng.choice(cells);
      // 必定是史詩以上的物品（槍會附一個彈匣）
      const pool = D().items.filter((it) => ["epic", "legendary"].includes(it.rarity));
      const items = [];
      for (let i = 0, n = this.rng.int(ev.items[0], ev.items[1]); i < n; i++) {
        const it = this.rng.choice(pool);
        inv.add(items, it.id, it.effects?.rounds ? it.effects.rounds : 1);
        const w = it.effects?.weapon;
        if (w && w.ammo) inv.add(items, w.ammo, item(w.ammo).effects.rounds);
      }
      const ax = Math.max(0, Math.min(this.width - 3, x - this.rng.int(0, 2))), ay = Math.max(0, Math.min(this.height - 3, y - this.rng.int(0, 2)));
      const drop = { x, y, area: { x0: ax, y0: ay, size: 3 }, items, opened: false, known: false, turn: this.turn };
      this.airdrops.push(drop);
      for (const b of Object.values(this.actors)) {
        if (b.kind === "survivor" && b.status === "alive" && (b.personality === "raider" || this.rng.random() < ev.bot_interest)) b.wantsDrop = this.turn;
      }
      this.say(`【廣播】一架運輸機在 ${coord(ax, ay)}～${coord(ax + 2, ay + 2)} 一帶投下了空投物資（地圖紫色框）！裡面有高級裝備，其他倖存者應該也會去搶。`, "zone");
      this.noteAirdrops();
    }

    /** 空投箱冒著紅煙：玩家在同一格或相鄰格就看得到確切位置。 */
    noteAirdrops() {
      const p = this.player;
      for (const d of this.airdrops || []) {
        if (!d.known && !d.opened && Math.max(Math.abs(d.x - p.x), Math.abs(d.y - p.y)) <= 1) {
          d.known = true;
          this.say(`你看到 ${this.cell(d.x, d.y).name}（${coord(d.x, d.y)}）冒著紅色信號煙：空投箱就在那裡！`, "loot");
        }
      }
    }

    openAirdrop(a) {
      const d = this.airdropAt(a.x, a.y);
      if (!d) throw new ActionError("這裡沒有空投箱。");
      d.opened = true;
      a.noise = { level: 2, label: "撬開金屬箱的聲音" };
      const c = this.cell(a.x, a.y);
      if (a.isPlayer) {
        for (const s of d.items) inv.add(c.ground, s.item_id, s.qty);
        this.say(`你撬開了空投箱：${this.fmt(d.items)}！`, "loot");
      } else {
        for (const s of d.items) {
          const n = inv.maxFit(a, s.item_id, s.qty);
          inv.add(a.inventory, s.item_id, n);
          inv.add(c.ground, s.item_id, s.qty - n);
        }
        this.autoLoad(a);
        if (this.sameCell(a, this.player)) this.say(`${a.name}搶先撬開了空投箱！`, "danger");
        else if (d.known) this.say(`${this.cell(d.x, d.y).name}的空投箱被別人搶走了。`, "info");
      }
    }

    announce() {
      const t = this.turn, z = D().zone;
      for (const ph of z.phases) {
        if (t === ph.announce) this.say(`【廣播】火山灰即將擴散！第 ${ph.apply} 回合後，安全區縮小為 ${ph.size}×${ph.size}（地圖白框）。`, "zone");
        if (t === ph.apply) this.say("【廣播】火山灰已覆蓋安全區以外的區域，待在圈外每回合會扣血。", "zone");
      }
      if (t === z.final_reveal_turn) this.say(`【廣播】最終撤離點確認：${this.cell(...this.final).name}（${coord(...this.final)}）！`, "zone");
      if (t === this.endTurn) this.say("【廣播】火山灰覆蓋了整座城市……", "zone");
    }

    finish({ outcome, point = null, goldAtDeath = 0, cause = null }) {
      this.over = true;
      const p = this.player, r = { outcome, turn: this.turn, difficulty: this.difficulty };
      if (outcome === "extracted") {
        const vals = p.inventory.filter((s) => item(s.item_id).category === "valuable");
        const total = vals.reduce((n, s) => n + item(s.item_id).value * s.qty, 0);
        const mult = D().settings.difficulty[this.difficulty].payout;
        Object.assign(r, { point, valuables: vals.map((s) => ({ ...s })), totalValue: total,
          diamonds: inv.count(p.inventory, "diamond"),
          payout: mult, bonusGold: Math.floor(total * (mult - 1)) });
      } else {
        const ins = D().settings.insurance[this.insurance];
        Object.assign(r, { cause, goldAtDeath, insurance: this.insurance,
          insurancePayout: Math.min(Math.floor(goldAtDeath * ins.keep_ratio), ins.cap) });
      }
      this.result = r;
    }

    // ------------------------------------------------ 給畫面用的資料
    view() {
      const d = D(), p = this.player, c = this.cell(p.x, p.y);
      const prof = d.professions[p.profession];
      const veh = p.vehicleId ? this.vehicles[p.vehicleId] : null;
      const weight = this.weightOf(p);
      const current = this.weaponFor(p);
      const itemView = (s, owner) => {
        const it = item(s.item_id), eff = it.effects || {}, w = eff.weapon;
        const v = { id: s.item_id, name: it.name, qty: s.qty, category: it.category, rarity: it.rarity,
          weight: Math.round(it.weight * s.qty * 100) / 100, value: it.value,
          usable: ["heal", "stamina", "oxygen_turns", "fuel", "stop_bleed", "cure_fracture", "box", "smoke", "flash", "morphine_turns"].some((k) => k in eff), free: !!eff.free,
          capacity: eff.capacity || null, hint: it.hint || null };
        if (owner && w) {
          v.weapon = { equipped: p.weapon === s.item_id, dmg: w.dmg };
          if (w.ammo) {
            const rounds = inv.count(p.inventory, w.ammo);
            Object.assign(v.weapon, { loaded: p.loaded[s.item_id] || 0, mag: w.mag, ammo: w.ammo, caliber: this.caliber(w.ammo),
              ammoName: item(w.ammo).name, mags: Math.floor(rounds / w.mag), loose: rounds % w.mag });
          }
        }
        if (owner && (eff.reduction || eff.block)) v.durability = p.wear[s.item_id] ?? (eff.block || eff.durability);
        if (it.category === "ammo") {
          const per = eff.rounds || it.stack;
          Object.assign(v, { caliber: eff.caliber, rounds: s.qty, perMag: per, mags: Math.floor(s.qty / per), loose: s.qty % per });
        }
        if (w && w.ammo) v.caliber = this.caliber(w.ammo);
        return v;
      };
      const vehView = (v) => {
        const cfg = d.vehicles.vehicles[v.type];
        return { id: v.id, type: v.type, name: cfg.name, fuel: v.fuel, fuelMax: cfg.fuel_max,
          occupied: !!v.driverId && v.driverId !== p.id };
      };
      const condition = (a) => { const r = a.hp / a.maxHp; return r > 0.75 ? "看起來沒事" : r > 0.4 ? "受了傷" : "傷得很重"; };
      const personView = (o) => ({ id: o.id, name: o.name, label: this.label(o), condition: condition(o),
        canTalk: this.canTalk(o), attitude: this.moodLabel(o), peace: !!o.peace || (o.truceUntil || 0) > this.turn,
        hp: o.hp, maxHp: o.maxHp, weapon: this.weaponFor(o).name, natural: !!this.weaponFor(o).natural, npc: o.kind === "npc",
        fighting: p.combat === o.id, busy: !!o.combat && p.combat !== o.id, ambushable: this.ambushable[o.id] === this.turn });
      const counts = { alive: 0, extracted: 0, dead: 0 };
      for (const a of Object.values(this.actors)) if (a.kind !== "npc") counts[a.status]++;
      const here = this.extractionAt(p.x, p.y);
      const people = Object.keys(this.seen).map((id) => this.actors[id])
        .filter((o) => o && o.status === "alive" && this.sameCell(o, p)).map(personView);
      return {
        turn: this.turn, endTurn: this.endTurn, over: this.over, result: this.result, counts,
        difficulty: d.settings.difficulty[this.difficulty].name,
        player: {
          x: p.x, y: p.y, hp: Math.max(p.hp, 0), maxHp: p.maxHp,
          stamina: p.stamina, maxStamina: d.settings.player.stamina,
          professionName: prof.name, passive: prof.passive_text, skill: { ...prof.skill, used: p.skillUsed },
          weight, weightLimit: this.weightLimit(p),
          canRun: weight <= d.vehicles.on_foot.run.max_weight && p.stamina > 0 && !veh && !p.fractured,
          fractured: !!p.fractured, inRuin: !!p.inRuin,
          slotsUsed: inv.slotsUsed(p.inventory), capacity: inv.capacity(p),
          backpack: p.backpack ? { id: p.backpack, name: item(p.backpack).name, capacity: inv.capacity(p), weight: item(p.backpack).weight } : null,
          inventory: p.inventory.map((s) => itemView(s, true)), vehicle: veh ? vehView(veh) : null,
          extractProgress: p.extractProgress, oxygenTurns: p.oxygenTurns, gold: inv.count(p.inventory, "gold"),
          bleeding: p.bleeding, hidden: p.hidden,
          vehicleSteps: veh ? this.vehicleSteps(p, veh) : null,
          weapon: { name: current.name, auto: !p.weapon, loaded: current.gun ? p.loaded[current.id] : null,
            mag: current.gun ? current.mag : null, bash: !!current.bash },
          armor: ["block", "reduction", "headshot"].map((k) => this.bestWorn(p, k)).filter(Boolean).map((b) => item(b.id).name),
        },
        combat: p.combat ? personView(this.actors[p.combat]) : null,
        people,
        location: {
          name: c.name, coord: coord(c.x, c.y), label: d.map.types[c.type].label, description: this.locationText,
          searchesLeft: c.draws.length, searchLimit: c.draws.length + c.searched,
          locked: c.type === "vault" && !D().professions[p.profession]?.passive?.open_vault && !inv.count(p.inventory, D().settings.vault_lock.tool),
          ground: c.ground.map((s) => itemView(s, false)), corpses: c.corpses.map((x) => x.name),
          vehicles: Object.values(this.vehicles).filter((v) => v.x === p.x && v.y === p.y && v.id !== p.vehicleId).map(vehView),
          extraction: here && { name: here.name, requirement: this.requirementText(here.requirement) },
        },
        cells: Object.values(this.cells).map((x) => ({ x: x.x, y: x.y, name: x.name, type: x.type, coord: coord(x.x, x.y),
          vehicleOk: d.map.types[x.type].vehicle,
          label: d.map.types[x.type].label, left: x.draws.length, searched: x.searched, corpse: x.corpses.length > 0 })),
        zone: {
          current: zone.current(this.squares, this.turn), next: zone.announcedNext(this.squares, this.turn),
          nextApplyTurn: zone.nextApplyTurn(this.turn), damage: Math.max(zone.damage(this.turn) ? 1 : 0, Math.round(zone.damage(this.turn) * (1 - Math.max(0, ...p.inventory.map((x) => effects(x.item_id).ash_reduction || 0))) * (p.oxygenTurns > 0 ? 0.5 : 1))),
          playerInAsh: this.covered(p.x, p.y),
        },
        extractions: d.extractions.map((pt) => ({ id: pt.id, name: pt.name, x: pt.location[0], y: pt.location[1],
          requirement: this.requirementText(pt.requirement), open: !this.covered(...pt.location) })),
        final: this.turn >= d.zone.final_reveal_turn ? { x: this.final[0], y: this.final[1], name: this.cell(...this.final).name } : null,
        intuition: this.intuition,
        intelArea: this.intelArea || null,
        bomb: this.bomb ? { ...this.bomb } : null,
        playerInBomb: this.inBomb(p.x, p.y), playerIndoor: !!d.map.types[c.type].indoor,
        lava: Object.values(this.cells).filter((x) => (x.lavaUntil || 0) > this.turn).map((x) => ({ x: x.x, y: x.y, until: x.lavaUntil })),
        airdrops: (this.airdrops || []).filter((x) => !x.opened).map((x) => ({ area: x.area, turn: x.turn, ...(x.known ? { x: x.x, y: x.y } : {}) })),
        airdropHere: !!this.airdropAt(p.x, p.y),
        ruin: c.type === "ruin" ? { canHide: this.canHideHere(p), cooldown: Math.max(0, (p.ruinCooldown?.[key(p.x, p.y)] || 0) - this.turn) } : null,
        vending: c.vending ? { ...d.settings.vending[c.vending.type], broken: c.vending.broken,
          hasMelee: p.inventory.some((s) => { const w = item(s.item_id).effects?.weapon; return w && !w.ammo; }) } : null,
        market: c.market && !p.combat ? {
          wealth: this.wealth(p),
          stock: d.settings.blackmarket.stock.map((id) => ({ id, name: item(id).name, price: this.marketPrice(id), qty: this.marketQty(id) })),
          sell: p.inventory.filter((s) => !["valuable", "diamond"].includes(item(s.item_id).category))
            .map((s) => ({ id: s.item_id, name: item(s.item_id).name, qty: s.qty, each: Math.max(1, Math.floor(item(s.item_id).value * D().settings.blackmarket.sell_ratio)),
              unit: item(s.item_id).category === "ammo" ? item(s.item_id).effects.rounds : 1 })),
        } : null,
        cellFeatures: Object.values(this.cells).filter((x) => x.vending || x.market)
          .map((x) => ({ x: x.x, y: x.y, vending: x.vending ? (x.vending.broken ? null : d.settings.vending[x.vending.type].icon) : null, market: !!x.market })),
        knownVehicles: Object.keys(this.knownVehicles || {}).map((id) => this.vehicles[id])
          .filter((v) => v && v.id !== p.vehicleId).map((v) => ({ x: v.x, y: v.y, type: v.type, name: d.vehicles.vehicles[v.type].name })),
        log: this.log.slice(-100),
      };
    }
  }

  Game.VERSION = 8;
  Game.coord = coord; // 存檔格式版本：改了遊戲狀態結構就加一，舊的進行中場次會被丟掉
  root.FH = { Game, ActionError, RNG, inv, zone, generateSquares, contains, item, drawCard, drawSearch };
})(typeof window !== "undefined" ? window : globalThis);
