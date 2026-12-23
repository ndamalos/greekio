# Greekio: notes for coding agents

This file is for any AI agent or person working in this repo. CLAUDE.md points here, so this is the single source.

## Rule: keep this file current

Whenever you change something this file describes (a channel, a shared lib, a script, an env var, the git workflow, the hosting setup) update AGENTS.md in the same commit. If CLAUDE.md ever needs more than the pointer it has, keep the two in step. Stale notes are worse than none.

## What the project is

Greekio is a Stremio add-on for Greek TV that also works in Nuvio. (Renamed from "Greek TV" in Dec 2026: that name belongs to an old, unmaintained add-on. Manifest id `com.ndamalos.greekio`; the manifest's `stremioAddonsConfig` is the ownership claim for its stremio-addons.net listing, keep it. Repo: github.com/ndamalos/greekio, public; local folder still Documents\GitHub\GreekTv; renaming it to Greekio is planned.) The goal is to let people whose TV isn't smart, but who have an Android TV box, watch Greek channels: live TV and the free on-demand episodes the broadcasters put on their own websites.

What the add-on shows:
- A **Live** row. Live must play inside Stremio, never by opening a browser.
- A **Radio** row (Greek radio stations' own live audio streams), on by default with every station, off with `noradio`.
- A **Series** row with name and poster for each show.
- A **Films** row (`gr-movies`, ERTFLIX's films; Nikos, Dec 2026), also searchable; `nofilms` turns the row off and keeps search.
- Every row name starts with "Greekio" (Greekio Live, Greekio Σειρές, ...), as other add-ons do (Nikos, Dec 2026). Names are in `TEXT` in lib/options.js.
- Only free, DRM-free content the broadcaster serves to anyone. No paid tiers (ANT1+, etc.) and no DRM.
- Nothing that cannot be played. Shows with no playable episodes, episodes without a stream and dead live feeds are hidden (see availability below).

## Layout

```
src/addon.js            manifest and catalog/meta/stream handlers (IMDb, availability, quality); shared by server and static build
src/index.js            local add-on server (Express + SDK router) around src/addon.js
scripts/build-static.js static build for hosting (see Hosting)
scripts/static-answers.js  rows and show pages Cloudflare serves without the Worker (see Hosting, Worker)
scripts/last-good.js    last good show lists and streams for nights when a site fails
scripts/geo-probe.js    asks live feeds and sample VOD streams from the US runner whether they refuse viewers abroad (see Viewers abroad)
scripts/health.js       nightly health check (failing channels, deploy guard)
scripts/ai-fix.js, ai-review.js, gemini.js, github.js  automation (see Hosting)
worker/                 Cloudflare Worker that serves the build (src/index.js routes, resolve.js, stats.js, shard.js, backup-cron.js)
.github/                workflows, dependabot.yml, greekio.json (automation settings)
test/                   offline tests: npm test
docs/screenshots/       README screenshots (configure.png and configure-el.png are rendered from src/configure.js with headless Chrome, with location.origin swapped for the hosted URL; retake them when the page changes; stremio-*.jpg and nuvio-*.jpg are app screenshots from Nikos's PC, other add-ons' streams painted over)
src/configure.js        /configure page (English/Greek): install options, shows the install URL; reads options from its own URL
src/check.js            npm run check: probes every live feed and a sample of each channel
src/map-imdb.js         npm run map-imdb: matches our shows to IMDb ids via Cinemeta
src/channels/index.js   loads every module in the folder; ORDER sets the order in rows
src/channels/<key>.js   one module per channel
src/lib/http.js         cached(), getHtml() (cheerio), siteFetch(), uaFetch(), normalise(), UA (Greekio/<version> (+repo)) and BROWSER_UA fallback
src/lib/robots.js       robots.txt per site (daily): Crawl-delay kept, Disallow only counted (report())
src/lib/live.js         liveChannel()/liveOnly() helpers, logos; one direct stream per live feed (fixed url or async resolve())
src/lib/options.js      install options in the URL's first segment (parse/format, per-install manifest, row filters, quality filter); shared by server and Worker
src/lib/extras.js       optional extra channel groups (one kind of install option)
src/lib/base.js         public base URL per request (X-Forwarded-Host aware), BASE_URL to fix it
assets/greekio.png      add-on icon (Mati charm looking down-right), 512x512; master assets/greekio.svg. /manifest.json is served by a route in index.js (and in the Worker) that adds `logo`
assets/logos/           512x512 live tiles served at /assets/logos/; rebuild with scripts/make-logos.js (ffmpeg); text tiles for channels with no free logo from scripts/make-text-tiles.js (ImageMagick)
scripts/make-radio-tiles.js  Radio row tiles (assets/logos/radio-*.png): station logos from assets/logo-sources/radio/ (SOURCES.txt) on a square, rendered with Playwright's Chromium
assets/logo-sources/    logo images with no public URL, used by make-logos.js as local sources
src/lib/availability.js background index of what plays (data/availability.json)
src/lib/quality.js      one "Auto" stream (the adaptive master) for on-demand HLS; pickVariant/variantFor kept for check.js
src/lib/epg.js          TV guide from digea.gr (private channels) and ert.gr (ERT, Βουλή) -> { live id: [[start, end, title]] }
src/lib/epg-now.js      "Now / Next" lines on live tiles from that guide (no deps; the Worker uses it too)
src/lib/geo.js          the "only in Greece / Cyprus" notes for viewers abroad (no deps; used by the Worker)
src/lib/imdb.js         IMDb map (data/imdb-map.json), one entry per show
src/lib/poster.js       build-time poster check: AVIF/WebP behind a .jpg name (megatv.com) is swapped for WordPress's 768-wide JPEG copy, since Nuvio desktop and older Android TV boxes can't decode AVIF
data/imdb-map.json      committed: IMDb matches and manual overrides
data/availability.json  runtime only, gitignored
```

## Channel module interface

Each file in `src/channels/` exports an object with `key`, `name` and any of:

- `live()`: the live items for the Live row
- `listSeries()`, `listMovies()` (the Films row), `searchSeries(q)`, `searchMovies(q)`
- `getMeta(id)`: series meta with `videos` (season/episode where known; set `numbered: true` on a video whose episode number, and season if any, came from the site rather than its position, so the IMDb map can match it by number)
- `getStreams(id)`: stream objects; return `[]` when there is nothing to play (trailers, previews, removed videos)
- optional `hasStream(id)`, used by the availability index instead of `getStreams`

Fetch a channel's own pages and APIs with `getHtml()` or `siteFetch()` (lib/http.js); CDN playlists and checks use `uaFetch()`. Rules (Nikos, Dec 2026): send the honest `Greekio/<version>` user agent first and retry once with a Chrome user agent if the site answers 401/403/406; keep each site's robots.txt Crawl-delay; never drop content because of robots.txt Disallow (only count it). Known: tvopen.gr disallows `/templates/` (Open's episode APIs), antenna.gr has `Crawl-delay: 20`, megatv.com disallows 8 show pages, star.gr disallows `/webtv` and `/videos`. The build writes the counts to status.json (`robotsDisallowed`, `browserFallback`). Play-time lookups in the Worker (worker/src/resolve.js) use the same user agent fallback but no robots.txt.

Ids are always prefixed `<key>:`. Ids also arrive straight from requests (the local server takes any id), so check each part (e.g. `/^[a-z0-9-]+$/`) before it goes into a URL, CSS selector or RegExp, and escape every RegExp special character (star.js `validId`/`escapeRe`). `package.json` `overrides` pin patched `path-to-regexp` and `tmp` under stremio-addon-sdk; css-what's fix (8.x) is ESM-only and cheerio can't load it yet, so its alerts stay open. VOD HLS streams set `behaviorHints.notWebReady: true`; MP4 streams and live streams don't. Cache stream lookups (12h is the norm) and page lists with `cached()` from lib/http.js.

## Channels and their sources

| Key | Live | On demand | Source |
|---|---|---|---|
| ert | ERT1, ERT2 Sport, ERT3, ERT News, ERT World; extras: ERT Kids (`kids`), ERT Sports 1-4 (`sports`, opt-in with an own-risk note on /configure, Nikos's call Dec 2026) | (see ertflix) | ERT HLS (audio is a separate track; players handle it) |
| ertflix | | series, shows, docs, kids, films | ERTFLIX API with a guest token (POST ias/v2/anonymoustoken, tenant nagra); only `/vod-nodrm/` HLS. Hosted build: from `data/ertflix-snapshot.json` (`npm run ertflix-snapshot`, run in Greece about monthly and committed; `ERTFLIX_SOURCE=snapshot` reads it). Stream URLs carry no token; most need a Greek IP |
| ertarchive | | classic ERT series and kids' series (62 series, ~790 episodes, Dec 2026) | archive.ert.gr (ERT's free archive): WordPress REST `/wp-json/wp/v2/posts?categories=394,395,396,686,398,680` (~24 MB a day, cached 24h); one post = one episode, grouped by title; HLS `mediastream.ert.gr/vodedge/_definst_/mp4:archive/<player f= path>/playlist.m3u8` (the worldwide path; Greece-only items use a GR path we don't offer) |
| youtube | | full old series from official broadcaster YouTube channels (Sigma TV, Alpha, OPEN, MEGA) | YouTube Data API v3 with `YOUTUBE_API_KEY` (Actions secret, nightly build only; empty without it). A series = one of the channel's playlists where most public, embeddable videos run 20+ min (Alpha: only "Ολόκληρα Επεισόδια" playlists; news/trailer titles skipped); videos blocked in Greece are left out. Streams are `ytId` (YouTube in-app), so `hasStream` answers from the API data. Only the channels in CHANNELS, never other uploaders. The key is only in request URLs: errors must not include the URL (build errors are public in status.json). A listing costs ~3,000 quota units of the free 10,000 a day (reset 10:00 Athens), so builds within 20 hours share one, kept in `.cache/youtube.json` (`YOUTUBE_CACHE_FILE`, set by the build; a change to youtube.js lists again); a playlist that answers 404 is skipped, network errors get two retries, and a failed listing isn't tried again for an hour (each episode lookup used to list again, which used up the quota on 17 Dec 2026) |
| megatv | MEGA News (the main MEGA live has no usable stream) | series, shows | megatv.com HLS with Greek subtitles (owned by the MEGA thread) |
| ant1 | ANT1 | shows | antenna.gr: free `/watch/` episodes only, via PlayerDataGraphQL_v2 and WEBTVvideosPerCategory; MP4. Skip the numeric "ANT1 Trailers" category |
| alpha | Alpha | series, shows | alphatv.gr episode pages, `[data-video-url]` MP4 (siliconweb host rewritten to alphavod.alphatv.gr) |
| star | Star; extra: Star International (`starint`) | series, shows | star.gr show and tag pages; `[data-video]` key to deliver2.siliconweb.com/kwik HLS |
| skai | Skai | series, shows, docs | skai.gr `var data = {...}` JSON. **Rate-limited**: at most 2 requests at a time, back off on 429. Sneak previews and trailers return no stream |
| open | Open | shows | tvopen.gr templates/data/showVideos and player JSON (HLS and MP4) |
| mak | MAK TV | | live HLS only |
| one, kontra, groovy | ONE, Kontra, Groovy (main Live row) | | live only, the channels' own siliconweb / onair-radio HLS. Text tiles (scripts/make-text-tiles.js, ImageMagick) |
| action24 | Action24 | | live only |
| vouli | Vouli TV | | live only (its on-demand is YouTube-only) |
| mad | MAD TV | | live only. Mad's site embeds Kick (kick.com/madtvgreece); the playlist URL (with Kick's viewer token) comes from Kick's public channel API at play time, cached 5 min. No YouTube live. **Blocked from Node** (Dec 2026): Kick answers Node's fetch with 403 "Request blocked by security policy" (curl gets 200), so the local server has no MAD stream and availability hides it there. The hosted Worker makes the same plain request (honest user agent) and Kick answers it, but the playlist it returns never starts in Stremio or Nuvio desktop (only buffers; tested Dec 2026), so the hosted build hides MAD too (`BUILD_HIDE_LIVE`). Kick's official developer API (api.kick.com) gives only stream metadata, no playback URL, so it is no fix |
| radio | Radio row (`gr-radio`): Hit 88.9, Music 89.2, Athens DeeJay 95.2, Μάχη 99.8, ERT Πρώτο/Δεύτερο/Τρίτο/ΕΡΑ Σπορ/Kosmos, Menta, Λάμψη, Pepper, Love, Real FM, Μελωδία, ΣΚΑΪ, Sfera | | stations' own Icecast/Shoutcast streams (MP3/AAC, not HLS), found on their player pages (Dec 2026). Feeds have `group: 'radio'` and `kind: 'radio'`; options.liveFilter keeps group `radio` out of the Live row and in the Radio row. Availability counts an `audio/*` answer as up without reading the endless body. Not found: Rythmos 94.9 (stream URL only from soundis.gr's API), Dromos 89.8 |
| cyprus | extra `cyprus`: ΡΙΚ 1/2/HD/Sat, Omega, Sigma, ANT1 Cyprus | | live only, cloudskep / sigmatv HLS. RIK 1/2/HD are Cyprus-only (HTTP 451 from Greece); Sigma isn't 24/7 |
| regional | extra `regional`: TV Creta, Θράκη Net, Aeolos, Syros TV1, Best TV, Vergina, Diavata, Pella, Ena Channel, Star Κεντρικής Ελλάδας, Alert, High, Euro TV, Gnomi | | live only, local stations' public HLS (list first from tninis/greek-tv-resources' playlist, rechecked Dec 2026; use each server's stable playlist, not session `chunklist_w...` URLs). Text tiles. Left out: 4E (religion, against stremio-addons.net rules), Egnatia (playlist refuses direct requests), Epsilon (parked domain), ART (Rumble) |

Only ERTFLIX has movies. ERTFLIX and the ERT archive are ERT's own on-demand sources; the archive's rights line is ΕΡΤ ΑΕ. Details per channel are in the comments at the top of each module and in README.md.

## Shared behaviour

- **IMDb map** (lib/imdb.js): a show with an IMDb match is served under its `tt` id, so Stremio shows one entry (Cinemeta's) with our streams on it. Episodes are lined up with Cinemeta's by `imdb.pickMode`: `se` (same season and episode, for `numbered` episodes; works when the site has only some seasons, as Alpha does), `abs` (our numbers run on across seasons, all in season 1, as MEGA's do), else `order` (broadcast order, only when the counts are close). A candidate whose episodes fit none of these is rejected as a different show. `npm run map-imdb` fills `data/imdb-map.json` (each entry records its `mode`); `overrides` in that file always win (`null` = never match). Commit the map after running it. New shows don't wait for that: each nightly build matches up to `IMDB_NEW_MAX` (30) shows that neither the committed map nor an earlier night has decided, using the meta it already built, and keeps the results in `.cache/imdb-new.json` (unmatched ones are retried after `IMDB_RETRY_DAYS`, 14). The committed map always wins; `status.json` reports `imdbNew`.
- **Availability** (lib/availability.js): runs in the background, a few requests at a time, and hides unplayable episodes, shows that have nothing playable, and live feeds that don't answer. Every episode is rechecked daily, the newest few hourly, live every 15 minutes. A channel module needs no filter of its own.
- **Quality** (lib/quality.js): one stream per episode or movie (Nikos, Dec 2026). HLS is the broadcaster's adaptive master ("Auto"); the player climbs to the best quality the connection allows. The last description line says "HLS · Auto (adapts to your connection, up to the best quality)". Until Dec 2026 a fixed "· 1080p" variant was offered as well (it often didn't appear in the hosted build anyway: MEGA refuses US runners its variant list); `options.filterQuality` drops such a choice from older cached builds. Forcing Auto to start at the top would need a rewritten playlist served by us, which the no-proxy rule rules out.
- **Live logos**: Stremio shows live posters as square tiles and crops wide images, so each channel has a square tile in assets/logos/ (logo at ~80% on a solid background). A feed's `logo` is the tile's file name; live.js turns it into `<base URL>/assets/logos/<file>`. To add one, add a line to TILES in scripts/make-logos.js (prefer Wikimedia Commons, note the licence in README Notice) and run it.
- **What's on now** (lib/epg.js, lib/epg-now.js): live tiles in the Live row (and their meta) start their description with "Now: <title> (13:00–15:00)" and "Next: <title> (15:00)" (Τώρα/Μετά with `el`), Athens time. Sources: Digea's guide (POST digea.gr/el/api/epg/get-events, `action=get_events&date=YYYY-MM-DD`, one ~2.6 MB JSON per day, Athens local time, ids 3100 Alpha, 3200 Skai, 3300 ANT1, 3400 Open, 3500 Star, 3700 MAK, 5000 Action24; titles lose their "[K12]" rating prefix) and ERT's programme pages (ert.gr/tv/program/<slug>/?dt=YYYY-MM-DD, `article[id^=broadcast_]` with data-start-time/data-end-time, title in `strong.section-title`; ERT World is slug `ert-cosmos`). MEGA News, Cyprus and radio have none. The build writes `data/epg.json` for today and tomorrow (status.json `epg`); the Worker picks now/next per request (catalog and meta cached 5 minutes). The local server refreshes the guide in the background every 3 hours (`EPG=off` turns it off).
- **Live streams** (lib/live.js): one direct link to the broadcaster's playlist, no `notWebReady` (it routes through Stremio's streaming server, which rejects live HLS). Feeds with audio as a separate HLS rendition (ERT, Βουλή, ANT1, MAK) play with sound in Stremio and Nuvio on Android TV, phone and desktop (tested Dec 2026), so there is no ffmpeg remux.
- **Viewers abroad** (lib/geo.js, scripts/geo-probe.js; issue 33, Dec 2026): each build asks every live feed, and up to 4 on-demand streams per host, from GitHub's US runner. 401/403/410/451 counts as a refusal (404, 5xx and timeouts don't; playlists are followed to their first segment) and goes to `data/geo.json` (`live` by feed id, `hosts` by stream host; copy in status.json `geo`). When `request.cf.country` is known and isn't the home country (GR, or CY for the `cyprus` group), the Worker adds the reason to the stream's description and to the live tile's; the stream itself is unchanged. An ANT1 episode abroad gets a notice entry (`externalUrl` to the README section), which is not counted as a play. Refused on 22 Dec 2026: all ERT live, ANT1, MAK, Βουλή, ΡΙΚ 1/2/HD, MEGA's episode host; ERTFLIX films did answer from the US. Only explain the block: no VPN advice, proxy or other workaround. The hosted site only; the local server doesn't know the viewer's country. The notes must stay in answers the Worker makes, never in static files.
- **Plays in the stats** (worker/src/index.js; Nikos, Dec 2026): a stream lookup counts as a play only when the answer has at least one stream. Empty answers (titles or episodes we don't have) and the ANT1 notice abroad still count the visitor in the daily users. Counts up to the deploy of this change include the empty lookups, so plays drop from then on.

## Install options

`/configure` (also Stremio's Configure button, and `/`) builds an install URL whose first path segment carries the options as tokens joined by `-` (lib/options.js parses and formats it; the page has the same logic in its script and reads the options already in its own URL):

- `kids`, `sports`, `starint`, `cyprus`, `regional`: optional extra live groups (lib/extras.js). To make a feed optional give it `group: '<key>'`; a new group needs a line in GROUPS (with `title` in Greek and `en`, and optional `warnEn`/`warnEl` shown under its checkbox, as for sports).
- `el`: Greek row names and description. Default English (for the Stremio add-on catalogs).
- `q1080` / `qauto`: from old links; accepted and ignored (one Auto stream now). The configure page no longer has a quality section.
- `nolive`, `noseries`: leave the Live row / the combined Series row off the Board. Own rows (`r<channel>`) stay with `noseries`, so `noseries-rmegatv` gives just a MEGA row.
- `noradio`: leave the Radio row off the Board (on, with every station, by default).
- `nofilms`: leave the Films row off the Board; `gr-movies` becomes search-only (`options.movieCatalog`).
- `x<channel>`: hide a channel from the Live and Series rows; it stays in search, meta and streams.
- `r<channel>`: that channel's series get their own row (`gr-shows-<channel>`).
- `p<station>` / `n<station>`: Radio row with only the picked stations / without that station (id after `radio:`, e.g. `pmusic892`); the page writes whichever list is shorter. The configure page lists every station ticked, with "Select all" (`configurePage(manifest, chans, stations)`; `addon.stationList()`, and the build passes the hosted stations). The Radio row box follows the stations (Nikos, Dec 2026): none ticked = off (`noradio`), any ticked = on; ticking or unticking the row box does the same to every station. `radio` (links from 13 Dec 2026, when Radio was briefly opt-in) is accepted and is the default. The "Rows on the Board" section is last on the page.

Example: `/kids-el-xaction24-rmegatv/manifest.json`. Old extras-only URLs (`/kids-cyprus/...`) still work. Every channel is still fetched and built; options only filter. With no options the catalogs are the default `gr-live`, `gr-radio`, `gr-shows` (with search), `gr-movies` (Films row, with search). When any series option is set (`noseries`, `x...`, `r...`), `gr-shows` loses its search and a search-only `gr-search` catalog covers every channel, so hidden channels stay searchable without duplicate results. `manifestFor()` builds each install's manifest (configured installs get `configurable: false`). On the server, a middleware turns the segment into the SDK's `config`; the Worker parses it per request and needs `data/channels.json` (channel names and which have series) and the `channels` array in `data/catalog/gr-shows.json` (a tt id doesn't show its channel).

## Run and test

```
npm install
npm start                 # http://127.0.0.1:7000/manifest.json (or /configure), install that URL in Stremio or Nuvio
npm run check             # live feeds and a sample stream per channel
npm run map-imdb          # refresh data/imdb-map.json
npm run ertflix-snapshot  # ERTFLIX catalogue -> data/ertflix-snapshot.json (run in Greece, ~monthly, commit it)
npm test                  # offline unit tests (also run by CI)
npm run lint              # ESLint
npm run build:static      # static build into dist/ (needs network; BUILD_MAX_SHOWS=3 for a quick one)
```

Needs Node 18+. Env vars: `PORT`, `BASE_URL` (optional; otherwise taken from each request), `AVAILABILITY=off` (turns the availability index off), `AVAILABILITY_CONCURRENCY`, `EPG=off` (no TV guide), `YOUTUBE_API_KEY` (the youtube channel), and per-channel page caps such as `SKAI_MAX_EPISODE_PAGES`, `ALPHA_MAX_EPISODE_PAGES`, `OPEN_MAX_EPISODE_PAGES`, `ANT1_MAX_EPISODE_PAGES`, `MEGA_MAX_EPISODE_PAGES`. All are listed in `.env.example`; add any new one there too.

To test a stream, fetch the playlist down to one segment (that's what check.js does) or play it. Stremio web can't reach a local add-on (Private Network Access), so test in the Stremio desktop or Android app, or through a tunnel.

## Git rules

- Several agents share **one working tree** on this PC. Keep it on `main`. Check `git branch --show-current` and `git status` before any switch.
- One branch per channel (`alpha`, `skai`, ...). Use it only for the moment of the commit: `git switch -c <ch>`, `git add <your files>`, commit, `git switch main`, `git merge --ff-only <ch>`.
- Add only the files you changed by name. Never `git add -A` or `git add .`, and never revert or stash another agent's uncommitted work.
- Merge a channel into main once its streams have been checked to play.
- Don't push or open pull requests unless asked.
- main runs the nightly deploy on every push: pushing to main puts the change live within minutes.

## Hosting and automation

Greekio runs free, with no server: a nightly GitHub Actions build plus one Cloudflare Worker. Install URL: `https://greekio.ndamalos.workers.dev/manifest.json` (or `/<extras>/manifest.json`; `/configure` builds it).

- **Build** (`scripts/build-static.js`, `npm run build:static`): runs the add-on's own handlers (`src/addon.js`, shared with the local server in src/index.js) over every channel and writes JSON to `dist/`: manifest, `channels.json`, live feeds, the Series catalog (with each show's channel), the Films catalog, metas and streams sharded by `worker/src/shard.js`, `tt/<id>.json` for IMDb-matched shows, `status.json`. Episodes with no stream and shows with no episodes are left out. `.cache/streams.json` (kept between runs by actions/cache) reuses stream lookups younger than `STREAM_CACHE_DAYS` (7, refreshes spread over the nights) and keeps each show's last good meta (`meta:<id>`, 14 days): shows refreshed longest ago go first, and past the budget or on an error the kept meta stands in. When a channel's whole listing fails (or comes back empty), its last good show list (`list:<key>`, 14 days) and those shows' kept metas stand in, and a failed episode lookup falls back to its last known streams (`scripts/last-good.js`); status.json marks these with `keptList` and `staleStreams`, and the listing error still counts as a failed night. Channels build in parallel; within a channel, episodes are looked up a few at a time (skai 2, ant1 1 because of its 20 s crawl delay, others 8). Lookups stop after `BUILD_BUDGET_MIN` (75) and the rest use stale cache or stay hidden, so the first full build fills in over several nights; the cache is saved every 5 minutes. Env: `BASE_URL`, `BUILD_SKIP` (default: `ertflix` only when there is no `data/ertflix-snapshot.json`), `BUILD_MAX_SHOWS` (per channel, for quick test builds), `STREAM_CACHE_DAYS`, `BUILD_BUDGET_MIN`, `BUILD_HIDE_LIVE` (live ids left out, default `mad:live`), `IMDB_NEW_MAX`, `IMDB_RETRY_DAYS`, `POSTER_CACHE_DAYS` (30: how long a poster's format check is kept). Posters: each show's poster is checked once a month by its first bytes (lib/poster.js); AVIF/WebP ones point at the site's JPEG copy where there is one (still loaded from the broadcaster, nothing re-hosted); status.json `posters` counts them. The build also writes `data/epg.json` (TV guide, see What's on now).
- **Geo**: GitHub's runners are in the US. Listing shows works from there for every site, but ANT1 gives a "noGR" video and the ERTFLIX API answers 403. A Worker serving a Greek viewer runs in Cloudflare's Athens colo and is seen as Greece (tested Dec 2026). So ANT1 episodes and MAD TV are `{ resolve }` markers that the Worker looks up at play time (`worker/src/resolve.js`): ANT1 only when `request.cf.country` is GR, otherwise no stream, only a notice. No proxying; Greekio user agent with the browser fallback. ERTFLIX's guest-token endpoint refuses Cloudflare too, so the hosted build reads `data/ertflix-snapshot.json` (written by `npm run ertflix-snapshot` on a computer in Greece and committed, about monthly); without that file ERTFLIX is left out. Its films are: the build writes `data/catalog/gr-movies.json` (with each film's channel) plus their metas and streams in the same shards, and status.json counts `films` per channel.
- **Worker** (`worker/`, wrangler.toml): serves the add-on routes from `dist/` (static assets binding) with each install's options applied (lib/options.js), `/configure`, `/status`, and `/stats` (HTTP Basic, password = the `STATS_PASSWORD` secret). Search filters the Series and Films catalogs, accent-free. Stats live in D1 (`greekio-stats`, `worker/schema.sql`): per-day visitor hashes (IP + user agent + daily salt, no IPs stored) and per-day counts of installs, stream lookups ("plays") per channel, and searches (a daily cron deletes visitor hashes after 90 days and counts after 400). Free plan: 100k Worker requests a day (Cloudflare warned at 75% on 13 Dec 2026, after the stremio-addons.net listing). To stay under it: the `!/` paths in wrangler.toml's `run_worker_first` skip the Worker and are served as free static files, which also stay up if the limit is reached: `/assets/` (icon, logos), the default install's Series, Films and Radio rows, and every show and film page (`/meta/series/`, `/meta/movie/`), all written at the end of the build by `scripts/static-answers.js` (it runs the Worker's own code over `dist/`, so answers are the same; `dist/_headers` gives them CORS and cache headers; status.json `staticAnswers` counts them). Nothing that depends on the viewer, the time or the options can go in those answers, and a missing file is a 404, not a Worker call. A few paths only bots ask for (`/api/`, `/static/`, ...) are listed there too, for a free 404. The manifest, Live row, search and streams stay in the Worker because the stats count them; installs with options always use the Worker. Don't turn on Cloudflare's Workers Cache: cached answers still count as requests, and static files start counting too. Finally, the hosted manifest's stream resource lists only the tt ids that have `data/tt/` files (`addon.manifestForTt`, written at the end of the build) instead of every `tt` id, so Stremio doesn't ask us about every film and episode a user opens. The local server still claims all `tt`.
- **Workflows** (`.github/workflows/`): `ci.yml` (lint, `npm test`, Worker bundle dry run; no secrets), `nightly.yml` (03:23 Athens, off the hour, and every push to main; GitHub skipped its schedule on both of the first two nights (01:00 and 01:23 UTC, Dec 2026), so the Worker's Cloudflare cron is a backup scheduler, see below: build, `scripts/health.js`, deploy; refuses to deploy if under half of the live site's shows; only workflow with the Cloudflare secrets), `ai-fix.yml` (after a channel fails `fixAfterFailedNights` nights in a row, not counting nights when an API quota ran out: Gemini proposes a fix as a draft PR labelled `ai-fix`, via `BOT_TOKEN`), `ai-review.yml` (Gemini comment on new PRs from this repo, or `/review` by the owner; scripts are taken from main), plus `dependabot.yml`. The Monday usage report runs in the owner's private repo `greekio-reports` (its own script and schedule, reading `/stats.json` with its own copy of `STATS_PASSWORD`; change the password in both repos): usage numbers don't belong in this public repo's issues or run logs.
- **Backup scheduler** (`worker/src/backup-cron.js`): GitHub's `schedule:` is best effort. The Worker's cron (wrangler.toml) checks the GitHub API: at 04:17 Athens, if `nightly.yml` has no run created in the last 3 hours (since 23:17 UTC), it dispatches it with input `scheduled: true` (so the AI-fix job runs as on a scheduled night). (Cloudflare's cron weekdays start at Sunday = 1, unlike GitHub's.) The window is short on purpose: GitHub's schedule here has fired 14-20 hours late, and a 20-hour window let an afternoon push build stand in for the night (15 Dec 2026). A late scheduled run may then build again; harmless. Needs the `GH_DISPATCH_TOKEN` secret (fine-grained, this repo only, Actions: Read and write), which nightly.yml's deploy step copies into the Worker; without it the backup does nothing.
- **Settings** (`.github/greekio.json`): site URL, Gemini models (gemini-3.5-flash-lite, then gemini-3.1-flash-lite; free tier 15/min, 500/day), caps (3 fixes a day, 10 a week, 5 reviews a day). On a 429 the scripts stop for the day; no retry loops.
- **Secrets** (repo Actions secrets): `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `STATS_PASSWORD`, `GEMINI_API_KEY`, `YOUTUBE_API_KEY` (YouTube Data API v3, read-only listing; passed only to nightly.yml's Build step), `BOT_TOKEN` (fine-grained, this repo only, Contents + Pull requests, no Workflows; expires 2027-03-12), `GH_DISPATCH_TOKEN` (fine-grained, this repo only, Actions: Read and write; only the deploy step reads it, to hand it to the Worker).

Video always streams straight from the broadcasters to the player. Nuvio plugins can't make Live and Series rows, so this stays a Stremio add-on (Nuvio installs it the same way).
