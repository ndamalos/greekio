# Greekio

<p align="center"><img src="assets/greekio.png" alt="Greekio logo" width="128"></p>

<p align="center">
  <a href="https://github.com/ndamalos/greekio/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/ndamalos/greekio/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/ndamalos/greekio/actions/workflows/nightly.yml"><img alt="Nightly build" src="https://github.com/ndamalos/greekio/actions/workflows/nightly.yml/badge.svg"></a>
  <a href="package.json"><img alt="Version" src="https://img.shields.io/github/package-json/v/ndamalos/greekio"></a>
  <a href="LICENSE"><img alt="License: AGPL-3.0-or-later" src="https://img.shields.io/github/license/ndamalos/greekio"></a>
  <a href="https://github.com/ndamalos/greekio/commits/main"><img alt="Last commit" src="https://img.shields.io/github/last-commit/ndamalos/greekio"></a>
  <a href="https://greekio.ndamalos.workers.dev/configure"><img alt="Install in Stremio" src="https://img.shields.io/badge/Stremio-install-7b5cff"></a>
  <img alt="Works in Nuvio" src="https://img.shields.io/badge/Nuvio-works-2b2b2b">
  <img alt="Node 18+" src="https://img.shields.io/badge/node-%3E%3D18-339933?logo=node.js&logoColor=white">
</p>

