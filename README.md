# Greekio

Greekio is a [Stremio](https://www.stremio.com/) add-on (it works in Nuvio too) for Greek TV: live channels and the free on-demand episodes that Greek broadcasters publish on their own websites. It was made for people whose TV isn't smart but who have an Android TV box, so they can watch Greek channels without each channel's app.

- **Live** row: Greek channels live, playing inside Stremio/Nuvio.
- **Σειρές** row: series and shows from every channel, with name and poster, searchable. Each one lists its episodes and plays the channel's own stream (up to 1080p), with Greek subtitles where the site has them.
- **Ταινίες**: films, found through search only.
- **One entry per show:** shows that also exist on IMDb appear once, under the IMDb (Cinemeta) entry, with Greekio's streams on it, so they merge with your other catalog add-ons.
- **Only what plays:** shows, episodes and live channels without a working stream are hidden.

It runs on its own: it reads the channels' public websites directly, with no other backend. Channels are added one module at a time.

## Channels

- **Live:** ΕΡΤ1, ΕΡΤ2, ΕΡΤ3, ΕΡΤ News, ΕΡΤ World, MEGA News, ANT1, Alpha, Star, Skai, Open, MAK TV, Action24, Βουλή TV
- **Series and shows:** MEGA (megatv.com), Alpha (alphatv.gr), ANT1 (antenna.gr), Star (star.gr), Skai (skai.gr), Open (tvopen.gr), ERTFLIX (ERT's on-demand: series, shows, documentaries, kids)
- **Movies (search):** ERTFLIX

Most streams are geo-restricted to Greece.

## Install and run

Needs [Node.js](https://nodejs.org/) 18 or newer.

```
npm install
npm start
```

Then add `http://127.0.0.1:7000/manifest.json` in Stremio or Nuvio (Add-ons → paste the URL). Settings are environment variables, all optional; see [.env.example](.env.example).

**From a TV or phone:** Stremio installs add-ons only from `https://` addresses or from `127.0.0.1`, so other devices need an HTTPS address for the computer running Greekio. The quickest is a temporary Cloudflare tunnel:

```
cloudflared tunnel --url http://localhost:7000
```

It prints a random `https://….trycloudflare.com` address; install `<that address>/manifest.json` on the TV. The address changes every time the tunnel restarts. (Nuvio may also accept the computer's plain LAN address, e.g. `http://192.168.1.10:7000/manifest.json`.)

### Tools

- `npm run check`: calls every channel's live website, tests every live stream down to a video segment, and prints each channel's series row, a sample episode stream, searches, and the availability index's status.
- `npm run map-imdb`: refreshes `data/imdb-map.json` (see "One entry per show" below).

## How it works

### MEGA notes

- Series row = shows from `/tag/current-season/`, `/showtype/greekseries/`, `/tag/archive/?stID=10` and `/tag/megaclassics/`, de-duplicated.
- Live: megatv.com plays MEGA live only through Vindral's low-latency WebSocket player. That player has no HLS/DASH URL Stremio can open (Vindral's HLS fallback returns 404 for MEGA, and the old msvdn.net MEGA HD link is gone). So MEGA main live is hidden for now. MEGA News plays in-app from MEGA's own CDN.
- Movies: megatv.com's movie pages (`/tvmovies/<id>/`) are TV-schedule info pages with no video, and the site search does not index them, so MEGA returns no movies.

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
- Movies: the "Όλες οι Ταινίες" rail, found by search.
- Only DRM-free videos (`/bpk-vod/vod-nodrm/`) are offered, as HLS. Videos that need Nagra DRM are left out.

### One entry per show (IMDb matching)

Many of our series also exist in Cinemeta (IMDb), e.g. MEGA's "Ευτυχισμένοι Μαζί" is IMDb's "Happy Together" (tt1117544). To avoid two entries, matched shows use the IMDb id:

- The Σειρές row lists them under the tt id (with our Greek name and poster). Stremio opens Cinemeta's page for them.
- The add-on answers stream requests for those tt ids (`tt…:season:episode`) with our stream for the same episode, named "Greekio · <channel>". Episodes are matched by broadcast order (Cinemeta's seasons in order, specials skipped).
- A show is matched only when Wikidata links it to an IMDb id, it is a Greek TV show, and Cinemeta's episode count is close to ours (within 2 or 10%). Everything else keeps our own id and works as before.

`npm run map-imdb` fills `data/imdb-map.json` for all channels (`-- --all` re-checks everything, `-- megatv` only one channel) and lists the unmatched and mismatched shows. To fix one by hand, add it to `overrides` in that file: `"megatv:43352:to-nisi": "tt1708523"` forces a match, `null` forces none. Restart the server after changing the map.

### Hiding what cannot be played

The server keeps an availability index (`src/lib/availability.js`, saved to `data/availability.json`, not committed). In the background, two requests at a time, it asks each channel for every episode's stream and loads its first KB. Shows with no playable episode (or no episodes at all) drop out of the Σειρές row and search, episodes without a working stream drop out of the episode list, and live channels whose source is down drop out of the Live row. Unchecked items stay visible. Everything is re-checked daily, the newest episodes of each show hourly, live every 15 minutes. `AVAILABILITY=off` disables it; `npm run check` prints its status.

### Quality: 1080p and Auto

For episodes and movies whose stream is an HLS playlist with several qualities (MEGA, Star, ERTFLIX), Greekio offers two choices: **1080p** first, a fixed top quality (the highest the source has if there is no 1080p), then **Auto**, the adaptive stream, as a fallback. Android boxes often start an adaptive stream low and stay there; the fixed one avoids that. MP4 sources (Alpha, ANT1) and single-quality streams (Skai, Open) stay one choice, and live channels stay on Auto.

### Live sound

Some live feeds (ERT1/2/3, ERT News, ERT World, Βουλή, ANT1, MAK TV) send audio as a separate HLS track. Stremio and Nuvio play those with sound on Android TV, phones and desktop, so every live channel is a single direct link to the broadcaster's own playlist, without `notWebReady` (that flag sends the stream through Stremio's streaming server, which rejects live HLS).

Long-running MEGA shows (news) are capped at 20 pages of 25 episodes; set `MEGA_MAX_EPISODE_PAGES` to change it.

## Layout

```
src/index.js           manifest + handlers, built from every channel
src/channels/index.js  loads every module in src/channels/
src/channels/megatv.js MEGA (series + live)
src/channels/ertflix.js ERT on-demand (series + movies; ERT live is in ert.js)
src/channels/*.js      other channels (alpha, ant1, star, skai, open: series too; ert, mak, action24, vouli: live)
src/lib/live.js        helper for channels with a fixed live HLS URL
src/lib/base.js        the add-on's public address per request (for /assets links)
assets/logos/          square live-channel tiles (scripts/make-logos.js builds them)
src/lib/http.js        shared fetch / cache / text helpers
src/lib/quality.js     "1080p" and "Auto" choices for on-demand HLS
src/lib/imdb.js        IMDb matching (map lookups, Cinemeta, Wikidata)
src/map-imdb.js        npm run map-imdb
data/imdb-map.json     our series -> IMDb ids
src/check.js           live check
```

## Adding a channel

1. Create `src/channels/<key>.js`. It is picked up automatically.
2. Export:
   - `key`: short id, used as the prefix of every id (`<key>:...`)
   - `name`: display name
   - `live()` (optional): the channel's live item(s), one meta or an array, `{ id: '<key>:live', type: 'tv', name, poster, ... }`
   - `listSeries()` (optional): series metas `{ id, type: 'series', name, poster }`
   - `searchSeries(q)`, `searchMovies(q)` (optional): metas matching `q` (return `[]` if none)
   - `getMeta(id)`: full meta (with `videos` for series)
   - `getStreams(id)`: Stremio stream objects for a live, episode or movie id
   A live-only channel is three lines: `module.exports = liveOnly('<key>', '<Name>', [{ id: 'live', name, logo, url }])` (see `src/channels/ant1.js`). Add its key to `ORDER` in `src/channels/index.js` to place it in the Live row.
3. Use `cached`, `getHtml` and `normalise` from `src/lib/http.js`.
4. Run `npm run check`.

## Disclaimer

Greekio hosts no video and stores no media. It only links to streams and pages that the broadcasters themselves make publicly available on their own websites and CDNs, the same ones their web players use. All programmes, names, logos and other content belong to their respective owners. Many streams are geo-restricted to Greece, and availability depends entirely on the broadcasters. Greekio is an independent project and is not affiliated with, endorsed by or connected to ERT, MEGA, ANT1, Alpha, Star, Skai, Open, MAK TV, Action24, the Hellenic Parliament (Βουλή TV) or any other broadcaster.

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
- IMDb ids in `data/imdb-map.json` come from Wikidata (CC0), IMDb and Cinemeta.
