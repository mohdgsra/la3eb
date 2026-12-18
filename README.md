# لاعِب في الثلاثة

A football quiz game for three competitors (Arabic, RTL).

## How it works
- **Game modes:** original (3 clubs → each competitor names a player), player discovery, club history, legends, mixed, manual.
- **Data:** live from Wikidata (career, official appearances, loans), Wikipedia (club crests), Wikimedia Commons (player photos). No API keys needed.
- **Verification rule:** a club counts only if Wikidata records at least one official senior appearance. Clubs with no recorded appearances show as *uncertain* and need the host's decision. Youth/reserve/academy teams never match a senior club.
- **Memory:** every player found is saved in the browser (IndexedDB) and, when connected, in Supabase.

## Files
- `index.html`, `css/style.css` — page and design
- `js/app.js` — pages, setup, history, settings
- `js/ui-game.js` — game screen and results
- `js/ui-player.js` — search, player profile, database management
- `js/ui-pickers.js` — player/club search pop-ups
- `js/wikidata.js` — internet research and verification
- `js/repo.js` — database-first search ("smart memory")
- `js/db.js` — local database + Supabase sync
- `js/game.js` — game rules and scoring
- `config.js` — Supabase project URL and public anon key
- `supabase/setup.sql` — creates the online tables and permissions

## Hosting
Static site: works on GitHub Pages (no build step).
