# Greekio: notes for coding agents

This file is for any AI agent or person working in this repo. CLAUDE.md points here, so this is the single source.

## Rule: keep this file current

Whenever you change something this file describes (a channel, a shared lib, a script, an env var, the git workflow, the hosting setup) update AGENTS.md in the same commit. If CLAUDE.md ever needs more than the pointer it has, keep the two in step. Stale notes are worse than none.

## What the project is

Greekio is a Stremio add-on for Greek TV that also works in Nuvio. (Renamed from "Greek TV" in Dec 2026: that name belongs to an old, unmaintained add-on. Manifest id `com.ndamalos.greekio`. Repo: github.com/ndamalos/greekio, private for now; local folder Documents\GitHub\Greekio.) The goal is to let people whose TV isn't smart, but who have an Android TV box, watch Greek channels: live TV and the free on-demand episodes the broadcasters put on their own websites.

What the add-on shows:
- A **Live** row. Live must play inside Stremio, never by opening a browser.
- A **Series** row with name and poster for each show.
- **Movies** only through search, with no row.
- Only free, DRM-free content the broadcaster serves to anyone. No paid tiers (ANT1+, etc.) and no DRM.
- Nothing that cannot be played. Shows with no playable episodes, episodes without a stream and dead live feeds are hidden (see availability below).

## Layout

```
src/index.js            add-on server: manifest, catalog/meta/stream handlers, IMDb and availability filters
src/check.js            npm run check: probes every live feed and a sample of each channel
src/map-imdb.js         npm run map-imdb: matches our shows to IMDb ids via Cinemeta
src/channels/index.js   loads every module in the folder; ORDER sets the order in rows
src/channels/<key>.js   one module per channel
src/lib/http.js         cached(), getHtml() (cheerio), normalise(), UA
src/lib/live.js         liveChannel()/liveOnly() helpers, logos; one direct stream per live feed
src/lib/base.js         public base URL per request (X-Forwarded-Host aware), BASE_URL to fix it
assets/greekio.png      add-on icon (Mati charm looking down-right), 512x512; master assets/greekio.svg. /manifest.json is served by a route in index.js that adds `logo`
assets/logos/           512x512 live tiles served at /assets/logos/; rebuild with scripts/make-logos.js (ffmpeg)
src/lib/availability.js background index of what plays (data/availability.json)
src/lib/quality.js      "1080p" + "Auto" stream choices for on-demand HLS
src/lib/imdb.js         IMDb map (data/imdb-map.json), one entry per show
data/imdb-map.json      committed: IMDb matches and manual overrides
data/availability.json  runtime only, gitignored
```

## Channel module interface

Each file in `src/channels/` exports an object with `key`, `name` and any of:

- `live()`: the live items for the Live row
- `listSeries()`, `searchSeries(q)`, `searchMovies(q)`
- `getMeta(id)`: series meta with `videos` (season/episode where known)
- `getStreams(id)`: stream objects; return `[]` when there is nothing to play (trailers, previews, removed videos)
- optional `hasStream(id)`, used by the availability index instead of `getStreams`

Ids are always prefixed `<key>:`. VOD HLS streams set `behaviorHints.notWebReady: true`; MP4 streams and live streams don't. Cache stream lookups (12h is the norm) and page lists with `cached()` from lib/http.js.

## Channels and their sources

| Key | Live | On demand | Source |
|---|---|---|---|
| ert | ERT1, ERT2 Sport, ERT3, ERT News | (see ertflix) | ERT HLS (audio is a separate track; players handle it) |
| ertflix | | series, shows, docs, kids, films | ERTFLIX API with a guest token (POST ias/v2/anonymoustoken, tenant nagra); only `/vod-nodrm/` HLS |
| megatv | MEGA | series, shows | megatv.com HLS with Greek subtitles (owned by the MEGA thread) |
| ant1 | ANT1 | shows | antenna.gr: free `/watch/` episodes only, via PlayerDataGraphQL_v2 and WEBTVvideosPerCategory; MP4. Skip the numeric "ANT1 Trailers" category |
| alpha | Alpha | series, shows | alphatv.gr episode pages, `[data-video-url]` MP4 (siliconweb host rewritten to alphavod.alphatv.gr) |
| star | Star | series, shows | star.gr show and tag pages; `[data-video]` key to deliver2.siliconweb.com/kwik HLS |
| skai | Skai | series, shows, docs | skai.gr `var data = {...}` JSON. **Rate-limited**: at most 2 requests at a time, back off on 429. Sneak previews and trailers return no stream |
| open | Open | shows | tvopen.gr templates/data/showVideos and player JSON (HLS and MP4) |
| mak | MAK TV | | live HLS only |
| action24 | Action24 | | live only |
| vouli | Vouli TV | | live only (its on-demand is YouTube-only) |

