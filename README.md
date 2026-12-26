# فتيل (Fateel)

An Arabic party game for 2–10 friends on different phones and computers. Everyone sees the same question, one player is stuck with وهّاج, a deep-sea fish with a burning fuse, and only a correct answer passes it on. The last player with hearts left wins.

One Node process serves the site, the WebSocket game server and the bundled questions. The server decides everything: turns, the hidden fuse, answer checking, hearts and results.

## Run it on your computer

Needs Node 20 or newer.

```bash
npm ci
npm run dev        # development, with live reload
# or the production build:
npm run build && npm start
```

`npm start` listens on `PORT` (default 3000). To try a match alone, open the site in two different browsers, or in one normal and one private window.

## Put it online

It needs a host that keeps one process running and allows WebSockets. HTTPS and WSS come from the host.

- **Render (free):** push this folder to a GitHub repository, then choose *New > Blueprint* on Render and pick the repository. `render.yaml` does the rest. A free service sleeps after 15 minutes without visitors, and the first visit afterwards takes about a minute.
- **Railway:** create a project from the repository. `railway.json` and the `Dockerfile` are picked up on their own. Then add a public domain under *Settings > Networking*.
- **Any server with Docker:**

  ```bash
  docker build -t fateel .
  docker run -d --restart unless-stopped -p 3000:3000 --env-file .env fateel
  ```

Always run **exactly one instance**. Open rooms live in the memory of that process, so two instances would split players who use the same code.

## Settings

All of them are optional; `.env.example` lists them too.

| Variable | What it does |
| --- | --- |
| `PORT` | Port to listen on. Hosts usually set it themselves. |
| `PUBLIC_URL` | Public address, used in link previews. |
| `ADMIN_TOKEN` | Opens the content dashboard and the review of reported answers. At least 12 characters; without it they stay closed. |
| `DATABASE_URL` | Postgres. Keeps anonymous answer counts (which adjust rarity), reported answers and match results. |
| `REDIS_URL` | Redis. Keeps open rooms through a restart or redeploy. |

Without a database the game is complete, but rarity learning, reports and results are kept only on the server's own disk, which free hosts wipe on every restart. The questions themselves are always part of the build, never at risk. The database tables are created on first start.

## Questions and answers

```
knowledge/curated/*.txt     hand-edited banks: names, spellings, facts as tags, everyday lists
knowledge/sources/*.json    snapshots of open datasets (see knowledge/manifest.json for licences and dates)
        |  npm run content:build
knowledge/build/            what the game loads, plus a quality report
```

- **Add questions or answers:** edit a file in `knowledge/curated`, then run `npm run content:build` and `npm run content:check`. No game code changes.
- **Refresh the open datasets:** `npm run kb:fetch -- --force`, then `npm run kb:extract`.
- **Grow the library from Wikidata:** `npm run kb:wikidata`. It runs 200+ polite queries, resumes if it is interrupted, and imports only entities that have an Arabic name. Set `WIKIDATA_USER_AGENT` to something with your contact address. Then build and check again.

The importer has been checked against a small hand-written sample only, not against the live service.

## What hosting costs (checked 26 December 2026)

| Host | Free offer | Watch out for |
| --- | --- | --- |
| [Render](https://render.com/docs/free) | 512 MB RAM, 0.1 CPU, 750 hours a month | Sleeps after 15 quiet minutes, about a minute to wake. An open game keeps it awake. Free Postgres is deleted after 30 days. |
| [Railway](https://docs.railway.com/pricing/plans) | One-time $5 trial credit, then a small monthly credit (sources disagree: $1 or $5) | Hobby plan is $5 a month |
| [Fly.io](https://fly.io/changelog/introducing-the-free-plan) | $5 of usage a month, no sleeping | Needs a card; going past $5 is billed |
| [Neon](https://neon.com/docs/introduction/free-plan) (Postgres only) | 1 GB, 100 compute hours a month | Pauses when idle and wakes by itself |

## Tests

```bash
npm run typecheck && npm test
npm run test:load      # WebSocket players; URL, ROOMS, PLAYERS, SECONDS
npm run test:e2e       # real browsers against a running server; URL, ONLY, SHOTS
```

Both take `URL=https://your-address` to test the live site. The load test needs a server started with `RATE_LIMIT=off`, because all its players share one address.

Last results (26 December 2026, production build, 2 shared CPU cores): 12 of 12 browser scenarios passed, including a full match with ten players on desktop, iPhone and Android profiles. Those are Chromium with each phone's screen and touch settings, not real phones or Safari. With 300 WebSocket players in 30 rooms, answers were checked in 1 ms at the median and 6 ms at the 99th percentile, and the server used about 210 MB of memory. The players ran on the same machine, so internet delay is not included.

## Limits

- One process, one region. A crash or redeploy ends open matches unless `REDIS_URL` is set.
- iPhone browsers have no vibration support, so danger is shown there by sound, colour and movement only.
- Open datasets keep their own licences. Several require attribution or sharing alike (ODbL, CC BY, CC BY-SA), and the Ayaspell word list is GPL/LGPL/MPL. Check these before any commercial release.
