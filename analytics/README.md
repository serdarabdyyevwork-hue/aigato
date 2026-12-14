# Analytics

Used by the `data-analytics` agent (`.claude/agents/data-analytics.md`). This folder is **not deployed**. It is listed in `.assetsignore`, so it never goes public.

> Status, 14.12.2026: logging is in `app.js` ("Usage stats" section). Users can turn it off in Settings. It is on by default.
> - **Local:** `node tools/serve.mjs 8080` receives the events at `POST /analytics` and appends them to `raw/YYYY-MM-DD.jsonl`. It keeps only the events and fields listed here.
> - **Online:** nothing is sent until `data/istanbul.json` has `"analytics": { "url": "https://…" }`. That endpoint must store the same fields and nothing else: no IP addresses.
> - Events wait on the phone while offline (up to 500) and are sent in batches when the app goes to the background.

## Layout

```
analytics/
├── README.md              this file: layout, event schema, privacy rules
├── raw/                   incoming events, one file per day: YYYY-MM-DD.jsonl
├── processed/             agent aggregates and scripts, one folder per week: YYYY-Www/
└── reports/
    ├── _TEMPLATE.md       weekly report template
    └── YYYY-Www.md        weekly reports with the Kaizen proposal
```

## Event schema (one JSON object per line)

| Field | Type | Notes |
| --- | --- | --- |
| `t` | string | ISO time, UTC |
| `sid` | string | random id per app session; new on every launch |
| `v` | string | app cache version, e.g. `rota-v15` (`APP_VERSION` in app.js) |
| `lang` | `tr` \| `en` | UI language |
| `online` | bool | `navigator.onLine` at the event |
| `zone` | string \| null | district name only, e.g. `Kadıköy`. Never raw coordinates. |
| `ev` | string | event name, list below |
| `p` | object | event fields, list below |

| `ev` | `p` | Fired when |
| --- | --- | --- |
| `app_open` | `load_ms`, `installed` | city data loaded and app drawn |
| `route_open` | `route` (id in `data/istanbul.json`) | route chip tapped |
| `route_to_plan` | `route` | "add route to plan" tapped |
| `place_open` | `place` | place card opened |
| `trip_start` | `plan_stops` | "start walk" tapped |
| `visit` | `place`, `trip` (bool) | place marked visited |
| `trip_stop` | `min`, `km` | walk stopped |
| `metro_start` | `line`, `from`, `to` (station index) | metro estimate started |
| `metro_arrive` | `line` | estimate reached the stop |
| `metro_end` | `line`, `stops_left`, `by`: `user` \| `gps` | estimate stopped by the user, or GPS came back |
| `fare_calc` | `from`, `to` (place id or `me`), `km` | user picks a fare pair (not the default on launch) |
| `map_download` | `state`: `start` \| `done` \| `fail`, `ms` | offline map download |
| `market_view` | `market` | market opened on the map |
| `report_missing` | none (the text stays on the phone) | missing-info report saved |
| `error` | `msg` (first 200 chars), `src`, `line` | uncaught error or rejected promise |

Example:

```json
{"t":"2026-12-14T09:12:03Z","sid":"k3f9q2","v":"rota-v15","lang":"en","online":false,"zone":"Fatih","ev":"route_open","p":{"route":"yarimada"}}
```

## Privacy rules (KVKK)

- No name, e-mail, phone, IP, device id or precise location is stored. `sid` resets every launch.
- `zone` is the district only.
- Raw files are kept 90 days, then deleted. Weekly reports keep aggregates only.
- Groups under 10 sessions are reported as "<10".
- Before collecting any events, add a short notice to the app and the privacy text.
