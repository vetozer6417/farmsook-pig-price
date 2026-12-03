# ราคาสุกรขุนรายภาค – Thai live-pig prices by region

Interactive static dashboard (GitHub Pages) of weekly farm-gate live-pig prices in Thailand by region
(ตะวันตก, ตะวันออก, อีสาน, เหนือ, ใต้), 2561–2569 (2018–2026), with piglet prices, seasonality and a dated event log
(disease, policy, smuggled pork, feed cost, festivals).

**This is a static snapshot.** The data does not update by itself; see `docs/PLAN.md`.

## Files
- `index.html`, `assets/` – the site (Plotly + PapaParse, vendored; no external calls)
- `data/weekly_prices_long.csv` – date, region, min, max, mid, source (text / vision_agree / vision_single / carry / delta / gap)
- `data/weekly_prices.csv` – one row per week, all regions side by side + piglet price + reference price
- `data/events.csv` – dated events (auto-extracted from public posts; treat dates/severity as indicative)
- `data/calendar.csv` – วันพระ, Chinese worship days and Thai holidays 2025–2027 (myhora.com)

## Sources
- Swine Raisers Association of Thailand (สมาคมผู้เลี้ยงสุกรแห่งชาติ) – swinethailand.com weekly price posts and disease news
- myhora.com iCal calendars

## Run locally
```bash
python3 -m http.server 8000   # then open http://localhost:8000
```
