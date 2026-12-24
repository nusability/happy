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

Keys: `1` `2` `3` cards · `B` boss · `U` upgrade boss · `R` restart.

## Where things are

| | |
|---|---|
| `src/config.ts` | **Every tunable**: unit stats, batch sizes, towers, build intervals, boss, pressure, the road |
| `src/sim/` | The rules, without a view: `match` runs `horde`, `defense`, `hand` and `bossSlot`, and emits `events` |
| `src/view/` | The scene: `theatre` turns state and events into units, buildings, rift, particles and numbers |
| `src/ui/` | The HUD |
