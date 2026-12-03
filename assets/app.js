/* Thai live-pig price dashboard – static, reads CSVs from ./data */
const REGIONS = [
  { key: "west",  th: "ตะวันตก", en: "West",  color: "#c2410c" },
  { key: "east",  th: "ตะวันออก", en: "East",  color: "#0f766e" },
  { key: "isan",  th: "อีสาน",   en: "Isan",  color: "#7c3aed" },
  { key: "north", th: "เหนือ",   en: "North", color: "#2563eb" },
  { key: "south", th: "ใต้",     en: "South", color: "#a16207" },
];
const TYPES = {
  disease:  { th: "โรค",       color: "#dc2626", sym: "x" },
  policy:   { th: "นโยบาย",    color: "#2563eb", sym: "diamond" },
  trade:    { th: "การค้า/หมูเถื่อน", color: "#9333ea", sym: "triangle-up" },
  cost:     { th: "ต้นทุน",     color: "#ca8a04", sym: "square" },
  market:   { th: "ตลาด",      color: "#0d9488", sym: "circle" },
  weather:  { th: "อากาศ",     color: "#64748b", sym: "star" },
  festival: { th: "เทศกาล",    color: "#db2777", sym: "hexagram" },
  other:    { th: "อื่นๆ",      color: "#9ca3af", sym: "circle-open" },
};
const EFFECT = { up: "▲ ขึ้น", down: "▼ ลง", neutral: "– ทรงตัว", unknown: "?" };
const FREEZE_EXCL = (d) => d >= "2022-05-01" && d <= "2022-11-30";

const state = {
  regions: new Set(REGIONS.map((r) => r.key)),
  types: new Set(Object.keys(TYPES)),
  sev: 2, band: false, ref: true, years: 0, seasMode: "abs",
};
let W = [], EV = [], CAL = [], META = {}, ready = false;

const load = (f) => new Promise((res, rej) =>
  Papa.parse(`data/${f}`, { download: true, header: true, skipEmptyLines: true, complete: (r) => res(r.data), error: rej }));
const num = (x) => (x === "" || x == null ? null : +x);
const fmt = (x, d = 0) => (x == null ? "–" : x.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d }));
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

async function main() {
  [W, EV, CAL] = await Promise.all([load("weekly_prices.csv"), load("events.csv"), load("calendar.csv")]);
  META = await fetch("data/meta.json").then((r) => r.json()).catch(() => ({}));
  document.getElementById("asof").textContent = `Data as of ${META.data_as_of || W[W.length - 1].date} · static snapshot`;
  EV.forEach((e) => (e.severity = +e.severity || 1));
  buildControls(); kpis(); drawMain(); drawSeason(); drawYears(); drawPiglet(); upcoming(); buildTable(); ready = true;
}

