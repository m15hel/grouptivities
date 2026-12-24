# Squish Room: design note

Research on "A Dark Room" (GitHub: doublespeakgames/adarkroom, the repo name has "games"; the
`doublespeak/` path does not exist), then an original cozy adaptation. Nothing here copies the
original's code, strings or story. License of the original: MPL-2.0 (file-level copyleft); we copy
no files, so our code stays ours, but we should not paste its text or assets.

## Part 1: What the original does (own words)

**Core loop.** Gather a basic resource by pressing a button, spend it on something that either
makes more of it or reveals a new button, repeat. Each tier of the loop is a small, readable
decision, and each new tier is a surprise.

**Starts almost empty.** One line of text and one button. No stats, no menus, no tabs. Everything
else is hidden in the game state and only appears when a trigger flips it on.

**Reveal-over-time.** Interface elements are created lazily: a resource row appears the first time
you own any; a building button appears once you own some of its prerequisite; a whole second
screen (the world outside) is announced by the log and then appears in a tab bar. The player is
never shown what they cannot do yet, so every new element reads as "something happened".

**Resources and costs.** A single store holds counts per resource. Actions cost resources
(sometimes scaling with how many you already built, e.g. cost grows linearly per copy) and can have
a max count. A failed action prints a gentle log line and refunds the cooldown instead of
punishing.

**Cooldown bars.** Most gather buttons disable themselves and fill a progress bar over N seconds
(about 10s for the first fire button; other actions are longer). The bar is the pacing tool: it
makes the player wait, look around, and read the log. Pressing early is impossible, so no spam.

**Per-second income.** A single 1-second tick walks a table of income sources. Each source has a
delay (in ticks), a countdown, and a bundle of resource deltas (positive for workers, negative for
consumers or thieves). When the countdown hits zero the delta is applied and the countdown resets.
If a consumer's bundle would take a store below zero, that source skips its payout this round.
The UI shows "+x per y s" next to each resource, summed over sources.

**Unlock triggers.** Three kinds: (1) state thresholds (fire is at least a certain level, a
resource has crossed a number), (2) timers chained off a previous event (stranger arrives some
seconds after the fire is lit; she asks for wood some seconds after that), (3) player purchases.
Triggers are checked when state changes or on slow timers (30s), not every frame.

**Fire and warmth as a clock.** The fire has several levels and falls one level every 5 minutes
unless stoked; the room's temperature drifts toward the fire level every 30s. Story beats wait for
a certain warmth, which makes the fire a soft pacing clock and gives a quiet tension: ignore it
and things regress.

**Message log.** A column of short lines, newest on top, fading in over about half a second. Old
lines are deleted once they scroll out of view so the page stays light. Messages for a screen
you are not looking at are queued and printed when you return. Lines are lower-case fragments, each
ends with a period, mostly present tense. Anything noteworthy appears there first, before any UI.

**Saving.** The whole game state is one JSON object written to the browser's local storage
(autosave after meaningful events such as notifications and stage changes, with a brief "saved"
flash). On load it is parsed back and old versions are migrated. There is an export/import (base64
text) and a "restart" that clears storage. A thin wrapper around timers also scales time for
a fast "hyper" mode.

**Why it feels good.** (a) Radical minimalism with mystery: you do not know the genre or goal.
(b) Small steps, each rewarded within seconds. (c) The log is the narrator; text carries tension
that the graphics do not. (d) Constraints (cooldowns, fire decay) create rhythm: act, wait, read.
(e) Scarcity then abundance: a number that was precious becomes automatic, then a new scarce thing
appears. (f) Nothing is explained; discovery is the reward.

## Part 2: Our adaptation, "Squish Room"

Cozy tone: the room is dim and quiet, not scary. A fire makes it warm, and four Squish toy animals
(Glowy, Puppy, Seal, Otter) wander in one at a time and join. Everything is soft, a little silly,
and kind. No loss states: the fire can get low and slow things down, but nothing is ever taken
away. Target: about 20 minutes for a first session (the first four friends take about 5); the game is a break between calendar checks, so it
must also be fine to leave it and come back.

### Resources

| Id | Shown as | Starts | Appears when | Notes |
|---|---|---|---|---|
| `sticks` | sticks | 0 | at start (only after first gather) | basic gather resource, cap 100 |
| `warmth` | warmth | 0 | fire lit | 0-100 meter, not spent; decays 1 per 6s if fire is out of fuel; drives unlocks |
| `snacks` | snacks | 0 | Puppy joins | spent on friends' work and treats, cap 100 |
| `shinies` | shinies | 0 | Seal joins | used for decorating the room, cap 100 |
| `hugs` | hugs | 0 | Glowy joins | pure score and flavor, uncapped |
| `fire` | fire level | 0 | at start | 0 out, 1 embers, 2 small, 3 cozy, 4 roaring; drops 1 level per 90s unless fed |

