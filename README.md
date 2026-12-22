# MBDPL Season 1 — auction-only website

Mira Bhayandar Darji Premier League's public website is a focused live player auction, not a tournament/fixtures portal. Its new design combines a full-width navy broadcast stage and light score sheets with the original league logo, electric blue actions and gold accents.

## What is included

- Public live stage with player portrait, role, base price, current bid, leading team and confirmed sold/unsold result.
- Public team purse table, auction registration/sale stats, sold-player tracker, recent bid history, and one-team-per-row squads with player photos, auction prices and budget progress. Only the Admin Panel button is available to the public.
- Secure administrator sign-in and operator desk: select a player, select a team by full name, enter a custom total or use +₹1,000 / +₹2,000 / +₹3,000 / +₹5,000, confirm bid, then sell or mark unsold. The server enforces purse limits, valid bidding, and revision checks.
- Admin player create/edit/delete, team editing, full-screen player photo, roster CSV export and protected auction reset. Sound is opt-in for the operator; cricket bid and sale WAV sounds are bundled.
- Actual Express/Mongoose API and MongoDB persistence. Player photos are compressed and stored in MongoDB, not on Vercel's temporary filesystem.
- Responsive UI, PWA manifest, icons and service worker. The original logo is retained. No new fictional players or fixtures are seeded.
- Existing data schema, auction rules, ID and backend routes are preserved. Legacy fixture/gallery/announcement fields remain in MongoDB for compatibility; they have no public page or admin editor.

## Official teams and quick bids

The six official teams, in their existing ID order, are Rising Titans, Tufan, Mahadev Boys, Darji Strikers, Bhayandar Boys and Youth Power. Quick bid increases are +₹1,000, +₹2,000, +₹3,000 and +₹5,000.

New databases start with these names. On the first API request after upgrading an existing database, a one-time, revision-checked migration changes the names and short codes for IDs t1 through t6, in that order. Player records, sold-player assignments, purses, owners, colors and auction history are preserved. Back up the existing state before deployment; subsequent team edits in the admin panel are respected. No database reset is necessary.

## Re-auction unsold players

The admin navigation now includes **Unsold players**. A player marked Unsold is saved in MongoDB and automatically appears in this searchable queue. Re-auctioning is enabled when there is no active auction and no first-round available player remaining. After finishing the last available player, the Auction desk also shows a direct **Re-auction unsold players** button.

Choose any player in that queue to reopen the same normal bidding desk at their configured base price. The previous leading bid is cleared, while previous bid history and all team purse and squad data are retained. If the player sells, their final amount is deducted from the winning team's remaining purse and they leave the queue. If they are marked unsold again, they stay in the queue for another attempt. Changing an unsold player before a bid returns them to the same queue.

Existing unsold MongoDB records work with this feature automatically. No new database or auction reset is required.

## Deploy to Vercel (one project)

1. Extract the ZIP and upload its CONTENTS to your existing GitHub repository root. The root must directly contain `api/`, `client/`, `server/`, `package.json`, `package-lock.json` and `vercel.json`. Do not upload an extra ZIP or enclosing folder.
2. In Vercel, connect that repository. Set **Root Directory** to the repository root (empty/default), **Framework Preset** to Other, **Node.js Version** to 22.x, **Install Command** to `npm install`, **Build Command** to `npm test && npm run build`, and **Output Directory** to `client/dist`.
3. Configure server-only environment variables from `.env.example`. If you already deployed the production version, keep the existing MongoDB URI, database name and `MBDPL_STATE_ID` (normally `season1-production`) unchanged. This keeps the live player/team data; the release does not reset the auction.
4. Redeploy the new commit. The included `vercel.json` routes `/api/*` to `api/index.js`. Do not deploy from `client/` alone, which would omit the backend.
5. Verify your deployment's `/api/health` and `/api/state` endpoints, then log in with your configured administrator credential. Open the public screen in another tab/device. Test actual bidding in a separate staging database, never in a running client auction.

### Private environment settings

- `MONGODB_URI`: Atlas connection URI with an explicit database. Use an appropriately scoped database user and configure Atlas network access.
- `ADMIN_PIN`: administrator secret, as a string (leading zeros are preserved). A four-digit PIN is weak; use a longer credential for a public client site.
- `JWT_SECRET`: privately generated high-entropy secret at least 32 characters long.
- `MBDPL_STATE_ID`: existing state document ID (default `season1-production`).
- `PORT`: local API port (default 4000).

Keep secrets in Vercel environment settings and local ignored `.env` only. Do NOT upload a populated environment file. Cloudinary is not required for new photos. Rotate any previously exposed secrets.

## Run locally

Node 22 and a MongoDB/Atlas connection are required for operational use.

