// 霧港撤離：前端呼叫 LLM 代理（Cloudflare Worker）。
// LLM 只負責「理解」與「敘事」：它回傳的動作一律在這裡檢查過，再交給規則引擎判定。
(function (root) {
  "use strict";
  const DIR_NAMES = { N: "北", S: "南", E: "東", W: "西" };
  const DIRS = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
  const SIMPLE = ["search", "search_all", "rest", "wait", "extract", "enter_vehicle", "exit_vehicle", "skill",
    "open_airdrop", "hide_ruin", "vend", "smash_vending"];
  const OVERRIDE_KEY = "fogharbor.llmEndpoint";

  const store = () => (typeof localStorage !== "undefined" ? localStorage : null);

  function endpoint() {
    const override = store()?.getItem(OVERRIDE_KEY);
    return (override || root.FH_CONFIG?.llmEndpoint || "").trim().replace(/\/+$/, "");
  }
  function setEndpoint(url) {
    const s = store();
    if (!s) return;
    if (url) s.setItem(OVERRIDE_KEY, url.trim()); else s.removeItem(OVERRIDE_KEY);
  }
  const enabled = () => !!endpoint();

  async function call(path, body) {
    const url = endpoint();
    if (!url) throw new Error("還沒設定 AI 代理網址");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), root.FH_CONFIG?.timeoutMs || 20000);
    try {
      const res = await fetch(url + path, body === undefined ? { signal: ctrl.signal } : {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctrl.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `AI 代理回應 ${res.status}`);
      return data;
    } catch (e) {
      if (e.name === "AbortError") throw new Error("AI 回應逾時");
      if (e instanceof TypeError) throw new Error("連不到 AI 代理"); // 網路斷線、網址錯誤或被 CORS 擋下
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  // ---------------------------------------------------------------- 給「行動解析」看的狀態
  function parseContext(game) {
    const v = game.view(), p = v.player, loc = v.location;
    const dirs = {};
    for (const [d, [dx, dy]] of Object.entries(DIRS)) {
      const x = p.x + dx, y = p.y + dy;
      if (game.inBounds(x, y)) dirs[d] = `${DIR_NAMES[d]}：${game.cell(x, y).name}`;
    }
    return {
      turn: v.turn, location: loc.name, hp: p.hp, stamina: p.stamina,
      in_vehicle: p.vehicle ? p.vehicle.name : null,
      vehicle_here: loc.vehicles.filter((x) => !x.occupied).map((x) => x.name),
      can_run: p.canRun, extraction_here: loc.extraction ? loc.extraction.name : null,
      skill: p.skill.used ? null : p.skill.name,
      here: [loc.name + "（" + loc.label + "）", v.ruin ? "廢墟（可以躲 1 回合）" : null, v.vending && !v.vending.broken ? v.vending.name : null,
        v.market ? "黑市商人" : null, v.airdropHere ? "空投箱" : null].filter(Boolean),
      available_directions: dirs,
      inventory: p.inventory.map((i) => ({ id: i.id, name: i.name, qty: i.qty, ...(i.weapon && i.weapon.mag ? { loaded: i.weapon.loaded, mag: i.weapon.mag } : {}) })),
      people: v.people.map((o) => ({ id: o.id, name: o.name, label: o.label, can_talk: o.canTalk })),
      in_combat: v.combat ? { id: v.combat.id, name: v.combat.name } : null,
      ground: loc.ground.map((i) => ({ id: i.id, name: i.name, qty: i.qty })),
    };
  }

  /** 檢查 LLM 給的動作是否合法；只留下引擎認得的欄位。 */
  function validate(game, raw) {
    const a = raw && typeof raw === "object" ? raw : {};
    const p = game.player;
    const has = (list, id) => list.some((s) => s.item_id === id);
    if (SIMPLE.includes(a.type)) return { ok: true, action: { type: a.type } };
    if (a.type === "move") {
      if (!DIRS[a.direction]) return { ok: false, reason: "看不出要往哪個方向。" };
      const mode = p.vehicleId ? "vehicle" : a.mode === "run" ? "run" : "walk";
      return { ok: true, action: { type: "move", direction: a.direction, mode } };
    }
    if (a.type === "goto") {
      // 往某個地名移動。走路只能到旁邊 4 格；跑步 2 格、載具 N 格可以到同一直線上更遠的地方
      const name = String(a.place || "").replace(/\s/g, "");
      const cells = Object.values(game.cells);
      const c = cells.find((x) => x.name === name) || cells.find((x) => name && (x.name.includes(name) || name.includes(x.name)));
      if (!c) return { ok: false, reason: `地圖上找不到「${a.place || "那裡"}」。` };
      const dx = c.x - p.x, dy = c.y - p.y;
      if (!dx && !dy) return { ok: false, reason: `你已經在${c.name}了。` };
      const v = game.view().player;
      const reach = p.vehicleId ? v.vehicleSteps || 1 : v.canRun ? 2 : 1;
      const dist = Math.abs(dx) + Math.abs(dy);
      if ((dx && dy) || dist > reach) {
        const near = Object.entries(DIRS).filter(([, [ex, ey]]) => game.inBounds(p.x + ex, p.y + ey))
          .map(([d, [ex, ey]]) => `${DIR_NAMES[d]}邊是${game.cell(p.x + ex, p.y + ey).name}`).join("、");
        const how = p.vehicleId ? `${v.vehicle.name}一回合最多直走 ${reach} 格` : v.canRun ? "跑步一回合最多直走 2 格" : "走路一回合只能到旁邊的格子";
        return { ok: false, reason: `${c.name}（${root.FH.Game.coord(c.x, c.y)}）這回合到不了：${how}。旁邊：${near}。` };
      }
      const direction = dx > 0 ? "E" : dx < 0 ? "W" : dy > 0 ? "S" : "N";
      if (p.vehicleId) return { ok: true, action: { type: "move", direction, mode: "vehicle", steps: dist } };
      return { ok: true, action: { type: "move", direction, mode: dist === 2 ? "run" : "walk" } };
    }
    if (a.type === "use" || a.type === "drop") {
      if (!has(p.inventory, a.item_id)) return { ok: false, reason: "你身上沒有那樣東西。" };
      return { ok: true, action: { type: a.type, item_id: a.item_id } };
    }
    if (a.type === "attack") {
      const people = game.view().people;
      if (game.player.combat) return { ok: true, action: { type: "attack" } };
      const target = people.find((o) => o.id === a.target) || (people.length === 1 ? people[0] : null);
      if (!target) return { ok: false, reason: people.length ? "不知道你要攻擊誰。" : "這裡沒有你看得到的人。" };
      return { ok: true, action: { type: "attack", target: target.id } };
    }
    if (a.type === "talk") {
      const people = game.view().people;
      const target = people.find((o) => o.id === a.target) || (game.player.combat ? game.view().combat : null) || (people.length === 1 ? people[0] : null);
      if (!target) return { ok: false, reason: people.length ? "不知道你要跟誰說話。" : "這裡沒有你看得到的人。" };
      if (!target.canTalk) return { ok: false, reason: `${target.name}聽不懂人話。` };
      const message = String(a.message || "").trim().slice(0, 80);
      if (!message) return { ok: false, reason: "要說什麼呢？" };
      return { ok: true, action: { type: "talk", target: target.id, message } };
    }
    if (a.type === "flee") {
      if (!game.player.combat) return { ok: false, reason: "你現在沒有在戰鬥。" };
      return { ok: true, action: { type: "flee" } };
    }
    if (["load", "unload", "equip"].includes(a.type)) {
      if (!has(p.inventory, a.item_id) || !root.FH.item(a.item_id).effects?.weapon) return { ok: false, reason: "你身上沒有那把武器。" };
      const action = { type: a.type, item_id: a.item_id };
      if (a.type === "load" && Number.isFinite(Number(a.qty)) && Number(a.qty) > 0) action.qty = Math.floor(Number(a.qty));
      return { ok: true, action };
    }
    if (a.type === "pickup") {
      if (!has(game.cell(p.x, p.y).ground, a.item_id)) return { ok: false, reason: "地上沒有那樣東西。" };
      return { ok: true, action: { type: "pickup", item_id: a.item_id } };
    }
    return { ok: false, reason: null };
  }

  async function parse(game, text) {
    const out = await call("/parse", { text: String(text).slice(0, 200), context: parseContext(game) });
    const v = validate(game, out.action);
    return { ...v, reply: out.reply || "" };
  }

  // ---------------------------------------------------------------- NPC 對話與談判
  /** 檢查 LLM 的對話判讀：物品必須真的在對應的人身上，數字夾在合理範圍。 */
  function validateTalk(game, id, out) {
    const o = game.actors[id], p = game.player;
    const owns = (a, x) => x && typeof x === "object" && a.inventory.some((s) => s.item_id === x.item_id)
      ? { item_id: x.item_id, qty: Math.max(1, Math.floor(Number(x.qty) || 1)) } : null;
    const deal = out.deal && typeof out.deal === "object" ? { player_gives: owns(p, out.deal.player_gives), npc_gives: owns(o, out.deal.npc_gives) } : null;
    return {
      reply: String(out.reply || "……").slice(0, 120),
      attitude: Math.max(-2, Math.min(2, Math.round(Number(out.attitude) || 0))),
      gift: owns(p, out.gift),
      deal: deal && deal.player_gives && deal.npc_gives ? deal : null,
    };
  }

  const POSITIVE = /別開槍|不要開槍|朋友|合作|和平|冷靜|不想打|放過|一起|幫|拜託|求求|談談|停火|沒有惡意|路過/;
  const NEGATIVE = /滾|去死|殺了你|笨|廢物|白痴|搶|閉嘴|找死|宰了/;
  const LINES = {
    up: ["……好吧，你看起來不像壞人。", "行，我不想惹麻煩。", "算你會說話。"],
    zero: ["你說什麼？大聲點。", "……", "我沒空跟你廢話。"],
    down: ["你說什麼？再說一次試試看。", "找死嗎？", "你最好想清楚再開口。"],
  };
  /** 離線模板：沒有 AI 代理時，用關鍵字粗略判斷語氣。 */
  function templateTalk(game, id, message) {
    const att = POSITIVE.test(message) ? 1 : NEGATIVE.test(message) ? -1 : 0;
    const lines = LINES[att > 0 ? "up" : att < 0 ? "down" : "zero"];
    return { reply: lines[Math.floor(Math.random() * lines.length)], attitude: att, gift: null, deal: null };
  }

  async function talk(game, id, message) {
    const out = await call("/talk", { message: String(message).slice(0, 80), context: game.talkInfo(id) });
    return validateTalk(game, id, out);
  }

  // ---------------------------------------------------------------- 敘事者
  async function narrate(game, turn, events) {
    const v = game.view();
    const out = await call("/narrate", {
      context: { turn, location: v.location.name, location_type: v.location.label, hp: v.player.hp,
        stamina: v.player.stamina, in_ash: v.zone.playerInAsh, end_turn: v.endTurn },
      events: events.slice(-20),
    });
    return out.text;
  }

  // ---------------------------------------------------------------- 《霧港日報》
  function reportContext(game) {
    const r = game.result, p = game.view().player;
    return {
      profession: p.professionName, outcome: r.outcome === "extracted" ? "撤離成功" : "死亡",
      turn: `第 ${r.turn} 回合（共 34 回合）`, extract_point: r.point || null, cause: r.cause || null,
      valuables: (r.valuables || []).map((x) => `${root.FH.item(x.item_id).name}×${x.qty}`),
      total_value: r.totalValue || 0,
    };
  }
  const reportEvents = (game) =>
    game.log.filter((e) => ["loot", "zone", "danger", "success", "story"].includes(e.kind)).slice(-40).map((e) => `T${e.turn} ${e.text}`);

  async function report(game) {
    return call("/report", { context: reportContext(game), events: reportEvents(game) });
  }

  function templateReport(game) {
    const c = { ...reportContext(game), turn: game.result.turn };
    if (c.outcome === "撤離成功") {
      const loot = c.valuables.length ? `帶著${c.valuables.join("、")}` : "幾乎兩手空空";
      return { title: `${c.profession}${c.extract_point}脫險`,
        body: `【本報訊】屯岳火山爆發後第 ${c.turn} 回合，一名${c.profession}${loot}，從${c.extract_point}撤離霧港市。據估計，這批財物價值約 ${c.total_value} 金幣。火山灰仍在擴散，當局呼籲尚未撤離的市民盡速前往撤離點。` };
    }
    return { title: `又一名${c.profession}未能撤離`,
      body: `【本報訊】一名${c.profession}於第 ${c.turn} 回合${c.cause}。搜救人員表示，火山灰中的遺物恐怕已無法尋回。這是本次撤離行動中又一起不幸事件。` };
  }

  root.FH.llm = { endpoint, setEndpoint, enabled, health: () => call("/"), parse, validate, parseContext, talk, validateTalk, templateTalk,
    narrate, report, templateReport, reportContext };
})(typeof window !== "undefined" ? window : globalThis);
