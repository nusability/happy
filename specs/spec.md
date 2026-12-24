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

A reverse tower defense. You are the bad guys: a sunny, smug little kingdom has built towers
along its only road, and you flood that road with hundreds of tiny monsters until the castle
falls. It should feel like a tide you can't stop pouring: every tap throws another crowd out of
the rift, numbers and bodies fly, and the counter keeps climbing.

**Elevator pitch**: Tap a card, summon a hundred monsters, and drown a happy kingdom in them
before the clock runs out.

**Target player**: casual phone players who know this scene from mobile ads and want to actually
play it, in single 90-second matches.

## Core Game Loop

1. Tap one of three monster cards. Its whole batch leaps out of the rift at once, the next card
   slides in, and that slot recharges.
2. Keep the pressure up. Deploying fills the pressure bar and idling drains it: high, the horde
   goes into a **frenzy** (faster, stronger); low, the kingdom **rallies** (repairs its castle,
   builds twice as fast).
3. Cash in the boss when it is charged, or spend the charge on its next tier and wait again. It
   draws the archers' fire, smashes towers it passes, and hardens and hurries the monsters around it.
4. Break the gate, then the castle, while the kingdom keeps building and upgrading towers.

**The horde**: *Goblins* overwhelm single-target towers. *Brutes* soak up shots. *Sappers* ignore
towers, run for the wall and blow up on it. *Splitters* break into two when killed. All but
sappers and the boss stop, a few at a time, to tear down towers beside the road.

**The kingdom**: *archers* (fast, one target), *mortars* (slow, wide, a red ring shows where and
when) and *frost towers* (a pulse that slows everything near). A destroyed tower's pad can be
built on again.

**Win / lose / end**: the castle falls, or the clock does. The clock starts with the first card.
Restart is instant.

## Tuned Numbers

All tunables live in `web/src/config.ts`. These carry the game:

| Name | Value | What it controls |
|---|---|---|
| Match length | 90 s | A player who taps a card about every 2.4 s wins with seconds to spare; at every 3 s they lose |
| Batch sizes | 100 goblins · 35 brutes · 45 sappers · 50 splitters | How big one tap feels |
| Card recharge | 5 s per slot | About 0.6 cards a second at best, 500–750 monsters in the field on average |
| Boss charge | 13 s per tier, 4 tiers | Without bosses the match is lost; tier 1 at once and saving for tier 4 come out about even |
| Pressure | +20% per card, −9.5% per second; frenzy from 70%, rally below 20% | How long a player may hesitate |
| Kingdom builds | every 12 s; 1 job, 2 from 36 s, 3 from 66 s | How the match escalates |
| Gate / castle health | 26,000 / 250,000 | The gate falls around 0:28 played, the castle in the last quarter |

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
