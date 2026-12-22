<!-- Generated from tracking/bugs.json by `python -m tools.tracking render`. Do not edit by hand: edit the JSON and render again. -->

# Bugs: viewer

The score, fretboard, 3D highway and playback. Index: [BUG_LOG.md](../BUG_LOG.md).

## BUG-0009

**Note viewer string colours wrong and reversed**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | pending (not recorded) |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 1426aa6eb035a760161b01fd4f3649cf61304ee9 |
| Severity | Low |
| Priority | P4 |
| Status | Fixed |

The tab viewer's per-string colours did not match Rocksmith's highway mapping, and the order was then reversed.

**Steps to reproduce:** _pending_

**Expected:** Rocksmith's string colours

**Observed:** Strings drawn in the wrong colours

**Root cause:** STRING_COLORS mapping and order wrong.

**Fixes:** [FIX-0009](../FIX_LOG.md#fix-0009) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-06-13 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Cosmetic.

**Evidence:**

- commit 79e4c614da Fix string color mapping and surface all GP technique types
- commit d77e030047 Fix reversed string color order in note viewer
- found_in_version: fix 79e4c614da (2026-06-13) precedes the first public version (cb00653 'First public release is 0.10.0 beta 1', 2026-10-14); found_in_build is the fix's parent 1426aa6eb0, where the code the fix changes is present

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-06-13 — Fixed: commit 79e4c614da, d77e030047

## BUG-0014

**Note tick desynced after seeking backward**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | pending (not recorded) |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 68fea2932de0db7817ad8b52fc7771a07e0ba77c |
| Severity | Low |
| Priority | P4 |
| Status | Fixed |

After seeking backward in the tab viewer, the per-note tick no longer fired in step with the notes.

**Steps to reproduce:** _pending_

**Expected:** Ticks follow the playhead

**Observed:** Ticks out of step after a backward seek

**Root cause:** _pending_

**Fixes:** [FIX-0014](../FIX_LOG.md#fix-0014) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-06-14 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Audible aid only.

**Evidence:**

- commit c60afad337 UI: add note-volume control, fix tick desync after seeking backward
- found_in_version: fix c60afad337 (2026-06-14) precedes the first public version (cb00653 'First public release is 0.10.0 beta 1', 2026-10-14); found_in_build is the fix's parent 68fea2932d, where the code the fix changes is present

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-06-14 — Fixed: commit c60afad337

## BUG-0022

**Tab viewer playback drifted mid-song (aligned at start, off after seeking)**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | the maintainer |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 20c9bfbf4903a2d58e58fadaa676fab52b3acac1 |
| Severity | High |
| Priority | P2 |
| Status | Closed |

The viewer played through an HTML <audio> element, whose seek estimates a byte offset; for VBR/seek-table-less sources it drifted further into the song, so a chart aligned from the start looked off after a seek into the middle.

**Steps to reproduce:** 

1. Seek into the middle of the song in the tab viewer
2. Play

**Expected:** Audio plays exactly at the seek position.

**Observed:** Audio played from a different position than reported.

**Root cause:** <audio> currentTime/seek imprecision on VBR sources.

**Fixes:** [FIX-0022](../FIX_LOG.md#fix-0022) (0.10.0-beta.1)

**Verified:** Playback goes through the Web Audio buffer source with sample-exact seeks, not the <audio> element (by the developer (Playwright))

**Resolved:** 2026-06-17 · **Closed:** 2026-10-20

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Sync checking mid-song was unreliable.

**Evidence:**

- CLAUDE.md § Note editor (Playback in the tab viewer goes through the Web Audio API)
- CLAUDE.md: 'the "aligned from the start, off in the middle" symptom'
- commit dd4177d36f Fix mid-song sync drift: play via Web Audio, not the <audio> element
- found_in_version: the fix commit is an ancestor of cb00653 (the first public release, 0.10.0 beta 1, 2026-10-14), so the faulty code only existed in development builds before 0.10.0-beta.1
- found_in_build: 20c9bfbf49 is the parent of the first fix commit dd4177d36f and still carries the code the fix changes
- Playwright 2026-10-20: source AudioBufferSourceNode; seek 8.123 -> audioTime 8.123

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-06-17 — Fixed: commit dd4177d36f
- 2026-10-20 — Verified: regression check re-run (pytest/Playwright)
- 2026-10-20 — Closed: released in 0.10.0-beta.1

## BUG-0023

**Recording playback stopped and waveform flickered while a job was open**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | the maintainer |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 5dca471597fee02af9bcbf641cb40127d5017520 |
| Severity | Medium |
| Priority | P3 |
| Status | Fixed |

The status poll used setInterval on the async selectJob; on a completed job it re-ran loadArrangements (decode + reset audio src), overlapping invocations reset playback every tick and nulled the waveform.

**Steps to reproduce:** _pending_

**Expected:** Steady playback

**Observed:** Playback stops; waveform flickers

**Root cause:** Overlapping setInterval polls re-loading arrangements.

**Fixes:** [FIX-0023](../FIX_LOG.md#fix-0023) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-06-17 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Sync viewer unusable during polling.

**Evidence:**

- commit 5f44825531 Fix GP audio playback stopping + waveform flicker on the sync viewer
- found_in_version: fix 5f44825531 (2026-06-17) precedes the first public version (cb00653 'First public release is 0.10.0 beta 1', 2026-10-14); found_in_build is the fix's parent 5dca471597, where the code the fix changes is present

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-06-17 — Fixed: commit 5f44825531

## BUG-0035

**Intro silence (lead_in_s) invisible in the viewer**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | the maintainer |
| Found in | before 0.10.0-beta.1 |
| Build / commit | da5084a3c99241e9c53806401acdf8476d447026 |
| Severity | Low |
| Priority | P4 |
| Status | Fixed |

lead_in only padded the bundle audio; the viewer played the original recording, so the silence was invisible ('nada avançou').

**Steps to reproduce:** _pending_

**Expected:** Silence shown at the start

**Observed:** Nothing moved

**Root cause:** Viewer's decoded buffer not padded.

**Fixes:** [FIX-0035](../FIX_LOG.md#fix-0035) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-06-30 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Feature looked broken.

**Evidence:**

- user quote: 'nada avançou'
- commit 19f40bfea9 Show intro silence (lead_in_s) in the tab viewer
- found_in_version: fix 19f40bfea9 (2026-06-30) precedes the first public version (cb00653 'First public release is 0.10.0 beta 1', 2026-10-14); found_in_build is the fix's parent da5084a3c9, where the code the fix changes is present

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-06-30 — Fixed: commit 19f40bfea9

## BUG-0037

**Staff string labels always read E A D G B e, whatever the tuning**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | pending (not recorded) |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 9c10711313abea76a9533b9839210b62efb3aa2c |
| Severity | Low |
| Priority | P4 |
| Status | Fixed |

The staff hard-coded standard-tuning names, so a Drop C# chart was labelled E A D G B e.

**Steps to reproduce:** 

1. Open a chart in a non-standard tuning

**Expected:** Labels show the real tuning (C# G# C# F# A# D#).

**Observed:** Standard names.

**Root cause:** Labels were a fixed array.

**Fixes:** [FIX-0037](../FIX_LOG.md#fix-0037) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-07-02 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Cosmetic.

**Evidence:**

- CLAUDE.md § Sync by bar number (String labels show the real tuning)
- commit 53038eb47b Tab viewer: label strings with the real tuning, not fixed E A D G B e
- found_in_version: the fix commit is an ancestor of cb00653 (the first public release, 0.10.0 beta 1, 2026-10-14), so the faulty code only existed in development builds before 0.10.0-beta.1
- found_in_build: 9c10711313 is the parent of the first fix commit 53038eb47b and still carries the code the fix changes

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-07-02 — Fixed: commit 53038eb47b

## BUG-0045

**Chord names collided with low-string notes on the score**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | pending (not recorded) |
| Found in | before 0.10.0-beta.1 |
| Build / commit | f94913af194c4d8dd84f7f3a96e35ce3fa4e07b5 |
| Severity | Low |
| Priority | P4 |
| Status | Fixed |

A chord on the lowest string had its name stuck to the notes: only 35 px separated string 0 from the SVG bottom.

**Steps to reproduce:** _pending_

**Expected:** Name in a clear band

**Observed:** Name overlapping notes

**Root cause:** Bottom band too small.

**Fixes:** [FIX-0045](../FIX_LOG.md#fix-0045) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-07-03 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Cosmetic.

**Evidence:**

- commit 49465d60d0 Alargar a banda de acordes para não colidir com cordas graves
- found_in_version: fix 49465d60d0 (2026-07-03) precedes the first public version (cb00653 'First public release is 0.10.0 beta 1', 2026-10-14); found_in_build is the fix's parent f94913af19, where the code the fix changes is present

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-07-03 — Fixed: commit 49465d60d0

## BUG-0050

**Note tick ignored the arrangement's tuning (wrong pitch in drop/open tunings)**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | pending (not recorded) |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 6f4814fbb6d8e49f4780ae828cebeee87157bf86 |
| Severity | Low |
| Priority | P4 |
| Status | Fixed |

The per-note tick computed MIDI from standard tuning, ignoring tuning offsets, so it sounded the wrong pitch on drop/open charts.

**Steps to reproduce:** _pending_

**Expected:** Real pitch

**Observed:** Wrong pitch

**Root cause:** tuning_offsets not applied.

**Fixes:** [FIX-0050](../FIX_LOG.md#fix-0050) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-07-04 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Audible aid only.

**Evidence:**

- commit 7b47c7e714 Sliders de volume mais largos, tique até 200% e a espelhar o pitch da nota
- found_in_version: fix 7b47c7e714 (2026-07-04) precedes the first public version (cb00653 'First public release is 0.10.0 beta 1', 2026-10-14); found_in_build is the fix's parent 6f4814fbb6, where the code the fix changes is present

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-07-04 — Fixed: commit 7b47c7e714

## BUG-0054

**Removed tone markers stayed on the score until another redraw**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | the maintainer |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 5e023f398d957e1f788ed2a5cc13ee5e4256b510 |
| Severity | Low |
| Priority | P4 |
| Status | Fixed |

Handlers changing tone assignment never redrew the score, so removed tone markers stayed visible.

**Steps to reproduce:** _pending_

**Expected:** Markers update at once

**Observed:** Stale markers

**Root cause:** Missing showArr call.

**Fixes:** [FIX-0054](../FIX_LOG.md#fix-0054) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-07-06 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Cosmetic.

**Evidence:**

- commit c27a849681 Fix: removing tones from the score now redraws the markers immediately
- found_in_version: fix c27a849681 (2026-07-06) precedes the first public version (cb00653 'First public release is 0.10.0 beta 1', 2026-10-14); found_in_build is the fix's parent 5e023f398d, where the code the fix changes is present

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-07-06 — Fixed: commit c27a849681

## BUG-0092

**Nonsense '? (0n/0c)' tab for the vocals XML**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | pending (not recorded) |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 69c0abb0fbc96d8394dd0037ab56c61958bc0402 |
| Severity | Low |
| Priority | P4 |
| Status | Fixed |

get_arrangements globbed arrangement_*.xml, including arrangement_vocals.xml.

**Steps to reproduce:** _pending_

**Expected:** Only instrument tabs

**Observed:** '?' tab with 0 notes

**Root cause:** Glob matched vocals.

**Fixes:** [FIX-0092](../FIX_LOG.md#fix-0092) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-07-09 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Cosmetic.

**Evidence:**

- commit 6cfbb291c4 Hide the vocals XML from the arrangement tabs (the '? (0n/0c)' tab)
- found_in_version: fix 6cfbb291c4 (2026-07-09) precedes the first public version (cb00653 'First public release is 0.10.0 beta 1', 2026-10-14); found_in_build is the fix's parent 69c0abb0fb, where the code the fix changes is present

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-07-09 — Fixed: commit 6cfbb291c4

## BUG-0105

**Zooming lost the place in the song**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | pending (not recorded) |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 8f9e18d0ff4f0154ca6adb10a337a3e01c0b061f |
| Severity | Low |
| Priority | P3 |
| Status | Fixed |

setZoom rescaled px-per-second and redrew without touching #tabwrap's scrollLeft, so the view jumped away from the passage being zoomed.

**Steps to reproduce:** 

1. Scroll to a passage mid-song
2. Zoom in or out

**Expected:** The same passage stays in view.

**Observed:** The view jumped to another time.

**Root cause:** scrollLeft kept its pixel value while the scale changed.

**Fixes:** [FIX-0105](../FIX_LOG.md#fix-0105) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-07-11 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Navigation annoyance.

**Evidence:**

- CLAUDE.md § Sync by bar number (Zoom keeps its place)
- commit 1e02138b80 Tab viewer: per-track note start + more precise note adjustment
- found_in_version: the fix commit is an ancestor of cb00653 (the first public release, 0.10.0 beta 1, 2026-10-14), so the faulty code only existed in development builds before 0.10.0-beta.1
- found_in_build: 8f9e18d0ff is the parent of the first fix commit 1e02138b80 and still carries the code the fix changes

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-07-11 — Fixed: commit 1e02138b80

## BUG-0106

**Shift+click/drag on the score selected label text like page text**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | pending (not recorded) |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 8f9e18d0ff4f0154ca6adb10a337a3e01c0b061f |
| Severity | Low |
| Priority | P4 |
| Status | Fixed |

Shift+click or a click-drag over the SVG's <text> labels (technique letters, tuning names, bar numbers) highlighted them as page text instead of only driving note selection/drag.

**Steps to reproduce:** 

1. Shift+click or drag over labels on the score

**Expected:** Only note selection happens.

**Observed:** Native text selection highlighted the labels.

**Root cause:** No user-select:none or preventDefault on the score SVG.

**Fixes:** [FIX-0106](../FIX_LOG.md#fix-0106) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-07-11 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Cosmetic interference with selection.

**Evidence:**

- CLAUDE.md § Sync by bar number (No native text selection during score interaction)
- commit 1e02138b80 Tab viewer: per-track note start + more precise note adjustment
- found_in_version: the fix commit is an ancestor of cb00653 (the first public release, 0.10.0 beta 1, 2026-10-14), so the faulty code only existed in development builds before 0.10.0-beta.1
- found_in_build: 8f9e18d0ff is the parent of the first fix commit 1e02138b80 and still carries the code the fix changes

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-07-11 — Fixed: commit 1e02138b80

## BUG-0108

**A track resting through the outro was drawn shorter than the song**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | the maintainer |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 924199fbe6474448ca61b4fbf7db22f227817d74 |
| Severity | Low |
| Priority | P3 |
| Status | Closed |

showArr sized the chart to the last note only, so a track that rests through the outro (Lead stopping at bar 120 of 146) had its trailing bars and waveform tail clipped.

**Steps to reproduce:** 

1. Open a chart whose track stops before the song ends

**Expected:** All bars and the waveform to the end are shown.

**Observed:** The track appeared to end around bar 122.

**Root cause:** dur = max(note.time) instead of the song length.

**Fixes:** [FIX-0108](../FIX_LOG.md#fix-0108) (0.10.0-beta.1)

**Verified:** commit 11be186: 'Verified headless: with notes ending at ~138s and bars to ~181s, the bar-146 line now falls inside the SVG width' (by the developer (manual check))

**Resolved:** 2026-07-11 · **Closed:** 2026-10-14

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Display only.

**Evidence:**

- CLAUDE.md § Note editor (The chart is sized to the whole song, not the last note)
- user quote (undated): 'o lead só aparece até ao compasso 122'
- commit 11be186b7a Tab viewer: size the chart to the whole song, not just the last note
- found_in_version: the fix commit is an ancestor of cb00653 (the first public release, 0.10.0 beta 1, 2026-10-14), so the faulty code only existed in development builds before 0.10.0-beta.1
- found_in_build: 924199fbe6 is the parent of the first fix commit 11be186b7a and still carries the code the fix changes

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-07-11 — Fixed: commit 11be186b7a
- 2026-07-11 — Verified: manual
- 2026-10-14 — Closed: released in 0.10.0-beta.1

## BUG-0128

**Interrupted drags stacked listeners (knobs spun 2-3× faster)**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | found during development |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 0854f3bd0d482b22e6e2e1972e5ddc130a815f7a |
| Severity | Medium |
| Priority | P3 |
| Status | Closed |

Knob and SVG drag handlers cleaned up only on pointerup; a pointercancel left the pointermove listener attached, stacking another on the next drag.

**Steps to reproduce:** _pending_

**Expected:** Clean drag state

**Observed:** Values keep moving after a cancelled drag

**Root cause:** No pointercancel handling.

**Fixes:** [FIX-0128](../FIX_LOG.md#fix-0128) (0.10.0-beta.1)

**Verified:** commit 444cb0e: verified live by invoking wireKnob in a headless browser (by the developer (manual check))

**Resolved:** 2026-07-13 · **Closed:** 2026-10-14

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Erratic input.

**Evidence:**

- commit 444cb0e77e fix: two Major bugs found in a full-codebase audit
- found_in_version: fix 444cb0e77e (2026-07-13) precedes the first public version (cb00653 'First public release is 0.10.0 beta 1', 2026-10-14); found_in_build is the fix's parent 0854f3bd0d, where the code the fix changes is present

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-07-13 — Fixed: commit 444cb0e77e
- 2026-07-13 — Verified: manual
- 2026-10-14 — Closed: released in 0.10.0-beta.1

## BUG-0133

**Clicks/noise when scrubbing the recording**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | the maintainer |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 34e46504bca3bb600a6f612f2411f18f33019072 |
| Severity | Low |
| Priority | P4 |
| Status | Closed |

Every seek/pause hard-stopped/started the buffer source mid-waveform, an audible click; scrubbing stacked them into noise.

**Steps to reproduce:** _pending_

**Expected:** Click-free seeks

**Observed:** Noise while scrubbing

**Root cause:** No fade envelope.

**Fixes:** [FIX-0133](../FIX_LOG.md#fix-0133) (0.10.0-beta.1)

**Verified:** commit 27d75a3: verified in headless Chromium (one live source after 20 seeks) (by the developer (manual check))

**Resolved:** 2026-07-13 · **Closed:** 2026-10-14

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Audio quality.

**Evidence:**

- commit 27d75a367f Fade the music source on seek/pause to kill scrubbing clicks (noise)
- found_in_version: fix 27d75a367f (2026-07-13) precedes the first public version (cb00653 'First public release is 0.10.0 beta 1', 2026-10-14); found_in_build is the fix's parent 34e46504bc, where the code the fix changes is present

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-07-13 — Fixed: commit 27d75a367f
- 2026-07-13 — Verified: manual
- 2026-10-14 — Closed: released in 0.10.0-beta.1

## BUG-0136

**Drag/box-select could not reach past the visible part of the score**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | the maintainer |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 0ba84ae66e66a4d1a8a36e0719290cd630aa3a42 |
| Severity | Medium |
| Priority | P3 |
| Status | Closed |

#tabwrap never scrolled during a pointer-capture drag, so the rubber-band selection, note drag, block drag and lyric drag could only reach what was already visible.

**Steps to reproduce:** 

1. Start a box selection on the score
2. Hold the pointer at the right edge

**Expected:** The score scrolls and the selection extends.

**Observed:** Nothing scrolled; selection limited to one screen.

**Root cause:** No auto-scroll during drags; the box coordinates depend on rect.left, which changes on scroll.

**Fixes:** [FIX-0136](../FIX_LOG.md#fix-0136) (0.10.0-beta.1)

**Verified:** CLAUDE.md: 'Guarded manually via Playwright (a 4000px-wide synthetic chart, a 600px viewport, holding the rubber-band drag at the right edge reaches and selects a note far outside the initial view)' (by the developer (manual check))

**Resolved:** 2026-07-14 · **Closed:** 2026-10-14

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Long selections needed several steps or zooming out.

**Evidence:**

- CLAUDE.md § Manual drift correction (Auto-scroll during a drag/box-select)
- user quote (undated): 'só seleciono o que está visível'
- commit af5f74d35e Fix: auto-scroll the tab viewer during drag/box-select
- found_in_version: the fix commit is an ancestor of cb00653 (the first public release, 0.10.0 beta 1, 2026-10-14), so the faulty code only existed in development builds before 0.10.0-beta.1
- found_in_build: 0ba84ae66e is the parent of the first fix commit af5f74d35e and still carries the code the fix changes

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-07-14 — Fixed: commit af5f74d35e
- 2026-07-14 — Verified: manual
- 2026-10-14 — Closed: released in 0.10.0-beta.1

## BUG-0138

**Synthesized audio kept playing under a 'full mix' selector after switching jobs**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | pending (not recorded) |
| Found in | before 0.10.0-beta.1 |
| Build / commit | ebe6d4204f3ff6a271ad3fa8b8497675f85fb1c1 |
| Severity | Medium |
| Priority | P3 |
| Status | Fixed |

initSync fired decodeWaveform and loadStems concurrently; a stale audio source from the previous job could be decoded first, then loadStems reset the dropdown to 'Mistura completa' without re-decoding, leaving the synth buffer playing under a selector that read the full mix.

**Steps to reproduce:** 

1. Pick a synthesized source in one job
2. Open a different job

**Expected:** The full mix plays when the selector says so.

**Observed:** Synthesized audio played while the selector read 'Mistura completa' ('dá música sintetizada mas a seleção está em mistura').

**Root cause:** A race between two un-awaited async calls reading a stale audioSourceName.

**Fixes:** [FIX-0138](../FIX_LOG.md#fix-0138) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-07-14 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Misleading playback; re-picking the source fixes it.

**Evidence:**

- CLAUDE.md § Stem separation — selectable audio source — '**`initSync` resets `audioSourceName` SYNCHRONOUSLY, before firing `decodeWaveform`/`loadStems`.**'
- commit e05cea0067 Fix: synthesized audio kept playing under a "full mix" selector after switching jobs
- found_in_version: the fix commit e05cea0067 is an ancestor of cb00653 (the first public release, 0.10.0-beta.1), so the faulty code existed only before 0.10.0-beta.1; found_in_build is the fix commit's parent ebe6d4204f

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-07-14 — Fixed: commit e05cea0067

## BUG-0145

**Audio crackle/dropouts and score slowing down while editing**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | the maintainer |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 45ce440b063ea76cf62c599cee6d3c5144f0bab8 |
| Severity | Medium |
| Priority | P3 |
| Status | Closed |

O(n²) chord scan in mergeNoteOverrides after the first edit, linear warp lookups per point, O(bars×beats) BPM, a tick backlog burst after a stalled frame, uncached Karplus buffers and forced relayout every frame ('o som faz ruido, ou para, ou a partitura anda mais devagar').

**Steps to reproduce:** _pending_

**Expected:** Smooth playback

**Observed:** Crackle, dropouts, sluggish score

**Root cause:** Six performance defects in the render/playback loop.

**Fixes:** [FIX-0145](../FIX_LOG.md#fix-0145) (0.10.0-beta.1)

**Verified:** commit 1bf06f6: verified in headless Chromium against reference implementations (by the developer (manual check))

**Resolved:** 2026-08-21 · **Closed:** 2026-10-14

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Editing degraded the tool.

**Evidence:**

- commit 1bf06f60cd Fix audio crackle/dropouts and the score slowing down while editing
- found_in_version: fix 1bf06f60cd (2026-08-21) precedes the first public version (cb00653 'First public release is 0.10.0 beta 1', 2026-10-14); found_in_build is the fix's parent 45ce440b06, where the code the fix changes is present

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-08-21 — Fixed: commit 1bf06f60cd
- 2026-08-21 — Verified: manual
- 2026-10-14 — Closed: released in 0.10.0-beta.1

## BUG-0150

**Score labels piled into an unreadable wall on dense charts**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | the maintainer |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 5b795a9df31f181a8735e3266eaa089a8e66e068 |
| Severity | Low |
| Priority | P4 |
| Status | Fixed |

Chord names, technique glyphs and bar numbers were drawn with no minimum spacing ('que confusão').

**Steps to reproduce:** _pending_

**Expected:** Readable labels

**Observed:** Overlapping labels

**Root cause:** No collision skipping.

**Fixes:** [FIX-0150](../FIX_LOG.md#fix-0150) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-08-22 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Readability.

**Evidence:**

- commit 246ed7b5d7 Tab viewer: stop labels piling into an unreadable wall on dense charts
- found_in_version: fix 246ed7b5d7 (2026-08-22) precedes the first public version (cb00653 'First public release is 0.10.0 beta 1', 2026-10-14); found_in_build is the fix's parent 5b795a9df3, where the code the fix changes is present

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-08-22 — Fixed: commit 246ed7b5d7

## BUG-0152

**Re-tempo mode reused the 'Detetar 1ª nota' icon**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | found during development |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 4eb9849f2292ee09fb643d89f7d04b06e1e706e9 |
| Severity | Low |
| Priority | P4 |
| Status | Fixed |

Two different functions showed the same target icon.

**Steps to reproduce:** _pending_

**Expected:** Distinct icons

**Observed:** Duplicate icon

**Root cause:** Relabel reused an icon.

**Fixes:** [FIX-0152](../FIX_LOG.md#fix-0152) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-08-22 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Cosmetic.

**Evidence:**

- commit eda3d23395 Fix icon collision: the re-tempo mode reused the "Detetar 1ª nota" target icon
- found_in_version: fix eda3d23395 (2026-08-22) precedes the first public version (cb00653 'First public release is 0.10.0 beta 1', 2026-10-14); found_in_build is the fix's parent 4eb9849f22, where the code the fix changes is present

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-08-22 — Fixed: commit eda3d23395

## BUG-0154

**The live BPM readout ignored pending tempo and anchor edits**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | found during development |
| Found in | before 0.10.0-beta.1 |
| Build / commit | eda3d2339598a04721a00aa06eff03dba7ebd04c |
| Severity | Low |
| Priority | P3 |
| Status | Fixed |

liveInfoAtTime measured the beat interval on the raw beat times, so the '♩ =' readout ignored every pending tempo_scale/anchor edit.

**Steps to reproduce:** _pending_

**Expected:** The readout shows the tempo as displayed.

**Observed:** The readout kept the built tempo.

**Root cause:** liveInfoAtTime used raw beat times instead of the displayed (warped) spacing.

**Fixes:** [FIX-0154](../FIX_LOG.md#fix-0154) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-08-23 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Misleading readout; it also fed 'Corrigir daqui'.

**Evidence:**

- CLAUDE.md § The recommended workflow: "Corrigir daqui"
- CLAUDE.md: '`liveInfoAtTime` was also measuring the beat interval on the RAW beat times'
- commit 72ba5c049b Fix "Corrigir daqui" always reading a higher tempo and running the chart fast
- found_in_version: the fix commit is an ancestor of cb00653 (the first public release, 0.10.0 beta 1, 2026-10-14), so the faulty code only existed in development builds before 0.10.0-beta.1
- found_in_build: eda3d23395 is the parent of the first fix commit 72ba5c049b and still carries the code the fix changes

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-08-23 — Fixed: commit 72ba5c049b

## BUG-0168

**"Pendente" summary never shown: its element was missing from the markup**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | found during development |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 51cb0b17260c260bc7bb87e62e291e9e0b5afb02 |
| Severity | Low |
| Priority | P3 |
| Status | Fixed |

updatePendingChangesInfo() wrote into #pendingChangesInfo, which was never in the markup, so the pending-changes summary had always been a silent no-op.

**Steps to reproduce:** _pending_

**Expected:** A summary of pending changes is shown.

**Observed:** Nothing was shown.

**Root cause:** The #pendingChangesInfo element did not exist; the function returned on its guard.

**Fixes:** [FIX-0168](../FIX_LOG.md#fix-0168) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-08-25 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: A missing indicator; nothing lost.

**Evidence:**

- CLAUDE.md § Note editor (Committed edits are SEEDED back into the viewer)
- commit f845b9b message: 'it was never in the markup, so updatePendingChangesInfo() had always been a silent no-op'
- commit f845b9bec9 Stop an unrelated rebuild from erasing committed note edits; add a clear button
- found_in_version: the fix commit is an ancestor of cb00653 (the first public release, 0.10.0 beta 1, 2026-10-14), so the faulty code only existed in development builds before 0.10.0-beta.1
- found_in_build: 51cb0b1726 is the parent of the first fix commit f845b9bec9 and still carries the code the fix changes

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-08-25 — Fixed: commit f845b9bec9

## BUG-0200

**An alternate chart showed as a second Lead/Rhythm and shared the main chart's edits**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | found during development |
| Found in | before 0.10.0-beta.1 |
| Build / commit | cf06d659e34be58e3f45d8819022e29a0e79f70c |
| Severity | High |
| Priority | P2 |
| Status | Closed |

/arrangements named each chart from its XML <arrangement> tag, where an alternate writes its base path, so the user saw two 'Lead'/'Rhythm' tabs, and pending anchors, tempo, note edits and the rebuild's arrangement — keyed by that name — landed on the main chart; the GP export looked for the wrong file.

**Steps to reproduce:** 

1. Build a song with a Lead and an Alternate Lead
2. Open the Partitura page

**Expected:** The alternate is its own chart.

**Observed:** Two 'Lead' tabs; the alternate could not be synced on its own.

**Root cause:** Chart names came from the <arrangement> tag instead of the file name.

**Fixes:** [FIX-0200](../FIX_LOG.md#fix-0200) (0.10.0-beta.1)

**Verified:** regression test(s) test_an_alternate_chart_is_its_own_arrangement_not_a_second_lead, test_each_chart_is_marked_in_sync_on_its_own, test_a_song_confirmed_before_charts_were_marked_one_by_one_marks_them_all pass (re-run 2026-10-17) (by automated test suite)

**Resolved:** 2026-09-29 · **Closed:** 2026-10-14

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: The alternate chart could not be edited or synced independently.

**Evidence:**

- CLAUDE.md § Batch processing ('This surfaced a real bug: an alternate chart looked like a second Lead.')
- commit d8b7b42241 Mark each track in sync on its own, with a green tab; alternates are their own charts
- found_in_version: the fix commit is an ancestor of cb00653 (the first public release, 0.10.0 beta 1, 2026-10-14), so the faulty code only existed in development builds before 0.10.0-beta.1
- found_in_build: cf06d659e3 is the parent of the first fix commit d8b7b42241 and still carries the code the fix changes

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-09-29 — Fixed: commit d8b7b42241
- 2026-09-29 — Verified: automated
- 2026-10-14 — Closed: released in 0.10.0-beta.1

## BUG-0208

**A GP8 file with SyncPoints turned every track green with none marked**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | the maintainer |
| Found in | before 0.10.0-beta.1 |
| Build / commit | d8a1dbfd7c395640634ecad03b88a022b2d065e7 |
| Severity | Medium |
| Priority | P3 |
| Status | Fixed |

A GP8 file carrying SyncPoints made every arrangement tab green and the card read 'Sincronizada no Guitar Pro 8' with 0 of 5 tracks marked by the user.

**Steps to reproduce:** 

1. Build a GP8 file with sync points
2. Open the Sincronização tab

**Expected:** Only tracks the user marked are green.

**Observed:** All tabs green.

**Root cause:** The viewer treated sync_source 'gp'/'songsterr' as synced.

**Fixes:** [FIX-0208](../FIX_LOG.md#fix-0208) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-09-30 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Misleading sync status.

**Evidence:**

- CLAUDE.md § Batch processing ('Reversed in the UI (2026-09-30): only the user's marking is "synced"')
- user quote (undated): 'O estado da sincronização está a verde, mas ainda não sincronizei nenhuma das pistas'
- commit fb37c187c0 Only the user's marking turns a track green; GP8/Songsterr sync is a hint
- found_in_version: the fix commit is an ancestor of cb00653 (the first public release, 0.10.0 beta 1, 2026-10-14), so the faulty code only existed in development builds before 0.10.0-beta.1
- found_in_build: d8a1dbfd7c is the parent of the first fix commit fb37c187c0 and still carries the code the fix changes

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-09-30 — Fixed: commit fb37c187c0

## BUG-0260

**Project top bar drew the status chip over the title buttons on narrow screens**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | found during development |
| Found in | _pending_ |
| Build / commit | cb00653bedba4cd2f9070ceb2acb8e925c883319 |
| Severity | Low |
| Priority | P4 |
| Status | Closed |

On narrow screens the project top bar's status chip was drawn over the head's buttons ("Editar info", "Versão anterior"); a pre-existing fault made worse by new top-bar buttons.

**Steps to reproduce:** 

1. Open a project in a window under ~1150 px wide

**Expected:** Nothing overlaps.

**Observed:** The status chip covered the head's buttons.

**Root cause:** The head and chip did not shrink; the chip stayed visible at any width.

**Fixes:** [FIX-0260](../FIX_LOG.md#fix-0260) (0.10.0-beta.2)

**Verified:** CLAUDE.md: 'verified with Playwright (... the top bar at 1440/1150/1000/800 px in PT and EN, nothing overlapping or cut)' (by the developer (manual check))

**Resolved:** 2026-10-14 · **Closed:** 2026-10-15

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Cosmetic layout overlap on narrow windows.

**Evidence:**

- CLAUDE.md § Keyboard shortcuts: the "?" list and 1–9 for the modes: "the project top bar stopped drawing the status chip over the head's buttons on narrow screens (pre-existing, made worse by the new buttons)"
- CHANGELOG.en.md 0.10.0 beta 2 — Added: "The project's top bar no longer draws the status over ..."
- commit ab4acf24d1 Keyboard shortcuts in sight: the ? list and 1-9 for the modes
- found_in_version pending: described as pre-existing; detection date not documented

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-10-14 — Fixed: commit ab4acf24d1
- 2026-10-14 — Verified: manual
- 2026-10-15 — Closed: released in 0.10.0-beta.2

## BUG-0263

**Áudio panel did not close with Escape when focus was outside it**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | found during development |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 47a28cae4f8cdbb1e99dc187e9c0f748f599c289 |
| Severity | Low |
| Priority | P4 |
| Status | Fixed |

Escape only closed the panel when it had focus.

**Steps to reproduce:** _pending_

**Expected:** Escape closes it

**Observed:** Panel stays open

**Root cause:** Key handler scoped to the panel.

**Fixes:** [FIX-0263](../FIX_LOG.md#fix-0263) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-10-14 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Cosmetic.

**Evidence:**

- commit 74130132ec Guide checked in the browser; fixes it turned up
- found_in_version: fix 74130132ec (2026-10-14) precedes the first public version (cb00653 'First public release is 0.10.0 beta 1', 2026-10-14); found_in_build is the fix's parent 47a28cae4f, where the code the fix changes is present

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-10-14 — Fixed: commit 74130132ec

## BUG-0284

**Sustained notes played as a short pick in the editor's preview**

| | |
|---|---|
| Detected | 2026-10-16 |
| Reported by | user report |
| Found in | 0.10.0-beta.7 |
| Build / commit | 2d4d4bb5f5a41da9672b7ba5c08853befbb9f217 |
| Severity | Low |
| Priority | P3 |
| Status | Closed |

The editor's tick and the synthesized source gave every note a fixed 0.24/0.28 s with a fast Karplus-Strong decay, so a held note sounded as a single strum.

**Steps to reproduce:** 

1. Play a chart with long sustained notes in the editor (tick or "sintetizada" source)

**Expected:** Each note rings for its sustain.

**Observed:** "when playing back sustained notes in editor they just play as a single strum rather than sustained"

**Root cause:** playNote always 0.24 s and synthesizeArrangement NOTE_LEN 0.28 s with a 0.99 decay; sustain ignored.

**Fixes:** [FIX-0284](../FIX_LOG.md#fix-0284) (0.10.0-beta.9)

**Verified:** CLAUDE.md: 'checked with Node ... and with Playwright on a built invented GP5 (a 2.35 s note still sounds at 1 s and 2 s in the synthesized source ...)' (by the developer (manual check))

**Resolved:** 2026-10-16 · **Closed:** 2026-10-16

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Preview only; the built chart was correct.

**Evidence:**

- CLAUDE.md § Tone preview on the score (`voiceNote` / "Testar tom"): "A held note sounds for its sustain (Liam, 2026-10-16 ...)"
- user quote (2026-10-16, Liam): 'when playing back sustained notes in editor they just play as a single strum rather than sustained'
- TODO.md: 'Sempre foi assim (não vem da beta 7).'
- CHANGELOG.en.md 0.10.0 beta 9 — Fixed: "Long notes ring for their whole length in the preview ..."
- commit c2c679c34a Preview: a held note sounds for its sustain, not as a pick
- found_in_version: TODO.md's note that it does not come from beta 7 implies beta 7 was in use; faulty code present at 2d4d4bb

**History:**

- 2026-10-16 — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-10-16 — Fixed: commit c2c679c34a
- 2026-10-16 — Verified: manual
- 2026-10-16 — Closed: released in 0.10.0-beta.9

## BUG-0294

**The 3D highway grabbed the mouse wheel while the page was scrolled over it**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | user report |
| Found in | _pending_ |
| Build / commit | b0e2145cf6c8231ae18f144f8913e9478342d268 |
| Severity | Low |
| Priority | P3 |
| Status | Closed |

With the free camera, the wheel over the 3D highway zoomed the camera and prevented the page from scrolling, even when the user only meant to scroll the page.

**Steps to reproduce:** 

1. Open the 3D highway
2. Scroll the page with the mouse over it

**Expected:** The page scrolls.

**Observed:** "when im scrolling up and down the page the highway seems to be in focus when i mouse over it"

**Root cause:** The wheel handler always called preventDefault and zoomed.

**Fixes:** [FIX-0294](../FIX_LOG.md#fix-0294) (0.10.0-beta.13)

**Verified:** CLAUDE.md: 'Verified with Playwright: wheel before a click scrolls the page and leaves the distance, after a click zooms, after Esc or a click outside scrolls again' (by the developer (manual check))

**Resolved:** 2026-10-17 · **Closed:** 2026-10-17

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: An annoyance; moving the mouse off the canvas was a workaround.

**Evidence:**

- CLAUDE.md § The 3D note highway ("Pista 3D", `web/highway3d.js`): "the wheel works only once the canvas has been clicked ('when im scrolling up and down the page ...', Liam)"
- user quote (undated, Liam): 'when im scrolling up and down the page the highway seems to be in focus when i mouse over it … maybe it should be click to gain focus?'
- CHANGELOG.en.md Unreleased — Fixed: "The 3D highway grabbed the mouse wheel ..."
- commit 0381b134e2 3D highway: the mouse wheel zooms only after a click on it
- found_in_version pending: the free camera shipped in beta 10 (7ca604f); the version used and the date are not stated

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-10-17 — Fixed: commit 0381b134e2
- 2026-10-17 — Verified: manual
- 2026-10-17 — Closed: released in 0.10.0-beta.13

## BUG-0296

**Cancelling the separation question of the audio bars still analysed the recording**

| | |
|---|---|
| Detected | 2026-10-18 |
| Reported by | the maintainer (manual test) |
| Found in | unreleased |
| Build / commit | c870e573150125f4c32f8f31bb0cb5d3c17ecba5 |
| Severity | Low |
| Priority | P3 |
| Status | Fixed |

Turning "Audio bars" on with nothing separated asks whether to separate the instruments. The bars were drawn before the question, in "Attacks", which asks the server for the mix's onset analysis; that ran behind the dialog and went on after "Cancel", so the user saw work being done that they had just declined.

**Steps to reproduce:** 

1. Open a built project with no separated instruments
2. Tick "Audio bars"
3. Press "Cancel" in the question

**Expected:** Nothing is separated or analysed; the bars show the mix.

**Observed:** GET /jobs/<id>/onset-levels?source=mix was requested as the bars turned on and ran after Cancel (Playwright request log).

**Root cause:** The change handler called setLevels(true) and then asked; drawing in "Attacks" fetches /onset-levels on the server whatever the answer.

**Fixes:** [FIX-0296](../FIX_LOG.md#fix-0296) (0.11.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-10-18 · **Closed:** _pending_

**Evidence:**

- user report, 2026-10-18: 'o aviso de criação de stems quando clico em barras de áudio, mesmo que o cancele, extrai na mesma'
- Playwright request log before the fix: onset-levels?source=mix after Cancel

**History:**

- 2026-10-18 — Open: reported
- 2026-10-18 — Fixed: commit b2efa19bbf

## BUG-0334

**Opening another project quickly could show the previous one's charts or recording**

| | |
|---|---|
| Detected | 2026-10-18 |
| Reported by | code review (Claude, on the maintainer's request) |
| Found in | 0.11.0-beta.2 |
| Build / commit | f64c45e8e176c44bd87c7c7866f741330b443011 |
| Severity | Medium |
| Priority | P2 |
| Status | Fixed |

Late responses of the previous project (arrangements, lyrics, tones, stems, the decoded recording) were applied to the new one.

**Steps to reproduce:** 

1. See the description (found by reading the code)

**Expected:** As described in the solution.

**Observed:** Late responses of the previous project (arrangements, lyrics, tones, stems, the decoded recording) were applied to the new one.

**Root cause:** No check after each await.

**Fixes:** [FIX-0334](../FIX_LOG.md#fix-0334) (0.11.0-beta.4)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-10-18 · **Closed:** _pending_

**Evidence:**

- code review of the whole codebase (six reviewers), confirmed by reading the code

**History:**

- 2026-10-18 — Open: reported
- 2026-10-18 — Fixed: commit e0e939b8ce

## BUG-0336

**The 3D highway could start drawing after being closed while loading**

| | |
|---|---|
| Detected | 2026-10-18 |
| Reported by | code review (Claude, on the maintainer's request) |
| Found in | 0.11.0-beta.2 |
| Build / commit | f64c45e8e176c44bd87c7c7866f741330b443011 |
| Severity | Low |
| Priority | P4 |
| Status | Verified |

close() during the first load was undone when load() returned.

**Steps to reproduce:** 

1. See the description (found by reading the code)

**Expected:** As described in the solution.

**Observed:** close() during the first load was undone when load() returned.

**Root cause:** No generation check.

**Fixes:** [FIX-0336](../FIX_LOG.md#fix-0336) (0.11.0-beta.4)

**Verified:** Playwright: open then close before three.js loads → Highway3D.ready stays false (by the developer (Playwright))

**Resolved:** 2026-10-18 · **Closed:** _pending_

**Evidence:**

- code review of the whole codebase (six reviewers), confirmed by reading the code
- Playwright: open then close before three.js loads → Highway3D.ready stays false

**History:**

- 2026-10-18 — Open: reported
- 2026-10-18 — Fixed: commit e0e939b8ce
- 2026-10-18 — Verified: checked in the browser

## BUG-0341

**Fretboard "All notes" with "only those matching the picked one" shows every note when no note is picked**

| | |
|---|---|
| Detected | 2026-10-20 |
| Reported by | the maintainer (screenshot) |
| Found in | 0.11.1-beta.1 |
| Build / commit | _pending_ |
| Severity | Low |
| Priority | P3 |
| Status | Verified |

With the fretboard's All notes on and the scope set to only those matching the picked one, the whole neck stayed named while no note was picked on the fretboard.

**Steps to reproduce:** 

1. Open a project, tick Braço and Todas as notas
2. Pick "Só as iguais à escolhida" without picking a note

**Expected:** Only the equivalents of the chosen note; nothing until a note is chosen.

**Observed:** Every note of the tuning drawn on the neck.

**Root cause:** fbAllNotesSvg applied the 'same' filter only when a note was picked (pm !== null), so with none it skipped the filter.

**Fixes:** [FIX-0341](../FIX_LOG.md#fix-0341) (0.11.1-beta.2)

**Verified:** Live server, invented GP5 project: with the scope and no pick, 0 pills drawn and the tuning labels shown with the hint; a note clicked on the score picked it and drew its 12 equivalents; a hidden place on the neck still picks; PT 1440 / EN 760 px, no page errors (by the developer (Playwright))

**Resolved:** 2026-10-20 · **Closed:** _pending_

**Evidence:**

- Playwright run of 2026-10-20 on a local server (scratchpad script pw_fb.py)

**History:**

- 2026-10-20 — Open: reported
- 2026-10-20 — In Progress: from the maintainer's screenshot
- 2026-10-20 — Fixed: commit 535e4c7e23
- 2026-10-20 — Verified: Playwright, PT 1440 / EN 760 px

## BUG-0350

**Clicking a note on the score lights the previous note on the fretboard too**

| | |
|---|---|
| Detected | 2026-10-21 |
| Reported by | the maintainer (screenshot) |
| Found in | 0.11.1-beta.2 |
| Build / commit | _pending_ |
| Severity | Low |
| Priority | P3 |
| Status | Verified |

With the fretboard on, clicking a note (no mode selected) moves the cursor to its attack; the overlay of sounding notes kept every note lit at least 0.16 s after its attack, so a short note just before the clicked one was lit with it.

**Steps to reproduce:** 

1. Open a chart whose notes are less than 0.16 s apart
2. Turn on Braço
3. Click a note on the score

**Expected:** Only the clicked note is lit on the neck.

**Observed:** The clicked note and the one before it are lit.

**Root cause:** updateFretboard lit each note for max(sustain, 0.16 s) whatever came next, and its 30 ms lead-in could reach back past the previous attack.

**Fixes:** [FIX-0348](../FIX_LOG.md#fix-0348) (0.11.1-beta.3)

**Verified:** Playwright on an invented riff of sixteenths at 120 BPM (notes 125 ms apart), PT 1440 / EN 760 px (by the developer (Playwright))

**Resolved:** 2026-10-21 · **Closed:** _pending_

**Evidence:**

- 2026-10-21: five clicks lit two notes each with the old code, one each with the fix; no page errors

**History:**

- 2026-10-21 — Open: reported with a screenshot
- 2026-10-21 — Fixed: commit a6a7f3d714
- 2026-10-21 — Verified: Playwright 2026-10-21

## BUG-0351

**The cursor and lit notes run ahead of the sound during playback, by the output latency**

| | |
|---|---|
| Detected | 2026-10-21 |
| Reported by | the maintainer (notes arrive a few milliseconds early on a Songsterr video's times) |
| Found in | 0.11.1-beta.2 |
| Build / commit | _pending_ |
| Severity | Medium |
| Priority | P2 |
| Status | Verified |

A chart whose bars the build places exactly on a Songsterr video's times looked early in the viewer: what is drawn followed the audio engine's clock, not the sound heard. Syncing by eye would then move a correct chart late in game; with Bluetooth the gap is a few hundred milliseconds.

**Steps to reproduce:** 

1. Open a project whose chart is in time with its recording
2. Play it and watch the notes reach the cursor

**Expected:** Each note reaches the cursor when it is heard.

**Observed:** Notes reach the cursor a little before they are heard.

**Root cause:** During playback the viewer drew the playhead, lit fretboard notes, live BPM, time label and 3D highway on audioCtx.currentTime, which runs ahead of what reaches the speakers by outputLatency + baseLatency; only the taps compensated.

**Fixes:** [FIX-0349](../FIX_LOG.md#fix-0349) (0.11.1-beta.3)

**Verified:** Playwright with an output latency of 210 ms injected into the AudioContext, PT 1440 / EN 760 px (by the developer (Playwright))

**Resolved:** 2026-10-21 · **Closed:** _pending_

**Evidence:**

- 2026-10-21: audio clock 11.01 s, cursor, fretboard and highway at 10.80 s; pause stopped at 10.80 s; no page errors
- 2026-10-21: the user's 237 Songsterr bar times built and drawn to the millisecond with Início 0.110

**History:**

- 2026-10-21 — Open: reported in conversation
- 2026-10-21 — Fixed: commit c4e7bba3a4
- 2026-10-21 — Verified: Playwright 2026-10-21

## BUG-0354

**The song start field cannot be typed into: each key applies the value and the field rewrites itself**

| | |
|---|---|
| Detected | 2026-10-22 |
| Reported by | the maintainer ("é muito difícil alterar o valor numérico do tempo de início da primeira nota") |
| Found in | 0.11.1-beta.4 |
| Build / commit | _pending_ |
| Severity | Medium |
| Priority | P2 |
| Status | Verified |

The Início field in Partitura → Sincronização applied the value on every input event; the redraw that followed rewrote the field with three decimals a frame later, so typing a number turned into a different one under the cursor.

**Steps to reproduce:** 

1. Open a built GP project, Partitura → Sincronização
2. Click the Início field and type 2,5

**Expected:** The typed value stays until it is confirmed, and the first note moves there.

**Observed:** The field changed as each key was typed ("2" became "2.000"), so the value could not be written.

**Root cause:** web/app.js wired #syncOffset on 'input' to setTrackStart, and updateSyncOffsetDisplay (from showArr) wrote toFixed(3) into the field even while it had the focus; type=number also refused a comma.

**Fixes:** [FIX-0352](../FIX_LOG.md#fix-0352) (0.11.1-beta.5)

**Verified:** manual: Playwright on a local server, PT 1440 px and EN 760 px (by the developer (Playwright))

**Resolved:** 2026-10-22 · **Closed:** _pending_

**Evidence:**

- 2026-10-22: '2,5' typed stays '2,5' until Enter, then the first note sits at 2.5 s; '0:03.1' → 3.1 s; ↑ 3.11, Shift+↑ 3.21, Alt+↓ 3.209; 'abc' toasts and restores; Esc restores; blur commits 4.25; Ctrl+Z back; no page errors
- 2026-10-22: full pytest suite green, ESLint clean

**History:**

- 2026-10-22 — Open: reported in conversation
- 2026-10-22 — Fixed: commit 7fbce26826
- 2026-10-22 — Verified: Playwright 2026-10-22

## BUG-0356

**Chords lag when they play on the score, and a six-string chord sounds only three strings**

| | |
|---|---|
| Detected | 2026-10-22 |
| Reported by | the maintainer ("quando toca acordes, existe lag", RTX 2060 / i5-10300H laptop) |
| Found in | 0.11.1-beta.4 |
| Build / commit | _pending_ |
| Severity | Medium |
| Priority | P2 |
| Status | Verified |

Playing a project with the note tick on, each chord started late and the score stuttered; only the first three strings of a chord were heard.

**Steps to reproduce:** 

1. Open a built GP project with sustained chords, Partitura
2. Tick the note sound and press Play

**Expected:** Each chord sounds on time with all its strings and the score scrolls smoothly.

**Observed:** Frames stalled up to ~50 ms on a chord (4x CPU throttling) and each chord played three voices.

**Root cause:** web/app.js computed each tick's Karplus-Strong buffer on the main thread inside syncFrame when the note sounded (a held chord = several buffers of seconds each, cache missing on every new length), and MAX_TICKS_PER_FRAME (3) counted notes, so the rest of a chord's strings were skipped. Also: syncFrame started each tick at audioCtx.currentTime when a frame noticed the note had passed, so every tick was quantised to the frame and sounded up to a frame late (median 19 ms).

**Fixes:** [FIX-0354](../FIX_LOG.md#fix-0354) (0.11.1-beta.5), [FIX-0356](../FIX_LOG.md#fix-0356) (0.11.1-beta.5)

**Verified:** manual: Playwright on a local server with 4x CPU throttling (by the developer (Playwright))

**Resolved:** 2026-10-22 · **Closed:** _pending_

**Evidence:**

- 2026-10-22: invented project of held E/A/G chords, 15 s of playback at 4x throttling: worst frame 50.7 ms with 3 voices per chord before, 18.6 ms with 6 (5 for A) after; no page errors
- 2026-10-22: full pytest suite green, ESLint clean
- 2026-10-22 (second round, after the maintainer still felt some lag): tick start vs the note's exact audio-context instant, 12 s of playback: before median 18.9 ms / max 20.2 ms (4x throttling: max 32.3 ms), after 0 ms (4x: 0 ms median, 11.6 ms on the first note after Play); a pause and a seek leave no scheduled tick behind; no page errors

**History:**

- 2026-10-22 — Open: reported in conversation
- 2026-10-22 — Fixed: commit dbddd87656
- 2026-10-22 — Verified: Playwright 2026-10-22
- 2026-10-22 — Reopened: the maintainer: chords better but still some lag
- 2026-10-22 — Fixed: commit f4734f3d87
- 2026-10-22 — Verified: Playwright 2026-10-22

## BUG-0357

**The song start field lost its fine -/+ adjustment**

| | |
|---|---|
| Detected | 2026-10-22 |
| Reported by | the maintainer ("desapareceu o ajuste fino com +/-") |
| Found in | unreleased |
| Build / commit | _pending_ |
| Severity | Low |
| Priority | P2 |
| Status | Verified |

After the Início field became typeable, the spinner arrows that nudged it by 1 ms were gone; only the keyboard arrows were left, which nobody sees.

**Steps to reproduce:** 

1. Open a built GP project, Partitura → Sincronização
2. Look for the up/down arrows of the Início field

**Expected:** A visible way to nudge the start by a millisecond.

**Observed:** No -/+ control beside the field.

**Root cause:** FIX-0352 made #syncOffset a text field (so a value could be typed), which drops the number field's spinner — the only 1 ms nudge by mouse.

**Fixes:** [FIX-0355](../FIX_LOG.md#fix-0355) (0.11.1-beta.5)

**Verified:** manual: Playwright on a local server, PT 1440/1000 px and EN 760 px (by the developer (Playwright))

**Resolved:** 2026-10-22 · **Closed:** _pending_

**Evidence:**

- 2026-10-22: + → 0.001 s (first note at 0.001 s), Shift+ → 0.011, Alt− → 0 (clamped), held 1 s repeats and stops on release, typing 2,5 still works, '= cursor' inside the card at every width, no page errors

**History:**

- 2026-10-22 — Open: reported in conversation
- 2026-10-22 — Fixed: commit 0ebb2710d8
- 2026-10-22 — Verified: Playwright 2026-10-22

## BUG-0358

**The Score's Audio panel opened past the left edge of a narrow window**

| | |
|---|---|
| Detected | 2026-10-24 |
| Reported by | the developer, while checking the metronome at 760 px |
| Found in | 0.11.1-beta.5 |
| Build / commit | _pending_ |
| Severity | Low |
| Priority | P2 |
| Status | Verified |

At 760 px the Áudio ▾ panel, anchored to its trigger's right edge, opened past the left edge of the score column, so its left-hand controls were cut off and could not be clicked.

**Steps to reproduce:** 

1. Open a built GP project at 760 px wide
2. Partitura → Áudio ▾

**Expected:** The whole panel inside the window.

**Observed:** The panel starts at -91 px; Playwright cannot click the Tique por nota checkbox (outside the viewport).

**Root cause:** wireDropdown only placed menus vertically (flip up, cap the height); .dd-menu.right is anchored with right:0 and nothing kept it inside the scrolling column horizontally.

**Fixes:** [FIX-0357](../FIX_LOG.md#fix-0357) (0.12.0-beta.1)

**Verified:** manual: Playwright on a local server, EN 760 px and PT 1000/1440 px (by the developer (Playwright))

**Resolved:** 2026-10-24 · **Closed:** _pending_

**Evidence:**

- 2026-10-24: before -91 px (the same on the previous commit); after, the Áudio and Modo menus inside the window at 760/1000/1440 px and the panel's checkboxes clickable, no page errors

**History:**

- 2026-10-24 — Open: found while checking the metronome
- 2026-10-24 — Fixed: commit 7f277b2d84
- 2026-10-24 — Verified: Playwright 2026-10-24

## BUG-0363

**Every rebuild of a project whose first chart is a bass at A220 was refused: cent_offset -1200**

| | |
|---|---|
| Detected | 2026-11-02 |
| Reported by | DrekAnon (GitHub issue #9) |
| Found in | 0.10.0-beta.10 |
| Build / commit | _pending_ |
| Severity | High |
| Priority | P1 |
| Status | Verified |

Applying detected tones (or any edit) and pressing Apply and rebuild on a project whose first chart is a bass written at A220 was refused with a 422: cent_offset -1200 must be >= -50.

**Steps to reproduce:** 

1. A bass-only project with the bass at A220 (Edit info, or a tuning below -4 semitones in Auto)
2. Open the score, press Apply and rebuild

**Expected:** The project rebuilds, keeping A220.

**Observed:** 422 [{"type":"greater_than_equal","loc":["body","cent_offset"],"input":-1200,"ctx":{"ge":-50}}] (the reporter's screenshot); reproduced on an invented Drop D bass at A220.

**Root cause:** loadArrangements seeded centOffsetLive from the first chart's XML CentOffset, which for a bass at A220 is -1200 (the low-tuning fix), and applyAllNow always sends cent_offset.

**Fixes:** [FIX-0362](../FIX_LOG.md#fix-0362) (0.12.0-beta.2)

**Verified:** manual: the reporter's error reproduced on an invented bass-only A220 project and gone with the fix; real rebuilds keep A220; not tried by the reporter yet (by the developer (Playwright on a live server))

**Resolved:** 2026-11-02 · **Closed:** _pending_

**Evidence:**

- 2026-11-02: 422 before, 202 and a build at CentOffset -1200 after; -20 builds -1220

**History:**

- 2026-11-02 — Open: reported
- 2026-11-02 — Fixed: commit d63e64dfa5
- 2026-11-02 — Verified: Playwright with real rebuilds of a bass-only A220 project

## BUG-0379

**The score's keys acted from other pages: Backspace deleted notes nobody could see**

| | |
|---|---|
| Detected | 2026-11-04 |
| Reported by | code review (Claude, on the maintainer's request), 2026-11-04 |
| Found in | 0.12.0-beta.6 |
| Build / commit | _pending_ |
| Severity | High |
| Priority | P2 |
| Status | Fixed |

The transport handler checked only that a project was open: Backspace deleted the selected notes from the Tons page, Definições or a dialog; Ctrl+C/V took the page's own copy; Space toggled the music inside a confirm dialog; digits switched sync modes.

**Steps to reproduce:** 

1. select a note on the score
2. go to Tons
3. click empty space, Backspace

**Expected:** Nothing happens outside the Partitura page.

**Observed:** The note is deleted (a pending edit).

**Root cause:** The handler lacked the page/modal guard the other global keydown handlers have.

**Fixes:** [FIX-0378](../FIX_LOG.md#fix-0378) (0.12.0-beta.7)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-11-04 · **Closed:** _pending_

**History:**

- 2026-11-04 — Open: reported
- 2026-11-04 — Triaged: code review 2026-11-04; FIX-0378 (90c2c8e)
- 2026-11-04 — In Progress: code review 2026-11-04; FIX-0378 (90c2c8e)
- 2026-11-04 — Fixed: code review 2026-11-04; FIX-0378 (90c2c8e)

## BUG-0404

**The 3D highway's GPU memory grew on every pass of an A-B loop**

| | |
|---|---|
| Detected | 2026-11-04 |
| Reported by | code review (Claude, on the maintainer's request), 2026-11-04 |
| Found in | 0.12.0-beta.6 |
| Build / commit | _pending_ |
| Severity | Low |
| Priority | P3 |
| Status | Fixed |

The trail and chord-frame geometries made for each note entering the view were disposed only when the song changed, so a loop made them again on every pass.

**Steps to reproduce:** 

1. open the 3D highway
2. loop a passage A-B for a while

**Expected:** The geometry count stays put.

**Observed:** 52 → 74 geometries over six passes.

**Root cause:** song.owned kept every geometry until disposeSong.

**Fixes:** [FIX-0403](../FIX_LOG.md#fix-0403) (0.12.0-beta.7)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-11-04 · **Closed:** _pending_

**History:**

- 2026-11-04 — Open: reported
- 2026-11-04 — Triaged: code review 2026-11-04; FIX-0403 (e4749b0)
- 2026-11-04 — In Progress: code review 2026-11-04; FIX-0403 (e4749b0)
- 2026-11-04 — Fixed: code review 2026-11-04; FIX-0403 (e4749b0)

## BUG-0405

**The neck redid every note of the song on every frame of playback**

| | |
|---|---|
| Detected | 2026-11-04 |
| Reported by | code review (Claude, on the maintainer's request), 2026-11-04 |
| Found in | 0.12.0-beta.6 |
| Build / commit | _pending_ |
| Severity | Low |
| Priority | P4 |
| Status | Fixed |

updateFretboard mapped every note through the warp and sorted the attacks 60 times a second, and the live tone label was rewritten every frame.

**Steps to reproduce:** 

1. play a long song with the neck shown

**Expected:** Work only when the notes or the sync change.

**Observed:** A full pass over the song per frame.

**Root cause:** Nothing was cached between frames.

**Fixes:** [FIX-0404](../FIX_LOG.md#fix-0404) (0.12.0-beta.7)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-11-04 · **Closed:** _pending_

**History:**

- 2026-11-04 — Open: reported
- 2026-11-04 — Triaged: code review 2026-11-04; FIX-0404 (719557f)
- 2026-11-04 — In Progress: code review 2026-11-04; FIX-0404 (719557f)
- 2026-11-04 — Fixed: code review 2026-11-04; FIX-0404 (719557f)

## BUG-0406

**A recording's length read 3:17 in one place and 3:16 in another**

| | |
|---|---|
| Detected | 2026-11-04 |
| Reported by | code review (Claude, on the maintainer's request), 2026-11-04 |
| Found in | 0.12.0-beta.6 |
| Build / commit | _pending_ |
| Severity | Low |
| Priority | P4 |
| Status | Fixed |

The lyric lookup's cards rounded the recording's length while the transport and the tone suggestions cut it to the second.

**Steps to reproduce:** 

1. open the lyric lookup and the transport for a 196.9 s recording

**Expected:** One reading.

**Observed:** 3:17 and 3:16.

**Root cause:** Two formatters (fmtMinSec, fmtClock).

**Fixes:** [FIX-0405](../FIX_LOG.md#fix-0405) (0.12.0-beta.7)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-11-04 · **Closed:** _pending_

**History:**

- 2026-11-04 — Open: reported
- 2026-11-04 — Triaged: code review 2026-11-04; FIX-0405 (a249ef0)
- 2026-11-04 — In Progress: code review 2026-11-04; FIX-0405 (a249ef0)
- 2026-11-04 — Fixed: code review 2026-11-04; FIX-0405 (a249ef0)

## BUG-0416

**A dead note in a chord lit the neck at its stored fret and gave its pitch to the chord's name**

| | |
|---|---|
| Detected | 2026-11-16 |
| Reported by | a user, GitHub issue #30 |
| Found in | 0.12.0-beta.11 |
| Build / commit | _pending_ |
| Severity | Low |
| Priority | P3 |
| Status | Closed |

A fret-hand mute (X) in a chord carries a fret in the file (where the hand mutes). The score drew it as X, but the neck under the score lit that string at that fret as a note to play, and the chord was named from every string including the muted one, in the viewer and in the chord template the XML and the SNG carry.

**Steps to reproduce:** 

1. import the Songsterr tab Queens of the Stone Age - Run, Run, Run (solo) or any tab with an octave 6 X 8
2. turn on Braço and play the chords

**Expected:** The muted string shown as X, and the chord named only by the strings that sound.

**Observed:** The neck shows the muted string at a fret (5, 8...), and an octave is named A#5 / D5/A after the muted string's pitch.

**Root cause:** updateFretboard drew every lit note as its fret; chord_display and /arrangements built the chord name from every string's pitch, mute or not.

**Fixes:** [FIX-0415](../FIX_LOG.md#fix-0415) (0.12.0-beta.12)

**Verified:** confirmed by user: "the deadnotes are marked grey in RockForge" (issue #30, 2026-11-18, after updating to 0.12.0-beta.12); the chord names were not mentioned (by the reporter (GitHub issue #30))

**Resolved:** 2026-11-17 · **Closed:** 2026-11-26

**Evidence:**

- https://github.com/F100Pilot/RockForge/issues/30
- https://github.com/F100Pilot/RockForge/issues/30#issuecomment-6972142275

**History:**

- 2026-11-17 — Open: reported
- 2026-11-17 — Triaged: the screenshot shows the X on the score and the A string lit at fret 5 on the neck
- 2026-11-17 — In Progress: neck draws X; muted strings left out of chord names
- 2026-11-17 — Fixed: FIX-0415 (a736709)
- 2026-11-26 — Verified: the reporter saw the dead notes grey on the neck (issue #30, 2026-11-18)
- 2026-11-26 — Closed: issue #30 closed by the reporter

## BUG-0418

**With the A–B loop on, the notes just before B were never judged in "Tocar"**

| | |
|---|---|
| Detected | 2026-12-10 |
| Reported by | found while building "Subir a velocidade no trecho A–B" (2026-12-10) |
| Found in | 0.12.0-beta.1 |
| Build / commit | _pending_ |
| Severity | Low |
| Priority | P3 |
| Status | Fixed |

In practice mode a note is judged a little after its window closes (PRACTICE_JUDGE_DELAY_S, longer for a chord). When the A–B loop reached B and jumped back to A, the jump dropped the readings and moved the judging pointer, so the notes in roughly the last 0.2 s before B were never judged on any pass.

**Steps to reproduce:** 

1. mark an A–B passage whose last note sits less than ~0.2 s before B
2. connect the guitar in "Tocar" and play the passage on a loop

**Expected:** Every note of the passage judged on each pass.

**Observed:** The last note(s) before B left without a mark on every pass.

**Root cause:** The jump back to A ran before the notes near B had waited out their judging delay, and practiceResetPointer drops the readings on a jump.

**Fixes:** [FIX-0417](../FIX_LOG.md#fix-0417) (0.12.0-beta.15)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-12-10 · **Closed:** _pending_

**History:**

- 2026-12-10 — Open: reported
- 2026-12-10 — Triaged: a note within the judging delay of B is dropped by the jump
- 2026-12-10 — In Progress: judge what is ready before the jump
- 2026-12-10 — Fixed: FIX-0417 (8f9b363)

## BUG-0434

**With a tone chosen in Testar tom, the Notas volume barely changed the notes' level**

| | |
|---|---|
| Detected | 2026-12-20 |
| Reported by | the maintainer, testing a tone |
| Found in | 0.12.0-beta.17 |
| Build / commit | _pending_ |
| Severity | Medium |
| Priority | P2 |
| Status | Fixed |

In the project page, with a tone chosen in Testar tom, moving the Notas volume slider barely changed how loud the notes were.

**Steps to reproduce:** 

1. Open a project and choose a distorted tone in Testar tom.
2. Play the score and move the Notas slider.

**Expected:** The notes get quieter or louder with the slider.

**Observed:** Almost no change.

**Root cause:** The slider scaled the level going into the tone's chain, which a distorted tone squashes back to the same output.

**Fixes:** [FIX-0427](../FIX_LOG.md#fix-0427) (0.12.0-beta.18)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-12-20 · **Closed:** _pending_

**Evidence:**

- 2026-12-20: voiceNote rendered through the Lead in the browser: 25 % now gives -12.04 dB, 0 gives silence.

**History:**

- 2026-12-20 — Open: reported
- 2026-12-20 — Fixed: fixed with tests and a browser check

## BUG-0447

**The preview button under the score seemed to do nothing**

| | |
|---|---|
| Detected | 2026-12-21 |
| Reported by | the maintainer (screenshot) |
| Found in | 0.12.0-beta.20 |
| Build / commit | _pending_ |
| Severity | Low |
| Priority | P3 |
| Status | Verified |

Pressing 'pré-visualizar' gave no sound and no movement.

**Steps to reproduce:** 

1. Open a song with an intro.
2. Press the preview button under the score.

**Expected:** The track's notes are heard.

**Observed:** Nothing is heard (the button's label had already changed and come back, so the click did run).

**Root cause:** Read in the code, not reproduced on the user's song: it played from second 0 at the notes' own times, so an intro was silence, with the cursor still; a second click stopped it; and with the Notes volume at 0 it was silent throughout.

**Fixes:** [FIX-0438](../FIX_LOG.md#fix-0438) (0.12.0-beta.21)

**Verified:** 2026-12-21: Playwright on the example project (PT 1440 / EN 760 px): the first note 0.1 s after the click, the cursor moving, stop, a seek, Play, past the last note, the natural end; no page errors. (by Claude (AI coding assistant))

**Resolved:** 2026-12-21 · **Closed:** _pending_

**Evidence:**

- 2026-12-21: the user's screenshot shows the label the button only gets after a preview was stopped or ended.

**History:**

- 2026-12-21 — Open: reported
- 2026-12-21 — Fixed: see FIX-0438
- 2026-12-21 — Verified: manual check

## BUG-0448

**Choosing a position on the song's bar left the score where it was**

| | |
|---|---|
| Detected | 2026-12-21 |
| Reported by | the maintainer (screenshot) |
| Found in | 0.12.0-beta.20 |
| Build / commit | _pending_ |
| Severity | Low |
| Priority | P3 |
| Status | Verified |

With the music stopped, the seek bar moved the cursor but not the score's view.

**Steps to reproduce:** 

1. Open a song, music stopped.
2. Click further along on the song's bar.

**Expected:** The score shows that part, with the cursor in it.

**Observed:** The cursor moves out of view; the score does not scroll.

**Root cause:** Only the playing loop (syncFrame) scrolled the score; the seek bar's handlers moved the playhead alone.

**Fixes:** [FIX-0439](../FIX_LOG.md#fix-0439) (0.12.0-beta.21)

**Verified:** 2026-12-21: Playwright on the example project (PT 1440 / EN 760 px): clicks at 60, 2, 99 and 40 % of the bar, a drag, an arrow key and a click while playing all left the cursor in view (in the middle, or at the song's ends); a click on the score does not scroll it; no page errors. (by Claude (AI coding assistant))

**Resolved:** 2026-12-21 · **Closed:** _pending_

**Evidence:**

- 2026-12-21: the user's screenshot of the bar.

**History:**

- 2026-12-21 — Open: reported
- 2026-12-21 — Fixed: see FIX-0439
- 2026-12-21 — Verified: manual check

## BUG-0453

**A notice with a long file path runs off the right edge of the window**

| | |
|---|---|
| Detected | 2026-12-22 |
| Reported by | the developer, recording the tutorial videos |
| Found in | 0.12.0-beta.21 |
| Build / commit | _pending_ |
| Severity | Low |
| Priority | P3 |
| Status | Verified |

The text of a toast did not break inside a long word, so a path wider than the box was cut by the window's edge.

**Steps to reproduce:** 

1. Install a song in a game folder with a long path

**Expected:** The whole path is readable.

**Observed:** The end of the path was off the screen.

**Root cause:** .toast had a max-width and no rule for breaking a long word.

**Fixes:** [FIX-0444](../FIX_LOG.md#fix-0444) (0.12.0-beta.22)

**Verified:** manual: Playwright on a local server, 1440 px (by the developer (Playwright))

**Resolved:** 2026-12-22 · **Closed:** _pending_

**Evidence:**

- 2026-12-22: Playwright: the 'Instalado em C:\…' notice wraps inside its box; before, it was cut.

**History:**

- 2026-12-22 — Open: seen while recording
- 2026-12-22 — Fixed: commit 8ee416fce1
- 2026-12-22 — Verified: Playwright 2026-12-22

## BUG-0454

**In English the lyrics' and cover's search tools are called "Browse"**

| | |
|---|---|
| Detected | 2026-12-22 |
| Reported by | the developer, recording the tutorial videos |
| Found in | 0.12.0-beta.21 |
| Build / commit | fe25a7b |
| Severity | Low |
| Priority | P3 |
| Status | Verified |

The tools of the new layout used the text of the file pickers' button, translated as Browse.

**Steps to reproduce:** 

1. Interface in English, open Lyrics or Cover

**Expected:** The tool says it searches online.

**Observed:** The tool said Browse.

**Root cause:** One Portuguese key, 'Procurar', for two meanings.

**Fixes:** [FIX-0445](../FIX_LOG.md#fix-0445) (0.12.0-beta.22)

**Verified:** manual: Playwright on a local server, 1440 px (by the developer (Playwright))

**Resolved:** 2026-12-22 · **Closed:** _pending_

**Evidence:**

- 2026-12-22: Playwright in English: the button reads 'Search online' on Lyrics and Cover.

**History:**

- 2026-12-22 — Open: seen while recording
- 2026-12-22 — Fixed: commit 8ee416fce1
- 2026-12-22 — Verified: Playwright 2026-12-22

## BUG-0455

**The neck on the project's centre moves down when a chord name appears**

| | |
|---|---|
| Detected | 2026-12-22 |
| Reported by | the user |
| Found in | 0.12.0-beta.21 |
| Build / commit | a26d8c9 |
| Severity | Low |
| Priority | P3 |
| Status | Verified |

The line over the neck grew when the name of the chord or note appeared, and pushed the neck down.

**Steps to reproduce:** 

1. Open a project
2. Press play on its centre

**Expected:** The neck stays still and the name has room.

**Observed:** The neck jumped with each name.

**Root cause:** The line had a minimum height smaller than the name's own line height.

**Fixes:** [FIX-0446](../FIX_LOG.md#fix-0446) (0.12.0-beta.22)

**Verified:** manual: Playwright on a local server, 1440, 760 and 400 px (by the developer (Playwright))

**Resolved:** 2026-12-22 · **Closed:** _pending_

**Evidence:**

- 2026-12-22: Playwright, 5 s of playback at 1440, 760 and 400 px: the neck stays at one position whatever name shows (before: 2 px lower with a name).

**History:**

- 2026-12-22 — Open: reported with screenshots
- 2026-12-22 — Fixed: commit d73d65ee25
- 2026-12-22 — Verified: Playwright 2026-12-22

## BUG-0456

**The neck is cut off under the score**

| | |
|---|---|
| Detected | 2026-12-22 |
| Reported by | the user |
| Found in | 0.12.0-beta.21 |
| Build / commit | c9e09af |
| Severity | Medium |
| Priority | P2 |
| Status | Verified |

With the audio bars on, or in a window about 800 px high, the score's area had to be scrolled to see the neck.

**Steps to reproduce:** 

1. Open Sync
2. Turn the audio bars on

**Expected:** The score and the neck are whole on the screen.

**Observed:** The neck was cut off and a scrollbar appeared.

**Root cause:** The staff, the bars and the neck had fixed heights, whatever the window's.

**Fixes:** [FIX-0447](../FIX_LOG.md#fix-0447) (0.12.0-beta.22)

**Verified:** manual: Playwright on a local server (by the developer (Playwright))

**Resolved:** 2026-12-22 · **Closed:** _pending_

**Evidence:**

- 2026-12-22: Playwright at 1920x950, 1440x810, 1366x650, 760x860 with the audio bars and metronome, and 400x820 with the bars: score and neck whole, no vertical scroll. Several views at once in a low window (second chart with bars and metronome at 1440x810) still scroll.

**History:**

- 2026-12-22 — Open: reported with a screenshot
- 2026-12-22 — Fixed: commit f16a9ddd39
- 2026-12-22 — Verified: Playwright 2026-12-22

## BUG-0457

**The button that opens the folded tools is cut in half**

| | |
|---|---|
| Detected | 2026-12-22 |
| Reported by | the user |
| Found in | 0.12.0-beta.21 |
| Build / commit | c9e09af |
| Severity | Low |
| Priority | P3 |
| Status | Verified |

With the tools folded, half of the button was hidden inside an empty strip.

**Steps to reproduce:** 

1. Open Sync
2. Fold the tools

**Expected:** A whole button that opens them again.

**Observed:** Half a button on an empty strip.

**Root cause:** A rule of the earlier layout still hid what overflowed the folded panel.

**Fixes:** [FIX-0448](../FIX_LOG.md#fix-0448) (0.12.0-beta.22)

**Verified:** manual: Playwright on a local server (by the developer (Playwright))

**Resolved:** 2026-12-22 · **Closed:** _pending_

**Evidence:**

- 2026-12-22: Playwright at 1440 px: the folded button is whole, both edges answer the click, and it opens the tools.

**History:**

- 2026-12-22 — Open: reported with a screenshot
- 2026-12-22 — Fixed: commit f16a9ddd39
- 2026-12-22 — Verified: Playwright 2026-12-22

## BUG-0459

**Boxes side by side have different heights**

| | |
|---|---|
| Detected | 2026-12-22 |
| Reported by | the user |
| Found in | 0.12.0-beta.21 |
| Build / commit | cd423ee |
| Severity | Low |
| Priority | P3 |
| Status | Verified |

On New project, Batch, Edit info and Settings the boxes on one row ended at different heights.

**Steps to reproduce:** 

1. New project

**Expected:** Boxes on a row end at the same height.

**Observed:** Each as tall as its content.

**Root cause:** The grids aligned their boxes to the top.

**Fixes:** [FIX-0450](../FIX_LOG.md#fix-0450) (0.12.0-beta.22)

**Verified:** manual: Playwright on a local server (by the developer (Playwright))

**Resolved:** 2026-12-22 · **Closed:** _pending_

**Evidence:**

- 2026-12-22: Playwright at 1920, 1440, 1366 and 1280 px over every form page: no two boxes of a row end apart.

**History:**

- 2026-12-22 — Open: reported with a screenshot
- 2026-12-22 — Fixed: commit 523f2fd158
- 2026-12-22 — Verified: Playwright 2026-12-22

## BUG-0460

**Settings opens with its long explanations uncut**

| | |
|---|---|
| Detected | 2026-12-22 |
| Reported by | the developer |
| Found in | 0.12.0-beta.21 |
| Build / commit | cd423ee |
| Severity | Low |
| Priority | P3 |
| Status | Verified |

The two-line cut only appeared after changing section.

**Steps to reproduce:** 

1. Open Settings

**Expected:** Long explanations show two lines.

**Observed:** All of the text, and a page that scrolls.

**Root cause:** They were measured while the page was still hidden.

**Fixes:** [FIX-0451](../FIX_LOG.md#fix-0451) (0.12.0-beta.22)

**Verified:** manual: Playwright on a local server (by the developer (Playwright))

**Resolved:** 2026-12-22 · **Closed:** _pending_

**Evidence:**

- 2026-12-22: Playwright: Settings opened directly at 1440 px has its explanations cut and does not scroll.

**History:**

- 2026-12-22 — Open: found while taking the README images
- 2026-12-22 — Fixed: commit 523f2fd158
- 2026-12-22 — Verified: Playwright 2026-12-22

## BUG-0461

**Bright green corners beside the 3D highway's stage**

| | |
|---|---|
| Detected | 2026-12-22 |
| Reported by | the developer |
| Found in | 0.12.0-beta.21 |
| Build / commit | cd423ee |
| Severity | Low |
| Priority | P3 |
| Status | Verified |

With the stage and the glow on, a low and wide panel showed bright flat corners.

**Steps to reproduce:** 

1. Turn on all of the highway's graphics
2. Use a low, wide panel

**Expected:** A dark stage up to the edges.

**Observed:** Bright green corners.

**Root cause:** The backdrop was too narrow, and the empty colour was encoded twice when the glow was on.

**Fixes:** [FIX-0452](../FIX_LOG.md#fix-0452) (0.12.0-beta.22)

**Verified:** manual: Playwright on a local server (by the developer (Playwright))

**Resolved:** 2026-12-22 · **Closed:** _pending_

**Evidence:**

- 2026-12-22: Playwright under software WebGL at 1440 and 1920 px, from the front and from the side.

**History:**

- 2026-12-22 — Open: found while taking the README images
- 2026-12-22 — Fixed: commit 523f2fd158
- 2026-12-22 — Verified: Playwright 2026-12-22

## BUG-0462

**The 3D highway stops for a moment while playing**

| | |
|---|---|
| Detected | 2026-12-22 |
| Reported by | the user |
| Found in | 0.12.0-beta.21 |
| Build / commit | 3d7b3f3 |
| Severity | Medium |
| Priority | P2 |
| Status | Verified |

With the effects on the highway was heavy: the graphics card compiled programs in the middle of the song, again and again.

**Steps to reproduce:** 

1. Turn on all of the highway's graphics
2. Play

**Expected:** An even picture.

**Observed:** Programs compiled while playing, each a possible stop.

**Root cause:** three.js frees a program with the last material that used it, and each hit made and threw away its own.

**Fixes:** [FIX-0453](../FIX_LOG.md#fix-0453) (0.12.0-beta.22)

**Verified:** manual: Playwright on a local server (by the developer (Playwright))

**Resolved:** 2026-12-22 · **Closed:** _pending_

**Evidence:**

- 2026-12-22: Chromium with software WebGL, an invented song, 14 s of play: programs linked while playing 24 (first run) / 14 (second) before, 0 after with every effect; 8 / 4 before and 0 after with none.

**History:**

- 2026-12-22 — Open: reported as "very heavy"; this cause found by measuring
- 2026-12-22 — Fixed: commit 6d431d0976
- 2026-12-22 — Verified: Playwright 2026-12-22; not on a real graphics card

## BUG-0464

**The amber line of a lyric line's end turns grey while playing**

| | |
|---|---|
| Detected | 2026-12-22 |
| Reported by | the developer (comparing screenshots) |
| Found in | 0.12.0-beta.21 |
| Build / commit | dba6c73 |
| Severity | Low |
| Priority | P3 |
| Status | Verified |

The highlight of the word being sung wrote its colour on every line, the amber ones included.

**Steps to reproduce:** 

1. Open a song with lyrics
2. Play

**Expected:** The line-end marks stay amber.

**Observed:** They turned grey.

**Root cause:** The highlight did not tell the two kinds of line apart.

**Fixes:** [FIX-0455](../FIX_LOG.md#fix-0455) (0.12.0-beta.22)

**Verified:** manual: Playwright on a local server (by the developer (Playwright))

**Resolved:** 2026-12-22 · **Closed:** _pending_

**Evidence:**

- 2026-12-22: Chromium, an invented song: 50 amber lines before playing, 0 while playing with the old code; 4 on the page and 4 while playing now.

**History:**

- 2026-12-22 — Open: They turned grey.
- 2026-12-22 — Fixed: commit 77a9124672
- 2026-12-22 — Verified: 2026-12-22: Chromium, an invented song: 50 amber lines before playing, 0 while playing with the old code; 4 on the page and 4 while playing now.

## BUG-0466

**The first click on Mark as synced is lost after typing a value**

| | |
|---|---|
| Detected | 2026-12-22 |
| Reported by | Claude (AI coding assistant) |
| Found in | 0.12.0-beta.21 |
| Build / commit | 20a3c42 |
| Severity | Low |
| Priority | P3 |
| Status | Verified |

With the cursor still in the Start field, clicking Mark as synced beside the tracks did nothing.

**Steps to reproduce:** 

1. Open Sync and type a start, Enter
2. Click Mark as synced beside the tracks' names

**Expected:** The track is marked.

**Observed:** Nothing happens; a second click works.

**Root cause:** Leaving the field redraws the score, which replaced the button's label between the press and the release, so the browser sent no click.

**Fixes:** [FIX-0458](../FIX_LOG.md#fix-0458) (0.12.0-beta.22)

**Verified:** 2026-12-22: in a browser, type the start, press Enter, click Mark as synced: before, no track marked; now the track on screen is. (by Claude (AI coding assistant))

**Resolved:** 2026-12-22 · **Closed:** _pending_

**Evidence:**

- 2026-12-22: in a browser, type the start, press Enter, click Mark as synced: before, no track marked; now the track on screen is.

**History:**

- 2026-12-22 — Open: found while recording a tutorial
- 2026-12-22 — Fixed: commit a894bfab48
- 2026-12-22 — Verified: 2026-12-22: in a browser, type the start, press Enter, click Mark as synced: before, no track marked; now the track on screen is.