/* ---------- controls ---------- */
/* Chip filter: nothing picked = show all. Click = pick only that one, click more = add, click a picked one = remove. */
function chipGroup(boxId, items, onChange) {
  const box = document.getElementById(boxId);
  const picked = new Set();
  const all = items.map((i) => i.key);
  const btns = items.map((it) => {
    const b = document.createElement("button");
    b.className = "chip"; b.style.setProperty("--c", it.color);
    b.innerHTML = `<span class="dot"></span>${it.label}`;
    b.onclick = () => { picked.has(it.key) ? picked.delete(it.key) : picked.add(it.key); apply(); };
    box.appendChild(b); return b;
  });
  const reset = document.createElement("button");
  reset.className = "reset"; reset.textContent = "↺ รีเซ็ต / Reset";
  box.appendChild(reset);
  function apply(fromReset) {
    btns.forEach((b, i) => {
      const on = picked.has(items[i].key);
      b.classList.toggle("sel", on);
      b.classList.toggle("off", picked.size > 0 && !on);
      b.setAttribute("aria-pressed", on);
    });
    reset.disabled = picked.size === 0 && !fromReset;
    onChange(new Set(picked.size ? picked : all), !!fromReset);
  }
  reset.onclick = () => { picked.clear(); apply(true); reset.disabled = true; };
  apply();
}
function buildControls() {
  chipGroup("regions", REGIONS.map((r) => ({ key: r.key, color: r.color, label: `${r.th} <span class="muted">${r.en}</span>` })),
    (set) => { state.regions = set; if (ready) { drawMain(); drawSeason(); } });
  chipGroup("types", Object.entries(TYPES).map(([k, t]) => ({ key: k, color: t.color, label: t.th })),
    (set, fromReset) => {
      state.types = set;
      if (fromReset) { state.sev = 2; document.getElementById("sev").value = "2"; }
      if (ready) { drawMain(); buildTable(); }
    });
  document.getElementById("sev").onchange = (e) => { state.sev = +e.target.value; drawMain(); };
  document.getElementById("band").onchange = (e) => { state.band = e.target.checked; drawMain(); };
  document.getElementById("ref").onchange = (e) => { state.ref = e.target.checked; drawMain(); };
  document.querySelectorAll("#range button").forEach((b) => (b.onclick = () => {
    document.querySelectorAll("#range button").forEach((x) => x.classList.remove("on")); b.classList.add("on");
    state.years = +b.dataset.y; drawMain();
  }));
  document.querySelectorAll("#seasmode button").forEach((b) => (b.onclick = () => {
    document.querySelectorAll("#seasmode button").forEach((x) => x.classList.remove("on")); b.classList.add("on");
    state.seasMode = b.dataset.m; drawSeason();
  }));
  const ys = document.getElementById("yregion");
  REGIONS.forEach((r) => ys.add(new Option(`${r.th} · ${r.en}`, r.key)));
  ys.onchange = drawYears;
  const yf = document.getElementById("yfilter");
  [...new Set(EV.map((e) => e.event_date.slice(0, 4)).filter((y) => /^\d{4}$/.test(y)))].sort().reverse()
    .forEach((y) => yf.add(new Option(`${y} (${+y + 543})`, y)));
  ["q", "yfilter", "srcfilter"].forEach((id) => (document.getElementById(id).oninput = buildTable));
}

/* ---------- KPIs ---------- */
function lastValue(key, before) {
  for (let i = W.length - 1; i >= 0; i--) {
    if (before && W[i].date > before) continue;
    const v = num(W[i][key]); if (v != null) return { v, date: W[i].date };
  }
  return null;
}
function kpis() {
  const box = document.getElementById("kpis");
  const lastDate = W[W.length - 1].date;
  const d4 = new Date(lastDate); d4.setDate(d4.getDate() - 28);
  const ref4 = d4.toISOString().slice(0, 10);
  const cards = REGIONS.map((r) => {
    const now = lastValue(`${r.key}_mid`), prev = lastValue(`${r.key}_mid`, ref4);
    const diff = now && prev ? now.v - prev.v : null;
    const cls = diff == null || diff === 0 ? "flat" : diff > 0 ? "up" : "down";
    return `<div class="kpi" style="--c:${r.color}"><div class="k">${r.th} · ${r.en}</div>
      <div class="v">${fmt(now?.v, now && now.v % 1 ? 1 : 0)}</div>
      <div class="d ${cls}">${diff == null ? "" : (diff > 0 ? "▲ +" : diff < 0 ? "▼ " : "• ") + fmt(diff, Math.abs(diff % 1) ? 1 : 0) + " vs 4 wk"}</div>
      <div class="d muted">${now ? now.date : ""}</div></div>`;
  });
  const p = lastValue("piglet_price");
  cards.push(`<div class="kpi" style="--c:#444"><div class="k">ลูกสุกร · Piglet</div><div class="v">${fmt(p?.v)}</div>
    <div class="d muted">บาท/ตัว · ${p ? p.date : ""}</div></div>`);
  box.innerHTML = cards.join("");
}

