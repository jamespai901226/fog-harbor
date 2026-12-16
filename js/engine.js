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
    // 身上最好的那個背包不佔格；多帶的背包照 slots 佔格
    slotsUsed(stacks) {
      const worn = inv.bestBackpack(stacks);
      return stacks.reduce((used, s) => {
        const it = item(s.item_id);
        const n = Math.ceil(s.qty / it.stack) - (s.item_id === worn ? 1 : 0);
        return used + n * it.slots;
      }, 0);
    },
    capacity(actor) {
      const worn = inv.bestBackpack(actor.inventory);
      let cap = worn ? item(worn).effects.capacity : D().settings.player.base_slots;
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

  class Game {
    static create({ profession, gold = 0, insurance = "none", stashItems = [], stashVehicles = [], seed = null }) {
      const d = D(), g = new Game();
      g.id = Math.random().toString(36).slice(2, 10);
      g.rng = new RNG(seed);
      g.turn = 1;
      g.endTurn = d.zone.end_turn;
      g.width = d.map.width; g.height = d.map.height;
      g.insurance = insurance;
      g.over = false; g.result = null;
      g.log = []; g.intuition = {};
      g.actors = {}; g.vehicles = {}; g.cells = {};

      for (let y = 0; y < g.height; y++) for (let x = 0; x < g.width; x++) {
        const name = d.map.cells[y][x], type = d.map.location_types[name];
        const draws = Array.from({ length: d.map.types[type].search_limit }, () => drawSearch(g.rng, type));
        g.cells[key(x, y)] = { x, y, name, type, draws, searched: 0, ground: [], corpses: [] };
      }
      const candidates = Object.values(g.cells).filter((c) => c.type !== "ruin");
      const f = g.rng.choice(candidates);
      g.final = [f.x, f.y];
      g.squares = generateSquares(g.rng, g.width, d.zone.phases.map((p) => p.size), g.final);

      const [px, py] = g.randomCell();
      const p = g.newActor("player", "你", px, py, { isPlayer: true, profession });
      const kit = d.professions[profession].kit;
      for (const [id, qty] of [...(kit.items || []), ...stashItems]) inv.add(p.inventory, id, qty);
      inv.add(p.inventory, "gold", gold);
      for (const t of stashVehicles) g.spawnVehicle(t, px, py, 1);
      for (const kv of kit.vehicles || []) g.spawnVehicle(kv.type, px, py, kv.fuel_ratio ?? 1);

      d.settings.survivors.slice(0, d.settings.survivor_count).forEach((s, i) => {
        const [bx, by] = g.randomCell();
        const b = g.newActor(`bot${i}`, s.name, bx, by, { personality: s.personality, leaveTurn: g.rng.int(14, 30) });
        inv.add(b.inventory, "gold", g.rng.int(20, 200));
        inv.add(b.inventory, "bandage", g.rng.int(0, 2));
      });

      g.say("火山爆發了！你在霧港市醒來，只有成功撤離，身上的財物才帶得回安全屋。", "system");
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

    // ------------------------------------------------ 工具
    newActor(id, name, x, y, opt = {}) {
      const s = D().settings.player;
      const a = { id, name, x, y, hp: s.hp, stamina: s.stamina, inventory: [], isPlayer: !!opt.isPlayer,
        profession: opt.profession || null, personality: opt.personality || null, status: "alive",
        vehicleId: null, extractPoint: null, extractProgress: 0, skillUsed: false, oxygenTurns: 0,
        leaveTurn: opt.leaveTurn ?? 99, deathCause: null };
      this.actors[id] = a;
      return a;
    }
    get player() { return this.actors.player; }
    cell(x, y) { return this.cells[key(x, y)]; }
    randomCell() { return [this.rng.int(0, this.width - 1), this.rng.int(0, this.height - 1)]; }
    inBounds(x, y) { return x >= 0 && x < this.width && y >= 0 && y < this.height; }
    say(text, kind = "info") { this.log.push({ turn: this.turn, text, kind }); }
    fmt(stacks) { return stacks.map((s) => item(s.item_id).name + (s.qty > 1 ? ` ×${s.qty}` : "")).join("、"); }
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
    weightLimit(a) {
      return a.vehicleId ? D().vehicles.vehicles[this.vehicles[a.vehicleId].type].weight_limit : D().vehicles.on_foot.weight_limit;
    }
    covered(x, y) { return zone.covered(this.squares, this.turn, x, y); }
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

    // ------------------------------------------------ 對外介面
    /** 玩家送出一個行動（之後 LLM 行動解析輸出的也是這個格式）。不合法時丟 ActionError，回合不前進。 */
    act(action) {
      if (this.over) throw new ActionError("這場遊戲已經結束了。");
      const p = this.player, type = action.type;
      if (type === "use" && action.item_id && effects(action.item_id).free) return this.useItem(p, action.item_id);
      if (type === "skill") return this.useSkill(p);
      const handlers = {
        move: () => this.move(p, action.direction, action.mode || "walk", action.steps),
        search: () => this.search(p),
        rest: () => this.rest(p),
        use: () => this.useItem(p, action.item_id),
        extract: () => this.extract(p),
        enter_vehicle: () => this.enterVehicle(p, action.vehicle_id),
        exit_vehicle: () => this.exitVehicle(p),
        wait: () => this.say("你屏住呼吸，原地觀察四周。"),
      };
      if (!handlers[type]) throw new ActionError(`不認得的行動：${type}`);
      if (type !== "extract") { p.extractPoint = null; p.extractProgress = 0; }
      handlers[type](); // 驗證失敗會在改動狀態前丟出
      this.finishTurn();
    }

    pickup(id, qty = null) {
      const p = this.player, c = this.cell(p.x, p.y);
      const have = inv.count(c.ground, id);
      if (!have) throw new ActionError("地上沒有這個東西。");
      const want = qty == null ? have : Math.min(qty, have);
      const n = inv.maxFit(p, id, want);
      if (!n) throw new ActionError("背包格數不夠了。");
      inv.remove(c.ground, id, n);
      inv.add(p.inventory, id, n);
      this.say(`撿起 ${item(id).name} ×${n}` + (n < want ? "（放不下的留在地上）" : ""), "loot");
    }

    drop(id, qty = null) {
      const p = this.player, have = inv.count(p.inventory, id);
      if (!have) throw new ActionError("你身上沒有這個東西。");
      const n = qty == null ? have : Math.min(qty, have);
      inv.remove(p.inventory, id, n);
      inv.add(this.cell(p.x, p.y).ground, id, n);
      this.say(`丟下 ${item(id).name} ×${n}`);
    }

    abandon() { if (!this.over) this.kill(this.player, "放棄任務，被留在霧港"); }

    // ------------------------------------------------ 行動
    move(a, dir, mode, steps) {
      if (!DIRS[dir]) throw new ActionError("請選擇方向（北／南／東／西）。");
      const [dx, dy] = DIRS[dir], d = D(), foot = d.vehicles.on_foot;
      const weight = inv.weight(a.inventory);
      const v = a.vehicleId ? this.vehicles[a.vehicleId] : null;
      let maxSteps, label, fuelCost = 0;
      if (v) {
        const cfg = d.vehicles.vehicles[v.type];
        const passive = a.profession ? d.professions[a.profession].passive : {};
        maxSteps = cfg.steps + (passive.vehicle_steps_bonus || 0);
        if (weight > cfg.weight_limit) throw new ActionError(`太重了（${weight}kg／上限 ${cfg.weight_limit}kg），${cfg.name}騎不動。`);
        fuelCost = cfg.fuel_per_turn * (passive.fuel_multiplier ?? 1);
        if (v.fuel != null && v.fuel < fuelCost) throw new ActionError(`${cfg.name}沒油了。`);
        label = cfg.name;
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
        x = nx; y = ny; moved++;
      }
      if (!moved) {
        const blocked = v && this.inBounds(a.x + dx, a.y + dy);
        throw new ActionError(blocked ? "車子進不去那裡。" : "那邊沒有路了。");
      }
      // 驗證完畢，開始改動狀態
      if (v) {
        if (v.fuel != null) v.fuel = Math.round((v.fuel - fuelCost) * 10) / 10;
        v.x = x; v.y = y;
      } else {
        a.stamina = Math.max(0, a.stamina - foot[mode === "run" ? "run" : "walk"].stamina);
      }
      a.x = x; a.y = y;
      if (a.isPlayer) this.say(`${label}往${DIR_NAMES[dir]} ${moved} 格，抵達${this.cell(x, y).name}。`);
    }

    search(a) {
      const c = this.cell(a.x, a.y);
      if (!c.draws.length) throw new ActionError(`${c.name}已經被搜刮一空了。`);
      let found = c.draws.shift();
      c.searched++;
      const extra = a.profession ? D().professions[a.profession].passive.extra_cards || 0 : 0;
      if (extra) found = found.concat(Array.from({ length: extra }, () => drawCard(this.rng, c.type)));
      a.stamina = Math.max(0, a.stamina - D().settings.stamina.search);
      if (a.isPlayer) {
        for (const s of found) inv.add(c.ground, s.item_id, s.qty);
        this.say(`搜刮${c.name}（剩 ${c.draws.length} 次）：找到 ${this.fmt(found)}。`, "loot");
        delete this.intuition[key(a.x, a.y)];
      } else {
        for (const s of found) {
          const n = inv.maxFit(a, s.item_id, s.qty);
          inv.add(a.inventory, s.item_id, n);
          inv.add(c.ground, s.item_id, s.qty - n);
        }
      }
    }

    rest(a) {
      a.stamina = Math.min(D().settings.player.stamina, a.stamina + D().settings.stamina.rest_gain);
      if (a.isPlayer) this.say(`你靠著牆喘口氣，體力恢復到 ${a.stamina}。`);
    }

    useItem(a, id) {
      if (!id || !inv.count(a.inventory, id)) throw new ActionError("你身上沒有這個東西。");
      const it = item(id), eff = it.effects || {}, s = D().settings.player;
      if ("fuel" in eff) {
        const v = this.vehicleForFuel(a);
        if (!v) throw new ActionError("附近沒有需要加油的載具。");
        const cfg = D().vehicles.vehicles[v.type];
        inv.remove(a.inventory, id, 1);
        v.fuel = Math.min(cfg.fuel_max, (v.fuel || 0) + eff.fuel);
        this.say(`替${cfg.name}加油，油量 ${v.fuel}／${cfg.fuel_max}。`);
        return;
      }
      if (!("heal" in eff || "stamina" in eff || "oxygen_turns" in eff)) throw new ActionError(`${it.name}現在不能使用。`);
      inv.remove(a.inventory, id, 1);
      const parts = [];
      if ("heal" in eff) { a.hp = Math.min(s.hp, a.hp + eff.heal); parts.push(`HP ${a.hp}`); }
      if ("stamina" in eff) { a.stamina = Math.min(s.stamina, a.stamina + eff.stamina); parts.push(`體力 ${a.stamina}`); }
      if ("oxygen_turns" in eff) { a.oxygenTurns = eff.oxygen_turns; parts.push(`${eff.oxygen_turns} 回合內火山灰傷害減半`); }
      if (a.isPlayer) this.say(`使用${it.name}：${parts.join("、")}。`);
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
      this.say(`你跨上${D().vehicles.vehicles[here[0].type].name}。`);
    }

    exitVehicle(a) {
      if (!a.vehicleId) throw new ActionError("你不在車上。");
      const v = this.vehicles[a.vehicleId];
      v.driverId = null; a.vehicleId = null;
      const limit = D().vehicles.on_foot.weight_limit, c = this.cell(a.x, a.y), dropped = [];
      // 下車超重：從背包最後面的東西開始丟，直到回到徒步上限
      for (const s of [...a.inventory].reverse()) {
        const w = inv.weight(a.inventory);
        if (w <= limit) break;
        const n = Math.min(s.qty, Math.max(1, Math.ceil((w - limit) / item(s.item_id).weight)));
        inv.remove(a.inventory, s.item_id, n);
        inv.add(c.ground, s.item_id, n);
        dropped.push({ item_id: s.item_id, qty: n });
      }
      let msg = `你把${D().vehicles.vehicles[v.type].name}停在${c.name}。`;
      if (dropped.length) msg += `徒步揹不動，留在地上：${this.fmt(dropped)}。`;
      this.say(msg);
    }

    useSkill(a) {
      const skill = D().professions[a.profession].skill;
      if (a.skillUsed) throw new ActionError(`「${skill.name}」這場已經用過了。`);
      if (skill.id !== "intuition") throw new ActionError(`「${skill.name}」會在第三階段（戰鬥與互動）實作。`);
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

    // ------------------------------------------------ AI 倖存者（規則版；第二階段換成 LLM 大腦）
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
      if (b.stamina < 20) return this.rest(b);
      const c = this.cell(b.x, b.y);
      if (c.draws.length && this.rng.random() < D().settings.personalities[b.personality].search_chance) return this.search(b);
      const options = Object.entries(DIRS).filter(([, [dx, dy]]) => {
        const nx = b.x + dx, ny = b.y + dy;
        return this.inBounds(nx, ny) && (!target || contains(target, nx, ny));
      }).map(([dir]) => dir);
      if (options.length) this.move(b, this.rng.choice(options), "walk", 1);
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
      for (const b of Object.values(this.actors)) if (!b.isPlayer && b.status === "alive") this.botTurn(b);
      this.applyZoneDamage();
      if (this.over) return;
      this.turn++;
      this.announce();
      if (this.turn >= this.endTurn) {
        for (const a of Object.values(this.actors)) if (a.status === "alive") this.kill(a, "被火山灰吞沒");
        return;
      }
      const p = this.player;
      if (p.x !== this.lastPos[0] || p.y !== this.lastPos[1]) { // 換地點才重新描述
        this.lastPos = [p.x, p.y];
        this.refreshLocation();
        this.say(this.locationText);
      }
    }

    applyZoneDamage() {
      const dmg = zone.damage(this.turn);
      for (const a of Object.values(this.actors)) {
        if (a.oxygenTurns > 0) a.oxygenTurns--;
        if (a.status !== "alive" || !dmg || !this.covered(a.x, a.y)) continue;
        const reduction = Math.max(0, ...a.inventory.map((s) => effects(s.item_id).ash_reduction || 0));
        const taken = Math.max(1, Math.round(dmg * (1 - reduction) * (a.oxygenTurns > 0 ? 0.5 : 1)));
        a.hp -= taken;
        if (a.isPlayer) this.say(`火山灰灼痛你的喉嚨：−${taken} HP（剩 ${Math.max(a.hp, 0)}）。`, "danger");
        if (a.hp <= 0) { this.kill(a, "死在火山灰裡"); if (this.over) return; }
      }
    }

    kill(a, cause) {
      a.status = "dead"; a.hp = 0; a.deathCause = cause;
      const c = this.cell(a.x, a.y);
      if (a.vehicleId) { this.vehicles[a.vehicleId].driverId = null; a.vehicleId = null; }
      if (a.isPlayer) {
        const gold = inv.count(a.inventory, "gold");
        this.say(`你${cause}了。身上的東西全部掉在${c.name}。`, "danger");
        this.finish({ outcome: "dead", goldAtDeath: gold, cause });
      } else {
        this.say("火山灰裡傳來一聲慘叫，有一名倖存者倒下了。", "danger");
      }
      for (const s of a.inventory) inv.add(c.ground, s.item_id, s.qty);
      a.inventory = [];
      c.corpses.push({ name: a.isPlayer ? a.name : "無名倖存者", turn: this.turn });
    }

    announce() {
      const t = this.turn, z = D().zone;
      for (const ph of z.phases) {
        if (t === ph.announce) this.say(`【廣播】火山灰即將擴散！第 ${ph.apply} 回合後，安全區縮小為 ${ph.size}×${ph.size}（地圖白框）。`, "zone");
        if (t === ph.apply) this.say("【廣播】火山灰已覆蓋安全區以外的區域，待在圈外每回合會扣血。", "zone");
      }
      if (t === z.final_reveal_turn) this.say(`【廣播】最終撤離點確認：${this.cell(...this.final).name}！`, "zone");
      if (t === this.endTurn) this.say("【廣播】火山灰覆蓋了整座城市……", "zone");
    }

    finish({ outcome, point = null, goldAtDeath = 0, cause = null }) {
      this.over = true;
      const p = this.player, r = { outcome, turn: this.turn };
      if (outcome === "extracted") {
        const vals = p.inventory.filter((s) => item(s.item_id).category === "valuable");
        Object.assign(r, { point, valuables: vals.map((s) => ({ ...s })),
          totalValue: vals.reduce((n, s) => n + item(s.item_id).value * s.qty, 0) });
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
      const weight = inv.weight(p.inventory);
      const itemView = (s) => {
        const it = item(s.item_id), eff = it.effects || {};
        return { id: s.item_id, name: it.name, qty: s.qty, category: it.category, rarity: it.rarity,
          weight: Math.round(it.weight * s.qty * 100) / 100, value: it.value,
          usable: ["heal", "stamina", "oxygen_turns", "fuel"].some((k) => k in eff), free: !!eff.free };
      };
      const vehView = (v) => {
        const cfg = d.vehicles.vehicles[v.type];
        return { id: v.id, type: v.type, name: cfg.name, fuel: v.fuel, fuelMax: cfg.fuel_max,
          occupied: !!v.driverId && v.driverId !== p.id };
      };
      const counts = { alive: 0, extracted: 0, dead: 0 };
      for (const a of Object.values(this.actors)) counts[a.status]++;
      const here = this.extractionAt(p.x, p.y);
      return {
        turn: this.turn, endTurn: this.endTurn, over: this.over, result: this.result, counts,
        player: {
          x: p.x, y: p.y, hp: Math.max(p.hp, 0), maxHp: d.settings.player.hp,
          stamina: p.stamina, maxStamina: d.settings.player.stamina,
          professionName: prof.name, passive: prof.passive_text, skill: { ...prof.skill, used: p.skillUsed },
          weight, weightLimit: this.weightLimit(p),
          canRun: weight <= d.vehicles.on_foot.run.max_weight && p.stamina > 0 && !veh,
          slotsUsed: inv.slotsUsed(p.inventory), capacity: inv.capacity(p),
          inventory: p.inventory.map(itemView), vehicle: veh ? vehView(veh) : null,
          extractProgress: p.extractProgress, oxygenTurns: p.oxygenTurns, gold: inv.count(p.inventory, "gold"),
        },
        location: {
          name: c.name, label: d.map.types[c.type].label, description: this.locationText,
          searchesLeft: c.draws.length, searchLimit: c.draws.length + c.searched,
          ground: c.ground.map(itemView), corpses: c.corpses.map((x) => x.name),
          vehicles: Object.values(this.vehicles).filter((v) => v.x === p.x && v.y === p.y && v.id !== p.vehicleId).map(vehView),
          extraction: here && { name: here.name, requirement: this.requirementText(here.requirement) },
        },
        cells: Object.values(this.cells).map((x) => ({ x: x.x, y: x.y, name: x.name, type: x.type,
          label: d.map.types[x.type].label, left: x.draws.length, searched: x.searched, corpse: x.corpses.length > 0 })),
        zone: {
          current: zone.current(this.squares, this.turn), next: zone.announcedNext(this.squares, this.turn),
          nextApplyTurn: zone.nextApplyTurn(this.turn), damage: zone.damage(this.turn), playerInAsh: this.covered(p.x, p.y),
        },
        extractions: d.extractions.map((pt) => ({ id: pt.id, name: pt.name, x: pt.location[0], y: pt.location[1],
          requirement: this.requirementText(pt.requirement), open: !this.covered(...pt.location) })),
        final: this.turn >= d.zone.final_reveal_turn ? { x: this.final[0], y: this.final[1], name: this.cell(...this.final).name } : null,
        intuition: this.intuition,
        log: this.log.slice(-80),
      };
    }
  }

  root.FH = { Game, ActionError, RNG, inv, zone, generateSquares, contains, item, drawCard, drawSearch };
})(typeof window !== "undefined" ? window : globalThis);
