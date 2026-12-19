<div align="center">

<img src="build/icon.png" width="120" alt="">

# Piano MIDI

**Learn piano offline with MIDI, your computer keyboard or the on-screen keys.**

16 units from finding Middle C to reading both clefs, designed around a 25-key
controller so it never asks for a note you do not have.

</div>

---

## What it does

- **Finds your keyboard by itself.** Auto-detects MIDI on startup and while
  running, so plugging a keyboard in mid-session just works. Manual device
  picker if you want it, and it skips software buses and controller "editor"
  ports, which carry no notes.
- **Three sampled instruments.** Play a five-layer grand or either electric
  piano. Adjust tone, room, note length and volume. [Listen to all three](docs/audit/instruments.mp3).
- **Key release.** Ring out is the default. Lifting a key lets the recorded
  note finish up to the sample length. For a quicker fade, choose Natural
  or Short in Free play or Settings.
  [Compare the three settings](docs/audit/key-release.mp3).
- **Guided practice.** All 37 concept lessons include a playable example.
  Listen first, try the marked keys, then replay a difficult bar slowly after
  a graded performance. Concept practice is optional.
- **Restart a challenge.** Use Start over to try the current passage from
  the beginning or restart a drill at question one. Stop returns to setup.
  Neither action scores an unfinished attempt.
- **Reading and rhythm.** Begin with hand and finger patterns. Progress to
  both clefs, rhythm drills, chord changes, scales and two-hand arrangements.
  Each passed round is saved. Timed scale feedback identifies the least even step.
- **Free play.** Play Q, E and T together for C major. The keyboard follows
  the lesson range, so Q moves down an octave in the F major unit.

## Screens

![The course and practice summary](docs/audit/after-1-course.png)

![A two-hand scale with finger numbers](docs/audit/after-7-scale.png)

![Practising a difficult bar](docs/audit/after-10-review.png)

See the [UX and engineering audit](docs/audit/README.md) for comparisons, checks and limitations.

## Install