/* ---------- main chart ---------- */
function rangeStart() {
  if (!state.years) return W[0].date;
  const d = new Date(W[W.length - 1].date); d.setFullYear(d.getFullYear() - state.years);
  return d.toISOString().slice(0, 10);
}
function drawMain() {
  const dates = W.map((r) => r.date);
  const traces = [];
  REGIONS.filter((r) => state.regions.has(r.key)).forEach((r) => {
    if (state.band) {
      traces.push({ x: dates, y: W.map((w) => num(w[`${r.key}_max`])), type: "scatter", mode: "lines",
        line: { width: 0 }, hoverinfo: "skip", showlegend: false, connectgaps: false });
      traces.push({ x: dates, y: W.map((w) => num(w[`${r.key}_min`])), type: "scatter", mode: "lines", fill: "tonexty",
        fillcolor: r.color + "26", line: { width: 0 }, hoverinfo: "skip", showlegend: false, connectgaps: false });
    }
    traces.push({
      x: dates, y: W.map((w) => num(w[`${r.key}_mid`])), name: `${r.th} ${r.en}`, type: "scatter", mode: "lines",
      line: { color: r.color, width: 1.8, shape: "hv" }, connectgaps: false,
      customdata: W.map((w) => [w[`${r.key}_min`], w[`${r.key}_max`], w[`${r.key}_src`]]),
      hovertemplate: `<b>${r.th}</b> %{y:.1f} บาท/กก.<br>range %{customdata[0]}–%{customdata[1]} · %{customdata[2]}<extra>%{x|%d %b %Y}</extra>`,
    });
  });
  if (state.ref) {
    traces.push({ x: dates, y: W.map((w) => (num(w.ref_min) == null ? null : (num(w.ref_min) + num(w.ref_max)) / 2)),
      name: "ราคาอ้างอิง ref", type: "scatter", mode: "lines+markers", line: { color: "#111", dash: "dot", width: 1.5 },
      marker: { size: 5 }, connectgaps: false, hovertemplate: "<b>ราคาอ้างอิง</b> %{y} บาท/กก.<extra>%{x|%d %b %Y}</extra>" });
  }
  // events on a lower strip (y2)
  const evs = EV.filter((e) => state.types.has(e.type) && e.severity >= state.sev && /^\d{4}-\d{2}/.test(e.event_date));
  const typeKeys = Object.keys(TYPES).filter((k) => state.types.has(k));
  Object.entries(TYPES).forEach(([k, t]) => {
    const sub = evs.filter((e) => e.type === k);
    if (!sub.length) return;
    traces.push({
      x: sub.map((e) => e.event_date.length === 7 ? e.event_date + "-15" : e.event_date),
      y: sub.map(() => typeKeys.indexOf(k)), yaxis: "y2", type: "scatter", mode: "markers", name: t.th,
      marker: { symbol: t.sym, color: t.color, size: sub.map((e) => 5 + e.severity * 3), line: { width: 0 } },
      customdata: sub.map((e) => [e.summary_th, e.disease || "", e.region, e.severity, EFFECT[e.price_effect] || ""]),
      hovertemplate: `<b>${t.th}</b> %{customdata[1]} · ${"%{customdata[2]}"} · sev %{customdata[3]} %{customdata[4]}<br>%{customdata[0]}<extra>%{x|%d %b %Y}</extra>`,
      legendgroup: "events", showlegend: false,
    });
  });
  const shapes = [
    { type: "rect", xref: "x", yref: "paper", x0: "2022-05-15", x1: "2022-11-23", y0: 0, y1: 1, fillcolor: "rgba(180,83,42,.10)", line: { width: 0 }, layer: "below" },
    { type: "rect", xref: "x", yref: "paper", x0: "2026-01-26", x1: "2026-05-01", y0: 0, y1: 1, fillcolor: "rgba(66,99,235,.08)", line: { width: 0 }, layer: "below" },
  ];
  const layout = {
    margin: { l: 48, r: 12, t: 8, b: 30 }, hovermode: "closest", showlegend: false,
    legend: { orientation: "h", y: 1.06, font: { size: 12 } },
    xaxis: { range: [rangeStart(), W[W.length - 1].date], rangeslider: { visible: false }, gridcolor: "#eee" },
    yaxis: { domain: [0.27, 1], title: { text: "บาท/กก.", font: { size: 12 } }, gridcolor: "#eee", zeroline: false },
    yaxis2: { domain: [0, 0.22], tickvals: typeKeys.map((_, i) => i), ticktext: typeKeys.map((k) => TYPES[k].th),
      tickfont: { size: 10 }, range: [-0.7, typeKeys.length - 0.3], gridcolor: "#f3f3f3", fixedrange: true },
    shapes, font: { family: "IBM Plex Sans Thai, sans-serif" }, plot_bgcolor: "#fff", paper_bgcolor: "#fff",
  };
  Plotly.react("chart-main", traces, layout, { responsive: true, displaylogo: false });
}

