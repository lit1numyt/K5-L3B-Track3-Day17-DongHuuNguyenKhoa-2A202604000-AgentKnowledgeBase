/* Demo page for the Day 17 lab. Reads window.DATA (web/data.js, produced by web/build_data.py). */
(function () {
  const D = window.DATA;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = (x) => (x == null ? "–" : Math.round(x * 100) + "%");
  const num = (x, nd = 2) => (x == null ? "–" : x.toFixed(nd));
  const SYS = ["closed_book", "flat", "agentic", "wiki", "graph", "hybrid"];
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

  const BLURB = {
    closed_book: ["No retrieval", "The model answers from memory. The floor: the SDK is fictional, so anything above it comes from context."],
    flat: ["Top-6 heading chunks", "BM25 over heading-aware chunks with breadcrumbs, one generation call."],
    agentic: ["Search, judge, repeat", "A cheap model decides whether the evidence is sufficient and searches again if not (max 4 steps)."],
    wiki: ["Compiled wiki", "Pages are summarised once into 22 topic articles, with a lint pass that flags contradictions."],
    graph: ["Knowledge graph", "Seed entities in the question, walk 2 hops (stopping at hubs), turn facts and passages into context."],
    hybrid: ["Graph and chunks", "GraphRAG context plus the 4 best flat chunks."],
  };
  const best = (key, hi = true) => {
    const vals = SYS.map((s) => D.systems[s][key]).filter((v) => v != null);
    return hi ? Math.max(...vals) : Math.min(...vals);
  };

  /* ───────── Overview ───────── */
  const S = D.systems;
  $("meta-line").textContent = `${D.corpus.pages} pages · ${D.corpus.questions} questions · 6 systems · generator gpt-4o · fast model gpt-4o-mini`;
  const stats = [
    [pct(S.agentic.accuracy), "best accuracy (agentic)"],
    [pct(S.flat.accuracy), "flat RAG accuracy"],
    [pct(S.closed_book.accuracy), "closed-book floor"],
    [`$${(D.index_costs.wiki.cost_usd + D.index_costs.graph.cost_usd).toFixed(2)}`, "to build the wiki and the graph"],
    [D.graph.total_nodes.toLocaleString(), "graph nodes"],
    [D.graph.total_edges.toLocaleString(), "graph edges"],
    [D.graph.layers.llm.toLocaleString(), "edges extracted by the LLM"],
    ["0", "errors across 150 runs"],
  ];
  $("stats").innerHTML = stats.map(([n, l]) => `<div class="stat"><div class="n">${esc(n)}</div><div class="l">${esc(l)}</div></div>`).join("");
  $("system-cards").innerHTML = SYS.map((s) => {
    const v = S[s];
    return `<div class="block-card"><a class="bc-main" href="#benchmark"><span class="bc-title">${s.replace("_", " ")}</span>
      <p>${esc(BLURB[s][1])}</p>
      <div class="bc-meta"><span>${pct(v.accuracy)} accuracy</span><span>$${v.cost.toFixed(4)} / question</span><span>${num(v.latency)} s</span></div></a>
      <div class="pills2"><span class="pill">${esc(BLURB[s][0])}</span><span class="pill">recall ${pct(v.recall)}</span><span class="pill">${num(v.calls, 1)} LLM calls</span></div></div>`;
  }).join("");

  /* ───────── Benchmark tables ───────── */
  const hi = (v, key, fmt, hiBetter = true) => (v === best(key, hiBetter) ? `<span class="best">${fmt(v)}</span>` : fmt(v));
  $("main-table").innerHTML = `<thead><tr><th>System</th><th class="num">Accuracy</th><th class="num">Gold-page recall</th><th class="num">Latency (s)</th><th class="num">LLM calls</th><th class="num">Tokens in / out</th><th class="num">Cost / q (USD)</th><th class="num">Errors</th></tr></thead><tbody>` +
    SYS.map((s) => { const v = S[s];
      return `<tr><td>${s}</td><td class="num">${hi(v.accuracy, "accuracy", pct)}</td><td class="num">${hi(v.recall, "recall", pct)}</td>
      <td class="num">${num(v.latency)}</td><td class="num">${num(v.calls, 1)}</td><td class="num">${Math.round(v.tin)} / ${Math.round(v.tout)}</td>
      <td class="num">${v.cost.toFixed(4)}</td><td class="num">${v.errors}</td></tr>`; }).join("") + `</tbody>`;
  $("acc-bars").innerHTML = SYS.map((s) => `<tr><td style="width:9rem">${s}</td><td><span class="bar"><i class="${S[s].accuracy === best("accuracy") ? "top" : ""}" style="width:${S[s].accuracy * 100}%"></i></span></td><td class="num" style="width:4rem">${pct(S[s].accuracy)}</td></tr>`).join("");

  const types = Object.keys(S.flat.by_type);
  const nByType = Object.fromEntries(D.corpus.question_types);
  $("type-table").innerHTML = `<thead><tr><th>Type</th>${SYS.map((s) => `<th class="num">${s}</th>`).join("")}</tr></thead><tbody>` +
    types.map((t) => { const top = Math.max(...SYS.map((s) => S[s].by_type[t]));
      return `<tr><td>${t.replace("_", " ")} <span class="muted tiny">n=${nByType[t]}</span></td>` +
        SYS.map((s) => { const v = S[s].by_type[t]; return `<td class="num">${v === top ? `<span class="best">${pct(v)}</span>` : pct(v)}</td>`; }).join("") + `</tr>`; }).join("") + `</tbody>`;

  const ic = D.index_costs;
  $("index-table").innerHTML = `<thead><tr><th>Index</th><th class="num">Calls</th><th class="num">Tokens in / out</th><th class="num">Time (s)</th><th class="num">USD</th></tr></thead><tbody>` +
    ["wiki", "graph"].map((k) => `<tr><td>${k}</td><td class="num">${ic[k].calls}</td><td class="num">${ic[k].input_tokens.toLocaleString()} / ${ic[k].output_tokens.toLocaleString()}</td><td class="num">${Math.round(ic[k].llm_seconds)}</td><td class="num">${ic[k].cost_usd.toFixed(4)}</td></tr>`).join("") + `</tbody>`;
  const dWiki = S.flat.cost - S.wiki.cost, dGraph = S.flat.cost - S.graph.cost;
  $("breakeven").textContent = `Break-even vs flat: wiki saves $${dWiki.toFixed(5)} per question, so its $${ic.wiki.cost_usd.toFixed(2)} index pays back after about ${Math.round(ic.wiki.cost_usd / dWiki)} questions, but it is ${Math.round((S.flat.accuracy - S.wiki.accuracy) * 100)} points less accurate. The graph costs $${(-dGraph).toFixed(5)} more per question than flat, so it never breaks even on cost.`;

  if (D.systems_v1) {
    const v1 = D.systems_v1;
    $("v1-table").innerHTML = `<thead><tr><th>System</th><th class="num">Accuracy before</th><th class="num">after</th><th class="num">Recall before</th><th class="num">after</th></tr></thead><tbody>` +
      ["graph", "hybrid"].map((s) => `<tr><td>${s}</td><td class="num">${pct(v1[s].accuracy)}</td><td class="num">${pct(S[s].accuracy)}</td><td class="num">${pct(v1[s].recall)}</td><td class="num">${pct(S[s].recall)}</td></tr>`).join("") + `</tbody>`;
  }

  /* ───────── Graph ───────── */
  const G = D.graph;
  const nodeById = new Map(G.nodes.map((n) => [n.id, n]));
  const adj = new Map(G.nodes.map((n) => [n.id, []]));
  G.edges.forEach((e) => { adj.get(e.from).push(e); adj.get(e.to).push(e); });
  const SHAPE = { Feature: "dot", Method: "square", Option: "diamond", Event: "triangle", Library: "star", Mode: "hexagon", Component: "triangleDown", Value: "dot", Symbol: "square", Object: "dot" };
  const TCOLOR = () => ({ Feature: css("--foreground"), Method: css("--muted"), Option: css("--accent"), Event: css("--dot-fresh"), Library: css("--highlight"),
    Mode: css("--foreground"), Component: css("--muted"), Value: css("--border"), Symbol: css("--muted"), Object: css("--foreground") });
  $("graph-sub").textContent = `${G.nodes.length} entities and ${G.edges.length} typed relations extracted by gpt-4o, each with the quote it came from. The structural layers (sections, links, symbols, "related") are left out here: ${G.total_edges.toLocaleString()} edges in the full graph.`;
  $("entities").innerHTML = G.nodes.slice().sort((a, b) => b.deg - a.deg).map((n) => `<option value="${esc(n.label)}">${esc(n.type)}</option>`).join("");
  const rels = Object.keys(G.relations).filter((r) => G.edges.some((e) => e.rel === r));
  $("q-rel").innerHTML = `<option value="">All relations</option>` + rels.map((r) => `<option>${r}</option>`).join("");
  $("q-trace").innerHTML = `<option value="">None</option>` + D.questions.map((q) => `<option value="${q.id}">${q.id}: ${esc(q.question.slice(0, 60))}</option>`).join("");
  const presets = ["PDF export", "map mode", "3D view", "chart.layout", "selfLinks", "WebGL"];
  $("presets").innerHTML = presets.map((p) => `<button class="pill" type="button" data-p="${esc(p)}">${esc(p)}</button>`).join("");

  let net = null, nodesDS = null, edgesDS = null;
  const findNode = (text) => {
    const t = text.trim().toLowerCase();
    if (!t) return null;
    const hits = G.nodes.filter((n) => n.label.toLowerCase() === t);
    const pool = hits.length ? hits : G.nodes.filter((n) => n.label.toLowerCase().includes(t));
    return pool.sort((a, b) => b.deg - a.deg)[0] || null;
  };
  function ego(startIds, hops, rel) {
    const keep = new Set(startIds), eset = new Set();
    let frontier = new Set(startIds);
    for (let h = 0; h < hops; h++) {
      const next = new Set();
      for (const id of frontier) for (const e of adj.get(id) || []) {
        if (rel && e.rel !== rel) continue;
        eset.add(e.id);
        const o = e.from === id ? e.to : e.from;
        if (!keep.has(o)) { keep.add(o); next.add(o); }
      }
      frontier = next;
      if (keep.size > 220) break;
    }
    return { keep, eset };
  }
  function draw(nodeIds, edgeIds, seeds, note) {
    const col = TCOLOR(), fg = css("--foreground"), border = css("--border"), accent = css("--accent");
    const seedSet = new Set(seeds);
    const ns = [...nodeIds].map((id) => nodeById.get(id)).filter(Boolean).map((n) => ({
      id: n.id, label: n.label.length > 28 ? n.label.slice(0, 27) + "…" : n.label, shape: SHAPE[n.type] || "dot",
      size: 8 + Math.min(14, n.deg * 1.2), color: { background: col[n.type] || css("--muted"), border: seedSet.has(n.id) ? accent : border, highlight: { background: accent, border: accent } },
      borderWidth: seedSet.has(n.id) ? 3 : 1, font: { color: fg, size: seedSet.has(n.id) ? 15 : 12, face: "Helvetica Neue, Helvetica, Inter, sans-serif" }, title: `${n.type}: ${n.label}`,
    }));
    const es = [...edgeIds].map((id) => G.edges[id]).filter((e) => nodeIds.has(e.from) && nodeIds.has(e.to)).map((e) => ({
      id: e.id, from: e.from, to: e.to, label: e.rel.toLowerCase().replace("_", " "), arrows: "to", color: { color: border, highlight: accent, hover: accent },
      font: { size: 9, color: css("--muted"), strokeWidth: 0, align: "middle" }, smooth: false, width: 1,
    }));
    nodesDS = new vis.DataSet(ns); edgesDS = new vis.DataSet(es);
    if (net) net.destroy();
    net = new vis.Network($("net"), { nodes: nodesDS, edges: edgesDS }, {
      physics: { solver: "forceAtlas2Based", stabilization: { iterations: 180 }, forceAtlas2Based: { gravitationalConstant: -60, springLength: 90 } },
      interaction: { hover: true, tooltipDelay: 150 }, nodes: { borderWidth: 1 },
    });
    net.once("stabilizationIterationsDone", () => net.setOptions({ physics: false }));
    net.on("click", (p) => {
      if (p.nodes.length) showNode(p.nodes[0]);
      else if (p.edges.length) showEdge(p.edges[0]);
    });
    $("net-status").textContent = `${ns.length} nodes · ${es.length} edges${note ? " · " + note : ""}`;
  }
  function showNode(id) {
    const n = nodeById.get(id); if (!n) return;
    const es = (adj.get(id) || []).slice(0, 40);
    $("panel").innerHTML = `<p class="side-label">Entity</p><h3>${esc(n.label)}</h3><p class="muted">${esc(n.type)} · ${n.deg} semantic edges</p><ul style="list-style:none;padding:0">` +
      es.map((e) => { const o = nodeById.get(e.from === id ? e.to : e.from);
        return `<li><strong>${e.from === id ? "" : esc(o.label) + " "}${esc(e.rel)}${e.from === id ? " " + esc(o.label) : ""}</strong><br><span class="tiny muted">${esc(e.src)}</span><br><q>${esc(e.ev)}</q></li>`; }).join("") + `</ul>`;
  }
  function showEdge(id) {
    const e = G.edges[id]; if (!e) return;
    $("panel").innerHTML = `<p class="side-label">Relation</p><h3>${esc(nodeById.get(e.from).label)} <span class="muted">${esc(e.rel)}</span> ${esc(nodeById.get(e.to).label)}</h3>
      <p class="tiny muted">source page: ${esc(e.src)}</p><p><q>${esc(e.ev)}</q></p>`;
  }
  function showEntity(label) {
    $("q-trace").value = "";
    const n = findNode(label);
    if (!n) { $("net-status").textContent = "No entity matches that text."; return; }
    const { keep, eset } = ego([n.id], +$("q-hops").value, $("q-rel").value);
    draw(keep, eset, [n.id], keep.size > 220 ? "capped at about 220 nodes" : "");
    showNode(n.id);
    document.querySelectorAll("#presets .pill").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.p.toLowerCase() === n.label.toLowerCase())));
  }
  function showTrace(qid) {
    const t = D.trace[qid], q = D.questions.find((x) => x.id === qid);
    const nodes = new Set(), edges = new Set(t.llm_edges);
    t.llm_edges.forEach((i) => { nodes.add(G.edges[i].from); nodes.add(G.edges[i].to); });
    t.seed_ids.forEach((s) => nodes.add(s));
    draw(nodes, edges, t.seed_ids, `GraphRAG for ${qid}: seeds outlined in sage`);
    $("panel").innerHTML = `<p class="side-label">GraphRAG trace · ${qid}</p><h3>${esc(q.question)}</h3>
      <p class="small"><strong>Seeds:</strong> ${t.seeds.map(esc).join(", ") || "none"}</p>
      <p class="small"><strong>2-hop subgraph:</strong> ${t.nodes} nodes, ${t.edges} edges (all layers)</p>
      <p class="small"><strong>Pages given to the generator:</strong><br>${t.pages.map((p) => `<code>${esc(p)}</code>${q.gold.includes(p) ? " ✓" : ""}`).join("<br>")}</p>
      <p class="small muted"><strong>Gold pages:</strong><br>${q.gold.map((p) => `<code>${esc(p)}</code>`).join("<br>") || "none (unanswerable)"}</p>`;
  }
  $("q-entity").addEventListener("change", (e) => showEntity(e.target.value));
  $("q-entity").addEventListener("keydown", (e) => { if (e.key === "Enter") showEntity(e.target.value); });
  $("q-hops").addEventListener("change", () => { if ($("q-trace").value) return; showEntity($("q-entity").value || "PDF export"); });
  $("q-rel").addEventListener("change", () => { if ($("q-trace").value) return; showEntity($("q-entity").value || "PDF export"); });
  $("q-trace").addEventListener("change", (e) => (e.target.value ? showTrace(e.target.value) : showEntity($("q-entity").value || "PDF export")));
  $("presets").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; $("q-entity").value = b.dataset.p; showEntity(b.dataset.p); });
  $("net-legend").innerHTML = ["Feature", "Method", "Option", "Event", "Library", "Mode", "Component", "Value"].map((t) => `<span class="pill"><i class="swatch" data-t="${t}"></i>${t}</span>`).join("") + `<span class="pill">sage outline = seed</span>`;
  const paintLegend = () => { const c = TCOLOR(); document.querySelectorAll(".swatch").forEach((s) => { s.style.background = c[s.dataset.t]; s.style.border = "1px solid " + css("--border"); }); };
  paintLegend();

  $("rel-table").innerHTML = `<thead><tr><th>Relation</th><th class="num">Edges</th><th>Layer</th></tr></thead><tbody>` +
    Object.entries(G.relations).map(([r, n]) => `<tr><td>${r}</td><td class="num">${n.toLocaleString()}</td><td class="muted">${["MENTIONED_IN", "RELATED"].includes(r) ? "derived" : ["MENTIONS", "LINKS_TO", "MEMBER_OF", "IN_SECTION", "NEXT"].includes(r) ? "deterministic" : "llm"}</td></tr>`).join("") + `</tbody>`;
  $("type-nodes").innerHTML = `<thead><tr><th>Node type</th><th class="num">Nodes</th></tr></thead><tbody>` +
    Object.entries(G.node_types).map(([t, n]) => `<tr><td>${t}</td><td class="num">${n.toLocaleString()}</td></tr>`).join("") +
    `</tbody><thead><tr><th style="padding-top:1.5rem">Edge layer</th><th class="num" style="padding-top:1.5rem">Edges</th></tr></thead><tbody>` +
    Object.entries(G.layers).map(([t, n]) => `<tr><td>${t}</td><td class="num">${n.toLocaleString()}</td></tr>`).join("") + `</tbody>`;

  /* ───────── Question explorer ───────── */
  $("q-type").innerHTML = `<option value="">All types</option>` + [...new Set(D.questions.map((q) => q.type))].map((t) => `<option>${t}</option>`).join("");
  function fillPick() {
    const t = $("q-type").value;
    const qs = D.questions.filter((q) => !t || q.type === t);
    $("q-pick").innerHTML = qs.map((q) => `<option value="${q.id}">${q.id} · ${q.type.replace("_", " ")} · ${esc(q.question.slice(0, 70))}</option>`).join("");
    showQuestion(qs[0].id);
  }
  function showQuestion(id) {
    const q = D.questions.find((x) => x.id === id);
    $("q-pick").value = id;
    $("q-detail").innerHTML = `<h3 class="sub">Question</h3><p style="max-width:var(--width)">${esc(q.question)}</p>
      <h3 class="sub">Reference answer</h3><ul style="max-width:var(--width)">${q.expected.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      <p class="meta">Gold pages: ${q.gold.map((p) => `<code>${esc(p)}</code>`).join(" ") || "none (the system should abstain)"}</p>
      <p><button class="btn" type="button" id="to-trace">Show the GraphRAG subgraph for ${q.id}</button></p>
      <div class="scroll"><table><thead><tr><th>System</th><th class="num">Score</th><th class="num">Recall</th><th>Answer and judge's reason</th></tr></thead><tbody>` +
      SYS.map((s) => { const r = q.systems[s];
        return `<tr><td>${s}</td><td class="num score">${r.score}</td><td class="num">${r.recall == null ? "–" : pct(r.recall)}</td>
          <td><div class="ans">${esc(r.answer)}</div><div class="tiny muted" style="margin-top:.4rem">Judge: ${esc(r.reason)}</div></td></tr>`; }).join("") + `</tbody></table></div>`;
    $("to-trace").addEventListener("click", () => { $("q-trace").value = id; showTrace(id); $("graph").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); });
  }
  $("q-type").addEventListener("change", fillPick);
  $("q-pick").addEventListener("change", (e) => showQuestion(e.target.value));
  fillPick();

  /* ───────── Wiki conflict lint ───────── */
  const verified = (l) => /PDF/i.test(l) && /(dependenc|PDFKit)/i.test(l);
  const clean = (l) => l.replace(/\*\*/g, "");
  $("lint").innerHTML = D.lint.map((l) => `<div class="conflict ${verified(l) ? "true" : ""}">${verified(l) ? '<span class="tiny" style="color:var(--accent)">checked on source pages · </span>' : '<span class="tiny muted">unverified · </span>'}${esc(clean(l))}</div>`).join("");
  $("lint-side").innerHTML = `<p class="tiny muted">${D.lint.length} lines, ${D.lint.filter(verified).length} about PDF dependencies (confirmed real). The rest are unverified and several are false alarms.</p>`;

  /* ───────── Nav highlight + TOC ───────── */
  const navs = [...document.querySelectorAll("[data-nav]")];
  const secs = navs.map((a) => $(a.dataset.nav));
  const tocLinks = [...document.querySelectorAll("#toc a")];
  const heads = tocLinks.map((a) => $(a.getAttribute("href").slice(1)));
  function onScroll() {
    const y = window.scrollY + 120;
    let cur = 0; secs.forEach((s, i) => { if (s.offsetTop <= y) cur = i; });
    navs.forEach((a, i) => (i === cur ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
    let c2 = -1; heads.forEach((h, i) => { if (h.getBoundingClientRect().top < 160) c2 = i; });
    tocLinks.forEach((a, i) => a.classList.toggle("on", i === c2));
    const ind = $("toc-ind"), li = c2 >= 0 ? tocLinks[c2].parentElement : null;
    if (li) { ind.style.top = li.offsetTop + "px"; ind.style.height = li.offsetHeight + "px"; }
  }
  addEventListener("scroll", onScroll, { passive: true }); onScroll();

  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { paintLegend(); if ($("q-trace").value) showTrace($("q-trace").value); else showEntity($("q-entity").value || "PDF export"); });
  $("q-entity").value = "PDF export";
  showEntity("PDF export");
})();