For this local version, use the app in Downloads or build from this checkout.
Previously published versions are available from
[Releases](https://github.com/madiers/piano-midi/releases).

- **macOS** — open the `.dmg` and drag the app to Applications. The build is
  not code-signed or notarized, so macOS will refuse the first launch with
  *"Apple could not verify [it] is free of malware"*. That is Gatekeeper
  reacting to the missing signature, not a damaged download.

  On **macOS 15 Sequoia and later** (including 26), open it once via:

  **System Settings → Privacy & Security**, scroll to Security, and click
  **Open Anyway** next to the Piano MIDI message, then confirm.

  Right-click → Open no longer works: Apple removed that bypass in macOS 15.
  If you would rather do it from a terminal:

  ```bash
  xattr -dr com.apple.quarantine "/Applications/Piano MIDI.app"
  ```

  Either way you only do this once. It goes away entirely once the app is
  signed — see [SIGNING.md](SIGNING.md) for how, and what it costs.
- **Windows** — run the installer. It is a normal multi-page wizard and lets
  you choose the install location. SmartScreen may warn that the publisher is
  unknown; choose **More info → Run anyway**.
- **Linux** — `.AppImage` (make it executable and run it) or `.deb`.

## Build from source

```bash
# From this checkout
npm ci
npm run assets     # downloads the piano samples (~60 MB), needed once
npm run dev
```

Then:

```bash
npm test            # unit tests
npm run typecheck   # main, preload and renderer
npm run build:mac   # or build:win / build:linux
```

`npm run assets` is a separate step rather than a `postinstall` hook, because
silently downloading several megabytes during `npm install` is unfriendly —
especially in CI. The app still runs without it, falling back to a synthesised
tone.

## How it is put together

```
src/
  main/         Electron main — windows, IPC, asset protocol, updates, storage
  preload/      The single typed bridge exposed to the renderer
  shared/       Types and the IPC contract used by both sides
  renderer/src/
    midi/       Web MIDI input, device selection, hot-plug
    audio/      AudioContext, sampled piano, synth fallback, metronome
    music/      Pitch spelling, intervals, scales, chords  (no dependencies)
    lessons/    Grading, note matching, phrase generation, the curriculum
    components/ Keyboard, staff, falling notes, panels
    views/      Home, lesson, free play, settings
```

A few decisions worth knowing about, because they are not obvious from the code:

**Raw Web MIDI, not the `webmidi` package.** The popular wrapper pulls in
`jzz` → `jazz-midi`, which ships 16 prebuilt `.node` binaries. That would mean
native modules in the bundle, rebuild steps, and third-party binaries to sign
for notarization. The built-in API costs about 200 lines and no dependencies.

**`midiSysex` must be granted even though we never use SysEx.** Electron routes
the whole Web MIDI permission through `midiSysex`, so a handler that allows
only `midi` fails the request outright — and the app then looks like it simply
cannot see your keyboard. We still request access with `sysex: false`, so no
SysEx data is ever delivered.

**VexFlow 4, not 5.** v4 embeds its music glyphs as SVG outline paths. v5 loads
them through the `FontFace` API with a CDN default, which in a packaged offline
app under a strict CSP means blank staves.

**Sample loading.** The grand loads a middle layer across its range and
all five layers near middle C. Other strikes load on demand in a 16-entry
cache. Long tails fade at the selected note length. Settings shows the active
instrument’s decoded sample count and estimated buffer size.

**The music is never transposed to fit the keyboard.** Units declare an octave
anchor and the app asks you to shift the keyboard instead. Silently moving the
music would break the link between a written note and the key under your
finger, which is the whole skill being taught.

## Designed around 25 keys

Two octaves is a real constraint, and it changes the curriculum in ways that
are easy to get wrong:

- The textbook C-position G7 is played B–F–G, needing B2. On a keyboard
  anchored at C3 that key does not exist, and no octave shift helps while the
  right hand is also in position. The course uses a voicing without the fifth.
- Right-hand G position runs G4–D5, which is off the top. **F major is taught
  before G major**, reversing the usual order, purely because F fits.
- The exercises work without a pedal. Articulation examples demonstrate
  connected and detached notes. Grading checks attacks and pitch.

A test expands every exercise in the curriculum — generator pools across
several seeds, all chord roots × qualities × inversions, scale runs, ear
training ranges — and fails if any note falls outside its lesson's range. It
caught two chord drills whose inversions climbed off the keyboard.

## Grading

Timing windows are a fraction of the beat, clamped to absolute bounds, rather
than the fixed windows rhythm games use:

| | ±window at 90 BPM | at 120 BPM |
|---|---|---|
| Perfect | 35 ms | 35 ms |
| Good | 73 ms | 70 ms |
| OK (also the accept window) | 133 ms | 120 ms |

Novice tap standard deviation is roughly 4–5% of the beat — about 30 ms at
90 BPM — so a game-style ±16 ms "perfect" would be earned by chance and teach
nothing. At the other end, two onsets are heard as separate at around 40 ms, so
±35 ms genuinely means "that sounded together".

Score is `0.65 × pitch + 0.35 × timing − extras penalty`, extras capped at
0.15. Stars at 0.60 / 0.80 / 0.93, with three stars also requiring full tempo.
The lesson shows its score and tempo requirements. Wait mode counts wrong
pitches but ignores timing. It cannot pass a timed lesson.

Beginner and strict profiles scale every window by 1.5× and 0.7×. The beginner
profile also widens the *early* side, because novices systematically anticipate
the beat.

## Updates

The app checks GitHub Releases on startup and can update itself on Windows and
Linux. On macOS it cannot: Squirrel.Mac validates the code signature of the
replacement app, and these builds are unsigned. There, the app tells you a new
version exists and links to the download instead of failing silently.

Making this go away is purely a credentials job — no code changes. Add the
signing secrets to the repo and the release workflow signs, notarizes and
enables macOS auto-update on its own. macOS needs an Apple Developer account
($99/year); Windows can be free via SignPath Foundation for open-source
projects. Step-by-step in **[SIGNING.md](SIGNING.md)**.

## Credits

Piano samples are **Salamander Grand Piano V3** by Alexander Holm, licensed
[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), obtained via the
MIT-licensed [`@audio-samples`](https://github.com/darosh/samples-piano-mp3)
packages by Jan Forst. No changes were made to the recordings beyond selecting
a subset of velocity layers.

[FreePats FM Piano 1](https://github.com/freepats/fm-piano1) and
[FM Piano 2](https://github.com/freepats/fm-piano2) by Roberto are CC0.
See [sample credits](resources/audio/ATTRIBUTION.txt).

The segmented control, slider, switch and progress ring are adapted from
[Feed Supplies](https://github.com/madiers/feed-supplies) under the
[free components licence](resources/FEED-LICENSE.md).

The curriculum's *order* of concepts follows the modern landmark/eclectic
consensus shared by the well-known method books — which is factual and not
copyrightable. All lesson text, exercises and generated pieces here are
original.

## Licence

MIT — see [LICENSE](LICENSE).