Only ERTFLIX has movies. Details per channel are in the comments at the top of each module and in README.md.

## Shared behaviour

- **IMDb map** (lib/imdb.js): a show with an IMDb match is served under its `tt` id, so Stremio shows one entry (Cinemeta's) with our streams on it. `npm run map-imdb` fills `data/imdb-map.json`; `overrides` in that file always win (`null` = never match). Commit the map after running it.
- **Availability** (lib/availability.js): runs in the background, a few requests at a time, and hides unplayable episodes, shows that have nothing playable, and live feeds that don't answer. Every episode is rechecked daily, the newest few hourly, live every 15 minutes. A channel module needs no filter of its own.
- **Quality choices** (lib/quality.js): for episodes and movies (our ids and tt ids) an HLS master with two or more video variants becomes two streams, "Greekio · <channel> · 1080p" (the 1080p variant playlist, or the highest if there is no 1080p) and "Greekio · <channel> · Auto" (the master). Skipped when the variant's audio is a separate playlist. MP4 and single-variant HLS stay one stream; live stays one stream. Channel modules return just the master.
- **Live logos**: Stremio shows live posters as square tiles and crops wide images, so each channel has a square tile in assets/logos/ (logo at ~80% on a solid background). A feed's `logo` is the tile's file name; live.js turns it into `<base URL>/assets/logos/<file>`. To add one, add a line to TILES in scripts/make-logos.js (prefer Wikimedia Commons, note the licence in README Notice) and run it.
- **Live streams** (lib/live.js): one direct link to the broadcaster's playlist, no `notWebReady` (it routes through Stremio's streaming server, which rejects live HLS). Feeds with audio as a separate HLS rendition (ERT, Βουλή, ANT1, MAK) play with sound in Stremio and Nuvio on Android TV, phone and desktop (tested Dec 2026), so there is no ffmpeg remux.

## Run and test

```
npm install
npm start                 # http://127.0.0.1:7000/manifest.json, install that URL in Stremio or Nuvio
npm run check             # live feeds and a sample stream per channel
npm run map-imdb          # refresh data/imdb-map.json
```

Needs Node 18+. Env vars: `PORT`, `BASE_URL` (optional; otherwise taken from each request), `AVAILABILITY=off` (turns the availability index off), `AVAILABILITY_CONCURRENCY`, and per-channel page caps such as `SKAI_MAX_EPISODE_PAGES`, `ALPHA_MAX_EPISODE_PAGES`, `OPEN_MAX_EPISODE_PAGES`, `ANT1_MAX_EPISODE_PAGES`, `MEGA_MAX_EPISODE_PAGES`. All are listed in `.env.example`; add any new one there too.

To test a stream, fetch the playlist down to one segment (that's what check.js does) or play it. Stremio web can't reach a local add-on (Private Network Access), so test in the Stremio desktop or Android app, or through a tunnel.

## Git rules

- Several agents share **one working tree** on this PC. Keep it on `main`. Check `git branch --show-current` and `git status` before any switch.
- One branch per channel (`alpha`, `skai`, ...). Use it only for the moment of the commit: `git switch -c <ch>`, `git add <your files>`, commit, `git switch main`, `git merge --ff-only <ch>`.
- Add only the files you changed by name. Never `git add -A` or `git add .`, and never revert or stash another agent's uncommitted work.
- Merge a channel into main once its streams have been checked to play.
- Don't push or open pull requests unless asked.

## Hosting (under discussion)

Not settled. Nikos wants the add-on free for anyone and not dependent on a server he runs (an earlier idea was his Oracle Cloud VM; that is no longer the plan).

Leading direction:
- A nightly GitHub Actions job scrapes the channels and writes the add-on's responses as static files (manifest, catalogs, metas, streams) to Cloudflare Pages.
- A small Cloudflare Worker answers search from a prebuilt title index.
- No ffmpeg: direct live feeds play with sound (tested on Android TV, phone and PC).

Open questions:
- Can GitHub runners reach the Greek-only sites (geo-blocking)?

Video always streams straight from the broadcasters to the player. Nuvio plugins can't make Live and Series rows, so this stays a Stremio add-on (Nuvio installs it the same way). Update this section when hosting is decided.
