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
  sev: 2, band: false, ref: true, fc: true, years: 0, seasMode: "abs",
};
let W = [], EV = [], CAL = [], META = {}, FC = [], FMETA = {}, FX = {}, ready = false;

const load = (f) => new Promise((res, rej) =>
  Papa.parse(`data/${f}`, { download: true, header: true, skipEmptyLines: true, complete: (r) => res(r.data), error: rej }));
const num = (x) => (x === "" || x == null ? null : +x);
const fmt = (x, d = 0) => (x == null ? "–" : x.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d }));
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

async function main() {
  [W, EV, CAL] = await Promise.all([load("weekly_prices.csv"), load("events.csv"), load("calendar.csv")]);
  META = await fetch("data/meta.json").then((r) => r.json()).catch(() => ({}));
  FC = await load("forecast.csv").catch(() => []);
  FMETA = await fetch("data/forecast_meta.json").then((r) => r.json()).catch(() => ({}));
  FX = await fetch("data/forecast_explain.json").then((r) => r.json()).catch(() => ({}));
  FC.forEach((f) => { f.mid = +f.mid; f.p10 = +f.p10; f.p90 = +f.p90; f.h_weeks = +f.h_weeks; });
  document.getElementById("asof").textContent = `Data as of ${META.data_as_of || W[W.length - 1].date} · static snapshot`;
  EV.forEach((e) => (e.severity = +e.severity || 1));
  buildControls(); kpis(); drawMain(); drawSeason(); drawYears(); drawPiglet(); upcoming(); buildTable(); buildForecast(); buildExplain(); ready = true;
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
  document.getElementById("fc").onchange = (e) => { state.fc = e.target.checked; drawMain(); };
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


/* ---------- "today" marker (browser's local date) ---------- */
function todayISO() { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); }
function todayMonthPos() {  // position on a Jan..Dec category axis (category i is centred on day ~15)
  const d = new Date(), days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return d.getMonth() + (d.getDate() - 0.5) / days - 0.5;
}
function todayMarks(x) {
  return {
    shape: { type: "line", xref: "x", yref: "paper", x0: x, x1: x, y0: 0, y1: 1, line: { color: "#e11d48", width: 1.5, dash: "dash" } },
    ann: { xref: "x", yref: "paper", x, y: 1, yanchor: "top", xanchor: "right", text: "วันนี้ · Today ", showarrow: false,
      font: { size: 11, color: "#e11d48" }, bgcolor: "rgba(255,255,255,.85)" },
  };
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
  if (state.fc && FC.length) {
    REGIONS.filter((r) => state.regions.has(r.key)).forEach((r) => {
      const f = FC.filter((x) => x.region === r.key);
      if (!f.length) return;
      // start the forecast from the last actual point so the lines join
      const lastI = W.map((w) => num(w[`${r.key}_mid`])).findLastIndex((v) => v != null);
      const x0 = W[lastI].date, y0 = num(W[lastI][`${r.key}_mid`]);
      const xs = [x0, ...f.map((d) => d.date)];
      if (state.regions.size <= 2) {   // with more regions the bands only blur into each other
        traces.push({ x: xs, y: [y0, ...f.map((d) => d.p90)], type: "scatter", mode: "lines", line: { width: 0 },
          hoverinfo: "skip", showlegend: false });
        traces.push({ x: xs, y: [y0, ...f.map((d) => d.p10)], type: "scatter", mode: "lines", fill: "tonexty",
          fillcolor: r.color + "26", line: { width: 0 }, hoverinfo: "skip", showlegend: false });
      }
      traces.push({ x: xs, y: [y0, ...f.map((d) => d.mid)], type: "scatter", mode: "lines", name: `${r.th} forecast`,
        line: { color: r.color, width: 2, dash: "dash" },
        customdata: [[y0, y0, 0], ...f.map((d) => [d.p10, d.p90, d.h_weeks])],
        hovertemplate: `<b>${r.th} คาดการณ์</b> %{y:.1f} บาท/กก.<br>ราคาลง %{customdata[0]:.1f} – ราคาขึ้น %{customdata[1]:.1f}<extra>%{x|%d %b %Y}</extra>` });
    });
  }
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
  const today = todayISO(), tm = todayMarks(today);
  shapes.push(tm.shape);
  let endS = today > W[W.length - 1].date ? today : W[W.length - 1].date;
  if (state.fc && FC.length) endS = FC.reduce((m, f) => (f.date > m ? f.date : m), endS);
  const xEnd = new Date(endS); xEnd.setDate(xEnd.getDate() + 10);
  const layout = {
    margin: { l: 48, r: 12, t: 8, b: 30 }, hovermode: "closest", showlegend: false,
    legend: { orientation: "h", y: 1.06, font: { size: 12 } },
    xaxis: { range: [rangeStart(), xEnd.toISOString().slice(0, 10)], rangeslider: { visible: false }, gridcolor: "#eee" },
    yaxis: { domain: [0.27, 1], title: { text: "บาท/กก.", font: { size: 12 } }, gridcolor: "#eee", zeroline: false },
    yaxis2: { domain: [0, 0.22], tickvals: typeKeys.map((_, i) => i), ticktext: typeKeys.map((k) => TYPES[k].th),
      tickfont: { size: 10 }, range: [-0.7, typeKeys.length - 0.3], gridcolor: "#f3f3f3", fixedrange: true },
    shapes, annotations: [tm.ann], font: { family: "IBM Plex Sans Thai, sans-serif" }, plot_bgcolor: "#fff", paper_bgcolor: "#fff",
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
    xaxis: { gridcolor: "#f3f3f3", range: [-0.5, 11.5] },
    shapes: [todayMarks(todayMonthPos()).shape], annotations: [todayMarks(todayMonthPos()).ann],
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
  const f = FC.filter((x) => x.region === key);
  if (f.length) {
    const byM = {};
    f.forEach((d) => ((byM[d.date.slice(0, 7)] ??= []).push(d.mid)));
    const yrs = [...new Set(Object.keys(byM).map((k) => k.slice(0, 4)))].filter((y) => Object.keys(byM).filter((k) => k.startsWith(y)).length >= 3);
    yrs.forEach((y) => {
      const ys = MONTHS.map((_, m) => { const a = byM[`${y}-${String(m + 1).padStart(2, "0")}`]; return a ? a.reduce((s, x) => s + x, 0) / a.length : null; });
      traces.push({ x: MONTHS, y: ys, name: `${y} (${+y + 543}) คาดการณ์`, type: "scatter", mode: "lines+markers",
        line: { width: 2.5, color: "#111", dash: "dash" }, marker: { size: 5 }, connectgaps: false,
        hovertemplate: `${y} คาดการณ์: %{y:.1f}<extra>%{x}</extra>` });
    });
  }
  Plotly.react("chart-years", traces, {
    margin: { l: 44, r: 10, t: 8, b: 30 }, legend: { font: { size: 11 } }, font: { family: "IBM Plex Sans Thai, sans-serif" },
    yaxis: { title: { text: "บาท/กก.", font: { size: 12 } }, gridcolor: "#eee" }, xaxis: { gridcolor: "#f3f3f3", range: [-0.5, 11.5] },
    shapes: [todayMarks(todayMonthPos()).shape], annotations: [todayMarks(todayMonthPos()).ann],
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
    shapes: [{ type: "rect", xref: "x", yref: "paper", x0: "2022-05-15", x1: "2022-11-23", y0: 0, y1: 1, fillcolor: "rgba(180,83,42,.10)", line: { width: 0 }, layer: "below" },
      todayMarks(todayISO()).shape],
    annotations: [todayMarks(todayISO()).ann],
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

/* ---------- forecast card ---------- */
const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const thDate = (iso) => { const [y, m, d] = iso.split("-"); return `${+d} ${TH_MONTHS[+m - 1]} ${+y + 543}`; };
let fcRegion = "west";
function buildForecast() {
  const box = document.getElementById("fcbox"); if (!box) return;
  if (!FC.length) { box.innerHTML = `<p class="muted">No forecast file.</p>`; return; }
  const seg = document.getElementById("fcregion");
  if (!seg.children.length) {
    REGIONS.forEach((r) => {
      const b = document.createElement("button");
      b.dataset.k = r.key; b.style.setProperty("--c", r.color);
      b.innerHTML = `${r.th} <span class="en">${r.en}</span>`;
      b.onclick = () => { fcRegion = r.key; buildForecast(); buildExplain(); };
      seg.appendChild(b);
    });
  }
  [...seg.children].forEach((b) => b.classList.toggle("on", b.dataset.k === fcRegion));
  const reg = REGIONS.find((r) => r.key === fcRegion);
  const f = FC.filter((x) => x.region === fcRegion);
  const byM = {};
  f.forEach((d) => ((byM[d.date.slice(0, 7)] ??= []).push(d)));
  const months = Object.entries(byM).map(([m, a]) => {
    const [y, mo] = m.split("-");
    return { label: `${TH_MONTHS[+mo - 1]} ${String(+y + 543).slice(2)}`, full: `${TH_MONTHS[+mo - 1]} ${+y + 543}`,
      low: Math.min(...a.map((x) => x.p10)), mid: a.reduce((s, x) => s + x.mid, 0) / a.length, high: Math.max(...a.map((x) => x.p90)) };
  });
  const lowest = months.reduce((a, b) => (b.low < a.low ? b : a)), best = months.reduce((a, b) => (b.mid > a.mid ? b : a));
  const worst = months.reduce((a, b) => (b.mid < a.mid ? b : a));
  const acc = (FMETA.mae_by_region_months || {})[fcRegion] || {};
  const rows = months.map((m) => `<tr${m === lowest ? ' class="hl"' : ""}><td class="nowrap">${m.full}</td>
      <td class="num lowc">${fmt(m.low, 1)}</td><td class="num mid">${fmt(m.mid, 1)}</td><td class="num highc">${fmt(m.high, 1)}</td></tr>`).join("");
  box.innerHTML = `
    <div class="fclegend">
      <span><i class="lg mid" style="--c:${reg.color}"></i><b>ราคาคาดการณ์</b> — ราคาที่น่าจะเป็นมากที่สุด ใช้วางแผนทั่วไป</span>
      <span><i class="lg low"></i><b>กรณีราคาลง</b> — โอกาสที่ราคาจริงจะต่ำกว่านี้ ~1 ใน 10 → ใช้เป็น <b>ราคาขั้นต่ำในการวารันตี</b></span>
      <span><i class="lg high"></i><b>กรณีราคาขึ้น</b> — โอกาสที่ราคาจริงจะสูงกว่านี้ ~1 ใน 10 → ใช้ดูว่าต้องเผื่อ price flexibility แค่ไหน</span>
    </div>
    <div class="fcsum">
      <div><div class="k">ช่วงราคาดีสุด</div><div class="v">${best.full}</div><div class="muted">คาด ~${fmt(best.mid, 1)} บาท/กก.</div></div>
      <div><div class="k">ช่วงราคาต่ำสุด</div><div class="v">${worst.full}</div><div class="muted">คาด ~${fmt(worst.mid, 1)} บาท/กก.</div></div>
      <div class="warn"><div class="k">กรณีราคาลง ต่ำสุดของทั้งปี</div><div class="v">${fmt(lowest.low, 1)} บาท/กก.</div><div class="muted">เดือนที่เสี่ยงสุด: ${lowest.full}</div></div>
      <div><div class="k">ความแม่นยำ (คลาดเคลื่อนเฉลี่ย)</div><div class="v">±${fmt(acc["3"], 1)} / ±${fmt(acc["12"], 1)}</div><div class="muted">บาท/กก. ที่ 3 / 12 เดือนข้างหน้า</div></div>
    </div>
    <div class="fcgrid">
      <div id="fcchart" class="chart"></div>
      <div class="tablewrap"><table class="fctable"><thead><tr><th>เดือน</th><th class="lowc">กรณีราคาลง<br><span class="muted">ขั้นต่ำวารันตี</span></th>
        <th>ราคาคาดการณ์</th><th class="highc">กรณีราคาขึ้น</th></tr></thead><tbody>${rows}</tbody></table></div>
    </div>
    <div class="howshort">
      <b>วิธีคิดแบบสั้นๆ:</b> ดูว่าในอดีตแต่ละเดือนราคามักสูง/ต่ำกว่าค่าเฉลี่ยของปีกี่ % แล้วนำมาใช้กับราคาปัจจุบัน
      โดยให้ราคาค่อยๆ กลับเข้าหาค่าเฉลี่ย 3 ปี ช่วงราคาลง/ขึ้นมาจากการทดสอบกับข้อมูลจริงย้อนหลังตั้งแต่ 2564
      โมเดลไม่รู้ล่วงหน้าเรื่องโรคระบาดหรือนโยบาย ข้อมูลถึง ${esc(FMETA.origin ? thDate(FMETA.origin) : "")}
      <a href="#howto" class="more">ดูวิธีคิดแบบละเอียด ↓</a>
    </div>`;
  // range chart: low–high bar per month, expected as a line
  const L = months.map((m) => m.label);
  Plotly.react("fcchart", [
    { x: L, y: months.map((m) => m.high - m.low), base: months.map((m) => m.low), type: "bar", name: "ช่วงราคาลง–ขึ้น",
      marker: { color: reg.color + "33", line: { color: reg.color + "66", width: 1 } }, width: 0.55,
      customdata: months.map((m) => [m.low, m.high]), hovertemplate: "%{x}<br>ราคาลง %{customdata[0]:.1f} – ราคาขึ้น %{customdata[1]:.1f}<extra></extra>" },
    { x: L, y: months.map((m) => m.mid), type: "scatter", mode: "lines+markers+text", name: "ราคาคาดการณ์",
      line: { color: reg.color, width: 2.5 }, marker: { size: 7 }, text: months.map((m) => m.mid.toFixed(0)), textposition: "top center",
      textfont: { size: 10, color: reg.color }, hovertemplate: "%{x}: คาด %{y:.1f} บาท/กก.<extra></extra>" },
    { x: L, y: months.map((m) => m.low), type: "scatter", mode: "markers", name: "กรณีราคาลง (ขั้นต่ำวารันตี)",
      marker: { symbol: "line-ew-open", size: 18, color: "#1d2127", line: { width: 3 } }, hovertemplate: "%{x}: ราคาลง %{y:.1f}<extra></extra>" },
    { x: L, y: months.map((m) => m.high), type: "scatter", mode: "markers", name: "กรณีราคาขึ้น",
      marker: { symbol: "line-ew-open", size: 18, color: "#15803d", line: { width: 3 } }, hovertemplate: "%{x}: ราคาขึ้น %{y:.1f}<extra></extra>" },
  ], { margin: { l: 44, r: 10, t: 10, b: 40 }, font: { family: "IBM Plex Sans Thai, sans-serif", size: 11 }, showlegend: true,
    legend: { orientation: "h", y: -0.16 }, yaxis: { gridcolor: "#eee", title: { text: "บาท/กก.", font: { size: 11 } } },
    xaxis: { gridcolor: "#f6f6f6" }, plot_bgcolor: "#fff", paper_bgcolor: "#fff" }, { responsive: true, displaylogo: false, displayModeBar: false });
}

/* ---------- "how the forecast works" (Thai explainer, live numbers) ---------- */
const pct = (f) => `${f >= 1 ? "+" : "−"}${fmt(Math.abs(f - 1) * 100, 1)}%`;
const small = (title) => ({ margin: { l: 44, r: 10, t: 6, b: 30 }, font: { family: "IBM Plex Sans Thai, sans-serif", size: 11 },
  showlegend: true, legend: { orientation: "h", y: -0.18, font: { size: 11 } }, yaxis: { gridcolor: "#eee", title: { text: title, font: { size: 11 } } },
  xaxis: { gridcolor: "#f3f3f3" }, plot_bgcolor: "#fff", paper_bgcolor: "#fff" });
const CFG = { responsive: true, displaylogo: false, displayModeBar: false };

function buildExplain() {
  const box = document.getElementById("xbox"); if (!box) return;
  const key = fcRegion;
  const x = FX[key]; if (!x) { box.innerHTML = `<p class="muted">No explainer data.</p>`; return; }
  const reg = REGIONS.find((r) => r.key === key);
  const sm = x.season_by_month;
  const hiM = sm.indexOf(Math.max(...sm)), loM = sm.indexOf(Math.min(...sm));
  const f = FC.filter((d) => d.region === key);
  const end = f[f.length - 1];
  const minP10 = f.reduce((a, b) => (b.p10 < a.p10 ? b : a), f[0]);
  const acc = (FMETA.mae_all_regions || {});
  const above = x.mean3y > x.level_now;
  box.innerHTML = `
  <div class="steps">
    <div class="step"><div class="sn">1</div><div>
      <h3>ดูราคาย้อนหลัง และเส้นแนวโน้ม (Trend)</h3>
      <p>เส้นสีคือราคาจริงรายสัปดาห์ของ<b>${reg.th}</b> เส้นสีเทาคือ <b>ค่าเฉลี่ย 52 สัปดาห์</b> (ราคาเฉลี่ยของ “ปีรอบๆ สัปดาห์นั้น”)
      ถ้าราคาอยู่ <b>เหนือ</b>เส้นเทา แปลว่าช่วงนั้นแพงกว่าปกติของปีนั้น ถ้าอยู่ <b>ใต้</b>เส้นเทา แปลว่าถูกกว่าปกติ
      (เส้นเทาหยุดก่อนปัจจุบันครึ่งปี เพราะต้องใช้ข้อมูลทั้งก่อนและหลังมาเฉลี่ย)</p>
      <div id="x1" class="xchart"></div></div></div>

    <div class="step"><div class="sn">2</div><div>
      <h3>หา “ฤดูกาล” ของแต่ละเดือน (Seasonal factor)</h3>
      <p>เอาราคาแต่ละสัปดาห์ ÷ เส้นเทา แล้วดูทุกปีย้อนหลัง (2561–2569 ไม่นับช่วงตรึงราคา 2565) ว่าแต่ละเดือนมักสูง/ต่ำกว่าค่าเฉลี่ยของปีกี่ %
      ใช้ <b>median</b> (ค่ากลาง) เพื่อไม่ให้ปีที่ผิดปกติปีเดียวดึงผล และให้น้ำหนักปีล่าสุดมากกว่า</p>
      <p>ผล${reg.th}: <b>${TH_MONTHS[hiM]}</b> มักแพงสุด (<span class="up">${pct(sm[hiM])}</span>)
      ส่วน <b>${TH_MONTHS[loM]}</b> มักถูกสุด (<span class="down">${pct(sm[loM])}</span>) เทียบกับค่าเฉลี่ยของปี</p>
      <div id="x2" class="xchart"></div></div></div>

    <div class="step"><div class="sn">3</div><div>
      <h3>ตอนนี้ราคา “จริงๆ” อยู่ระดับไหน (Base level)</h3>
      <p>ราคาล่าสุด (${thDate(x.origin)}) = <b>${fmt(x.last, 1)} บาท</b> แต่ช่วงนี้ของปีปกติราคาจะ ${pct(x.season_now)} จากค่าเฉลี่ย
      → ถ้าตัดผลฤดูกาลออก ราคา “พื้นฐาน” ตอนนี้ = ${fmt(x.last, 1)} ÷ ${x.season_now} ≈ <b>${fmt(x.level_now, 1)} บาท</b></p>
      <p>ราคาหมูมีวัฏจักรหลายปี (หมูแพง → คนเลี้ยงเพิ่ม → หมูล้น → ราคาตก → เลิกเลี้ยง → แพงอีก) ราคาจึงมักค่อยๆ
      <b>กลับเข้าหาค่าเฉลี่ย 3 ปี</b> (<i>mean reversion</i>) = <b>${fmt(x.mean3y, 1)} บาท</b>
      ตอนนี้ base level ${above ? "ต่ำกว่า" : "สูงกว่า"}ค่าเฉลี่ย จึงคาดว่าจะค่อยๆ ${above ? "ขยับขึ้น" : "ลดลง"}
      (ปรับเข้าหาทีละ ${fmt((1 - (x.phi || 0.97)) * 100, 0)}% ของช่องว่างต่อสัปดาห์ — ตัวเลขนี้เลือกจากการทดสอบย้อนหลัง ไม่ได้เดา)</p>
      <div id="x3" class="xchart"></div></div></div>

    <div class="step"><div class="sn">4</div><div>
      <h3>รวมกัน = ราคาคาดการณ์ + ช่วงความไม่แน่นอน</h3>
      <p><b>ราคาคาดการณ์ = Base level (ขั้น 3) × Seasonal factor (ขั้น 2)</b> ของแต่ละสัปดาห์ข้างหน้า สูงสุด 52 สัปดาห์</p>
      <p>แถบสีอ่อนคือ <b>ช่วง 80%</b> (P10–P90): จากการทดสอบในอดีต ราคาจริงตกอยู่ในช่วงนี้ ~${fmt((FMETA.band_coverage_backtest || 0) * 100, 0)}% ของครั้ง
      ยิ่งพยากรณ์ไกล แถบยิ่งกว้าง เพราะยิ่งไม่แน่นอน เช่น สัปดาห์สุดท้าย (${thDate(end.date)}) คาด <b>${fmt(end.mid, 1)}</b> บาท ช่วง ${fmt(end.p10, 1)}–${fmt(end.p90, 1)}</p>
      <div id="x4" class="xchart"></div></div></div>

    <div class="step"><div class="sn">5</div><div>
      <h3>ทดสอบย้อนหลังว่าแม่นแค่ไหน (Backtest)</h3>
      <p>สมมติว่าเรายืนอยู่ที่ทุกๆ 4 สัปดาห์ตั้งแต่ปี 2564 ใช้เฉพาะข้อมูลก่อนวันนั้น พยากรณ์ไปข้างหน้า แล้วเทียบกับราคาจริงที่เกิดขึ้น
      ตัวเลขคือ <b>ค่าคลาดเคลื่อนเฉลี่ย</b> (<i>MAE</i>) เป็นบาท/กก. ทุกภาค เทียบกับวิธีง่ายสุด “ราคาคงเดิม” (<i>naive</i>)</p>
      <p>สรุป: 1 เดือนข้างหน้า วิธีนี้ <b>ไม่ได้ดีกว่า</b> การใช้ราคาปัจจุบัน แต่ 3–12 เดือนดีกว่า และที่ 12 เดือนคลาดเคลื่อนน้อยกว่า ~${fmt((1 - acc.best?.["12"] / acc.naive?.["12"]) * 100, 0)}%</p>
      <div id="x5" class="xchart"></div></div></div>

    <div class="step"><div class="sn">6</div><div>
      <h3>เอาไปใช้กับการวารันตีราคา / ตั้ง GP อย่างไร</h3>
      <ul>
        <li><b>เส้นคาดการณ์</b> = ราคาที่ “น่าจะเป็น” ใช้วางแผนทั่วไป</li>
        <li><b>P10 (floor)</b> = ราคาต่ำที่ยังสมจริง: ราคาจริงจะต่ำกว่าเส้นนี้ประมาณ <b>1 ใน 10</b> ครั้ง เหมาะใช้เป็น <b>ราคาขั้นต่ำในการวารันตี</b> เพื่อคุม GP</li>
        <li><b>P90</b> = ราคาสูงที่ยังสมจริง: ใช้ดูว่าถ้าตลาดขึ้นแรง ควรมี price flexibility แค่ไหน</li>
        <li>ตัวอย่าง${reg.th}: ช่วงที่เสี่ยงสุดคือสัปดาห์ ${thDate(minP10.date)} — คาด ${fmt(minP10.mid, 1)} บาท แต่ P10 = <b>${fmt(minP10.p10, 1)} บาท</b></li>
        <li>ข้อจำกัด: โมเดล <b>ไม่รู้ล่วงหน้า</b>เรื่องโรคระบาด/นโยบาย/หมูเถื่อน — ถ้ามีข่าวใหญ่ ให้ใช้ดุลยพินิจเพิ่ม และควรรันใหม่ทุกครั้งที่มีราคาใหม่</li>
      </ul></div></div>
  </div>
  <details class="gloss"><summary>คำศัพท์ · Glossary</summary>
    <dl>
      <dt>Trend</dt><dd>ค่าเฉลี่ยเคลื่อนที่ 52 สัปดาห์ — ระดับราคา “ปกติ” ของช่วงปีนั้น</dd>
      <dt>Seasonal factor</dt><dd>ตัวคูณประจำสัปดาห์/เดือน เช่น 1.07 = ปกติสูงกว่าค่าเฉลี่ยของปี 7%</dd>
      <dt>Median</dt><dd>ค่ากลางเมื่อเรียงข้อมูล ทนต่อค่าผิดปกติมากกว่าค่าเฉลี่ย</dd>
      <dt>Base level</dt><dd>ราคาปัจจุบันที่ตัดผลฤดูกาลออกแล้ว</dd>
      <dt>Mean reversion</dt><dd>แนวโน้มที่ราคาจะค่อยๆ กลับเข้าหาค่าเฉลี่ยระยะยาว</dd>
      <dt>Backtest</dt><dd>ทดลองพยากรณ์ในอดีตโดยไม่ใช้ข้อมูลอนาคต เพื่อวัดความแม่นจริง</dd>
      <dt>MAE</dt><dd>Mean Absolute Error — เฉลี่ยแล้วพยากรณ์ผิดไปกี่บาท</dd>
      <dt>P10 / P90</dt><dd>ค่าที่ราคาจริงต่ำกว่า 10% / 90% ของครั้ง → ช่วงระหว่างกลางคือ 80%</dd>
      <dt>Naive</dt><dd>วิธีพื้นฐาน “ราคาเท่าเดิม” ใช้เป็นเกณฑ์เทียบ ถ้าโมเดลไม่ชนะวิธีนี้ก็ไม่ควรใช้</dd>
    </dl></details>`;

  // 1. price + trend
  Plotly.react("x1", [
    { x: x.hist_dates, y: x.hist_price, name: "ราคาจริง", type: "scatter", mode: "lines", line: { color: reg.color, width: 1.6, shape: "hv" }, connectgaps: false },
    { x: x.hist_dates, y: x.hist_trend, name: "Trend (เฉลี่ย 52 สัปดาห์)", type: "scatter", mode: "lines", line: { color: "#9ca3af", width: 2.5 }, connectgaps: false },
  ], small("บาท/กก."), CFG);
  // 2. seasonal factor bars
  Plotly.react("x2", [{ x: TH_MONTHS, y: sm.map((v) => (v - 1) * 100), type: "bar", name: "% เทียบค่าเฉลี่ยของปี",
    marker: { color: sm.map((v) => (v >= 1 ? "#16a34a" : "#dc2626")) }, hovertemplate: "%{x}: %{y:+.1f}%<extra></extra>",
    text: sm.map((v) => `${v >= 1 ? "+" : ""}${((v - 1) * 100).toFixed(1)}%`), textposition: "outside", cliponaxis: false }],
    { ...small("% vs ค่าเฉลี่ยของปี"), showlegend: false }, CFG);
  // 3. base level path
  Plotly.react("x3", [
    { x: [x.origin, ...x.fut_dates], y: [x.level_now, ...x.fut_level], name: "Base level (ตัดฤดูกาลแล้ว)", type: "scatter", mode: "lines", line: { color: "#111", width: 2.5 } },
    { x: [x.origin, x.fut_dates[x.fut_dates.length - 1]], y: [x.mean3y, x.mean3y], name: `ค่าเฉลี่ย 3 ปี ${fmt(x.mean3y, 1)}`, type: "scatter", mode: "lines", line: { color: "#9ca3af", dash: "dot", width: 2 } },
    { x: [x.origin], y: [x.last], name: `ราคาล่าสุด ${fmt(x.last, 1)}`, type: "scatter", mode: "markers", marker: { color: reg.color, size: 10 } },
  ], small("บาท/กก."), CFG);
  // 4. combine
  Plotly.react("x4", [
    { x: f.map((d) => d.date), y: f.map((d) => d.p90), type: "scatter", mode: "lines", line: { width: 0 }, showlegend: false, hoverinfo: "skip" },
    { x: f.map((d) => d.date), y: f.map((d) => d.p10), type: "scatter", mode: "lines", fill: "tonexty", fillcolor: reg.color + "26", line: { width: 0 }, name: "ช่วง 80% (P10–P90)" },
    { x: x.fut_dates, y: x.fut_level, name: "Base level (ขั้น 3)", type: "scatter", mode: "lines", line: { color: "#9ca3af", width: 1.5 } },
    { x: f.map((d) => d.date), y: f.map((d) => d.mid), name: "คาดการณ์ = level × season", type: "scatter", mode: "lines", line: { color: reg.color, width: 2.5, dash: "dash" } },
  ], small("บาท/กก."), CFG);
  // 5. backtest bars
  const H = ["1", "3", "6", "12"], HL = H.map((h) => `${h} เดือน`);
  Plotly.react("x5", [
    { x: HL, y: H.map((h) => acc.naive?.[h]), name: "ราคาคงเดิม (naive)", type: "bar", marker: { color: "#cbd5e1" }, text: H.map((h) => `±${fmt(acc.naive?.[h], 1)}`), textposition: "outside", cliponaxis: false },
    { x: HL, y: H.map((h) => acc.best?.[h]), name: "วิธีนี้", type: "bar", marker: { color: reg.color }, text: H.map((h) => `±${fmt(acc.best?.[h], 1)}`), textposition: "outside", cliponaxis: false },
  ], { ...small("คลาดเคลื่อนเฉลี่ย บาท/กก."), barmode: "group",
    yaxis: { gridcolor: "#eee", range: [0, Math.max(...H.map((h) => acc.naive?.[h] || 0)) * 1.2], title: { text: "คลาดเคลื่อนเฉลี่ย บาท/กก.", font: { size: 11 } } } }, CFG);
}
