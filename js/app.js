// 霧港撤離：畫面。所有判定都交給 engine.js，這裡只負責顯示與接收操作。
(function () {
  "use strict";
  const { ActionError, safehouse: SH, llm: LLM } = window.FH;
  const D = window.FH_DATA;
  const S = { profile: null, game: null };
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const EXTRACT_ICON = { old_dock: "⛵", airport: "✈", metro: "🚇", ferry: "⛴", heli: "🚁" };
  const VEHICLE_ICON = { bicycle: "🚲", motorcycle: "🛵", car: "🚗", van: "🚐", bus: "🚌", humvee: "🚙" };
  const OUTCOME = { extracted: "撤離成功", dead: "死亡" };

  function toast(msg, ok = false) {
    const t = $("toast");
    t.textContent = msg;
    t.className = "toast" + (ok ? " ok" : "");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.add("hidden"), 2600);
  }

  // 執行一個操作：規則不允許時顯示原因；其他錯誤印到 console 方便除錯
  function run(fn) {
    try { fn(); } catch (e) {
      if (e instanceof ActionError) toast(e.message);
      else { console.error(e); toast("發生錯誤：" + e.message); }
    }
  }

  function show(screen) {
    $("safehouse").classList.toggle("hidden", screen !== "safehouse");
    $("raid").classList.toggle("hidden", screen !== "raid");
  }

  // ------------------------------------------------------------------ 安全屋
  function renderSafehouse() {
    const p = S.profile;
    const itemName = (id) => window.FH.item(id).name;
    $("topinfo").innerHTML = `<span class="pill">安全屋</span><span class="pill">💰 ${p.gold}</span><span class="pill">💎 ${p.diamonds || 0}</span>`;
    $("sh-diamonds").textContent = p.diamonds || 0;
    $("sh-gold").textContent = p.gold;
    $("sh-vault-weight").textContent = `${SH.vaultWeight(p)} / ${SH.vaultCap(p)}`;

    // 設施升級
    $("sh-upgrades").innerHTML = Object.entries(D.settings.upgrades).map(([key, up]) => {
      const lv = p.levels[key] ?? up.start, cost = up.costs[lv + 1];
      const can = cost && p.gold >= cost.gold && (p.diamonds || 0) >= cost.diamonds;
      const price = cost ? [cost.gold ? `${cost.gold} 金幣` : "", cost.diamonds ? `💎×${cost.diamonds}` : ""].filter(Boolean).join("＋") : "";
      return `<div class="upgrade"><div><b>${up.icon} ${esc(up.name)}</b> <span class="tag">Lv${lv}</span>
          <small class="muted">${esc(up.effects[lv])}</small>
          ${cost ? `<small>升級後：${esc(up.effects[lv + 1])}</small>` : ""}</div>
        ${cost ? `<button data-upgrade="${key}" ${can ? "" : "disabled"} title="${esc(price)}">${lv === 0 ? "建造" : "升級"}<br><small>${esc(price)}</small></button>`
          : `<span class="muted small">已滿級</span>`}</div>`;
    }).join("");
    $("sh-vault").innerHTML = p.vault.length
      ? p.vault.map((v) => `<li><span class="name">${esc(itemName(v.item_id))} ×${v.qty}</span>
          <span class="muted">${window.FH.item(v.item_id).value * v.qty}</span><button data-sell="${v.item_id}">賣 1</button></li>`).join("")
      : `<li class="muted">還沒有財物，去霧港搜刮吧。</li>`;
    const qtyText = (id, q) => { const it = window.FH.item(id); return it.category === "ammo" ? `${Math.floor(q / it.effects.rounds)} 匣` : `×${q}`; };
    const stash = p.stash.map((s) => `<li><span class="name">${esc(itemName(s.item_id))} ${qtyText(s.item_id, s.qty)}</span><button data-sell="${s.item_id}" data-qty="${window.FH.item(s.item_id).category === "ammo" ? window.FH.item(s.item_id).effects.rounds : 1}">退 1</button></li>`);
    p.stashVehicles.forEach((v) => stash.push(`<li><span class="name">${esc(D.vehicles.vehicles[v]?.name || v)}</span></li>`));
    $("sh-stash").innerHTML = stash.join("") || `<li class="muted">無（職業初始裝備每場免費發放）</li>`;

    $("sh-shop").innerHTML = D.shop.map((it) => {
      const locked = it.level > p.levels.shop;
      const cap = it.kind !== "vehicle" && window.FH.item(it.id).effects?.capacity;
      const am = it.kind !== "vehicle" && window.FH.item(it.id).category === "ammo";
      const w = it.kind !== "vehicle" && window.FH.item(it.id).effects?.weapon;
      const note = cap ? `（${cap} 格）` : am ? `（${it.qty} 發）` : w && w.ammo ? `（用 ${window.FH.item(w.ammo).effects.caliber}）` : (it.qty || 1) > 1 ? ` ×${it.qty}` : "";
      return `<div class="card"><b>${esc(SH.shopName(it))}${note}</b>
        <span class="price">${it.price} 金幣</span>
        <button data-buy="${it.id}" ${locked || p.gold < it.price ? "disabled" : ""}>${locked ? `需 Lv${it.level}` : "購買"}</button></div>`;
    }).join("");

    const sel = document.querySelector("input[name=prof]:checked")?.value || p.unlocked[0];
    $("sh-profs").innerHTML = Object.entries(D.professions).map(([id, pr]) => {
      const ok = p.unlocked.includes(id);
      return `<label class="${ok ? "" : "locked"}"><input type="radio" name="prof" value="${id}" ${ok ? "" : "disabled"} ${id === sel ? "checked" : ""}>
        <b>${esc(pr.name)}</b>${ok ? "" : `<button class="mini unlock" data-unlock="${id}" ${(p.diamonds || 0) >= pr.unlock_diamonds ? "" : "disabled"}>💎×${pr.unlock_diamonds} 解鎖</button>`}
        <span class="desc">${esc(pr.passive_text)}｜技能「${esc(pr.skill.name)}」${esc(pr.skill.text)}</span></label>`;
    }).join("");

    const insSel = $("sh-ins").value || "none";
    $("sh-ins").innerHTML = Object.entries(D.settings.insurance).map(([id, ins]) => {
      const needLv = ins.requires_insurance_level && ins.requires_insurance_level > p.levels.insurance;
      const text = id === "none" ? ins.name : `${ins.name}｜保費 ${ins.price}｜保留 ${Math.round(ins.keep_ratio * 100)}%，上限 ${ins.cap}`;
      return `<option value="${id}" ${needLv ? "disabled" : ""} ${id === insSel ? "selected" : ""}>${text}${needLv ? "（需保險櫃台 Lv2）" : ""}</option>`;
    }).join("");
    $("sh-carry").max = p.gold;

    // 沒設定 AI 代理時，整個 AI 區塊都不顯示
    $("ai-panel").classList.toggle("hidden", !LLM.enabled());
    $("ai-status").textContent = `已連線：${LLM.endpoint()}`;
    $("ai-endpoint").value = LLM.endpoint();

    const diffSel = document.querySelector("input[name=diff]:checked")?.value || p.lastDifficulty || "normal";
    $("sh-diff").innerHTML = Object.entries(D.settings.difficulty).map(([id, df]) =>
      `<label class="${id === diffSel ? "on" : ""}"><input type="radio" name="diff" value="${id}" ${id === diffSel ? "checked" : ""}>
        <b>${esc(df.name)}</b>財物 ×${df.payout}</label>`).join("") +
      `<p class="muted diff-desc">${esc({ easy: "敵人較少、傷害較低。", normal: "標準難度。", hard: "敵人更多、更兇、更痛。" }[diffSel] || "")}</p>`;

    $("sh-history").innerHTML = p.history.slice().reverse().map((h, i) =>
      `<li><span class="name">第 ${p.history.length - i} 場${h.difficulty ? `［${esc(D.settings.difficulty[h.difficulty]?.name || "")}］` : ""}：${OUTCOME[h.outcome]}（第 ${h.turn} 回合）</span><span>${h.value ? "+" + h.value : ""}</span></li>`
    ).join("") || `<li class="muted">尚無紀錄</li>`;
  }

  function goSafehouse() {
    S.game = null;
    S.profile = SH.load();
    show("safehouse");
    renderSafehouse();
  }

  $("safehouse").addEventListener("click", (e) => {
    if (e.target.name === "diff") return renderSafehouse();
    const { upgrade, unlock } = e.target.closest("button")?.dataset || {};
    if (upgrade) return run(() => { toast(SH.upgrade(S.profile, upgrade), true); SH.save(S.profile); renderSafehouse(); });
    if (unlock) { e.preventDefault(); return run(() => { toast(SH.unlockProfession(S.profile, unlock), true); SH.save(S.profile); renderSafehouse(); }); }
    const { buy, sell } = e.target.dataset;
    if (buy) run(() => { toast(SH.buy(S.profile, buy), true); SH.save(S.profile); renderSafehouse(); });
    if (sell) run(() => { toast(SH.sell(S.profile, sell, Number(e.target.dataset.qty) || 1), true); SH.save(S.profile); renderSafehouse(); });
  });

  $("sh-start").onclick = () => run(() => {
    const profession = document.querySelector("input[name=prof]:checked")?.value;
    const difficulty = document.querySelector("input[name=diff]:checked")?.value || "normal";
    S.game = SH.startRaid(S.profile, { profession, gold: $("sh-carry").value, insurance: $("sh-ins").value, difficulty });
    SH.save(S.profile);
    SH.saveRaid(S.game);
    show("raid");
    renderRaid();
  });

  $("sh-reset").onclick = () => {
    if (!confirm("確定要清空存檔？金庫、裝備與戰績都會重置。")) return;
    S.profile = SH.defaultProfile();
    SH.save(S.profile);
    SH.saveRaid(null);
    renderSafehouse();
    toast("存檔已重置", true);
  };

  $("ai-save").onclick = async () => {
    LLM.setEndpoint($("ai-endpoint").value);
    renderSafehouse();
    if (!LLM.enabled()) return toast("已關閉 AI 敘事", true);
    try {
      const h = await LLM.health();
      toast(h.llm === "none" ? "連得到代理，但 Worker 還沒設定金鑰" : "AI 代理連線成功", h.llm !== "none");
    } catch (e) { toast("連不到 AI 代理：" + e.message); }
  };
  $("ai-clear").onclick = () => {
    LLM.setEndpoint("");
    renderSafehouse();
    toast(LLM.enabled() ? "已還原為網站預設" : "已關閉 AI 敘事", true);
  };


  // 同一格看得到的人；戰鬥中顯示對手
  function renderPeople(r) {
    const box = $("people");
    if (r.combat) {
      const o = r.combat;
      box.classList.remove("hidden");
      box.innerHTML = `<h2>⚔ 戰鬥中</h2><div class="combat-box">
        <div class="stat-row"><span><b>${esc(o.name)}</b>（${esc(o.label)}）${o.natural ? "會" : "拿著"}${esc(o.weapon)}</span><span>${esc(o.condition)}</span></div>
        <div class="bar hp"><i style="width:${Math.max(0, (o.hp / o.maxHp) * 100)}%"></i></div>
        <div class="combat-btns"><button class="attack" data-attack="${o.id}">攻擊 (F)</button><button data-flee="1">逃跑</button>${o.canTalk ? `<button data-talk="${o.id}" title="試著說服對方停火">💬 談判</button>` : ""}</div>
        <p class="muted small">也可以在背包裡用藥、裝填或換武器（會用掉這回合）。逃跑失敗會挨打；逃跑成功有機會掉一半東西。</p></div>`;
      return;
    }
    if (!r.people.length) { box.classList.add("hidden"); box.innerHTML = ""; return; }
    box.classList.remove("hidden");
    box.innerHTML = `<h2>這裡的人</h2>` + r.people.map((o) => `<div class="person ${o.npc ? "npc" : ""} ${o.ambushable ? "ambush" : ""}">
      <span class="who"><b>${esc(o.name)}</b>（${esc(o.label)}）<small>${esc(o.condition)}・${o.natural ? "會" : "拿著"}${esc(o.weapon)}${o.ambushable ? "・還沒發現你" : ""}${o.busy ? "・正在跟別人打" : ""}</small>
        ${o.canTalk && !o.ambushable ? `<small class="mood ${o.peace ? "peace" : ""}">態度：${esc(o.attitude)}</small>` : ""}</span>
      <span class="btns">${o.canTalk && !o.busy ? `<button data-talk="${o.id}">💬 對話</button>` : ""}
      <button data-attack="${o.id}" ${o.busy ? "disabled" : ""}>${o.ambushable ? "偷襲" : "攻擊"}</button></span></div>`).join("") +
      `<p class="muted small">可以對話：安撫、談判、送東西、提議交換（例如「我用繃帶換你的子彈」）。打起來以前說話不佔回合（每人每回合 2 句）；戰鬥中談判會用掉這回合。</p>`;
  }

  // 彈藥以彈匣為單位顯示：「2 匣 + 5 發」
  const magText = (mags, loose) => [mags ? `${mags} 匣` : "", loose ? `${loose} 發` : ""].filter(Boolean).join(" + ") || "0 匣";

  function invRow(it) {
    const w = it.weapon;
    let gun = "";
    if (w && w.mag) {
      const spare = w.mags + (w.loose ? 1 : 0);
      gun = `<div class="gunrow"><span>槍內 <b>${w.loaded}/${w.mag}</b>｜備用 ${esc(magText(w.mags, w.loose))}</span>
        ${spare && w.loaded < w.mag ? `<button data-load="${it.id}">${w.loaded ? "換彈匣" : "裝填"}</button>` : ""}
        ${w.loaded ? `<button data-unload="${it.id}">卸下彈匣</button>` : ""}
        ${!spare && !w.loaded ? `<span class="warn">沒有 ${esc(w.caliber)} 彈匣</span>` : ""}</div>`;
    }
    if (it.category === "ammo") {
      return `<li><span class="name r-${it.rarity}">${esc(it.name)} <b>${esc(magText(it.mags, it.loose))}</b>
        <span class="tag">${esc(it.caliber)}・${it.perMag} 發/匣</span></span>
        <span class="muted">${it.weight}kg</span><button data-drop="${it.id}">丟</button></li>`;
    }
    const extra = it.category === "valuable" ? `<span class="tag">財物 ${it.value * it.qty}</span>`
      : it.category === "diamond" ? `<span class="tag">💎 帶出去可升級</span>`
      : it.capacity ? `<span class="tag">${it.capacity} 格</span>`
      : it.durability != null ? `<span class="tag">耐久 ${it.durability}</span>` : "";
    const hint = it.hint ? `<span class="tag hint" title="${esc(it.hint)}">${it.category === "key" ? "🔑" : "💡"} ${esc(it.hint)}</span>` : "";
    const cal = it.caliber ? `<span class="tag">用 ${esc(it.caliber)}</span>` : "";
    return `<li class="${gun ? "gun" : ""}"><span class="name r-${it.rarity}">${esc(it.name)}${it.qty > 1 ? ` ×${it.qty}` : ""}${w && w.equipped ? `<span class="equipped">持用中</span>` : ""} ${cal}${extra}${hint}</span>
      <span class="muted">${it.weight}kg</span>
      ${w && !w.equipped ? `<button data-equip="${it.id}">持用</button>` : ""}
      ${it.usable ? `<button data-use="${it.id}">${it.free ? "吃／喝" : "使用"}</button>` : ""}
      <button data-drop="${it.id}">丟</button>${gun}</li>`;
  }

  // ------------------------------------------------------------------ 戰場
  function renderRaid() {
    S.marketOpen = !!document.querySelector("#location details.market[open]");
    const r = S.game.view(), p = r.player, z = r.zone;
    $("topinfo").innerHTML = `
      ${LLM.enabled() ? `<span class="pill">AI 敘事</span>` : ""}
      <span class="pill">難度 ${esc(r.difficulty)}</span>
      <span class="pill">回合 ${r.turn}／${r.endTurn}</span>
      <span class="pill">存活 ${r.counts.alive}／撤離 ${r.counts.extracted}／死亡 ${r.counts.dead}</span>
      ${z.next ? `<span class="pill warn">縮圈倒數 ${z.nextApplyTurn - r.turn} 回合</span>` : ""}
      ${z.playerInAsh ? `<span class="pill warn">你在火山灰中 −${z.damage}/回合</span>` : ""}
      ${r.bomb ? `<span class="pill danger">🌋 岩漿彈：下回合</span>` : ""}
      ${r.airdrops.length ? `<span class="pill drop">📦 空投 ×${r.airdrops.length}</span>` : ""}`;

    document.body.classList.toggle("in-ash", z.playerInAsh && !r.over);
    if (S.lastHp != null && p.hp < S.lastHp && S.lastGame === S.game) {
      document.body.classList.remove("hurt"); void document.body.offsetWidth; document.body.classList.add("hurt");
    }
    S.lastHp = p.hp; S.lastGame = S.game;

    // 地圖
    const extractAt = {};
    r.extractions.forEach((e) => (extractAt[`${e.x},${e.y}`] = e));
    const inSq = (sq, x, y) => sq && x >= sq.x0 && x < sq.x0 + sq.size && y >= sq.y0 && y < sq.y0 + sq.size;
    const isFinal = (c) => r.final && r.final.x === c.x && r.final.y === c.y;
    S.reach = reachable(r);
    const cellHtml = (c) => {
      const cls = ["cell", c.type];
      if (!inSq(z.current, c.x, c.y)) cls.push("ash");
      else if (z.next && !inSq(z.next, c.x, c.y)) cls.push("doomed");
      else if (z.next) cls.push("in-next");
      if (c.x === p.x && c.y === p.y) cls.push("me");
      const rc = S.reach[`${c.x},${c.y}`];
      if (rc) cls.push("reach", rc.run ? "reach-run" : "reach-go");
      if (isFinal(c)) cls.push("final");
      if (r.intelArea && !r.final && inSq(r.intelArea, c.x, c.y)) cls.push("intel");
      const lava = r.lava.some((l) => l.x === c.x && l.y === c.y);
      if (lava) cls.push("lava");
      else if (r.bomb && inSq(r.bomb, c.x, c.y)) cls.push("bomb-next");
      if (r.airdrops.some((d) => inSq(d.area, c.x, c.y))) cls.push("drop-area");
      const dropHere = r.airdrops.some((d) => d.x === c.x && d.y === c.y);
      const ex = extractAt[`${c.x},${c.y}`];
      const vs = r.knownVehicles.filter((v) => v.x === c.x && v.y === c.y);
      const feat = r.cellFeatures.find((f) => f.x === c.x && f.y === c.y);
      const icons = (lava ? "🌋" : "") + (dropHere ? "📦" : "") + (feat?.market ? "🛒" : "") + (feat?.vending || "") + (ex ? EXTRACT_ICON[ex.id] || "⛴" : "") + (isFinal(c) ? "★" : "") + (c.corpse ? "💀" : "") + vs.map((v) => VEHICLE_ICON[v.type] || "🚗").join("");
      const seen = r.intuition[`${c.x},${c.y}`];
      const tip = [`${c.coord} ${c.name}`, c.label, rc ? `點一下：${rc.label}` : "", ex ? `撤離點：${ex.name}（${ex.requirement}）${ex.open ? "" : "【已關閉】"}` : "",
        vs.length ? `載具：${vs.map((v) => v.name).join("、")}` : "",
        lava ? "熔岩格：暫時不能通過" : r.bomb && inSq(r.bomb, c.x, c.y) ? "⚠ 下回合岩漿彈會落在這裡（室內可以躲過）" : "",
        dropHere ? "📦 空投箱" : r.airdrops.some((d) => inSq(d.area, c.x, c.y)) ? "空投落在這一帶（走近才看得到確切位置）" : "",
        seen ? `直覺：${seen.join("、") || "空的"}` : ""].filter(Boolean).join("\n");
      return `<div class="${cls.join(" ")}" data-x="${c.x}" data-y="${c.y}" title="${esc(tip)}">
        <span class="icons">${icons}</span><span class="nm">${esc(c.name)}</span>${c.x === p.x && c.y === p.y ? `<span class="you">📍 你</span>` : ""}
        <span class="tp">${esc(c.label)}</span><span class="dots">${"●".repeat(c.left)}${"○".repeat(c.searched)}</span></div>`;
    };
    const byPos = {};
    r.cells.forEach((c) => (byPos[`${c.x},${c.y}`] = c));
    let html = `<div class="axis corner"></div>` + "ABCDEFG".split("").map((L) => `<div class="axis col">${L}</div>`).join("");
    for (let y = 0; y < 7; y++) {
      html += `<div class="axis row">${y + 1}</div>`;
      for (let x = 0; x < 7; x++) html += cellHtml(byPos[`${x},${y}`]);
    }
    $("map").innerHTML = html;

    // 狀態
    $("status").innerHTML = `<h2>${esc(p.professionName)} <span class="muted small">${esc(p.passive)}</span></h2>
      <div class="stat-row"><span>HP</span><span>${p.hp}/${p.maxHp}</span></div>
      <div class="bar hp"><i style="width:${(p.hp / p.maxHp) * 100}%"></i></div>
      <div class="stat-row"><span>體力</span><span>${p.stamina}/${p.maxStamina}</span></div>
      <div class="bar st"><i style="width:${(p.stamina / p.maxStamina) * 100}%"></i></div>
      <div class="stat-row"><span>負重</span><span class="${p.weight > p.weightLimit ? "over" : ""}">${p.weight} / ${p.weightLimit} kg</span></div>
      <div class="stat-row"><span>背包</span><span>${p.slotsUsed} / ${p.capacity} 格</span></div>
      <div class="stat-row"><span>🎒 ${p.backpack ? `${esc(p.backpack.name)}（${p.backpack.capacity} 格）` : "沒有背包（10 格）"}</span>
        ${p.backpack ? `<button class="mini" data-drop="${p.backpack.id}" title="卸下背包會留在地上">卸下</button>` : ""}</div>
      ${p.vehicle ? `<div class="stat-row vehicle-on"><span>🚗 駕駛中：${esc(p.vehicle.name)}　${p.vehicle.fuel !== null ? `油 ${p.vehicle.fuel}/${p.vehicle.fuelMax}` : "免油"}</span>
        <button class="mini" data-exit="1" ${r.combat ? "disabled" : ""}>下車</button></div>` : ""}
      ${p.oxygenTurns ? `<div class="stat-row"><span>氧氣</span><span>${p.oxygenTurns} 回合</span></div>` : ""}
      ${p.fractured ? `<div class="stat-row bleed"><span>🦴 骨折</span><span>不能跑，軍用醫療箱可治</span></div>` : ""}
      ${p.inRuin ? `<div class="stat-row vehicle-on"><span>🧱 躲在廢墟裡</span><span>不會被發現，下回合自動出來</span></div>` : ""}
      ${p.bleeding ? `<div class="stat-row bleed"><span>🩸 流血中</span><span>每回合 −4，用繃帶止血</span></div>` : ""}
      <div class="weapon-line">🗡 ${esc(p.weapon.name)}${p.weapon.loaded != null ? `（彈匣 ${p.weapon.loaded}/${p.weapon.mag}）` : ""}${p.weapon.auto ? " <span class=\"muted\">自動</span>" : ""}
        ${p.weapon.bash ? `<span class="warn">（沒裝子彈，只能拿來敲）</span>` : ""}</div>
      ${p.armor.length ? `<div class="weapon-line muted">🛡 ${p.armor.map(esc).join("、")}</div>` : ""}`;

    // 人物與戰鬥
    renderPeople(r);

    // 所在地
    const loc = r.location;
    $("location").innerHTML = `<h2><span class="coord">${loc.coord}</span> ${esc(loc.name)} <span class="muted small">${esc(loc.label)}｜可搜 ${loc.searchesLeft}/${loc.searchLimit}</span></h2>
      <div class="desc-box">${esc(loc.description)}</div>
      ${loc.locked && loc.searchesLeft ? `<div class="alert">🔒 金庫門鎖住了：要帶<b>撬棍</b>（商店、黑市有賣）或用<b>工程師</b>才能搜刮這裡。</div>` : ""}
      ${r.playerInBomb ? `<div class="alert ${r.playerIndoor ? "safe" : ""}">${r.playerIndoor ? "🏠 你在岩漿彈紅區裡，但待在室內可以躲過。" : "🌋 下回合岩漿彈會落在這裡！快離開紅區或躲進室內（車站、商場、醫院……）。"}</div>` : ""}
      ${r.ruin ? `<div class="alert feature">🧱 廢墟：躲 1 回合，不會被發現、岩漿彈和火山灰都傷不到你（10% 機率餘震崩塌）。
        ${r.ruin.canHide ? `<button data-hide-ruin="1">躲進廢墟（1 回合）</button>` : p.inRuin ? "" : `<span class="muted">${r.ruin.cooldown ? `還要 ${r.ruin.cooldown} 回合才能再躲` : "現在不能躲"}</span>`}</div>` : ""}
      ${r.vending ? `<div class="alert feature">${r.vending.icon} ${esc(r.vending.name)}${r.vending.broken ? "（已經被敲爛了）" : `：${r.vending.price} 金幣一次，只收金幣。
        <span class="row"><button data-vend="1" ${r.combat || p.gold < r.vending.price ? "disabled" : ""}>投幣（${r.vending.price} 金幣）</button>
        <button data-smash="1" ${r.combat || !r.vending.hasMelee ? "disabled" : ""} title="需要近戰武器；噪音很大">敲爛它</button></span>`}</div>` : ""}
      ${r.market ? `<details class="market"><summary>🛒 黑市商人（買賣不佔回合）｜你可付款的金幣＋財物：${r.market.wealth}</summary>
        <div class="market-cols"><div><h4>買（原價 150%，可用財物付款、會找零）</h4><ul class="list">${r.market.stock.map((m) =>
          `<li><span class="name">${esc(m.name)}${m.qty > 1 ? `（${m.qty} 發）` : ""}</span><span class="price">${m.price}</span><button data-mbuy="${m.id}" ${r.market.wealth < m.price ? "disabled" : ""}>買</button></li>`).join("")}</ul></div>
        <div><h4>賣（價值 40%，只收裝備）</h4><ul class="list">${r.market.sell.map((m) =>
          `<li><span class="name">${esc(m.name)}</span><span class="price">${m.each * m.unit}</span><button data-msell="${m.id}" data-unit="${m.unit}">賣${m.unit > 1 ? "一匣" : ""}</button></li>`).join("") || `<li class="muted">沒有可以賣的裝備</li>`}</ul></div></div></details>` : ""}
      ${r.airdropHere ? `<div class="alert drop">📦 空投箱就在這裡！<button data-open-drop="1" ${r.combat ? "disabled" : ""}>撬開空投（1 回合）</button></div>` : ""}
      ${loc.extraction ? `<p>🚩 撤離點：<b>${esc(loc.extraction.name)}</b>（${esc(loc.extraction.requirement)}）${p.extractProgress ? `｜等待中 ${p.extractProgress}` : ""}</p>` : ""}
      ${loc.corpses.length ? `<p class="muted">💀 這裡有 ${loc.corpses.length} 具屍體。</p>` : ""}
      ${loc.vehicles.map((v) => `<div class="stat-row vehicle-here"><span>${VEHICLE_ICON[v.type] || "🚗"} ${esc(v.name)}${v.fuel !== null ? `（油 ${v.fuel}/${v.fuelMax}）` : "（免油）"}${v.occupied ? "（有人）" : ""}</span>
        ${!p.vehicle && !v.occupied ? `<button class="mini go" data-enter="${v.id}" ${r.combat ? "disabled" : ""}>上車</button>` : ""}</div>`).join("")}
      <h3>地上（拾取不佔回合）</h3>
      <ul class="list">${loc.ground.map((g) => `<li><span class="name r-${g.rarity}">${esc(g.name)} ${g.category === "ammo" ? esc(magText(g.mags, g.loose)) : `×${g.qty}`}</span>
        ${g.capacity ? `<span class="tag">${g.capacity} 格</span>` : g.caliber ? `<span class="tag">${esc(g.caliber)}</span>` : ""}<span class="muted">${g.weight}kg</span><button data-pick="${g.id}">${g.capacity ? "換上" : "拾取"}</button></li>`).join("") || `<li class="muted">沒有東西</li>`}</ul>`;

    if (S.marketOpen) document.querySelector("#location details.market")?.setAttribute("open", "");

    // 背包
    $("inventory").innerHTML = `<h2>背包 <span class="muted small">💰 ${p.gold}</span></h2>
      <ul class="list">${p.inventory.map(invRow).join("") || `<li class="muted">空空如也</li>`}</ul>`;

    // 按鈕
    // 上車後只剩載具的選項（步行／跑步鎖住），可以選這回合要走幾格
    const prevMode = $("move-mode").value;
    $("move-mode").innerHTML = p.vehicle
      ? Array.from({ length: p.vehicleSteps }, (_, i) => p.vehicleSteps - i)
          .map((k) => `<option value="vehicle:${k}">${esc(p.vehicle.name)}：走 ${k} 格</option>`).join("")
      : `<option value="walk">步行 1 格</option><option value="run" ${p.canRun ? "" : "disabled"}>跑步 2 格</option>`;
    if ([...$("move-mode").options].some((o) => o.value === prevMode && !o.disabled)) $("move-mode").value = prevMode;
    $("btn-skill").textContent = `技能：${p.skill.name}`;
    $("btn-skill").disabled = p.skill.used;
    $("btn-skill").title = p.skill.used ? "這場已經用過了" : `${p.skill.text}（每場一次，不佔回合）`;
    const fighting = !!r.combat;
    for (const b of document.querySelectorAll("#actions .btns button")) {
      if (["search", "rest", "extract"].includes(b.dataset.act)) b.disabled = fighting;
    }
    $("btn-search").disabled = fighting || !loc.searchesLeft || loc.locked;
    $("btn-search-all").disabled = fighting || loc.searchesLeft < 2 || loc.locked;
    if (fighting && ["intuition", "shortcut", "modify"].includes(p.skill.id)) $("btn-skill").disabled = true;
    $("btn-observe").textContent = fighting ? "防守" : "觀察（躲藏）";
    for (const b of document.querySelectorAll("#actions .dpad button")) b.title = fighting ? "戰鬥中移動 = 嘗試逃跑" : "";
    const ft = $("free-text");
    const tt = S.talkTarget && S.game.actors[S.talkTarget];
    if (tt && (tt.status !== "alive" || !r.people.concat(r.combat || []).some((o) => o.id === tt.id))) S.talkTarget = null;
    ft.classList.toggle("hidden", !LLM.enabled() && !S.talkTarget);
    ft.classList.toggle("talking", !!S.talkTarget);
    let chip = $("talk-chip");
    if (!chip) { chip = document.createElement("div"); chip.id = "talk-chip"; ft.parentNode.insertBefore(chip, ft); chip.addEventListener("click", () => { S.talkTarget = null; renderRaid(); }); }
    chip.classList.toggle("hidden", !S.talkTarget);
    if (S.talkTarget) chip.innerHTML = `<span>💬 正在和 <b>${esc(S.game.actors[S.talkTarget].name)}</b> 說話，打的字都會說給對方聽。</span><button class="mini">結束對話（Esc）</button>`;
    ft.disabled = S.parsing;
    ft.dataset.ph = ft.dataset.ph || ft.placeholder;
    ft.placeholder = S.parsing ? (S.talkTarget ? "🤖 對方正在想怎麼回你……" : "🤖 AI 正在理解你的指令……（約 5～20 秒）")
      : S.talkTarget ? `💬 對${S.game.actors[S.talkTarget].name}說什麼？（Enter 送出，Esc 取消）` : ft.dataset.ph;
    ft.classList.toggle("thinking", !!S.parsing);

    // 戰況
    $("log").innerHTML = r.log.map((l) => `<div class="${l.kind}"><span class="t">T${l.turn}</span>${esc(l.text)}</div>`).join("");
    $("log").scrollTop = $("log").scrollHeight;

    if (r.over) settle(r);
  }

  // 一場結束：寫回金庫、清掉進行中的場次、顯示結算與《霧港日報》
  function settle(r) {
    const res = r.result, g = S.game;
    if (!res.settlement) {
      S.profile = SH.load();
      res.settlement = SH.applyResult(S.profile, res);
      SH.save(S.profile);
      SH.saveRaid(null);
    }
    if (!$("modal").classList.contains("hidden")) return; // 已經開著（例如敘事晚到又重畫）
    $("modal-box").innerHTML = `<h2>${res.outcome === "extracted" ? "🚁 撤離成功" : "💀 你倒下了"}</h2>
      <p>${res.outcome === "extracted" ? `從 ${esc(res.point)} 撤離，帶回財物價值 ${res.totalValue} 金幣。` : `${esc(res.cause)}（第 ${res.turn} 回合）。`}</p>
      <ul>${res.settlement.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>
      <div class="report" id="report"><div class="mast">霧 港 日 報</div><p>${LLM.enabled() ? "記者撰稿中……" : ""}</p></div>
      <button class="primary" id="back-home">回到安全屋</button>`;
    $("modal").classList.remove("hidden");
    $("back-home").onclick = () => { $("modal").classList.add("hidden"); goSafehouse(); };

    const showReport = (rep) => {
      if (S.game !== g) return;
      $("report").innerHTML = `<div class="mast">霧 港 日 報</div><h3>${esc(rep.title)}</h3><p>${esc(rep.body)}</p>`;
    };
    if (!LLM.enabled()) return showReport(LLM.templateReport(g));
    LLM.report(g).catch(() => new Promise((r) => setTimeout(r, 1500)).then(() => LLM.report(g))) // 失敗再試一次
      .then(showReport).catch((e) => { console.warn("日報失敗：", e.message); showReport(LLM.templateReport(g)); });
  }

  // 把晚到的敘事插回它所屬的回合
  function addStory(g, turn, text) {
    const at = g.log.findIndex((e) => e.turn > turn);
    const entry = { turn, text, kind: "story" };
    if (at < 0) g.log.push(entry); else g.log.splice(at, 0, entry);
    if (S.game === g) {
      if (!g.over) SH.saveRaid(g);
      renderRaid();
    }
  }

  // 每回合結算後，非同步請 LLM 補一段臨場敘事；失敗就算了，不影響遊戲
  function requestStory(g, turn) {
    if (!LLM.enabled()) return;
    const events = g.log.filter((e) => e.turn === turn && e.kind !== "story" && e.kind !== "you" && e.kind !== "talk").map((e) => e.text);
    if (!events.length) return;
    LLM.narrate(g, turn, events).then((t) => t && addStory(g, turn, t)).catch((e) => console.warn("敘事失敗：", e.message));
  }

  // 每個會改變戰場的操作都存檔，重新整理頁面可以接著玩
  function play(fn) {
    run(() => {
      const g = S.game, before = g.turn;
      fn(g);
      if (!g.over) SH.saveRaid(g);
      renderRaid();
      if (g.turn > before || g.over) requestStory(g, before);
    });
  }
  const act = (action) => { if (action.type !== "talk") S.talkTarget = null; return play((g) => g.act(action)); };

  // 自由行動：LLM 只把文字翻成動作，能不能做由引擎決定
  /** 對話：LLM 扮演對方並判讀語氣；送禮、交易、停火與否由引擎決定。 */
  async function talkTo(id, message) {
    const g = S.game;
    const o = g.actors[id], per = window.FH_DATA.settings.talk.per_turn;
    if (o && !g.player.combat && o.talkTurn === g.turn && (o.talkCount || 0) >= per) {
      S.talkTarget = null; $("free-text").value = ""; renderRaid();
      return toast(`${o.name}不耐煩地揮揮手：先做點什麼再說吧。（每回合最多對同一個人說 ${per} 句）已結束對話，現在輸入的是一般行動。`);
    }
    S.parsing = true; S.talkTarget = id;
    $("free-text").value = "";
    renderRaid();
    try {
      let res;
      try { res = LLM.enabled() ? await LLM.talk(g, id, message) : LLM.templateTalk(g, id, message); }
      catch (e) { toast(/\b(503|429)\b/.test(e.message) ? "AI 忙線中，這句先用簡易對話回應。" : "AI 沒回應，改用簡易對話：" + e.message); res = LLM.templateTalk(g, id, message); }
      if (S.game !== g || g.over) return;
      S.parsing = false;
      act({ type: "talk", target: id, message, ...res });
      if (g.player.combat && g.player.combat !== id) S.talkTarget = null;
    } finally {
      S.parsing = false;
      if (S.game === g) { renderRaid(); $("free-text").focus(); }
    }
  }

  async function freeText(text) {
    const g = S.game;
    if (S.talkTarget) return talkTo(S.talkTarget, text);
    S.parsing = true;
    $("free-text").value = "";
    renderRaid();
    try {
      const res = await LLM.parse(g, text);
      if (S.game !== g || g.over) return;
      g.log.push({ turn: g.turn, text: `你：「${text}」→ ${res.ok ? res.reply || "照做" : res.reason || res.reply || "做不到"}`, kind: "you" });
      if (!res.ok) { renderRaid(); return toast(res.reason || res.reply || "這個版本還做不到。"); }
      const a = res.action;
      if (a.type === "talk") { S.parsing = false; return talkTo(a.target, a.message); }
      if (a.type === "pickup") play((x) => x.pickup(a.item_id));
      else if (a.type === "drop") play((x) => x.drop(a.item_id, 1));
      else act(a);
    } catch (e) {
      toast(/\b(503|429)\b/.test(e.message) ? "AI 現在太多人用、忙線中，等幾秒再試，或先用按鈕操作。" : "AI 解析失敗：" + e.message + "（可以改用按鈕操作）");
    } finally {
      S.parsing = false;
      if (S.game === g) renderRaid();
    }
  }

  $("free-text").addEventListener("keydown", (e) => {
    if (e.key === "Escape" && S.talkTarget) { S.talkTarget = null; e.target.value = ""; e.target.blur(); return renderRaid(); }
    if (e.key !== "Enter" || e.isComposing) return; // isComposing：中文輸入法選字時的 Enter 不送出
    const text = e.target.value.trim();
    if (text && S.game && !S.game.over && !S.parsing) freeText(text);
  });
  function move(dir) {
    const [mode, steps] = $("move-mode").value.split(":");
    act({ type: "move", direction: dir, mode, ...(steps ? { steps: Number(steps) } : {}) });
  }

  /** 這回合點得到的格子：步行 1 格、跑步 2 格、載具依車種（遇到公園、山區就停）。 */
  function reachable(r) {
    const p = r.player, out = {};
    if (r.combat) return out;
    const byPos = {};
    r.cells.forEach((c) => (byPos[`${c.x},${c.y}`] = c));
    const max = p.vehicle ? p.vehicleSteps : p.canRun ? 2 : 1;
    for (const [dir, [dx, dy]] of Object.entries({ N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] })) {
      for (let k = 1; k <= max; k++) {
        const c = byPos[`${p.x + dx * k},${p.y + dy * k}`];
        if (!c || (p.vehicle && !c.vehicleOk) || r.lava.some((l) => l.x === c.x && l.y === c.y)) break;
        const run = !p.vehicle && k === 2;
        out[`${c.x},${c.y}`] = { dir, steps: k, run,
          label: p.vehicle ? `${p.vehicle.name}走 ${k} 格到這裡` : run ? "跑步 2 格到這裡" : "走到這裡" };
      }
    }
    return out;
  }

  $("actions").addEventListener("click", (e) => {
    const { dir, act: a } = e.target.dataset;
    if (dir) move(dir);
    if (a) act({ type: a });
  });

  $("map").addEventListener("click", (e) => {
    const cell = e.target.closest(".cell.reach");
    if (!cell || !S.game || !S.reach) return;
    const rc = S.reach[`${cell.dataset.x},${cell.dataset.y}`];
    if (!rc) return;
    const mode = S.game.player.vehicleId ? "vehicle" : rc.run ? "run" : "walk";
    act({ type: "move", direction: rc.dir, mode, steps: rc.steps });
  });

  $("raid").addEventListener("click", (e) => {
    const { pick, use, drop, attack, flee, load, unload, equip, enter, exit, openDrop } = e.target.dataset;
    if (openDrop) act({ type: "open_airdrop" });
    const ds = e.target.dataset;
    if (ds.hideRuin) act({ type: "hide_ruin" });
    if (ds.vend) act({ type: "vend" });
    if (ds.smash) act({ type: "smash_vending" });
    if (ds.mbuy) play((g) => g.marketBuy(ds.mbuy));
    if (ds.msell) play((g) => g.marketSell(ds.msell, Number(ds.unit) || 1));
    if (enter) act({ type: "enter_vehicle", vehicle_id: enter });
    if (exit) act({ type: "exit_vehicle" });
    if (attack) act({ type: "attack", target: attack });
    if (flee) act({ type: "flee" });
    if (ds.talk) { S.talkTarget = S.talkTarget === ds.talk ? null : ds.talk; renderRaid(); if (S.talkTarget) $("free-text").focus(); }
    if (load) act({ type: "load", item_id: load });
    if (unload) act({ type: "unload", item_id: unload });
    if (equip) play((g) => g.equip(g.player, equip));
    if (pick) play((g) => g.pickup(pick));
    if (drop) {
      const it = window.FH.item(drop);
      play((g) => g.drop(drop, it.category === "ammo" ? it.effects.rounds : 1)); // 子彈一次丟一匣
    }
    if (use) act({ type: "use", item_id: use });
  });

  $("btn-abandon").onclick = () => {
    if (confirm("放棄這一場視同死亡，身上的東西都會掉。確定？")) play((g) => g.abandon());
  };

  document.addEventListener("keydown", (e) => {
    if (!$("tutorial").classList.contains("hidden")) {
      if (e.key === "ArrowRight") $("tut-next").click();
      else if (e.key === "ArrowLeft" && tutPage > 0) showTutorial(tutPage - 1);
      else if (e.key === "Escape") closeTutorial();
      return;
    }
    if (!S.game || S.game.over || e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    const keys = { ArrowUp: "N", w: "N", ArrowDown: "S", s: "S", ArrowLeft: "W", a: "W", ArrowRight: "E", d: "E" };
    if (keys[e.key]) { e.preventDefault(); move(keys[e.key]); }
    else if (e.key === "f") act({ type: S.game.player.combat ? "attack" : "search" });
    else if (e.key === "g") act({ type: "search_all" });
    else if (e.key === "r") act({ type: "rest" });
    else if (e.key === "e") act({ type: "extract" });
  });

  // ------------------------------------------------------------------ 教學
  const TUTORIAL = [
    ["目標：活著撤離", `
      <p>霧港市北邊的屯岳火山爆發了。你有 <b>34 回合</b>，在城裡搜刮值錢的東西，然後從撤離點離開。</p>
      <ul>
        <li><b>撤離成功</b>：背包裡的「財物」（金幣、名錶、筆電、金條……）存進安全屋金庫。武器、彈藥、藥品帶不出來。</li>
        <li><b>死亡</b>：身上所有東西都掉在原地，只剩保險理賠的金幣。</li>
        <li>核心取捨：<b>多搜一點，還是先撤保命？</b></li>
      </ul>`],
    ["安全屋：出發準備", `
      <ul>
        <li><b>商店</b>：用金幣買裝備，下一場會帶進去。每場也會免費拿到職業的初始裝備，所以金幣花光也能出發。</li>
        <li><b>職業</b>：拾荒者（多搜一張、背包大）、外送員（有機車）、警察（手槍＋防彈背心）。</li>
        <li><b>難度</b>：簡單／中／難，撤離時財物價值 ×1.0／×1.2／×1.5，但敵人越多、越兇。</li>
        <li><b>帶金幣進場</b>：撤離點「北郊機場」要付 300 金幣；死掉金幣也會掉。</li>
        <li><b>保險</b>：只保金幣，死亡時退回一部分。</li>
        <li><b>設施升級</b>：用金幣和 💎 鑽石升級商店（軍規武器）、保險櫃台（高額險）、金庫（容量）、情報室（開局知道最終撤離點區域），也能解鎖狙擊手、醫生、工程師。鑽石要從霧港帶出來：中央銀行金庫、雲頂大樓的保全隊長身上都有。</li>
      </ul>`],
    ["移動與搜刮", `
      <ul>
        <li>方向鍵／<kbd>WASD</kbd> 或點地圖上相鄰的格子移動。步行 1 格，跑步 2 格（負重超過 20kg 不能跑）。</li>
        <li>地圖上方是 <b>A～G</b>、左邊是 <b>1～7</b>，例如中央車站在 C3。綠色虛線框是這回合走得到的格子，直接點就會過去。</li>
        <li><b>快速搜刮</b>（<kbd>F</kbd>）：1 回合翻一次。每格最多 3 次（廢墟 1 次），格子下方的 ●○ 是剩餘次數。</li>
        <li><b>徹底搜刮</b>（<kbd>G</kbd>）：花 2 回合把這格剩下的全部翻出來，比一次一次搜省 1 回合。但翻找時比較容易被發現，有人打過來會被打斷。</li>
        <li>搜到的東西在「地上」，拾取不佔回合。</li>
        <li>背包有<b>格數</b>和<b>負重</b>兩個限制。超過負重上限就走不動，要丟東西。</li>
        <li>沒背包 10 格；<b>小背包 16 格、中背包 24 格、大背包 32 格</b>。地上的背包按「換上」，裡面的東西直接搬過去，舊背包留在地上。換成較小的背包時，裝不下就要先丟東西。</li>
        <li>罐頭、能量飲料、水不佔回合，除了體力也會補一點血（能量飲料最多）。</li>
        <li><kbd>R</kbd> 休息回體力。罐頭、能量飲料不佔回合；繃帶、急救包要花 1 回合。</li>
        <li><b>載具</b>：一回合可以走好幾格（腳踏車 2 格、機車 3 格），在移動選單選要走幾格，或直接點地圖上的格子。出生點附近一定停著一台腳踏車或機車。地圖上的 🚲🛵🚗🚐🚌🚙 是你看過的載具，走到那格按「上車」（上下車不佔回合）。載重比較高，但引擎聲會被聽到；公園和山區開不進去。</li>
      </ul>`],
    ["火山灰與撤離點", `
      <ul>
        <li>第 10 回合起火山灰縮圈：地圖<b>橘框</b>的格子即將被覆蓋，<b>灰色斜線</b>的格子待在裡面每回合扣血，這時畫面四周會<b>閃紅框</b>。面具可以減傷。</li>
        <li>撤離點（站上去按 <kbd>E</kbd>）：⛵ 舊港碼頭（無條件）、✈ 北郊機場（300 金幣）、🚇 中央車站（鑰匙卡）、⛴ 南岸渡口（連續等 2 回合）、🚁 雲頂大樓（第 20 回合後＋信號彈）。</li>
        <li>撤離點被火山灰蓋住就關閉。第 26 回合會公布 ★ <b>最終撤離點</b>。</li>
        <li>🌋 <b>岩漿彈</b>：第 8 回合起每 5 回合一次，前一回合會公告 2×2 的<b>紅區</b>。待在紅區外，或躲進室內（車站、商場、醫院……）就不會被打中；車內、防火毯可以減半。被炸的格子可能變成<b>熔岩格</b>，2 回合內不能通過。</li>
        <li>📦 <b>空投</b>：第 12、24 回合各一次，地圖上<b>紫色框</b>是大概位置，走到附近會看到紅煙標出確切的格子。裡面一定有史詩以上的裝備，但其他倖存者也會去搶。</li>
      </ul>`],
    ["城裡的人與設施", `
      <ul>
        <li>💬 <b>對話</b>：遇到人可以按「對話」直接打字跟對方說話——安撫、威脅、送東西、提議交換（「我用繃帶換你的子彈」），打起來也可以「談判」停火。打起來以前說話不佔回合（每人每回合 2 句），戰鬥中談判會用掉這回合。對方好感夠高就不會再攻擊你，但小心「背叛者」。野狗聽不懂人話，保全隊長不可能被說服。</li>
        <li>🧱 <b>廢墟</b>：按「躲進廢墟」躲 1 回合，不會被發現、岩漿彈和火山灰都傷不到你。同一個廢墟要隔 3 回合才能再躲，10% 機率餘震崩塌（可能骨折，骨折就不能跑）。</li>
        <li>🥤💊 <b>販賣機</b>（車站、醫院）：只收金幣，偶爾會卡住或吃錢；拿近戰武器可以直接敲爛，但很大聲。🛒 <b>黑市</b>（中央車站、西町商圈、師範夜市）：用金幣或財物買裝備，也收購裝備，撤離前可以把槍賣掉換錢。</li>
      </ul>`],
    ["遭遇：觀察與聲音", `
      <ul>
        <li>城裡還有 <b>7 名倖存者</b>和各種 NPC（遊蕩者、野狗、暴徒、軍事區的殘兵、雲頂大樓的保全隊長）。</li>
        <li>每回合結束時，<b>同一格</b>的人會互相判定有沒有發現對方。被發現的人會出現在「這裡的人」。</li>
        <li><b>觀察（躲藏）</b>：這回合躲起來，比較不容易被發現、比較容易發現別人，還會看到<b>相鄰格</b>的人影和載具。</li>
        <li>注意戰況裡的<b>聲音線索</b>（藍字），例如「從東北方傳來清楚的槍聲」。戰鬥和引擎都會被聽到，掠奪者會循聲過來。</li>
        <li>只有你發現對方時可以<b>偷襲</b>（先手、命中 +20%）；被別人先發現，可能會被偷襲。</li>
      </ul>`],
    ["戰鬥", `
      <ul>
        <li>進入戰鬥後，每回合選：<b>攻擊</b>（<kbd>F</kbd>）、<b>逃跑</b>（或按方向鍵）、用藥、裝填。</li>
        <li>傷害先被<b>盾牌</b>（木板、鋁盾）吸收，盾牌壞了才打到身上，再由<b>防彈背心</b>減傷。頭盔降低被爆頭的機率。</li>
        <li>被槍或刀打中可能<b>流血</b>，每回合 −4 HP，用繃帶止血。</li>
        <li>逃跑成功會跑到相鄰格，但有一半機率慌亂中掉一半東西。跑得比對方快、或在車上比較容易逃。</li>
        <li>打倒對方後，他的東西會散在地上，可以撿。</li>
      </ul>`],
    ["職業技能與戰術道具", `
      <ul>
        <li>每個職業有一個<b>技能</b>（按「技能」，每場一次、不佔回合）：</li>
        <li>拾荒者【直覺】看到相鄰格的物品；外送員【抄小路】這回合移動沒聲音、不會被發現；警察【舉起手來】讓 C～A 級 NPC 連同夥投降、丟下東西；狙擊手【一擊必殺】下一擊必中、傷害 ×2；醫生【急救手術】回 60 HP、止血、治骨折；工程師【改裝】載具這場 +1 格、加滿油。</li>
        <li>被動：狙擊手狙擊命中 +15%、醫生醫療用品效果 +50%、工程師不用撬棍就能開<b>中央銀行金庫</b>（其他人要帶撬棍）。</li>
        <li>戰術道具（搜刮或黑市）：📦 <b>大型紙箱</b>躲 2 回合、💨 <b>煙霧彈</b>戰鬥中保證逃跑、💥 <b>閃光彈</b>讓對方一回合動不了、💉 <b>嗎啡</b> 3 回合減傷且流血不扣血。</li>
      </ul>`],
    ["槍與子彈", `
      <ul>
        <li><b>槍要先裝填才能開槍！</b>帶進場的槍會先幫你裝好一個彈匣；撿到的槍要按槍底下的「裝填」。</li>
        <li>每把槍都有標註<b>適用彈種</b>：手槍用 9mm、霰彈槍用 12 號、步槍用 5.56、狙擊槍用 7.62。子彈以<b>彈匣</b>為單位，一匣佔一格。</li>
        <li>裝進槍的彈匣會從背包扣掉。「換彈匣」會把舊的退回、裝上新的；「卸下彈匣」把子彈收回背包。不打仗時不佔回合，戰鬥中會用掉一回合。</li>
        <li>沒子彈的槍只能拿來敲（傷害低）。</li>
        <li>預設會自動用最強的武器。想指定就按武器旁的「持用」。</li>
      </ul>
      <p class="muted">準備好了就從安全屋出發吧。這份教學隨時可以從右上角的「📖 教學」打開。</p>`],
  ];
  let tutPage = 0;
  function showTutorial(page = 0) {
    tutPage = Math.max(0, Math.min(page, TUTORIAL.length - 1));
    const [title, body] = TUTORIAL[tutPage];
    $("tut-title").textContent = title;
    $("tut-page").textContent = `${tutPage + 1} / ${TUTORIAL.length}`;
    $("tut-body").innerHTML = body;
    $("tut-prev").disabled = tutPage === 0;
    $("tut-next").textContent = tutPage === TUTORIAL.length - 1 ? "開始玩 ✔" : "下一頁 ▶";
    $("tutorial").classList.remove("hidden");
  }
  function closeTutorial() {
    $("tutorial").classList.add("hidden");
    try { localStorage.setItem("fogharbor.tutorialSeen", "1"); } catch { /* 無痕模式等情況存不了也沒關係 */ }
  }
  $("btn-tutorial").onclick = () => showTutorial(0);
  $("tut-prev").onclick = () => showTutorial(tutPage - 1);
  $("tut-next").onclick = () => (tutPage === TUTORIAL.length - 1 ? closeTutorial() : showTutorial(tutPage + 1));
  $("tut-close").onclick = closeTutorial;

  // ------------------------------------------------------------------ 開始
  // 網址加 ?llm=Worker網址 可以在自己的瀏覽器打開 AI（不用改 config.js）；?llm=off 關掉
  const llmParam = new URLSearchParams(location.search).get("llm");
  if (llmParam !== null) {
    LLM.setEndpoint(llmParam === "off" ? "" : llmParam);
    history.replaceState(null, "", location.pathname);
  }

  // 有進行中的場次就接著玩
  S.profile = SH.load();
  S.game = SH.loadRaid();
  if (S.game) { show("raid"); renderRaid(); } else goSafehouse();
  let tutorialSeen = false;
  try { tutorialSeen = !!localStorage.getItem("fogharbor.tutorialSeen"); } catch { /* 忽略 */ }
  if (!tutorialSeen) showTutorial(0);
})();
