# Piano MIDI · Product and engineering review

Compared the original desktop app at `ea797a4` with the local `codex/studio` build on Apple silicon. The original captures are preserved for comparison. All new app screens use a monochrome palette. This was a hands-on review and automated test pass, without an external user study.

## 1. Starting and resuming practice

**Finding · High.** A new learner had to interpret a long list of units and device status before reaching a playable exercise. Concept lessons could count as finished on entry.

**Change.** The home screen opens the current unit, shows the next action and separates longer-term practice statistics. The first lesson accepts a mouse click, Q on the computer keyboard or MIDI. Continue records a concept as complete. Calibration can be deferred. Existing progress stays unlocked.

| Original | Revised |
| --- | --- |
| ![Original course](before-1-course.png) | ![Current lesson and units](after-1-course.png) |

## 2. Playing and hearing an instrument

**Finding · High.** The bundled grand had limited dynamics. The original Free Play workflow depended on hardware and gave few ways to shape the sound.

**Change.** Choose a five-layer Salamander grand, three-layer FM electric or bright electric piano. The engine handles sustain, repeated notes, a 48-voice limit, tone, stereo room reflections and peak control. Computer keys and pointer input share the lesson grading path. A silence control and release on focus loss help recover from stuck notes.

| Original | Revised |
| --- | --- |
| ![Original free play](before-2-play.png) | ![Playing C major](after-2-chord.png) |

[Listen to the three instruments](instruments.mp3) in order, five seconds each. The same passage was rendered through the app’s Web Audio engine. [Recording credits](../../resources/audio/ATTRIBUTION.txt) cover the piano sources. [Small-window view](after-5-small.png).

**Key release follow-up.** A 450 ms exponential fade made a key release sound nearly immediate. Natural now uses a gentler fade. Short gives a detached attack, while Ring out, the default, leaves the recorded decay intact up to the sample length. The selection persists across Free play and Settings. Lesson demonstrations retain short damping to keep articulation clear.

[Compare Short, Natural and Ring out](key-release.mp3) on the grand. The same C4 is held for 160 ms each time, with room effects disabled. Offline renders confirmed audible decay after release for all three instruments and silence after stopping playback.

## 3. Controls and visual feedback

**Finding · Medium.** Dense control groups and feedback based on color made it hard to pick out what was selected or which note needed work.

**Change.** Grouped device, sound and practice controls. Adapted the segmented control, slider, switch and progress ring from [Feed Supplies](https://github.com/madiers/feed-supplies/tree/6739e1063f6383ec478d76a0076ef4583f0cbfbc) under its [free component license](../../resources/FEED-LICENSE.md). Active notes have position markers, outcomes use symbols and missed pitches get a written correction.

| Original | Revised |
| --- | --- |
| ![Original settings](before-3-settings.png) | ![Sound controls](after-3-settings.png) |

[Practice settings](after-3-practice.png) · [Wrong-note coaching](after-9-hint.png)

## 4. Learning a musical idea

**Finding · High.** Reading a paragraph gave little indication whether the learner could play the idea. Practice and graded tempo requirements were unclear.

**Change.** All 37 concepts have a short example, playback, highlighted targets, a step counter and the option to restart. These examples check pitches, with rhythm and articulation demonstrated by ear. Phrase exercises show their passing goal. Assessments omit the audio preview and key targets. The final memory test also hides the written scale.

![Guided first lesson](after-4-lesson.png)

[Completed pattern](after-4-complete.png) · [Minimum window size](after-4-small.png)

## 5. Reading and grading both hands

**Finding · High.** A bass-only drill could show no notes. A two-hand scale could grade a single hand. Alternating passages could overlap. A randomly generated chord passage could disagree with its written progression.

**Change.** The notation aligns both staves by beat and draws rests. Pre-staff finger numbers follow the full five-finger position, even when a note is absent. Longer performances show the current four bars. Paired onsets accept either hand first in Wait mode, and incomplete chords keep their remaining targets. The first duet, compact C and F chord changes, cadence, block chords and broken accompaniment use written patterns.

| Early hand changes | Melody over broken chords |
| --- | --- |
| ![Alternating hands](after-14-active.png) | ![Two-hand accompaniment](after-11-melody.png) |

[Bass drill](after-6-bass.png) · [Scale fingering](after-7-scale.png) · [First duet](after-12-duet.png)

## 6. Knowing what to practise next

**Finding · High.** The original round count could be ignored. Wait mode could report full pitch accuracy after repeated wrong attempts. Scale evenness was described without identifying the uneven step.

**Change.** Passed rounds persist. [Issue #1](https://github.com/madiers/piano-midi/issues/1) prompted Stop and Start over controls for unfinished drills and performances. Wrong guesses affect Wait accuracy, and timed scale feedback compares successive attacks within each hand. After a miss or loose timing, the learner can replay the most difficult bar slowly and rebuild it one step at a time. The review uses the attempted score and leaves grading unchanged. A fresh sight-reading attempt still generates a new phrase.

![A short review of the missed bar](after-10-review.png)

## 7. Performance, reliability and verification

- The initial Vite renderer entry fell from approximately 2,198 kB to 478 kB. This is a build-size comparison. The roughly 991 kB VexFlow chunk loads on demand and still triggers a size warning.
- The 198 recordings occupy about 60 MB on disk. The default grand loaded 66 recordings at startup, about 142 MB of decoded audio in the test session. It keeps the middle layer and central dynamics ready and caches up to 16 additional strikes. Longer note lengths increase memory use.
- Sandboxed the preload bridge, restricted navigation, and improved progress saving, failed-write feedback, metronome cleanup and device switching.
- Ran the production build, both TypeScript checks, 131 automated tests and Electron interaction checks using isolated practice data. Exercised instrument switching, Q–E–T input, pointer release, wrong-note recovery, bass reading, two-hand playing, preview cancellation and targeted review. Checked lesson shortcut visibility at 1280×860 and 960×640.
- Packaged and launched the arm64 macOS app locally, verified its ad hoc signature and counted 198 sample files. No physical MIDI controller, hardware latency calibration, Windows build or Linux build was tested.
- `npm audit --omit=dev` reported zero findings. The full audit still listed ten moderate entries in the packaging dependency tree stemming from [glob](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g). The suggested forced fix downgrades electron-builder. Keep this open for a compatible packaging update.
