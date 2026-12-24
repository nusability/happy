# Siege of the Happy Kingdom – Down with the Crown: Specification

Stage: prototype
Platforms: web (prototype)
Next IDs: F-002 · US2 · FR-002 · NFR-001 · SC-002

<!--
  THE ONE SPEC
  ============
  This file is the single specification of the whole game, AS IT IS NOW. It is never copied
  per feature. /speckit-specify adds a feature as a new `### F-NNN` block under "Features",
  or amends an existing one in place.

  Versioning: none. Git is the version (`git log -- specs/`). No changelog, no
  "Last updated", no Spec-Version.

  Stage (constitution, "Stages"): prototype | meta | port | live. Only the owner changes it.
    prototype  web/ only. Keep this file LIGHT: Vision, Core Loop, the numbers play proved.
    meta       iOS + Android in parallel, the meta game first around a stand-in session.
               Art Direction, Session Contract and Meta Game are filled. Full F-NNN sections;
               behaviour change = spec change in the same commit, on both platforms.
    port       As meta: the gameplay replaces the stand-in.
    live       As port, and player data is sacred (Player Data section is mandatory).

  When this file outgrows one file, it becomes a folder with one file per capability, IDs
  unchanged. It is still one spec.

  ID rules (global across the file, NEVER reused or renumbered):
    F-001 features · US1 user stories · FR-001 functional reqs · NFR-001 global reqs ·
    SC-001 success criteria. Take the next ID from the "Next IDs" line and bump it.
    A removed item is deleted (git keeps it); its ID stays retired.

  Describe WHAT the player experiences and WHY. Engines, libraries and code structure belong
  in specs/plan.md and decisions/, never here. Future work belongs on Stori, never here.
-->

## Vision

A reverse tower defense. You are the bad guys: a sunny, smug little kingdom builds towers along
its only road, and you flood that road with hundreds of tiny monsters until the castle falls. It
should feel like a tide you can't stop pouring, and like outwitting someone: the kingdom earns,
plans and spends in plain sight, and every tap is an answer to what it is doing. The eyes belong
on the battlefield, not on the controls. It is played with taps alone; it is not an RTS, and
units are never steered.

**Elevator pitch**: Tap a card, summon a hundred monsters, and drown a happy kingdom in them
before the clock runs out.

**Target player**: casual phone players who know this scene from mobile ads and want to actually
play it, in single matches of a minute and a half to two and a half.

## Core Game Loop

1. **Read the field.** Up to two towers at the front, the nearest golden woods, a rolling gold
   wagon and the gate (then the castle) each carry a small card showing the class they fear most.
2. **Tap.** A field card sends that whole batch at that target. The same class's card at the
   bottom pours it up the road instead, where it takes on what it passes. Both share one recharge.
3. **Earn gold**: goblins forage the golden woods (slow and safe, and each grove runs out), a
   destroyed tower spills half of what was invested in it, a robbed wagon all it carries.
4. **Buy** more classes, the boss and its tiers. Purchases last for the match; batches cost nothing.
   A card for a class you don't own shows its price, and one tap buys and sends it.
5. Break the gate, then the castle, before the clock runs out.

**Who beats what**

| Class | Beats | Because | |
|---|---|---|---|
| Goblins | Archers, woods | Too many for one arrow at a time; mortars flatten them | Start |
| Brutes | Mortars | Shells barely hurt them; arrows and frost do | Start |
| Thieves | Gold wagons, and the castle's purse | Nobody else stops for a wagon | 80 |
| Sappers | Gate | Stop for nothing, blow up on the wall | 90 |
| Bats | Frost towers | Fly over the wall, out of reach of frost and shells; arrows hurt | 110 |
| Splitters | Castle | Break in two when killed | 130 |
| Boss | Towers it passes | Draws the archers' fire, hardens and hurries those near it | 160, then tiers |

**The kingdom** has the same gold. It taxes, settles on one plan at a time and saves for it in the
open: its purse, its plan, what it has learned, and the pad it means to build on are all on screen.
Paid-for towers and upgrades roll out by wagon, and can be robbed on the way. It learns mortars,
frost and level 3 towers by research, and leans towards what counters the classes it has been facing.

**Levels**: 1 field cards · 2 mortars and brutes · 3 woods, gold and buying · 4 the kingdom's
economy, wagons and the gate · 5 everything. 1 to 4 are cut-down versions of 5 with tips.

**Win / lose / end**: the castle falls, or the clock does. The clock starts with the first batch.
Restart is instant, and every level is open from the start.

## Tuned Numbers

All tunables live in `web/src/config.ts` and `web/src/levels.ts`. These carry the game:

| Name | Value | What it controls |
|---|---|---|
| Choices must matter | In level 5, bots that answer targets win every match, slow ones about 3 in 4, random tappers about 1 in 4, and those who only mash the bottom cards never | The test every change to the numbers has to pass (`npm run balance`) |
| Level 5 length | 150 s | Room to forage, buy and break through; a good run ends around 2:00 |
| Batch sizes | 100 goblins · 35 brutes · 45 sappers · 50 splitters · 40 bats · 30 thieves | How big one tap feels |
| Recharge | 7 to 10 s per class, boss 26 s | Owning more classes is what speeds you up |
| Passers-by per tower | 7 | How little an untargeted batch achieves |
| Tower loot | half of the gold invested | Killing early is easy, killing late pays |
| Grove | 60 gold | Three groves cover the first two purchases |
| Kingdom taxes (level 5) | 10 gold/s, +0.05 each second | One archer tower about every 10 s at first |
| Boss tiers | 160, then 130, 180, 240 gold | What late gold is for |