State is one object: resources, `fire`, `friends` (joined ids with join time), `flags` (unlock ids
already fired), `income` table, `buttonCooldownEnds` (epoch ms), `lastSeen` (epoch ms), `log` (last 40
lines). Save to `localStorage` key `squishRoom.v1` on every unlock, every 10s, and on
`visibilitychange`. On load, apply offline catch-up: income for up to 5 minutes of time away,
never more, so returning is friendly but cannot be abused.

### Buttons

Cooldown means the button is disabled with a left-to-right fill bar. A "fail" (not enough of a cost)
prints a log line and does not start the cooldown.

| Button id | Label | Visible when | Cost | Cooldown | Effect |
|---|---|---|---|---|---|
| `gather` | look for sticks | always | none | 3s | +2 sticks (first press +3) |
| `light` | light the fire | sticks >= 5 seen once | 5 sticks | 5s | fire = 2, warmth starts rising 1 per 3s while fire >= 2 |
| `feed` | feed the fire | fire lit (replaces `light`) | 2 sticks | 4s | fire +1 (max 4), warmth +5 |
| `snack` | share a snack | Puppy joined | 3 snacks | 6s | warmth +8, hugs +1, friend that likes snacks gets a happy line |
| `sparkle` | polish a shiny | Seal joined | 2 shinies | 8s | hugs +3, brightens room line |
| `hug` | group hug | Glowy joined | 5 hugs | 15s | hugs +0 (spent), unlocks next story line, final-goal progress (+1 of 5) |

Hidden-until-useful rule: a button is created the first time its visibility condition is true and
then stays; resource rows work the same way.

### Per-second income (tick every 1000ms; delay counted in ticks)

| Source | Needs | Delay | Delta | Condition |
|---|---|---|---|---|
| Glowy glow | Glowy joined | 5s | +1 hugs | fire >= 2 |
| Puppy fetch | Puppy joined | 4s | +1 sticks | fire >= 1 |
| Puppy sniff | Puppy joined | 12s | +1 snacks | fire >= 2 |
| Seal clap | Seal joined | 10s | +1 shinies, +1 hugs | fire >= 2 |
| Otter float | Otter joined | 6s | +2 sticks | always |
| Otter trade | Otter joined | 15s | +2 snacks, -1 shinies | only if shinies >= 1 (else skip, no harm) |
| Fire fade | none | 90s | fire -1 | fire >= 1, Otter cuts it to 150s |

The sticks rate once everyone is in: Puppy 0.25/s + Otter 0.33/s = about 0.6/s, plus about 0.7/s from
tapping `gather` (2 per 3s), so tapping still matters, but idling is okay. Show each rate as a
small "+n per s" in the resource row.

### Unlocks

| # | Trigger | Delay after trigger | What appears | Log line |
|---|---|---|---|---|
| 0 | game start | 0 | `gather` button, one dim line | "it is dim and quiet. something small is cold." |
| 1 | `fire >= 2` for the first time | 8s | **Glowy** joins; `hugs` row, Glowy income | "a tiny glowing blob rolls out of the shadows and sits by the flames." |
| 2 | Glowy joined and warmth >= 25 | 10s | **Puppy** joins; `snacks` row, `snack` button | "a puppy with one floppy ear trots in, tail going tap tap tap." |
| 3 | Puppy joined and `sticks` earned total >= 60 | 12s | **Seal** joins; `shinies` row, `sparkle` button | "a seal slides across the floor on its belly, very proud of itself." |
| 4 | Seal joined and `hugs` >= 15 and warmth >= 50 | 15s | **Otter** joins; trading income | "an otter floats in holding hands with nobody, then holds yours." |
| End (original design, now chapters 5 and 6 come first; see Part 3) | `hug` pressed 5 times with all four friends | 0 | room "is full of light" screen, session summary (time, hugs), button "keep playing" | "everyone is warm. the room feels bigger now." |

