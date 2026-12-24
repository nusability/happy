---
name: graduate
description: Graduate a game from the web prototype to the native apps (Stage prototype → meta). Requires the art direction, harvests the gameplay spec from what web/ proved, takes the meta-game decisions (progression, economy, reasons to come back, what is sold, the session contract), settles the apps' one-way doors as ADRs, and files the meta game's riskiest work on Stori. Use only when the owner says the gameplay is promising enough to build as an app.
argument-hint: "Optional notes on what the prototype proved"
user-invocable: true
---

# graduate

The moment the owner says "the gameplay is promising, build it as an app for iOS and Android".
It is also **the moment the meta-game decisions are taken**. A meta game bolted onto finished
gameplay fits badly (Smash Hockey's career, coins and cups arrived two months after its gameplay,
and about ten ADRs went into retrofitting them). So the apps build the **meta game first**, aimed
at retention and monetization, around a stand-in session. The gameplay is ported into it
afterwards (`Stage: port`).

After this, **the spec, not `web/`, is the authority on rules and numbers**. `web/` stays as a
sketchpad for gameplay questions, and nothing in it binds the apps.

This is the owner's call. Never run it on your own initiative. Confirm before starting if
the request was not explicit.

## 0. The art direction comes first

Graduation **refuses to start without one**. The first native screens are built against it, and
a look decided after the first builds means redoing them. It lives in `shared/art-direction/`:

- **Example images**: references, mood boards, renders or paint-overs, at least one per kind of
  screen (the play scene, a menu, a reward moment).
- **The palette, the shading and the type**, each in a sentence or two, with what they rule out.
- **Whether the UI lives in the scene** (`conventions.md`, *UI*: recommended) or in a native
  layer over it.

If it doesn't exist, stop. Tell the owner what is missing and offer to draft a reference board
from the prototype for them to correct. Its summary goes into the spec's *Art Direction*.

## 1. Harvest the gameplay spec from the prototype

Read `web/` end to end. It is the source of *what* the game does and *which numbers* it uses,
never of *how* the apps are built. Then write the gameplay into `specs/spec.md` (the
`/speckit-specify` *Create* mode, at full depth), even though it is ported later, because what the
harvest misses is lost:

- Every rule the prototype plays by becomes an `F-NNN` feature with user stories and
  requirements.
- Every tuned constant becomes a requirement with its value. Nothing stays as "as in the
  prototype".
- Name the determinism the apps need: the fixed step, the seeded RNG algorithm, which parts of
  the simulation golden vectors pin, and the **engine version** (1) that recorded sessions carry.
- Spell out anything the prototype only did by accident (a quirk you can't tell is intended)
  and list it as a question for the owner.

## 2. Ask the owner (one batch, with AskUserQuestion where available)

The product questions:

- **Orientation**, **minimum iOS / Android**, **out of scope** (tablets? landscape?).
- **Reference devices**: the flagship, and the weakest device we support on each platform.
- **Languages**.
- **North-stars**: confirm or fill the 3–4 in the constitution.
- **Quirks** found while harvesting: keep or drop?

The meta-game questions. Draft an answer for each from the pitch and the prototype, and ask the
owner to correct it:

- **The session contract**: what one play takes in (a level, a loadout, a difficulty, boosts…)
  and what it gives back (the result and the facts the meta game rewards). A session reports
  what happened; the meta game decides what it's worth.
- **Progression**: what a player grows over days and weeks, and what they see of it.
- **Reasons to come back**: tomorrow, next week, next month (a season, events, a collection…).
- **The economy**: currencies, sources and sinks, and the earn and spend rates and
  time-to-unlock they produce (`AGENTS.md`, *Verification*).
- **Business model and what is sold**: premium, or free-to-play with IAP, bound by the
  monetization ethics. No ads.
- **What it needs beyond the device**: cloud saves, verified purchases, anything competitive
  (rankings, head-to-head, shared events). A server is a one-way door: take it through
  `/architecture`, and principles 27–30 bind it from its first line.

Fold the answers into *Platforms & Scope*, *Session Contract*, *Meta Game*, *Global
Requirements* and the constitution's north-stars.

## 3. Flip the stage

In the spec header: `Stage: meta` and `Platforms: iOS · Android (web/ is a sketchpad)`. Nothing
goes into *Platform deltas*: what isn't built yet is Stori's to track.

## 4. Settle the one-way doors

Through `/architecture` (one question per consultation), then an ADR for each:

- **The session contract**, as one ADR. It is the seam between the meta game and the gameplay,
  so changing it later moves both.
- What draws the scene on iOS, and what draws it on Android.
- What draws the UI (part of the scene, or a native toolkit) and how it animates.
- Where the simulation lives on each platform, which thread owns it, and the clock.
- The persistence shape, and where player data lives (device, or a server of ours).
- If there is a server: what it is, where it runs, and what it trusts (principles 27–30).
- The `shared/data` generator and the format of the golden vectors.
- The store id, `in.nann.<name>` on both stores (`conventions.md`). Record it in
  `conventions.md`; it can't change after the first registration.

## 5. Plan and file the work

1. `/speckit-plan` fills `specs/plan.md` and `specs/data-model.md`.
2. Make the pre-push hook run the cores' test suites and the generator's `--check` (its
   *Filled in at graduation* block).
3. On Stori, in `now`, **riskiest first**:
   - **The minimal app shells** (an Xcode project and a Gradle project, per `conventions.md`) that
     draw a screen in the art direction on a phone.
   - **The stand-in session** on both platforms, honouring the contract: from a picker that
     returns a result up to a crude auto-play, enough to drive the whole meta loop.
   - **The meta loop end to end**: first launch, home, a session, its reward, progression, and
     a reason to come back, playable without the real gameplay.
   - **Telemetry to nann ingest** from the first build, with the events that show retention and
     the economy working (nann `docs/using-the-platform.md`).
   - **Release wiring**: fill `push_app(...)` and the `preflight` lanes in `fastlane/Fastfile`, apply
     the Gradle contract, create the store records by hand, and get one build to TestFlight and
     Play internal (nann `docs/releasing-to-the-stores.md` § Once per product).
   - What every store release needs (`conventions.md`, *Store release*), in `next`.
   - In `later`: **the port**, one item per gameplay feature, starting with the core on both
     platforms with the first golden vector replaying green.
4. Run `/speckit-tasks` on the first item.

## 6. Commit

One commit to `main`: `Graduate to meta: art direction, gameplay spec, meta game`, containing the
spec, the plan, the ADRs, the art direction and the constitution's north-stars. Report what was
harvested, the meta-game answers, the ADRs taken, and the first Stori item.

## Later: `meta → port`

The owner moves the stage to `port` once the meta loop plays end to end around the stand-in. The
gameplay from the spec then replaces the stand-in, feature by feature, on both platforms. The
meta game doesn't change shape for it; if the contract has to change, that is a new ADR.
