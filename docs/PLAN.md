# About this site

- This is a **static snapshot**, hosted on GitHub Pages. The data files in `data/` are committed to the repo,
  and the page is interactive and filterable in the browser.
- **Nothing updates by itself.** There is no refresh button and no scheduled job. The "Data as of" date at
  the top of the page is the date of the latest weekly post included.
- Updating means regenerating the CSV files offline and committing them here.

## Data
| File | Contents |
|---|---|
| `data/weekly_prices_long.csv` | date, region (west/east/isan/north/south/ref_price), min, max, mid, source |
| `data/weekly_prices.csv` | one row per weekly post: all regions side by side, piglet price, reference price |
| `data/events.csv` | dated events (disease, policy, trade/smuggling, cost, market, weather, festival) with a source link |
| `data/calendar.csv` | วันพระ, Chinese worship days and Thai public holidays for 2025–2027 (myhora.com) |

Value `source` codes: `text` (from the post text), `vision_agree` / `vision_single` (read from the post image),
`carry` (ราคายืน, previous price carried forward), `delta` (previous price plus the announced change),
`vision_ref` (single reference price), `gap` (no price published).

## Known gaps
- May–Nov 2565 (2022): the price was frozen at 100 บาท/กก., and no regional prices were published.
- Jan–May 2569 (2026): only a Bangkok & vicinity reference price was published.

## Possible next steps (not planned now)
- A 12-month price forecast band per region.
- Automated weekly refresh.