```sh
npm install
npm test
npm run build
cp .env.example .env
# set your private env values in .env
npm run api
```

In another terminal, from the same project root:

```sh
npm run dev
```

Open the development URL printed by Vite. Vite proxies `/api` to the API on port 4000.

## Auction operation

Log in from the Admin Panel. Register real players and upload their photos under Players. Edit team names/owners under Teams. From Auction desk, select a player, record a bid from a team, confirm a sale or mark unsold. The winning team purse is charged only on confirmation of sale. Recent bids and sales update the public view automatically (approximately every two seconds in a visible tab, longer when backgrounded). A disconnected screen displays the last received state with a paused status; it never invents live data.

Use **Open public screen** to open the public display, including at `/?live=1`. The URL shows the same dedicated stage layout. Browser install support remains available; compatible browsers may also show Install app in the admin nav. On a TV/projector use the browser's native fullscreen feature.

## Photo storage

New photos are compressed in the browser (up to 800 pixels and approximately 200 KB), stored as binary MongoDB documents and referenced by stable content-addressed API URLs. Existing external photo URLs remain usable; they are not automatically copied from Cloudinary. Replace older images via the editor before retiring external storage. Replacing/removing a player reference does not automatically delete old binary documents. Obtain player consent for public photos and periodically review unused image storage after backup.

## Tests and ongoing maintenance

- `npm test`: pure auction engine, validation, auth config, photo, live event, player removal and desk behavior tests.
- `npm run build`: production Vite build.
- `.github/workflows/verify.yml`: CI on a disposable MongoDB instance, API integration and browser tests in Chromium, Firefox and WebKit.
- Optional isolated UI smoke test: install Playwright temporarily (`npm install --no-save --package-lock=false playwright`, then `npx playwright install chromium`), run `npm --prefix client run preview -- --port 4173`, and in another terminal run `node checks/ui-smoke.mjs`. This uses intercepted test requests and the real pure auction transition functions, not the client's database. It checks the standby/live/sold screen and admin workflow at 1440, 768, 390 and 320 px. It does not prove MongoDB connectivity.

No lifetime uptime guarantee can be made: maintain MongoDB storage/backups, hosting and domain renewals, quotas, monitoring, and dependency updates. Vercel functions execute on demand and MongoDB persists changes, so a long-running server process is not required. Test deployment connectivity and the complete auction on staging before the live event.

### Verification for this release

- 25 of 25 Node unit tests passed for this release, including re-auction gating, base price restart, purse protection, sale, repeat unsold and search.
- Production Vite build passed.
- Isolated Chromium tests passed at 1440, 390 and 320 pixels wide. They covered selecting an unsold player, opening a new round, watching the public view update, selling to a team, checking the purse, cancelling before bidding and marking a returning player unsold again.
- Live Atlas/production credentials, external Vercel deployment, Firefox/WebKit integration and production image uploads were not verified here. The included CI and staging checks are provided for those steps. The isolated UI test does not use or modify the client's database.

### First-load and operator-console refresh

The public landing screen now renders branded content immediately while the official state fetch starts in parallel with frontend assets. It displays actual team purses and live bids only after an official response. The optimized screen logo is approximately 54 KB (instead of 275 KB). API failures retry automatically, with visible paused status on stale data. The admin desk now groups the player/leading-bid summary, one-row-per-team bidding, custom/quick bid controls and protected sale actions into an operator console. Player directory supports status filtering and searching by roster number.

## Tournament scoreboard update

The admin navigation includes Tournament. Choose a registered player for Man of the Match and add optional match details. Enter each team's played, won, lost, net run rate and points, then save. The public site displays the award and points table, sorted by points and net run rate. Figures are entered manually, not calculated from fixtures. No fixtures are added.

This release uses a green and gold theme. Existing MongoDB state, auction results, team purses, player photographs and re-auction remain in place. Keep the existing environment variables and state ID on deployment. Back up the database and test the deployed site before an event. A 4-digit PIN is weak for a public admin panel; set a stronger ADMIN_PIN.

Verification: 27 unit tests and the production build passed. The tournament editor and public updates were checked in isolated Chromium at desktop and phone widths using intercepted requests. A live MongoDB connection and deployment were not verified.

## DV Studio theme

The charcoal and lime theme follows DV Studio. The footer links to dakshvasaniportfolio.dpdns.org. Auction, standings, awards and database configuration remain unchanged. Verify the portfolio URL and the live deployment before sharing.

## DV Studio contrast update

Dark surfaces and lime accents improve card, badge, bid and footer readability. Recent bids appear before sold players and team squads. Admin sign-in uses the existing server-side ADMIN_PIN and JWT_SECRET settings. The site remains connected to the existing MongoDB state.
