// 霧港撤離：安全屋（金庫、商店、保險、出發、結算）。存檔放在瀏覽器的 localStorage。
(function (root) {
  "use strict";
  const D = () => root.FH_DATA;
  const { ActionError, item, Game } = root.FH;
  const PROFILE_KEY = "fogharbor.profile.v1";
  const RAID_KEY = "fogharbor.raid.v1";

  // 測試時可以換成記憶體版本
  let storage = typeof localStorage !== "undefined" ? localStorage : (() => {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  })();

  function defaultProfile() {
    const d = D();
    return {
      gold: d.settings.start_gold,
      vault: [],           // 金幣以外的財物
      stash: [],           // 買來還沒帶進場的裝備
      stashVehicles: [],
      diamonds: 0,         // 💎 只能拿來升級與解鎖
      levels: { shop: 1, insurance: 1, vault: 1, intel: 0 },
      unlocked: Object.keys(d.professions).filter((k) => d.professions[k].unlocked),
      history: [],
    };
  }

  /** 讀存檔，並把舊版本的存檔補齊新欄位（例如以前存在金庫裡的鑽石搬到 💎）。 */
  function migrate(p) {
    const def = defaultProfile();
    p.levels = { ...def.levels, ...(p.levels || {}) };
    p.diamonds = p.diamonds || 0;
    const old = (p.vault || []).find((e) => e.item_id === "diamond");
    if (old) { p.diamonds += old.qty; p.vault = p.vault.filter((e) => e !== old); }
    p.stash = p.stash || []; p.stashVehicles = p.stashVehicles || []; p.history = p.history || [];
    p.unlocked = p.unlocked || def.unlocked;
    return p;
  }
  const load = () => {
    try { const p = JSON.parse(storage.getItem(PROFILE_KEY)); return p ? migrate(p) : defaultProfile(); } catch { return defaultProfile(); }
  };
  const save = (p) => storage.setItem(PROFILE_KEY, JSON.stringify(p));
  const loadRaid = () => {
    try {
      const raw = storage.getItem(RAID_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (obj.version !== Game.VERSION) { storage.removeItem(RAID_KEY); return null; } // 舊版本的進行中場次
      return Game.load(obj);
    } catch { return null; }
  };
  const saveRaid = (g) => (g ? storage.setItem(RAID_KEY, JSON.stringify(g)) : storage.removeItem(RAID_KEY));

  const addTo = (list, id, qty) => {
    const e = list.find((x) => x.item_id === id);
    if (e) e.qty += qty; else list.push({ item_id: id, qty });
  };
  const vaultCap = (p) => D().settings.vault.caps[p.levels.vault] ?? D().settings.vault.item_weight_cap;
  const vaultWeight = (p) => Math.round(p.vault.reduce((w, e) => w + item(e.item_id).weight * e.qty, 0) * 1000) / 1000;

  function shopEntry(id) {
    const e = D().shop.find((x) => x.id === id);
    if (!e) throw new ActionError("商店沒有賣這個。");
    return e;
  }
  const shopName = (e) => e.name || item(e.id).name;

  function buy(p, id, count = 1) {
    const e = shopEntry(id);
    if (e.level > p.levels.shop) throw new ActionError(`商店需要 Lv${e.level} 才能買。`);
    count = Math.max(1, Math.floor(count));
    const cost = e.price * count;
    if (p.gold < cost) throw new ActionError(`金幣不夠（需要 ${cost}，你有 ${p.gold}）。`);
    p.gold -= cost;
    if (e.kind === "vehicle") {
      for (let i = 0; i < count; i++) p.stashVehicles.push(id);
      return `買了${e.name} ×${count}（開局會停在出生點旁邊）。`;
    }
    addTo(p.stash, id, (e.qty || 1) * count);
    return `買了${item(id).name} ×${(e.qty || 1) * count}。`;
  }

  /** 設施升一級。回傳訊息；錢或鑽石不夠、已經最高級時丟 ActionError。 */
  function upgrade(p, key) {
    const up = D().settings.upgrades[key];
    if (!up) throw new ActionError("沒有這個設施。");
    const next = (p.levels[key] ?? up.start) + 1, cost = up.costs[next];
    if (!cost) throw new ActionError(`${up.name}已經是最高等級了。`);
    if (p.gold < cost.gold) throw new ActionError(`金幣不夠（需要 ${cost.gold}，你有 ${p.gold}）。`);
    if (p.diamonds < cost.diamonds) throw new ActionError(`鑽石不夠（需要 💎×${cost.diamonds}，你有 ${p.diamonds}）。鑽石可以在中央銀行金庫、雲頂大樓找到。`);
    p.gold -= cost.gold; p.diamonds -= cost.diamonds;
    p.levels[key] = next;
    return `${up.name}升到 Lv${next}：${up.effects[next]}。`;
  }

  function unlockProfession(p, id) {
    const pr = D().professions[id];
    if (!pr) throw new ActionError("沒有這個職業。");
    if (p.unlocked.includes(id)) throw new ActionError(`${pr.name}已經解鎖了。`);
    const cost = pr.unlock_diamonds || 1;
    if (p.diamonds < cost) throw new ActionError(`鑽石不夠（需要 💎×${cost}，你有 ${p.diamonds}）。鑽石可以在中央銀行金庫、雲頂大樓找到。`);
    p.diamonds -= cost;
    p.unlocked.push(id);
    return `解鎖職業：${pr.name}！`;
  }

  function sell(p, id, qty = 1) {
    for (const src of ["vault", "stash"]) {
      const e = p[src].find((x) => x.item_id === id);
      if (!e) continue;
      qty = Math.max(1, Math.min(qty, e.qty));
      const price = item(id).value * qty;
      e.qty -= qty;
      if (!e.qty) p[src].splice(p[src].indexOf(e), 1);
      p.gold += price;
      return `賣掉${item(id).name} ×${qty}，得到 ${price} 金幣。`;
    }
    throw new ActionError("金庫裡沒有這個東西。");
  }

  /** 驗證並扣掉出發成本，回傳新的一場遊戲。 */
  function startRaid(p, { profession, gold = 0, insurance = "none", difficulty = "normal", seed = null }) {
    const d = D();
    if (!d.professions[profession]) throw new ActionError("沒有這個職業。");
    if (!p.unlocked.includes(profession)) throw new ActionError(`${d.professions[profession].name}還沒解鎖。`);
    const ins = d.settings.insurance[insurance];
    if (!ins) throw new ActionError("沒有這個保險方案。");
    if (!d.settings.difficulty[difficulty]) throw new ActionError("沒有這個難度。");
    if ((ins.requires_insurance_level || 1) > p.levels.insurance) throw new ActionError(`${ins.name}需要保險櫃台 Lv${ins.requires_insurance_level}。`);
    gold = Math.max(0, Math.floor(Number(gold) || 0));
    if (gold + ins.price > p.gold) throw new ActionError(`金幣不夠：帶 ${gold} 進場加保費 ${ins.price}，但金庫只有 ${p.gold}。`);
    p.gold -= gold + ins.price;
    p.lastDifficulty = difficulty;
    const g = Game.create({ profession, gold, insurance, difficulty, seed, intel: (p.levels.intel || 0) >= 1,
      stashItems: p.stash.map((e) => [e.item_id, e.qty]), stashVehicles: [...p.stashVehicles] });
    p.stash = []; p.stashVehicles = [];
    return g;
  }

  /** 把一場的結果寫回存檔，回傳結算訊息。 */
  function applyResult(p, r) {
    const d = D(), msgs = [];
    if (r.outcome === "extracted") {
      const cap = vaultCap(p), ratio = d.settings.vault.overflow_sell_ratio;
      if (r.diamonds) { p.diamonds += r.diamonds; msgs.push(`💎 鑽石 ×${r.diamonds} 存進安全屋（可以拿來升級設施、解鎖職業）。`); }
      for (const v of r.valuables) {
        const it = item(v.item_id);
        if (v.item_id === "gold") { p.gold += v.qty; msgs.push(`金幣 ${v.qty} 存入金庫。`); continue; }
        const room = cap - vaultWeight(p);
        const fit = it.weight > 0 ? Math.max(0, Math.min(v.qty, Math.floor(room / it.weight + 1e-9))) : v.qty;
        if (fit) { addTo(p.vault, v.item_id, fit); msgs.push(`${it.name} ×${fit} 存入金庫。`); }
        if (fit < v.qty) {
          const over = v.qty - fit, gold = Math.floor(it.value * over * ratio);
          p.gold += gold;
          msgs.push(`金庫放不下 ${it.name} ×${over}，以 ${Math.round(ratio * 100)}% 價格變賣得 ${gold} 金幣。`);
        }
      }
      if (r.bonusGold) {
        p.gold += r.bonusGold;
        msgs.push(`難度加成 ×${r.payout}：額外獲得 ${r.bonusGold} 金幣。`);
      }
      msgs.push("武器、彈藥、防具、醫療用品與載具已失效。");
    } else {
      const pay = r.insurancePayout || 0;
      p.gold += pay;
      msgs.push("你在戰場上死亡，身上的東西全部掉了。" + (pay ? `保險理賠 ${pay} 金幣。` : ""));
    }
    p.history.push({ outcome: r.outcome, turn: r.turn, value: (r.totalValue || 0) + (r.bonusGold || 0), difficulty: r.difficulty });
    p.history = p.history.slice(-20);
    return msgs;
  }

  root.FH.safehouse = {
    defaultProfile, load, save, migrate, upgrade, unlockProfession, vaultCap, loadRaid, saveRaid, buy, sell, startRaid, applyResult, vaultWeight, shopName,
    useStorage(s) { storage = s; },
  };
})(typeof window !== "undefined" ? window : globalThis);
