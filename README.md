# ROYAL REBELS — Stage 1 vertical slice

*Rule the battle. Own the crown.*

A playable browser build of the opening, loading screen, account system, lobby and a single-player
3D Battle Royale slice. It runs on desktop browsers and (untested) on phones. Wrap it with
[Capacitor](https://capacitorjs.com) later to ship Android and iOS apps.

## Run it

```powershell
cd royal-rebels
node server.js          # needs Node 18+, no npm install required
# open http://localhost:3000
npm test                # 7 backend tests
```

## What is real in this build

| Area | Status |
|---|---|
| Opening animation (emblem, one bullet, muzzle flash, tracer, smoke, sparks, title reveal) | Done, original, canvas + synthesized audio |
| Loading screen with progress, rotating tips and event news | Done (progress tracks real asset and server loading) |
| Accounts: Guest, Email, guest recovery code, link guest to email, sessions, cloud-saved profile | Done and tested. Passwords use scrypt, sessions are hashed, sign-in is rate limited |
| Google / X / Facebook login | **Not working yet.** Buttons call the server, which answers 501 with an honest message. Needs your own OAuth client IDs and callbacks (see below) |
| Lobby: 3D character, profile, currency, daily login, daily missions, locker (3 free characters, store), events, friends, ranks, mail, settings, downloads/storage | Done. Every button does something real, saved on the server |
| Reign of the Crown event: missions, exclusive skin, event leaderboard, event music, themed lobby | Done |
| Battle Royale (solo vs 9 bots): island, 4 towns, plane drop, skydive, parachute, third-person shooting, 4 weapons, loot, airdrops with smoke, shrinking zone, health/armor, spectator, day/night, rain, 4 graphics tiers | Done and playable |
| Rank points, XP, coins, stats, match history, leaderboard | Done. The server clamps and sanity-checks every reported match |
| Original synthesized music for intro, lobby, battle, victory, event | Done (simple procedural loops; replace with composed tracks later) |

## What is NOT built (and why the buttons say so)

* **Real multiplayer, server-authoritative gameplay, matchmaking, squads, voice chat.** In this slice the
  opponents are bots running in your browser, and the client reports results to the server. That is
  *not* secure against cheating (the server only clamps numbers). Real anti-cheat requires the server to
  simulate the match. Plan: Node + WebSocket (or Colyseus) rooms at 20-30 Hz, server-side hit
  validation, client prediction. This is Stage 3.
* **Clash Squad (Stage 4), Racing (Stage 5):** not started. The lobby tells you so instead of showing a fake mode.
* **25 characters, 25+ skins, emotes, pets, guilds, battle pass, lucky draw, Duo/Squad modes, custom rooms:**
  the data model supports characters, skins and weapons (6 characters, 4 weapons, 4 skins exist). The rest is Stage 2+.
* **Optional downloads:** nothing is downloadable yet because all content is generated in code.
* **Bridges, military-base interiors, building interiors, revive:** the island has buildings you cannot enter and no revive (solo).
* **Art quality:** characters and world are procedural low-poly. "AAA" characters, voice lines and animation need a real art team.
* **Engine:** this uses three.js so it runs without installing anything. A shipping Android/iOS game of the full
  scope in the brief would normally use Unity or Unreal with a dedicated server; this slice proves the systems and
  the backend API, which carry over.

## Turning on Google / X / Facebook login

1. Create OAuth credentials with each provider and set the redirect URI to `https://YOUR_DOMAIN/api/auth/<provider>/callback`.
2. Set `GOOGLE_CLIENT_ID`, `X_CLIENT_ID`, `FACEBOOK_APP_ID` (plus secrets) as environment variables.
3. Implement the callback in `server.js` (`GET /api/auth/:provider`): exchange the code, read the provider user ID,
   find or create a user keyed on `provider:id`, then return a session token. Use PKCE for X.

## Controls (Battle Royale)

WASD move · Shift sprint · Space jump / open parachute · Mouse look · LMB fire · RMB aim · R reload · 1-4 weapons · F jump from plane.
Touch: left stick, drag the right side to look, FIRE / JUMP / R / F buttons (not yet tested on a real phone).

## Files

```
server.js            Backend: auth, cloud save, store, missions, friends, leaderboard, reports (JSON-file database in data/)
public/index.html    Screens
public/js/main.js    Boot flow, login, lobby pages
public/js/game.js    3D Battle Royale
public/js/intro.js   Opening cinematic
public/js/audio.js   Synthesized music and sound effects
public/js/models.js  Procedural characters
public/js/lobby3d.js Lobby character viewer
public/vendor/       three.js r160 (MIT)
test/api.test.js     Backend tests
```

## Before a public launch

Replace the JSON database with Postgres, add HTTPS, email verification and password reset, a privacy policy and
age gating, moderation tooling for the stored reports, and run real playtests on low-end phones.