/* ---------- seasonality ---------- */
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
function monthly(key) {
  // {year: {month: avg}}
  const acc = {};
  W.forEach((w) => {
    const v = num(w[`${key}_mid`]); if (v == null || FREEZE_EXCL(w.date)) return;
    const y = w.date.slice(0, 4), m = +w.date.slice(5, 7) - 1;
    ((acc[y] ??= {})[m] ??= []).push(v);
  });
  const out = {};
  Object.entries(acc).forEach(([y, ms]) => {
    out[y] = {}; Object.entries(ms).forEach(([m, a]) => (out[y][m] = a.reduce((s, x) => s + x, 0) / a.length));
  });
  return out;
}
function drawSeason() {
  const traces = REGIONS.filter((r) => state.regions.has(r.key)).map((r) => {
    const my = monthly(r.key);
    const vals = MONTHS.map((_, m) => {
      const xs = Object.values(my).map((ym) => {
        if (ym[m] == null) return null;
        if (state.seasMode === "abs") return ym[m];
        const yv = Object.values(ym); const avg = yv.reduce((s, x) => s + x, 0) / yv.length;
        return yv.length >= 10 ? ((ym[m] / avg) - 1) * 100 : null;  // only years with ≥10 months
      }).filter((x) => x != null);
      return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null;
    });
    return { x: MONTHS, y: vals, name: r.th, type: "scatter", mode: "lines+markers", line: { color: r.color, width: 2 },
      hovertemplate: `<b>${r.th}</b> %{x}: %{y:.1f}${state.seasMode === "abs" ? " บาท/กก." : "%"}<extra></extra>` };
  });
  Plotly.react("chart-season", traces, {
    margin: { l: 44, r: 10, t: 8, b: 30 }, legend: { orientation: "h", y: 1.12 }, font: { family: "IBM Plex Sans Thai, sans-serif" },
    yaxis: { title: { text: state.seasMode === "abs" ? "บาท/กก." : "% vs year average", font: { size: 12 } }, gridcolor: "#eee",
      zeroline: state.seasMode === "pct" },
    xaxis: { gridcolor: "#f3f3f3" },
  }, { responsive: true, displaylogo: false });
}
function drawYears() {
  const key = document.getElementById("yregion").value || "west";
  const my = monthly(key);
  const years = Object.keys(my).sort();
  const pal = ["#cbd5e1", "#94a3b8", "#a5b4fc", "#818cf8", "#fca5a5", "#f87171", "#fb923c", "#ea580c", "#9a3412"];
  const traces = years.map((y, i) => ({
    x: MONTHS, y: MONTHS.map((_, m) => my[y][m] ?? null), name: `${y} (${+y + 543})`, type: "scatter", mode: "lines",
    line: { width: i === years.length - 1 ? 3 : 1.6, color: pal[i % pal.length] }, connectgaps: false,
    hovertemplate: `${y}: %{y:.1f}<extra>%{x}</extra>`,
  }));
  Plotly.react("chart-years", traces, {
    margin: { l: 44, r: 10, t: 8, b: 30 }, legend: { font: { size: 11 } }, font: { family: "IBM Plex Sans Thai, sans-serif" },
    yaxis: { title: { text: "บาท/กก.", font: { size: 12 } }, gridcolor: "#eee" }, xaxis: { gridcolor: "#f3f3f3" },
  }, { responsive: true, displaylogo: false });
}

/* ---------- piglet ---------- */
function drawPiglet() {
  const rows = W.filter((w) => num(w.piglet_price) != null);
  Plotly.react("chart-piglet", [{
    x: rows.map((w) => w.date), y: rows.map((w) => num(w.piglet_price)), type: "scatter", mode: "lines",
    line: { color: "#374151", width: 1.6, shape: "hv" }, hovertemplate: "%{y:,} บาท/ตัว<extra>%{x|%d %b %Y}</extra>",
  }], {
    margin: { l: 52, r: 10, t: 8, b: 30 }, font: { family: "IBM Plex Sans Thai, sans-serif" },
    yaxis: { gridcolor: "#eee", tickformat: "," }, xaxis: { gridcolor: "#f3f3f3" },
    shapes: [{ type: "rect", xref: "x", yref: "paper", x0: "2022-05-15", x1: "2022-11-23", y0: 0, y1: 1, fillcolor: "rgba(180,83,42,.10)", line: { width: 0 }, layer: "below" }],
  }, { responsive: true, displaylogo: false });
}