## Art Direction

<!-- Mandatory from meta (/graduate refuses without it). The examples live in
     shared/art-direction/; this section says what they establish. -->

- **Examples**: {{shared/art-direction/…, one per kind of screen}}
- **Palette, shading, type**: {{each in a sentence, with what it rules out}}
- **UI**: {{in the scene (recommended) / a native layer}}

## Session Contract

<!-- From meta. The seam between the gameplay and the meta game (its ADR is taken at
     /graduate). A session reports what happened; the meta game decides what it is worth. -->

- **Takes in**: {{level, loadout, difficulty, boosts…}}
- **Gives back**: {{the result, and the facts the meta game rewards}}
- **Engine version**: {{N}}, carried by every recorded session.

## Meta Game

<!-- From meta: decided at graduation and built first, aimed at retention and monetization.
     Each system below becomes F-NNN features. -->

- **Progression**: {{what a player grows over days and weeks, and what they see of it}}
- **Reasons to come back**: {{tomorrow, next week, next month}}
- **Economy**: {{currencies, sources, sinks}}; earn and spend rates and time-to-unlock:
  {{numbers}}
- **What is sold**: {{nothing yet / the catalogue}}, bound by the monetization ethics. No ads.

## Platforms & Scope

<!-- prototype: "web/ prototype only." pre-prod onward: fill in the list below. -->

- **iOS**: iPhone, {{portrait/landscape}}, minimum iOS {{N}}.
- **Android**: phone, {{portrait/landscape}}, minimum API {{N}}.
- **Out of scope**: {{e.g. tablets, landscape, web as a store target}}.
- **Business model**: {{premium / free-to-play with IAP}}, bound by the constitution's
  monetization ethics. No ads. Nothing is sold until this spec says what is sold.
- **Reference devices**: flagship {{iPhone X / Pixel Y}}; low end {{device}}, the weakest
  we support.

### Platform deltas

The complete list of places where iOS and Android **deliberately** differ, each a decision
backed by an ADR. **A difference that is not in this table is a bug** on whichever platform is
wrong. A platform that is merely behind is not listed here: that is a Stori item tagged
`platform-behind`, named by the commit's `Platform-Behind:` trailer.

| Since | Differs | Delta | ADR |
|---|---|---|---|

## Features

<!--
  One block per feature. Priority is per user story (P1 = needed for the first playable
  build). Each user story must be independently playable/testable.
-->

### F-001: {{Feature Name}}

**Summary**: {{What this feature adds and why it matters to the player}}

#### US1 – {{Title}} (P1)

{{The player journey in plain language.}}

**Independent test**: {{How this is played/tested on its own}}

**Acceptance scenarios**:

1. **Given** {{state}}, **When** {{player action}}, **Then** {{outcome}}

#### Requirements (F-001)

- **FR-001**: The game MUST {{capability}}

#### Edge cases (F-001)

- {{Rotation, backgrounding, a call coming in, interrupted touch, low storage, no network…}}

---

## Global Requirements

<!-- Whole-game, player-facing, measurable. Start filling these at meta. -->

- **Performance**: {{60 fps on the flagship reference device; ≥ 30 fps and no input hitches on
  the low-end reference device; cold start to playable ≤ N s}}
- **Interruptions**: {{auto-pause on background, call or notification; clean resume}}
- **Input & layout**: {{touch targets ≥ 44 pt / 48 dp; safe areas; one-hand reach}}
- **Accessibility**: {{text scaling range; Reduce Motion honoured; nothing by colour alone;
  VoiceOver/TalkBack labels}}
- **Audio**: {{respects silent switch / media volume; mute remembered}}
- **Localisation**: {{languages; chosen by the device}}

## Player Data

<!-- Mandatory from `live`. What is saved, where, and the migration promise. -->

- **Saved**: {{progress, settings, balances, entitlements}}
- **Where**: {{on device only / cloud backup}}
- **Promise**: in `meta` and `port` saves may reset. In `live` every change to a saved shape ships
  a migration, and a record that fails to decode is preserved.

## Telemetry

<!-- Every event that leaves the device, when it fires, and what it carries. Empty means none. -->

| Event | Fires when | Carries |
|---|---|---|

## Golden Vectors

<!-- From meta: the engine version, which parts of the simulation are pinned by shared/vectors/, and what
     re-recording a vector requires (a spec diff explaining why). -->

## Key Entities

- **{{Entity}}**: {{what it represents, key attributes}}

## Success Criteria

- **SC-001**: {{measurable, technology-agnostic outcome}}

## Assumptions

- {{assumption}}

## Out of Scope

- {{deliberately excluded}}

## Clarifications

<!-- Appended by /speckit-clarify. Remove a session once its answers are folded in above
     and committed, because git keeps the record. -->
