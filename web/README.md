# web/: the prototype

Where we find the game (ADR 0002). Its stack is ADR 0003, taken by `/new-game`.

- **Stage `prototype`**: this *is* the game. Sketch fast, play it on a phone, and keep the
  spec's Vision, Core Loop and Tuned Numbers honest as you go.
- **After `/graduate`**: a sketchpad for trying a feel question quickly. What survives goes
  through `specs/spec.md` into both apps.
- Never a store target. Never copied into an app.
- Commits here need no spec diff.

## Running it

```sh
npm install
npm run dev       # play it, also from a phone on the same network
npm run build     # one self-contained dist/index.html
npm run balance   # bots play whole matches headless: win rate, match length, crowd size
```

`npm run balance 8 5` plays level 5 eight times per bot. It also prints what share of each batch gets past each tower. Add `#level-5` to the address to open on a level.

Keys: `1`–`6` cards · `B` boss · `U` buy or upgrade boss · `R` restart.

## Where things are

| | |
|---|---|
| `src/config.ts` | **Every tunable**: unit stats, who beats what, prices, towers, the commander, boss, the road |
| `src/levels.ts` | The levels, as data: what each side owns and earns, which pads and woods exist, the tips |
| `src/sim/` | The rules, without a view: `match` runs `horde` (units), `roster` (your gold and classes), `defense` (towers) and `commander` (the kingdom's gold and plans), and emits `events` |
| `src/view/` | The scene: `theatre` turns state and events into units, buildings, rift, particles and numbers |
| `src/ui/` | The HUD |