Greekio is a [Stremio](https://www.stremio.com/) add-on (it works in Nuvio too) for Greek TV: live channels, Greek radio, and the free on-demand episodes that Greek broadcasters publish on their own websites. It was made for people whose TV isn't smart but who have an Android TV box, so they can watch Greek channels without each channel's app.

- **Live** row: Greek channels live, playing inside Stremio/Nuvio, with what's on now and next (from Digea's and ERT's programme guides).
- **Radio** row: Greek radio stations live (Hit 88.9, Music 89.2, Athens DeeJay 95.2, Μάχη 99.8, ERT's stations and more).
- **Σειρές** row: series and shows from every channel, with name and poster, searchable. Each one lists its episodes and plays the channel's own stream (up to 1080p), with Greek subtitles where the site has them.
- **Films** row: about 270 Greek films from ERTFLIX, on the Board and in search (turn the row off on /configure and they stay in search). Most play only in Greece.
- Every row's name starts with **Greekio** (Greekio Live, Greekio Series, ...), so you can tell them apart from other add-ons' rows.
- **One entry per show:** shows that also exist on IMDb appear once, under the IMDb (Cinemeta) entry, with Greekio's streams on it, so they merge with your other catalog add-ons.
- **Only what plays:** shows, episodes and live channels without a working stream are hidden.

## Screenshots

**Stremio**

| Live channels | Greek series |
|---|---|
| <img src="docs/screenshots/stremio-live.jpg" alt="Greekio's Live channels in Stremio" width="420"> | <img src="docs/screenshots/stremio-series.jpg" alt="Greekio's series in Stremio" width="420"> |
| **A show's episodes** | **Greekio's stream** |
| <img src="docs/screenshots/stremio-episodes.jpg" alt="A show's episodes in Stremio" width="420"> | <img src="docs/screenshots/stremio-streams.jpg" alt="Greekio streams for an episode in Stremio" width="420"> |

**Nuvio** and the **configure page**

| Live channels in Nuvio | Configure page (English) | Configure page (Greek) |
|---|---|---|
| <img src="docs/screenshots/nuvio-live.jpg" alt="Greekio's Live channels in Nuvio" width="300"> | <img src="docs/screenshots/configure.png" alt="Greekio configure page in English" width="220"> | <img src="docs/screenshots/configure-el.png" alt="Greekio configure page in Greek" width="220"> |

## Install

Open **https://greekio.ndamalos.workers.dev/configure**, pick your options, and press "Install in Stremio". Or paste this address in Stremio or Nuvio (Add-ons, then paste the URL) for the defaults:

```
https://greekio.ndamalos.workers.dev/manifest.json
```

**In Stremio** (Android TV, phone, desktop): press "Install in Stremio" on the configure page, or go to Add-ons, paste the address into the search box at the top and press Install.

**In Nuvio**: Nuvio installs Stremio add-ons the same way. Open Settings, then Addons (on some versions: Plugins/Addons), choose to add an add-on by URL, paste the address from the configure page and confirm. The Live and Series rows then show on Nuvio's home screen, and Greekio's streams appear on the shows' pages.

On a TV box without a keyboard, it's easiest to open the configure page on your phone, press "Copy address" and send the address to the box (or install it in Stremio on your phone with the same Stremio account, which syncs add-ons to the box).

### Options on the configure page

- **Language**: English or Greek (switch at the top). It sets the page and the add-on's row names.
- **Rows on the Board** (at the end): turn the Live row, the Radio row, the Films row or the combined Series row off. Channels' own rows work even with the Series row off, so you can have just a MEGA row.
- **Channels**: untick a channel to hide it from the rows (it is still found by search), or give a channel's series their own row ("MEGA Series", "Alpha Series", ...).
- **Extra live channels**: ERT Kids, ERT Sports 1-4, Star International, Cyprus, Regional.
- **Radio stations**: all ticked to start; untick the ones you don't want. With none ticked, the Radio row is off.

Your choices go into the install address, for example `/kids-el-xaction24-rmegatv/manifest.json`, so nothing is stored anywhere. To change them, open Configure again and reinstall.

It's free and needs no account. Video streams straight from the broadcasters to your player. Some channels only play from Greece; see [Watching from outside Greece](#watching-from-outside-greece).

## Channels

- **Live:** ΕΡΤ1, ΕΡΤ2, ΕΡΤ3, ΕΡΤ News, ΕΡΤ World, MEGA News, ANT1, Alpha, Star, Skai, Open, MAK TV, Action24, ONE, Kontra, Groovy, Βουλή TV
- **Radio:** Hit 88.9, Music 89.2, Athens DeeJay 95.2, Μάχη 99.8, ΕΡΤ Πρώτο, ΕΡΤ Δεύτερο, ΕΡΤ Τρίτο, ΕΡΑ Σπορ, ΕΡΤ Kosmos, Menta 88.0, Λάμψη 92.3, Pepper 96.6, Love Radio 97.5, Real FM 97.8, Μελωδία 99.2, ΣΚΑΪ 100.3, Sfera 102.2. Each plays the station's own live stream, the one its website's player uses.
- **Optional live extras** (picked on the configure page): ERT Kids; ERT Sports 1-4 (only while they broadcast; sports rights are stricter, so the page says it's at your own risk); Star International; Cyprus (ΡΙΚ 1, ΡΙΚ 2, ΡΙΚ HD, ΡΙΚ Sat, Omega, Sigma, ANT1 Cyprus); Regional (TV Creta, Θράκη Net, Aeolos TV, Syros TV1, Best TV, Vergina TV, Diavata TV, Pella TV, Ena Channel, Star Κεντρικής Ελλάδας, Alert TV, High TV, Euro TV, Gnomi TV)
- **Series and shows:** MEGA (megatv.com), Alpha (alphatv.gr), ANT1 (antenna.gr), Star (star.gr), Skai (skai.gr), Open (tvopen.gr), ΕΡΤ Αρχείο (archive.ert.gr: classic ERT series such as Λωξάντρα and Το μινόρε της αυγής, plus kids' series). Full old series that broadcasters post on their own official YouTube channels (Sigma TV, Alpha, OPEN, MEGA), played as YouTube videos. ERTFLIX (ERT's on-demand) comes from a catalogue snapshot refreshed about monthly from Greece (`npm run ertflix-snapshot`); its films fill the Films row. Most ERTFLIX videos play only in Greece.
- ANT1 episodes play only for viewers in Greece. MAD TV is in the code but hidden for now, because its stream doesn't start in Stremio or Nuvio.

## How the hosted version works

There's no server to keep running. Everything is on free plans:

1. **Every night at 03:00 (Athens time)**, and on every change to `main`, a GitHub Actions job (`.github/workflows/nightly.yml`) runs `scripts/build-static.js`. It visits each channel's public website, lists the shows and episodes, checks which episodes have a working stream, and writes the answers as JSON files. A full build takes about half an hour. A cache carries stream lookups and show lists over between nights. See "How Greekio treats the channels' websites" below.
2. **A Cloudflare Worker** (`worker/`) serves those files at greekio.ndamalos.workers.dev. It also handles search, the configure page, `/status` (what the last build found), and `/stats` (password protected: daily visitors, installs and plays per channel, with no IP addresses stored). ANT1 episodes are looked up when someone presses play, from Cloudflare's Athens location, because ANT1 only serves them to Greece.
3. **Health checks**: after each build, `scripts/health.js` compares it with the live site. If the build lost more than half of the shows, it doesn't deploy.
4. **AI help (Google Gemini, free tier)**: if a channel breaks two nights in a row, Gemini drafts a fix as a draft pull request for a person to review (`ai-fix.yml`). Gemini also comments on new pull requests (`ai-review.yml`). Usage is capped well under the free limits (3 fixes a day, 10 a week, 5 reviews a day), and it stops for the day if Google says the limit is reached.
5. **Dependabot** (GitHub's update bot) keeps dependencies up to date.

The settings for all of this are in `.github/greekio.json`. AGENTS.md has the details for developers.

## How Greekio treats the channels' websites

- **It says who it is.** Requests to the channels' sites carry the user agent `Greekio/<version> (+https://github.com/ndamalos/greekio)`.
- **It reads slowly.** Greekio reads each site's robots.txt and keeps to its `Crawl-delay` (antenna.gr asks for 20 seconds between requests, so ANT1 is read slowly and its shows refresh over a few nights).
- This only concerns the nightly reading of the sites. When you press play, the lookup is made for you, like your browser would, and the video always comes straight from the broadcaster.

## Watching from outside Greece

Greekio shows every channel to everyone, but some broadcasters only serve viewers in Greece (a few Cypriot channels only serve Cyprus). The broadcaster decides this, usually because of programme rights, and Greekio doesn't get around it. If you watch from abroad through a VPN, that's between you and the broadcaster.

So that a channel doesn't just fail without a reason, Greekio tells you when it expects a problem where you are:

- A live channel, episode or film says "May not play where you are: the broadcaster seems to limit it to viewers in Greece" next to its stream. You can still try it.
- ANT1 episodes show "Only in Greece" in place of a stream, because ANT1 gives nothing to play abroad.

The nightly build runs in the US and asks each live channel, and a few videos from each video server, whether they answer from there. A channel that refuses gets the note. Your country comes from Cloudflare with each request and Greekio doesn't store it.

## Make your own Greekio

Greekio is free software (AGPL-3.0), so anyone can run their own copy, change it and host it for free the same way. Ways to do it, from simplest:

1. **Run it on your computer** (see "Run it yourself" below): `npm install`, `npm start`, and install `http://127.0.0.1:7000/manifest.json`.
2. **Host your own copy for free** (GitHub Actions + Cloudflare, like the official one):
   1. Fork this repository on GitHub.
   2. Make a free Cloudflare account. Note your Account ID and create an API token with the "Edit Cloudflare Workers" template plus D1 edit permission.
   3. In your fork, Settings, then Secrets and variables, then Actions, add `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `STATS_PASSWORD` (any password, for `/stats`). `GEMINI_API_KEY` and `BOT_TOKEN` are only needed for the AI helpers and can be left out.
   4. Replace `greekio.ndamalos.workers.dev` with your own `<name>.<your-subdomain>.workers.dev` in `.github/workflows/nightly.yml`, `.github/greekio.json` and `scripts/build-static.js`. If you'll publish your copy, also change the manifest `id` and `name` in `src/addon.js` so it doesn't clash with this one.
   5. Run the "Nightly build" workflow from the Actions tab (or push to `main`). It builds, creates the stats database and deploys the Worker. Your install page is then at `https://<your worker>/configure`.

**What you can change:**

| What | Where |
|---|---|
| Which channels are built at all | `BUILD_SKIP` in `nightly.yml` (e.g. `ertflix,skai`), or delete a module in `src/channels/` |
| Live channels left out | `BUILD_HIDE_LIVE` (live ids, e.g. `mad:live`) |
| Order of channels in the rows | `ORDER` in `src/channels/index.js` |
| Optional extra groups | `GROUPS` in `src/lib/extras.js`, and `group:` on a feed |
| Install options, row names, languages | `src/lib/options.js` and `src/configure.js` |
| Build time and caching | `BUILD_BUDGET_MIN`, `STREAM_CACHE_DAYS`, the page caps in `.env.example` |
| Nightly time | the `cron` line in `.github/workflows/nightly.yml` |
| AI helper limits, or turning them off | `.github/greekio.json` (leave out `GEMINI_API_KEY` to turn them off) |
| A new channel | see "Adding a channel" below |

Please keep the rules that keep Greekio fair to the broadcasters: link only to streams the broadcasters serve to anyone, and don't proxy or re-host video.

## Run it yourself

Needs [Node.js](https://nodejs.org/) 18 or newer.

```
npm install
npm start
```

Then add `http://127.0.0.1:7000/manifest.json` in Stremio or Nuvio (Add-ons, then paste the URL), or open `http://127.0.0.1:7000/configure`. Settings are environment variables, all optional; see [.env.example](.env.example). The local server also includes ERTFLIX.

**From a TV or phone:** Stremio installs add-ons only from `https://` addresses or from `127.0.0.1`, so other devices need an HTTPS address for the computer running Greekio. The quickest is a temporary Cloudflare tunnel:

```
cloudflared tunnel --url http://localhost:7000
```

It prints a random `https://….trycloudflare.com` address; install `<that address>/manifest.json` on the TV. The address changes every time the tunnel restarts.

### Tools

- `npm run check`: calls every channel's live website, tests every live stream down to a video segment, and prints each channel's series row, a sample episode stream, searches, and the availability index's status.
- `npm run map-imdb`: refreshes `data/imdb-map.json` (see "One entry per show" below).
- `npm test` and `npm run lint`: offline tests and ESLint (CI runs both on every pull request).
- `npm run build:static`: the hosted build, into `dist/` (`BUILD_MAX_SHOWS=3` for a quick one).

## How it works

### MEGA notes

- Series row = shows from `/tag/current-season/`, `/showtype/greekseries/`, `/tag/archive/?stID=10` and `/tag/megaclassics/`, de-duplicated.
- Live: megatv.com plays MEGA live only through Vindral's low-latency WebSocket player. That player has no HLS/DASH URL Stremio can open (Vindral's HLS fallback returns 404 for MEGA, and the old msvdn.net MEGA HD link is gone). So MEGA main live is hidden for now. MEGA News plays in-app from MEGA's own CDN.
- Movies: megatv.com's movie pages (`/tvmovies/<id>/`) are TV-schedule info pages with no video, and the site search does not index them, so MEGA returns no movies.

Long-running MEGA shows (news) are capped at 20 pages of 25 episodes; set `MEGA_MAX_EPISODE_PAGES` to change it.

### Alpha notes

- Series row = every card on `/series/` (fiction) and `/shows/` (entertainment).
- Episodes come from `/<series|show>/<slug>/episodes/` and its pages (18 per page, fetched 6 at a time, capped at 40 pages; set `ALPHA_MAX_EPISODE_PAGES`). Season and episode numbers come from the episode slug (`s3-epeisodio-152`).
- Each episode plays Alpha's own MP4 (1080p) from `alphavod.alphatv.gr`.
- Movies: only films Alpha has on demand (`/movies/?vod=true`), found by search. That list is empty right now.

### ANT1 notes

- Series row = every show card on `antenna.gr/shows`.
- antenna.gr plays only each show's latest episodes for free (older ones link to ANT1+, which needs an account), so ANT1 shows list those free episodes. They come from the site's `/templates/data/WEBTVvideosPerCategory` (cursor paging) and play the MP4 (1080p) from `/templates/data/PlayerDataGraphQL_v2`.
- Movies: ANT1's films are on ANT1+ only, so none.

### Star notes

- Series row = cards on `/tv/seires` (series) and `/tv/psychagogia` (shows).
- Episodes = links on the show page and its `tag_<n>` listings whose slug has `epeisodio` or starts with a date (daily shows); trailers are left out. star.gr keeps only recent episodes free, so some shows have few or none.
- Each episode plays Star's HLS (up to 1080p): the page's `data-video` key, resolved through `deliver2.siliconweb.com/kwik/star.m3u8`.
- Movies: star.gr has only trailers of its films, so none.

### Skai notes

- Series row = cards on `/tv/shows/seires`, `/tv/shows/psuchagogia` and `/tv/shows/ntokimanter`. A show's season cards are merged into one series, one Stremio season per site season.
- Episodes come from each season page's `var data = {...}` (first 12) and `/tv/ajaxshowsepisode/<showId>/<page>` (the rest, capped at 30 pages; set `SKAI_MAX_EPISODE_PAGES`). skai.gr answers 429 to bursts, so the module makes at most 2 requests at a time and backs off.
- Each episode plays Skai's HLS from `videostream.skai.gr`, built the same way as the site's own player. An episode not uploaded yet (the page only has its sneak preview) gets no stream, so it is hidden.
- Movies: Skai has no film catalogue online, so none.

### Open notes

- Series row = every show card on `tvopen.gr/shows` (entertainment, Greek and foreign series, news, sports).
- Episodes = `/<show>/videos` (page 1) plus `/templates/data/showVideos?showid=<id>&p=2,3,..` until a page is empty (capped at 30; set `OPEN_MAX_EPISODE_PAGES`). Season and episode numbers come from the title (`Επεισόδιο 18, Κύκλος 02`).
- Each episode offers Open's HLS and the same file as MP4, from `/templates/data/player?cid=`. Removed videos are skipped.
- Movies: `tvopen.gr/movies` is a schedule of films, not videos, so none.

### ERTFLIX notes

- ERT's live feeds stay in `ert.js`; `ertflix.js` adds ERT's on-demand catalogue under its own id prefix (`ertflix:`).
- ertflix.gr runs on Nagra OpenTV (`api.ertflix.opentv.com`). Like the website, the module first gets a guest token (`POST /ias/v2/anonymoustoken`, header `tenantId: nagra`), cached and renewed on 401.
- Series row = the guest pages' rails for series, shows, documentaries and kids (`/contentdelivery/v1/templateviews/<page>/rails/<rail>`). Seasons from `/metadata/delivery/ERT/vod/series`, episodes from `/metadata/delivery/v2/ERT/vod/editorials`.
- Movies: the "Όλες οι Ταινίες" rail, in the Films row and search.
- Only DRM-free videos (`/bpk-vod/vod-nodrm/`) are offered, as HLS. Videos that need Nagra DRM are left out.

### One entry per show (IMDb matching)

Many of our series also exist in Cinemeta (IMDb), e.g. MEGA's "Ευτυχισμένοι Μαζί" is IMDb's "Happy Together" (tt1117544). To avoid two entries, matched shows use the IMDb id:

- The Σειρές row lists them under the tt id (with our Greek name and poster). Stremio opens Cinemeta's page for them.
- The add-on answers stream requests for those tt ids (`tt…:season:episode`) with our stream for the same episode, named "Greekio · <channel>". Episodes are matched by broadcast order (Cinemeta's seasons in order, specials skipped).
- A show is matched only when Wikidata links it to an IMDb id, it is a Greek TV show, and Cinemeta's episode count is close to ours (within 2 or 10%). Everything else keeps our own id and works as before.

`npm run map-imdb` fills `data/imdb-map.json` for all channels (`-- --all` re-checks everything, `-- megatv` only one channel) and lists the unmatched and mismatched shows. To fix one by hand, add it to `overrides` in that file: `"megatv:43352:to-nisi": "tt1708523"` forces a match, `null` forces none. Restart the server after changing the map.

### Hiding what cannot be played

The server keeps an availability index (`src/lib/availability.js`, saved to `data/availability.json`, not committed). In the background, two requests at a time, it asks each channel for every episode's stream and loads its first KB. Shows with no playable episode (or no episodes at all) drop out of the Σειρές row and search, episodes without a working stream drop out of the episode list, and live channels whose source is down drop out of the Live row. Unchecked items stay visible. Everything is re-checked daily, the newest episodes of each show hourly, live every 15 minutes. `AVAILABILITY=off` disables it; `npm run check` prints its status.

### Quality: one Auto stream

Each episode or movie has one stream. Where the source is an HLS playlist with several qualities (MEGA, Star, ERTFLIX), that stream is **Auto**: the broadcaster's own adaptive playlist, which climbs to the best quality (up to 1080p) your connection allows. Old install links with a quality setting (`q1080`, `qauto`) still work and get the same single stream.

### Live sound

Some live feeds (ERT1/2/3, ERT News, ERT World, Βουλή, ANT1, MAK TV) send audio as a separate HLS track. Stremio and Nuvio play those with sound on Android TV, phones and desktop, so every live channel is a single direct link to the broadcaster's own playlist, without `notWebReady` (that flag sends the stream through Stremio's streaming server, which rejects live HLS).

## Layout

```
src/addon.js           manifest + catalog/meta/stream handlers, shared by the server and the hosted build
src/index.js           local server (npm start) around src/addon.js
src/configure.js       the configure page (English/Greek)
src/channels/index.js  loads every module in src/channels/
src/channels/*.js      one module per channel (megatv, ertflix, ertarchive, youtube, alpha, ant1, star, skai, open: series too; ert, mak, action24, one, kontra, groovy, vouli, mad, cyprus, regional: live)
src/lib/options.js     install options from the configure page (in the install URL: /kids-el-xskai/manifest.json)
src/lib/extras.js      the optional extra channel groups
src/lib/live.js        helper for live channels
src/lib/base.js        the add-on's public address per request (for /assets links)
src/lib/http.js        shared fetch / cache / text helpers and user agent (siteFetch, uaFetch)
src/lib/robots.js      robots.txt Crawl-delay
src/lib/quality.js     one "Auto" stream for on-demand HLS
src/lib/imdb.js        IMDb matching (map lookups, Cinemeta, Wikidata)
src/lib/availability.js hides what doesn't play (local server)
src/map-imdb.js        npm run map-imdb
src/check.js           npm run check
data/imdb-map.json     our series -> IMDb ids
assets/logos/          square live-channel tiles (scripts/make-logos.js builds them)
scripts/build-static.js the nightly hosted build
scripts/health.js      nightly health check
scripts/ai-*.js, scripts/gemini.js  automation
worker/                the Cloudflare Worker
.github/               workflows, Dependabot, automation settings (greekio.json)
test/                  offline tests
```

## Adding a channel

1. Create `src/channels/<key>.js`. It is picked up automatically.
2. Export:
   - `key`: short id, used as the prefix of every id (`<key>:...`)
   - `name`: display name
   - `live()` (optional): the channel's live item(s), one meta or an array, `{ id: '<key>:live', type: 'tv', name, poster, ... }`
   - `listSeries()` (optional): series metas `{ id, type: 'series', name, poster }`
   - `listMovies()` (optional): film metas `{ id, type: 'movie', name, poster }` for the Films row
   - `searchSeries(q)`, `searchMovies(q)` (optional): metas matching `q` (return `[]` if none)
   - `getMeta(id)`: full meta (with `videos` for series)
   - `getStreams(id)`: Stremio stream objects for a live, episode or movie id
   A live-only channel is three lines: `module.exports = liveOnly('<key>', '<Name>', [{ id: 'live', name, logo, url }])` (see `src/channels/ant1.js`). Add its key to `ORDER` in `src/channels/index.js` to place it in the Live row.
3. Use `cached`, `getHtml`, `siteFetch` and `normalise` from `src/lib/http.js` (`siteFetch`, not plain `fetch`, for the channel's own pages and APIs).
4. Run `npm run check`.

## Disclaimer

Greekio hosts no video and stores no media. It only links to streams and pages that the broadcasters themselves make publicly available on their own websites and CDNs, the same ones their web players use. All programmes, names, logos and other content belong to their respective owners. Many streams are geo-restricted to Greece, and availability depends entirely on the broadcasters. Greekio is an independent project and is not affiliated with, endorsed by or connected to ERT, MEGA, ANT1, Alpha, Star, Skai, Open, MAK TV, Action24, the Hellenic Parliament (Βουλή TV) or any other broadcaster.

If you own content that Greekio links to and want it removed, open an issue at https://github.com/ndamalos/greekio/issues and it will be taken out.

## Contributing

Pull requests are welcome, especially fixes for channels that stop working. For anything bigger, please [open an issue](https://github.com/ndamalos/greekio/issues) first so we can talk about it. Please run `npm test` and `npm run lint` before you send it. I review every pull request myself, so it may take a few days.

## License

Greekio is free software under the [GNU Affero General Public License v3.0 or later](LICENSE) (AGPL-3.0-or-later). You may use, change and share it. If you run a modified Greekio for other people (for example as a hosted add-on), you must offer them its source code under the same license.

## Notice

- The license covers Greekio's code only.
- Channel names, logos, programmes, posters and streams belong to their respective owners and are not covered by it.
- Live-channel tiles (`assets/logos/`, built by `scripts/make-logos.js`) are the channels' logos on a square background. The logos are the broadcasters' trademarks. Sources:
  - Wikimedia Commons, marked public domain (text logos) and trademarked: "ERT1 logo 2020.svg", "ERT 2 Spor Logo 2025.svg", "ERT3 logo 2020.svg", "ERT NEWS 2025.svg", "ERT World Logo 2020.svg", "ANT1 logo.svg", "Alpha TV logo.svg", "Star Channel Greece logo.svg", "Skai TV logo.svg", "Makedonia TV 2023.svg", "Action 24 new logo.jpg", "ERTSPORTS logo 2020.svg", "Logo RIK 1 2017.svg", "Logo RIK 2 2017.svg", "Logo RIK 2017.svg", "Logo RIK Sat 2017.svg", "Omega tv logo 2021.png".
  - Wikimedia Commons, CC BY-SA 4.0: ["Mega News.png"](https://commons.wikimedia.org/wiki/File:Mega_News.png) and ["OpenLogo.svg"](https://commons.wikimedia.org/wiki/File:OpenLogo.svg). The tiles `mega-news.png` and `open.png` are derived from them and are also CC BY-SA 4.0.
  - Βουλή TV: the Hellenic Parliament's own logo (hellenicparliament.gr).
  - ERT Kids: the ERT Kids logo (image supplied by the project owner; assets/logo-sources/ertkids.png). MAD TV: mad.gr's own logo. Sigma: sigmatv.com's own logo.
- ONE, Kontra, Groovy and the Regional channels have plain text tiles (the channel's name on a solid colour, `scripts/make-text-tiles.js`), because none of their logos has a free licence.
- The Regional feed list was first taken from the playlist in [tninis/greek-tv-resources](https://github.com/tninis/greek-tv-resources) (facts only, no code or images) and checked again against the channels' players.
- Radio tiles (`assets/logos/radio-*.png`, built by `scripts/make-radio-tiles.js`) are the stations' logos on a square background; the logos are the stations' trademarks. Sources are listed per file in `assets/logo-sources/radio/SOURCES.txt`: Wikimedia Commons, marked public domain, for Athens DeeJay, ΕΡΤ Πρώτο, Δεύτερο, Τρίτο, ΕΡΑ Σπορ, Kosmos, Λάμψη and ΣΚΑΪ 100.3; the stations' own websites for Hit, Music, Μάχη, Menta, Pepper, Love, Real FM, Μελωδία and Sfera.
- IMDb ids in `data/imdb-map.json` come from Wikidata (CC0), IMDb and Cinemeta.