Timers are stored as an absolute "fires at" time so they survive reloads. Each unlock also prints
a second line 3s later for flavor (e.g. a friend's first action) so the log breathes.

### What each animal does

- **Glowy** (blob that glows): makes hugs, and when the fire is out Glowy glows faintly so the room
  never goes fully dark (log line, no number change). Likes: group hugs.
- **Puppy** (fetcher): brings sticks and sniffs out snacks. Gets very excited on `snack` (extra log line).
- **Seal** (clapper): makes shinies and hugs from applause; polishing shinies makes it bounce.
- **Otter** (trader/floater): slow-floating wood gatherer, converts shinies into snacks, and slows the
  fire's decay, so the player can relax.

### Log

- Max 40 lines kept; show 8 at a time, newest on top, each fading in over 400ms.
- Tone: present tense, lowercase fragments, one sentence, short (under 70 characters), warm and a
  little funny. Never fear, hunger or loss. Examples of the voice (author new ones, do not reuse
  anything from the source game): "the sticks are a bit damp, but they will do." / "glowy
  hums. you feel hum-shaped." / "puppy brings back a stick that is clearly not a stick."
- Fails are gentle: "not enough sticks yet. the room waits." (no red, no shake).
- Idle flavor: every 40-60s of no clicks, one random line from a small pool of 8 per friend.
- Return after being away: one summary line, e.g. "you were gone a while. the friends kept busy."

### First-session script (check pacing)

| Minute | Expected |
|---|---|
| 0:00 | tap `gather` three times; sticks 7 |
| 0:25 | `light` appears at 5 sticks, light the fire |
| 0:35 | Glowy arrives; hugs start |
| 1:30-2:30 | feed fire, warmth 25; Puppy arrives; sticks start trickling in |
| 3:00-5:00 | stick total 60; Seal arrives |
| 6:00-8:00 | hugs 15 and warmth 50; Otter arrives |
| 8:00-10:00 | five group hugs; ending screen |

### For the engine author

- One module with a pure `tick(state, now)` function (testable without the DOM), a thin view that
  renders state, and a save/load pair. Unit tests: income math, offline catch-up cap, each unlock
  trigger, cooldown refund on failed buy, save/load round trip.
- Use timestamps, not counters, for cooldowns and timers, so background tabs behave.
- Keep art simple: emoji or small SVG per friend; no sound in v1.
- Respect `prefers-reduced-motion` (no fade, no bar animation, only state change).
- Keep the game entirely client-side: no calendar data and no network calls.

## Part 3: Chapters 5 and 6 (the longer game)

The ending now waits for a cabin and a lantern night, which stretches a first session from about 10
minutes to about 20. All numbers live in `darkRules.ts`. A new resource, `planks` (cap 100), appears
with the cabin.

### Chapter 5, the cabin

Trigger: all four friends have joined and the fire is at least level 2. Six seconds later the flag
`buildingOpen` is set, the "building opens" line is printed, and the `saw` and `build` buttons and the
`planks` row appear.

| Button | Cost | Cooldown | Effect |
|---|---|---|---|
| `saw` | 4 sticks | 45s | +2 planks |
| `build` | by step, below | 40s | `built` +1; its own line for each piece (replaces the usual line) |

| Build step | Sticks | Planks | Shinies |
|---|---|---|---|
| 1 | 15 | 2 | 0 |
| 2 | 20 | 4 | 1 |
| 3 | 25 | 6 | 0 |
| 4 | 35 | 10 | 1 |
| 5 | 45 | 14 | 2 |

The build button disappears once `built` is 5. A failed press logs a gentle line and starts no cooldown.

| New income | Needs | Delay | Delta | Condition |
|---|---|---|---|---|
| Seal shore | Seal joined | 12s | +1 shinies | fire >= 1 |
| Otter planks | Otter joined and `buildingOpen` | 40s | +1 planks | always |

### Chapter 6, lantern night

Trigger: `built` is 5. Six seconds later the flag `lanternsOpen` is set, its line is printed and the
`lantern` button appears.

| Button | Cost | Cooldown | Effect |
|---|---|---|---|
| `lantern` | 5 sticks + 2 planks | 45s | `lanterns` +1; its own line for each lantern. Disappears at 5 |

### The ending

All four must be true: every friend has joined, 5 group hugs, `built` is 5, `lanterns` is 5. When the
last one becomes true the ending is written once. Group hugs still count before the rest is done.

### Pacing

Cooldowns for saw, build and lantern are long on purpose: planks are the slow resource, and the wait
is the point (read the log, tend the fire). The pacing test in `darkEngine.test.ts` runs a bot that
presses everything it can afford every third second; it finishes in about 17 minutes, and a person
who reads the log takes longer, so about 20. The test fails if the bot finishes outside 14 to 30 minutes.

### First-session script (with chapters 5 and 6)

| Minute | Expected |
|---|---|
| 0:00 to 0:35 | gather sticks, light the fire, Glowy arrives |
| 0:35 to 2:30 | feed the fire; Puppy, then Seal arrive |
| 2:30 to 4:00 | Otter arrives; the cabin opens about 6 seconds later; start sawing |
| 4:00 to 12:00 | saw and build five pieces (each piece needs more planks than the last) |
| 12:00 to 13:00 | the cabin is finished; lantern night opens |
| 13:00 to 18:00 | hang five lanterns, keep sawing for planks, do five group hugs |
| about 18:00 to 20:00 | all four conditions are true; ending screen |

Saves from before the cabin (no `built`, `lanterns` or `planks`) still load, with all three at 0.