/* ---------- upcoming calendar ---------- */
function upcoming() {
  const from = META.data_as_of || W[W.length - 1].date;
  const to = new Date(from); to.setFullYear(to.getFullYear() + 1);
  const toS = to.toISOString().slice(0, 10);
  const rows = CAL.filter((c) => c.pork_demand && c.date >= from && c.date <= toS);
  // collapse multi-day กินเจ into one row
  const out = []; let lastKey = "";
  rows.forEach((c) => {
    const name = c.summary.split(",")[0].replace(/\s*\(.*?\)\s*/g, " ").trim();
    const key = c.pork_demand + name.slice(0, 8);
    if (key === lastKey && out.length) { out[out.length - 1].end = c.date; return; }
    out.push({ date: c.date, end: c.date, name, demand: c.pork_demand }); lastKey = key;
  });
  // add computed กินเจ when feed lacks it
  EV.filter((e) => e.source === "computed" && e.summary_th.includes("กินเจ") && e.event_date >= from && e.event_date <= toS)
    .forEach((e) => { if (!out.some((o) => o.name.includes("กินเจ") && o.date.slice(0, 4) === e.event_date.slice(0, 4)))
      out.push({ date: e.event_date, end: e.end_date, name: "เทศกาลกินเจ", demand: "down" }); });
  out.sort((a, b) => a.date.localeCompare(b.date));
  const lab = { major: "demand ▲", down: "demand ▼", minor: "minor" };
  document.getElementById("upcoming").innerHTML = out.map((o) => `<div class="row"><span class="m">${o.date}${o.end !== o.date ? "<br>→ " + o.end : ""}</span>
    <span>${esc(o.name)}</span><span class="tag ${o.demand}">${lab[o.demand]}</span></div>`).join("") ||
    `<p class="muted">No calendar data for this period.</p>`;
}

/* ---------- event table ---------- */
function buildTable() {
  const q = document.getElementById("q").value.trim().toLowerCase();
  const y = document.getElementById("yfilter").value;
  const src = document.getElementById("srcfilter").value;
  const rows = EV.filter((e) => state.types.has(e.type) && (!y || e.event_date.startsWith(y)) && (!src || e.source === src) &&
    (!q || `${e.summary_th} ${e.disease} ${e.type} ${e.region}`.toLowerCase().includes(q)))
    .sort((a, b) => b.event_date.localeCompare(a.event_date));
  document.getElementById("evcount").textContent = `${rows.length} of ${EV.length} events`;
  document.querySelector("#evtable tbody").innerHTML = rows.map((e) => `<tr>
    <td class="nowrap">${esc(e.event_date)}${e.end_date && e.end_date !== e.event_date ? "<br><span class=muted>→ " + esc(e.end_date) + "</span>" : ""}</td>
    <td class="nowrap"><span style="color:${(TYPES[e.type] || TYPES.other).color}">●</span> ${esc((TYPES[e.type] || TYPES.other).th)}</td>
    <td>${esc(e.disease)}</td><td>${esc(e.region)}</td>
    <td><span class="sev sev${e.severity}">${e.severity}</span></td><td class="nowrap">${EFFECT[e.price_effect] || ""}</td>
    <td>${esc(e.summary_th)}</td>
    <td>${/^https:\/\//.test(e.url) ? `<a href="${encodeURI(e.url)}" target="_blank" rel="noopener">source</a>` : ""}</td></tr>`).join("");
}

main().catch((err) => {
  document.querySelector("main").insertAdjacentHTML("afterbegin",
    `<div class="card" style="border-color:#f5b5b5">Could not load data (${esc(err.message || err)}). If you opened index.html directly from disk, serve the folder over http (e.g. <code>python3 -m http.server</code>) or use the GitHub Pages link.</div>`);
});
