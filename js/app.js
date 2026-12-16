// 霧港撤離：畫面。所有判定都交給 engine.js，這裡只負責顯示與接收操作。
(function () {
  "use strict";
  const { ActionError, safehouse: SH, llm: LLM } = window.FH;
  const D = window.FH_DATA;
  const S = { profile: null, game: null };
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const EXTRACT_ICON = { old_dock: "⛵", airport: "✈", metro: "🚇", ferry: "⛴", heli: "🚁" };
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
    $("topinfo").innerHTML = `<span class="pill">安全屋</span><span class="pill">💰 ${p.gold}</span>`;
    $("sh-gold").textContent = p.gold;
    $("sh-vault-weight").textContent = `${SH.vaultWeight(p)} / ${D.settings.vault.item_weight_cap}`;
    $("sh-vault").innerHTML = p.vault.length
      ? p.vault.map((v) => `<li><span class="name">${esc(itemName(v.item_id))} ×${v.qty}</span>
          <span class="muted">${window.FH.item(v.item_id).value * v.qty}</span><button data-sell="${v.item_id}">賣 1</button></li>`).join("")
      : `<li class="muted">還沒有財物，去霧港搜刮吧。</li>`;
    const stash = p.stash.map((s) => `<li><span class="name">${esc(itemName(s.item_id))} ×${s.qty}</span><button data-sell="${s.item_id}">退 1</button></li>`);
    p.stashVehicles.forEach((v) => stash.push(`<li><span class="name">${esc(D.vehicles.vehicles[v]?.name || v)}</span></li>`));
    $("sh-stash").innerHTML = stash.join("") || `<li class="muted">無（職業初始裝備每場免費發放）</li>`;

    $("sh-shop").innerHTML = D.shop.map((it) => {
      const locked = it.level > p.levels.shop;
      return `<div class="card"><b>${esc(SH.shopName(it))}${(it.qty || 1) > 1 ? ` ×${it.qty}` : ""}</b>
        <span class="price">${it.price} 金幣</span>
        <button data-buy="${it.id}" ${locked || p.gold < it.price ? "disabled" : ""}>${locked ? `需 Lv${it.level}` : "購買"}</button></div>`;
    }).join("");

    const sel = document.querySelector("input[name=prof]:checked")?.value || p.unlocked[0];
    $("sh-profs").innerHTML = Object.entries(D.professions).map(([id, pr]) => {
      const ok = p.unlocked.includes(id);
      return `<label class="${ok ? "" : "locked"}"><input type="radio" name="prof" value="${id}" ${ok ? "" : "disabled"} ${id === sel ? "checked" : ""}>
        <b>${esc(pr.name)}</b>${ok ? "" : `<span class="tag">💎×${pr.unlock_diamonds} 解鎖</span>`}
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

    $("sh-history").innerHTML = p.history.slice().reverse().map((h, i) =>
      `<li><span class="name">第 ${p.history.length - i} 場：${OUTCOME[h.outcome]}（第 ${h.turn} 回合）</span><span>${h.value ? "+" + h.value : ""}</span></li>`
    ).join("") || `<li class="muted">尚無紀錄</li>`;
  }

  function goSafehouse() {
    S.game = null;
    S.profile = SH.load();
    show("safehouse");
    renderSafehouse();
  }

  $("safehouse").addEventListener("click", (e) => {
    const { buy, sell } = e.target.dataset;
    if (buy) run(() => { toast(SH.buy(S.profile, buy), true); SH.save(S.profile); renderSafehouse(); });
    if (sell) run(() => { toast(SH.sell(S.profile, sell, 1), true); SH.save(S.profile); renderSafehouse(); });
  });

  $("sh-start").onclick = () => run(() => {
    const profession = document.querySelector("input[name=prof]:checked")?.value;
    S.game = SH.startRaid(S.profile, { profession, gold: $("sh-carry").value, insurance: $("sh-ins").value });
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

  // ------------------------------------------------------------------ 戰場
  function renderRaid() {
    const r = S.game.view(), p = r.player, z = r.zone;
    $("topinfo").innerHTML = `
      ${LLM.enabled() ? `<span class="pill">AI 敘事</span>` : ""}
      <span class="pill">回合 ${r.turn}／${r.endTurn}</span>
      <span class="pill">存活 ${r.counts.alive}／撤離 ${r.counts.extracted}／死亡 ${r.counts.dead}</span>
      ${z.next ? `<span class="pill warn">縮圈倒數 ${z.nextApplyTurn - r.turn} 回合</span>` : ""}
      ${z.playerInAsh ? `<span class="pill warn">你在火山灰中 −${z.damage}/回合</span>` : ""}`;

    // 地圖
    const extractAt = {};
    r.extractions.forEach((e) => (extractAt[`${e.x},${e.y}`] = e));
    const inSq = (sq, x, y) => sq && x >= sq.x0 && x < sq.x0 + sq.size && y >= sq.y0 && y < sq.y0 + sq.size;
    const isFinal = (c) => r.final && r.final.x === c.x && r.final.y === c.y;
    $("map").innerHTML = r.cells.sort((a, b) => a.y - b.y || a.x - b.x).map((c) => {
      const cls = ["cell", c.type];
      if (!inSq(z.current, c.x, c.y)) cls.push("ash");
      else if (z.next && !inSq(z.next, c.x, c.y)) cls.push("doomed");
      else if (z.next) cls.push("in-next");
      if (c.x === p.x && c.y === p.y) cls.push("me");
      if (Math.abs(c.x - p.x) + Math.abs(c.y - p.y) === 1) cls.push("adj");
      if (isFinal(c)) cls.push("final");
      const ex = extractAt[`${c.x},${c.y}`];
      const icons = (ex ? EXTRACT_ICON[ex.id] || "⛴" : "") + (isFinal(c) ? "★" : "") + (c.corpse ? "💀" : "");
      const seen = r.intuition[`${c.x},${c.y}`];
      const tip = [c.name, c.label, ex ? `撤離點：${ex.name}（${ex.requirement}）${ex.open ? "" : "【已關閉】"}` : "",
        seen ? `直覺：${seen.join("、") || "空的"}` : ""].filter(Boolean).join("\n");
      return `<div class="${cls.join(" ")}" data-x="${c.x}" data-y="${c.y}" title="${esc(tip)}">
        <span class="icons">${icons}</span><span class="nm">${esc(c.name)}</span>
        <span class="tp">${esc(c.label)}</span><span class="dots">${"●".repeat(c.left)}${"○".repeat(c.searched)}</span></div>`;
    }).join("");

    // 狀態
    $("status").innerHTML = `<h2>${esc(p.professionName)} <span class="muted small">${esc(p.passive)}</span></h2>
      <div class="stat-row"><span>HP</span><span>${p.hp}/${p.maxHp}</span></div>
      <div class="bar hp"><i style="width:${(p.hp / p.maxHp) * 100}%"></i></div>
      <div class="stat-row"><span>體力</span><span>${p.stamina}/${p.maxStamina}</span></div>
      <div class="bar st"><i style="width:${(p.stamina / p.maxStamina) * 100}%"></i></div>
      <div class="stat-row"><span>負重</span><span class="${p.weight > p.weightLimit ? "over" : ""}">${p.weight} / ${p.weightLimit} kg</span></div>
      <div class="stat-row"><span>背包</span><span>${p.slotsUsed} / ${p.capacity} 格</span></div>
      ${p.vehicle ? `<div class="stat-row"><span>${esc(p.vehicle.name)}</span><span>${p.vehicle.fuel !== null ? `油 ${p.vehicle.fuel}/${p.vehicle.fuelMax}` : "免油"}</span></div>` : ""}
      ${p.oxygenTurns ? `<div class="stat-row"><span>氧氣</span><span>${p.oxygenTurns} 回合</span></div>` : ""}`;

    // 所在地
    const loc = r.location;
    $("location").innerHTML = `<h2>${esc(loc.name)} <span class="muted small">${esc(loc.label)}｜可搜 ${loc.searchesLeft}/${loc.searchLimit}</span></h2>
      <div class="desc-box">${esc(loc.description)}</div>
      ${loc.extraction ? `<p>🚩 撤離點：<b>${esc(loc.extraction.name)}</b>（${esc(loc.extraction.requirement)}）${p.extractProgress ? `｜等待中 ${p.extractProgress}` : ""}</p>` : ""}
      ${loc.corpses.length ? `<p class="muted">💀 這裡有 ${loc.corpses.length} 具屍體。</p>` : ""}
      ${loc.vehicles.map((v) => `<p>🛵 ${esc(v.name)}${v.fuel !== null ? `（油 ${v.fuel}/${v.fuelMax}）` : ""}${v.occupied ? "（有人）" : ""}</p>`).join("")}
      <h3>地上（拾取不佔回合）</h3>
      <ul class="list">${loc.ground.map((g) => `<li><span class="name r-${g.rarity}">${esc(g.name)} ×${g.qty}</span>
        <span class="muted">${g.weight}kg</span><button data-pick="${g.id}">拾取</button></li>`).join("") || `<li class="muted">沒有東西</li>`}</ul>`;

    // 背包
    $("inventory").innerHTML = `<h2>背包 <span class="muted small">💰 ${p.gold}</span></h2>
      <ul class="list">${p.inventory.map((it) => `<li><span class="name r-${it.rarity}">${esc(it.name)} ×${it.qty}
        ${it.category === "valuable" ? `<span class="tag">財物 ${it.value * it.qty}</span>` : ""}</span>
        <span class="muted">${it.weight}kg</span>
        ${it.usable ? `<button data-use="${it.id}">${it.free ? "吃／喝" : "使用"}</button>` : ""}
        <button data-drop="${it.id}">丟</button></li>`).join("") || `<li class="muted">空空如也</li>`}</ul>`;

    // 按鈕
    $("move-mode").innerHTML = p.vehicle
      ? `<option value="vehicle">${esc(p.vehicle.name)}</option>`
      : `<option value="walk">步行</option><option value="run" ${p.canRun ? "" : "disabled"}>跑步</option>`;
    $("btn-skill").textContent = `技能：${p.skill.name}`;
    $("btn-skill").disabled = p.skill.used;
    $("btn-vehicle").textContent = p.vehicle ? "下車" : "上車";
    $("btn-vehicle").disabled = !p.vehicle && !loc.vehicles.some((v) => !v.occupied);
    const ft = $("free-text");
    ft.classList.toggle("hidden", !LLM.enabled());
    ft.disabled = S.parsing;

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
    LLM.report(g).then(showReport).catch((e) => { console.warn("日報失敗：", e.message); showReport(LLM.templateReport(g)); });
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
    const events = g.log.filter((e) => e.turn === turn && e.kind !== "story" && e.kind !== "you").map((e) => e.text);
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
  const act = (action) => play((g) => g.act(action));

  // 自由行動：LLM 只把文字翻成動作，能不能做由引擎決定
  async function freeText(text) {
    const g = S.game;
    S.parsing = true;
    $("free-text").value = "";
    renderRaid();
    try {
      const res = await LLM.parse(g, text);
      if (S.game !== g || g.over) return;
      g.log.push({ turn: g.turn, text: `你：「${text}」→ ${res.reply || (res.ok ? "照做" : "做不到")}`, kind: "you" });
      if (!res.ok) { renderRaid(); return toast(res.reason || res.reply || "這個版本還做不到。"); }
      const a = res.action;
      if (a.type === "pickup") play((x) => x.pickup(a.item_id));
      else if (a.type === "drop") play((x) => x.drop(a.item_id, 1));
      else act(a);
    } catch (e) {
      toast("AI 解析失敗：" + e.message + "（可以改用按鈕操作）");
    } finally {
      S.parsing = false;
      if (S.game === g) renderRaid();
    }
  }

  $("free-text").addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing) return; // isComposing：中文輸入法選字時的 Enter 不送出
    const text = e.target.value.trim();
    if (text && S.game && !S.game.over && !S.parsing) freeText(text);
  });
  const move = (dir) => act({ type: "move", direction: dir, mode: $("move-mode").value });

  $("actions").addEventListener("click", (e) => {
    const { dir, act: a } = e.target.dataset;
    if (dir) move(dir);
    if (a === "vehicle") act({ type: S.game.player.vehicleId ? "exit_vehicle" : "enter_vehicle" });
    else if (a) act({ type: a });
  });

  $("map").addEventListener("click", (e) => {
    const cell = e.target.closest(".cell.adj");
    if (!cell || !S.game) return;
    const p = S.game.player, dx = cell.dataset.x - p.x, dy = cell.dataset.y - p.y;
    move(dx === 1 ? "E" : dx === -1 ? "W" : dy === 1 ? "S" : "N");
  });

  $("raid").addEventListener("click", (e) => {
    const { pick, use, drop } = e.target.dataset;
    if (pick) play((g) => g.pickup(pick));
    if (drop) play((g) => g.drop(drop, 1));
    if (use) act({ type: "use", item_id: use });
  });

  $("btn-abandon").onclick = () => {
    if (confirm("放棄這一場視同死亡，身上的東西都會掉。確定？")) play((g) => g.abandon());
  };

  document.addEventListener("keydown", (e) => {
    if (!S.game || S.game.over || e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    const keys = { ArrowUp: "N", w: "N", ArrowDown: "S", s: "S", ArrowLeft: "W", a: "W", ArrowRight: "E", d: "E" };
    if (keys[e.key]) { e.preventDefault(); move(keys[e.key]); }
    else if (e.key === "f") act({ type: "search" });
    else if (e.key === "r") act({ type: "rest" });
    else if (e.key === "e") act({ type: "extract" });
  });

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
})();
