<!-- Generated from tracking/bugs.json by `python -m tools.tracking render`. Do not edit by hand: edit the JSON and render again. -->

# Bugs: tones

Tones: editor, detection, suggestions, presets. Index: [BUG_LOG.md](../BUG_LOG.md).

## BUG-0024

**'+ Criar / editar tons' did nothing (tone builder had no JavaScript)**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | pending (not recorded) |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 5f448255319f13f262a5df0d1ca6b46efd882288 |
| Severity | Medium |
| Priority | P3 |
| Status | Fixed |

The tone builder HTML existed but no JavaScript was attached, so the button did nothing and its ⓘ was empty.

**Steps to reproduce:** _pending_

**Expected:** Tone builder opens

**Observed:** Button with no effect

**Root cause:** UI wiring never implemented.

**Fixes:** [FIX-0024](../FIX_LOG.md#fix-0024) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-06-17 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Tones could not be created in the app.

**Evidence:**

- commit 23fea9bb05 Wire up the tone builder UI (gear, base/extra, changes) + tones info
- found_in_version: fix 23fea9bb05 (2026-06-17) precedes the first public version (cb00653 'First public release is 0.10.0 beta 1', 2026-10-14); found_in_build is the fix's parent 5f44825531, where the code the fix changes is present

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-06-17 — Fixed: commit 23fea9bb05

## BUG-0046

**Tone detection's flatness feature always contributed zero**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | the maintainer |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 714289af84055d54e2c7afafb42c7401ba6f5368 |
| Severity | Low |
| Priority | P4 |
| Status | Fixed |

A real log showed flatness normalised = 0.00: guitar flatness (~0.002-0.03) was normalised against base 0.01/range 0.12, wasting 22-34% of the gain weight.

**Steps to reproduce:** _pending_

**Expected:** Feature contributes

**Observed:** flatness 0.00 in the log

**Root cause:** Linear normalisation range wrong.

**Fixes:** [FIX-0046](../FIX_LOG.md#fix-0046) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-07-03 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Heuristic accuracy.

**Evidence:**

- commit 15f9965a92 Corrigir a feature de flatness (contribuía sempre zero) na deteção de tom
- found_in_version: fix 15f9965a92 (2026-07-03) precedes the first public version (cb00653 'First public release is 0.10.0 beta 1', 2026-10-14); found_in_build is the fix's parent 714289af84, where the code the fix changes is present

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-07-03 — Fixed: commit 15f9965a92

## BUG-0052

**'Voz simples (sem tom)' preview still coloured by the cabinet EQ**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | the maintainer |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 39b8552b39e58a43fabf9e28edafd09f0d0b8983 |
| Severity | Low |
| Priority | P4 |
| Status | Fixed |

The plain voice still routed through the guitar-cabinet EQ.

**Steps to reproduce:** _pending_

**Expected:** Dry tick

**Observed:** Coloured plain voice

**Root cause:** Plain voice not bypassing the cabinet.

**Fixes:** [FIX-0052](../FIX_LOG.md#fix-0052) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-07-06 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Cosmetic.

**Evidence:**

- commit 8e007ce7ed Tone preview: "Voz simples" is a dry note tick (bypass the cabinet)
- found_in_version: fix 8e007ce7ed (2026-07-06) precedes the first public version (cb00653 'First public release is 0.10.0 beta 1', 2026-10-14); found_in_build is the fix's parent 39b8552b39, where the code the fix changes is present

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-07-06 — Fixed: commit 8e007ce7ed

## BUG-0053

**Clearing all tones or tone changes did not persist after rebuild**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | the maintainer |
| Found in | before 0.10.0-beta.1 |
| Build / commit | a123576b6f247089088236bc377d64ab8d63f180 |
| Severity | Medium |
| Priority | P3 |
| Status | Closed |

The editor sent null for empty tone fields and the rebuild treats null as 'keep', so cleared tones survived.

**Steps to reproduce:** _pending_

**Expected:** Cleared tones stay cleared

**Observed:** Removed tones come back

**Root cause:** null sentinel used for an intentional empty value.

**Fixes:** [FIX-0053](../FIX_LOG.md#fix-0053) (0.10.0-beta.1)

**Verified:** regression test(s) test_rebuild_empty_tone_fields_clear_them pass (re-run 2026-10-17) (by automated test suite)

**Resolved:** 2026-07-06 · **Closed:** 2026-10-14

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Edits silently undone.

**Evidence:**

- commit d73f0704d5 Fix: clearing tones/changes on the score now persists
- found_in_version: fix d73f0704d5 (2026-07-06) precedes the first public version (cb00653 'First public release is 0.10.0 beta 1', 2026-10-14); found_in_build is the fix's parent a123576b6f, where the code the fix changes is present

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-07-06 — Fixed: commit d73f0704d5
- 2026-07-06 — Verified: automated
- 2026-10-14 — Closed: released in 0.10.0-beta.1

## BUG-0096

**Native PSARC played a default tone despite the user's custom tones**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | the maintainer (in game) |
| Found in | before 0.10.0-beta.1 |
| Build / commit | d2e81991a87e2f6cae5583a2ce8087f048947f8f |
| Severity | High |
| Priority | P2 |
| Status | Closed |

Every arrangement manifest left Tone_Base/Tones empty, so the game used a default tone even with a full gear chain built in the editor.

**Steps to reproduce:** _pending_

**Expected:** User's tone in game

**Observed:** Default tone in game

**Root cause:** Tones not serialized into the native manifest.

**Fixes:** [FIX-0096](../FIX_LOG.md#fix-0096) (0.10.0-beta.1)

**Verified:** regression test(s) test_manifest_serializes_custom_tones_into_gearlist pass (re-run 2026-10-17) (by automated test suite)

**Resolved:** 2026-07-10 · **Closed:** 2026-10-14

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Tone work lost on the native path.

**Evidence:**

- commit da8d9de131 Serialize custom tones into the native-PSARC manifest
- found_in_version: fix da8d9de131 (2026-07-10) precedes the first public version (cb00653 'First public release is 0.10.0 beta 1', 2026-10-14); found_in_build is the fix's parent d2e81991a8, where the code the fix changes is present

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-07-10 — Fixed: commit da8d9de131
- 2026-07-10 — Verified: automated
- 2026-10-14 — Closed: released in 0.10.0-beta.1

## BUG-0159

**Tone detection read almost every song as clean**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | the maintainer |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 8d4bb72ca5e450016197cfb2ecf7f2255f91b08a |
| Severity | Medium |
| Priority | P3 |
| Status | Closed |

The gain estimate systematically under-read: averaged over the whole song (silences and clean breaks pulled it to clean) and based on ZCR + centroid, both dominated by brightness, so a dark, low-tuned or palm-muted high-gain tone read low.

**Steps to reproduce:** _pending_

**Expected:** High-gain tones detected as high gain.

**Observed:** Detection 'muito básico e normalmente muito baixo' — usually clean.

**Root cause:** Brightness-dominated features averaged over every frame.

**Fixes:** [FIX-0159](../FIX_LOG.md#fix-0159) (0.10.0-beta.1)

**Verified:** regression test(s) test_high_gain_boundary_is_half, test_tone_profile_carries_distortion_cues, test_a_dark_low_tuned_high_gain_tone_is_not_read_as_clean, test_gain_estimate_separates_clean_from_high_gain pass (re-run 2026-10-17) (by automated test suite)

**Resolved:** 2026-08-24 · **Closed:** 2026-10-14

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Wrong tone suggestions; tones can be picked by hand.

**Evidence:**

- CLAUDE.md § Automatic tone detection (`/jobs/{id}/detect-tones`) — '**Gain estimation (why it stopped reading "usually too clean").**'
- commit 714289af84 Melhorar a deteção de gain do tom (deixa de ler "quase sempre clean")
- commit 5bd8c60e6b Make the gain heuristic testable, fix the atomic writes, drop dead code
- found_in_version: the fix commit 714289af84 is an ancestor of cb00653 (the first public release, 0.10.0-beta.1), so the faulty code existed only before 0.10.0-beta.1; found_in_build is the fix commit's parent 8d4bb72ca5

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-08-24 — Fixed: commit 714289af84, 5bd8c60e6b
- 2026-08-24 — Verified: automated
- 2026-10-14 — Closed: released in 0.10.0-beta.1

## BUG-0218

**A chart with no tone of its own shipped an empty Tones array**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | the maintainer |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 03eb8aa3526e60663a3a026729682ec8af8686d5 |
| Severity | Medium |
| Priority | P3 |
| Status | Closed |

A chart with no tone of its own went out with an empty Tones array and a blank Tone_Base, so the game fell back to whatever it plays for an unresolved tone.

**Steps to reproduce:** _pending_

**Expected:** DLC Builder's default tone for the chart's path.

**Observed:** An odd/missing tone ('mesmo sem os tons … não têm uma tonalidade limpa').

**Root cause:** _tone_fields did not add DLC Builder's default tones (addDefaultTonesIfNeeded).

**Fixes:** [FIX-0218](../FIX_LOG.md#fix-0218) (0.10.0-beta.1)

**Verified:** regression test(s) test_the_default_tone_is_dlc_builders_own_for_the_path, test_the_default_tone_takes_the_charts_base_tone_name pass (re-run 2026-10-17) (by automated test suite)

**Resolved:** 2026-09-30 · **Closed:** 2026-10-14

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Wrong sound on tone-less songs; workaround: create tones.

**Evidence:**

- CLAUDE.md § Dual output: Bundle + PSARC always — '**A chart with no tone of its own gets DLC Builder's default tone, not nothing**'
- commit cad648e4a4 Cleaner PSARC audio and tones: linear gain, default tones, SNG tone changes
- found_in_version: the fix commit cad648e4a4 is an ancestor of cb00653 (the first public release, 0.10.0-beta.1), so the faulty code existed only before 0.10.0-beta.1; found_in_build is the fix commit's parent 03eb8aa352

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-09-30 — Fixed: commit cad648e4a4
- 2026-09-30 — Verified: automated
- 2026-10-14 — Closed: released in 0.10.0-beta.1

## BUG-0219

**Mid-song tone changes never happened in the native PSARC**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | the maintainer |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 03eb8aa3526e60663a3a026729682ec8af8686d5 |
| Severity | High |
| Priority | P2 |
| Status | Closed |

The SNG's Tones section was written empty, so from the native PSARC a chart played its base tone throughout whatever was marked on the score ('problemas graves com os tons').

**Steps to reproduce:** 

1. Mark a tone change to a second tone on the score
2. Rebuild and play the native PSARC

**Expected:** The tone switches at that point.

**Observed:** The base tone played throughout.

**Root cause:** _build_tones did not exist: the Tones section was empty.

**Fixes:** [FIX-0219](../FIX_LOG.md#fix-0219) (0.10.0-beta.1)

**Verified:** CLAUDE.md § Tone volume: 'Heard in game, then tuned again (2026-10-01: "realmente está a fazer as trocas de tons ...")' — 'The tone changes are confirmed working in game.' (by the maintainer)

**Resolved:** 2026-09-30 · **Closed:** 2026-10-14

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Tone changes, a core tone feature, did nothing in game.

**Evidence:**

- CLAUDE.md § Dual output: Bundle + PSARC always — '**Mid-song tone changes now reach the game** (`sng._build_tones`).'
- tasks/todo.md — 'Trocas de tom no SNG nativo (a secção Tones ia vazia: nenhuma troca acontecia no jogo)'
- commit cad648e4a4 Cleaner PSARC audio and tones: linear gain, default tones, SNG tone changes
- found_in_version: the fix commit cad648e4a4 is an ancestor of cb00653 (the first public release, 0.10.0-beta.1), so the faulty code existed only before 0.10.0-beta.1; found_in_build is the fix commit's parent 03eb8aa352

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-09-30 — Fixed: commit cad648e4a4
- 2026-09-30 — Verified: confirmed by user
- 2026-10-14 — Closed: released in 0.10.0-beta.1

## BUG-0220

**Tone presets nearly inaudible in game: volumes on the wrong side of the scale**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | the maintainer |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 581429e52d3f574967f7b61418f1ac65097979f4 |
| Severity | Medium |
| Priority | P3 |
| Status | Closed |

A tone's Volume is a level in dB where more negative is louder; the curated presets shipped at -13..-16, quieter than every reference, and the new-tone default was -15, so detected and applied tones could hardly be heard.

**Steps to reproduce:** _pending_

**Expected:** Tones as loud as the game's own (about -18/-19.5).

**Observed:** Tones very quiet in game ('os tons detetados e aplicados estão a ficar com o som muito baixo, e quase não se ouvem no rocksmith').

**Root cause:** The preset volumes and the editor's field treated a less negative Volume as louder.

**Fixes:** [FIX-0220](../FIX_LOG.md#fix-0220) (0.10.0-beta.1)

**Verified:** regression test(s) test_presets_are_as_loud_as_the_games_own_tones, test_presets_still_at_their_first_quiet_volume_are_raised_on_startup pass (re-run 2026-10-17) (by automated test suite)

**Resolved:** 2026-09-30 · **Closed:** 2026-10-14

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Tones barely audible; editable by hand.

**Evidence:**

- CLAUDE.md § Tone volume: MORE NEGATIVE IS LOUDER
- commit e814045b31 Louder tones, a main chart for sync, and dropping the previous version
- found_in_version: the fix commit e814045b31 is an ancestor of cb00653 (the first public release, 0.10.0-beta.1), so the faulty code existed only before 0.10.0-beta.1; found_in_build is the fix commit's parent 581429e52d

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-09-30 — Fixed: commit e814045b31
- 2026-09-30 — Verified: automated
- 2026-10-14 — Closed: released in 0.10.0-beta.1

## BUG-0221

**Plexi presets set a knob the amp does not have, so the setting was dropped**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | found during development |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 581429e52d3f574967f7b61418f1ac65097979f4 |
| Severity | Low |
| Priority | P4 |
| Status | Closed |

The two Plexi presets set Amp_MarshallPlexi_Gain, which that amp does not have (it has Loudness1/2); tone_from_dict drops an unknown knob silently, so the setting never reached the tone.

**Steps to reproduce:** _pending_

**Expected:** Every preset knob reaches the tone.

**Observed:** The gain setting was silently dropped.

**Root cause:** A knob name not in the gear catalogue for that amp.

**Fixes:** [FIX-0221](../FIX_LOG.md#fix-0221) (0.10.0-beta.1)

**Verified:** regression test(s) test_every_preset_knob_is_a_real_knob_of_its_gear pass (re-run 2026-10-17) (by automated test suite)

**Resolved:** 2026-09-30 · **Closed:** 2026-10-14

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: A preset sounded different from its definition.

**Evidence:**

- CLAUDE.md § Tone volume: MORE NEGATIVE IS LOUDER — 'Also found on the way: the two Plexi presets set `Amp_MarshallPlexi_Gain`, which that amp does not have'
- commit e814045b31 Louder tones, a main chart for sync, and dropping the previous version
- found_in_version: the fix commit e814045b31 is an ancestor of cb00653 (the first public release, 0.10.0-beta.1), so the faulty code existed only before 0.10.0-beta.1; found_in_build is the fix commit's parent 581429e52d

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-09-30 — Fixed: commit e814045b31
- 2026-09-30 — Verified: automated
- 2026-10-14 — Closed: released in 0.10.0-beta.1

## BUG-0232

**Driven tone presets left a hiss at the end of notes**

| | |
|---|---|
| Detected | 2026-10-01 |
| Reported by | the maintainer (in game) |
| Found in | before 0.10.0-beta.1 |
| Build / commit | bcc933a69107c9e855e02a1598108f8cc690f416 |
| Severity | Medium |
| Priority | P3 |
| Status | Closed |

Crunch and high-gain presets amplified the guitar's own hum and string noise between notes, leaving a hiss under the end of each note and after the last one.

**Steps to reproduce:** _pending_

**Expected:** No noise when the guitar is not playing.

**Observed:** Noise at the end of notes ('os detetados ainda ficam com um pouco de ruído no final').

**Root cause:** No noise gate in front of the drive.

**Fixes:** [FIX-0232](../FIX_LOG.md#fix-0232) (0.10.0-beta.1)

**Verified:** regression test(s) test_every_preset_with_drive_opens_with_a_noise_gate, test_a_projects_untouched_preset_gets_the_gate_but_a_rebuilt_chain_does_not pass (re-run 2026-10-17) (by automated test suite)

**Resolved:** 2026-10-01 · **Closed:** 2026-10-14

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Noisy tones; editable by hand.

**Evidence:**

- CLAUDE.md § Tone volume: MORE NEGATIVE IS LOUDER — '**Every preset with drive opens with a noise gate** (2026-10-01 ...)'
- commit 96e9bb75ab Open every driven tone preset with a noise gate
- found_in_version: the fix commit 96e9bb75ab is an ancestor of cb00653 (the first public release, 0.10.0-beta.1), so the faulty code existed only before 0.10.0-beta.1; found_in_build is the fix commit's parent bcc933a691

**History:**

- 2026-10-01 — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-10-01 — Fixed: commit 96e9bb75ab
- 2026-10-01 — Verified: automated
- 2026-10-14 — Closed: released in 0.10.0-beta.1

## BUG-0233

**Orange crunch preset noisy on Daughtry 'September'**

| | |
|---|---|
| Detected | 2026-10-01 |
| Reported by | the maintainer (in game) |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 729acffc79d6c4ad30a03db39c25b62e81a625a1 |
| Severity | Medium |
| Priority | P3 |
| Status | Closed |

Decoding the user's two PSARCs showed September's Rhythm/Combo/alternates on RFRhythm_Orange, a Rockerverb at gain 68 with bass 74 and only the gentle crunch gate: noisy ('com ruído').

**Steps to reproduce:** _pending_

**Expected:** A clean-sounding crunch.

**Observed:** Noise on September's rhythm charts.

**Root cause:** The Orange preset was a hot amp setting with the gentler gate.

**Fixes:** [FIX-0233](../FIX_LOG.md#fix-0233) (0.10.0-beta.1)

**Verified:** regression test(s) test_a_copy_still_on_an_earlier_version_of_a_preset_gets_the_current_chain pass (re-run 2026-10-17) (by automated test suite)

**Resolved:** 2026-10-01 · **Closed:** 2026-10-14

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Noisy tone; editable by hand.

**Evidence:**

- CLAUDE.md § Tone volume: MORE NEGATIVE IS LOUDER — '**The Orange crunch was retuned, and earlier preset chains are upgraded** (2026-10-01, two PSARCs from the user: September "com ruído" ...)'
- commit 0d506f9ee5 Retune the Orange crunch preset and upgrade copies on its earlier chains
- found_in_version: the fix commit 0d506f9ee5 is an ancestor of cb00653 (the first public release, 0.10.0-beta.1), so the faulty code existed only before 0.10.0-beta.1; found_in_build is the fix commit's parent 729acffc79

**History:**

- 2026-10-01 — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-10-01 — Fixed: commit 0d506f9ee5
- 2026-10-01 — Verified: automated
- 2026-10-14 — Closed: released in 0.10.0-beta.1

## BUG-0234

**Crunch preset too quiet and still too distorted; Overdrive slightly quiet**

| | |
|---|---|
| Detected | 2026-10-01 |
| Reported by | the maintainer (in game) |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 0d506f9ee5a5499ac835221564d34807dc3e0f9b |
| Severity | Low |
| Priority | P4 |
| Status | Closed |

Heard in game: the 'Crunch encorpado' (Orange) tone was too quiet and still noisy with too much distortion, and the Overdrive a little quiet.

**Steps to reproduce:** _pending_

**Expected:** Balanced crunch and overdrive volume and gain.

**Observed:** 'O tom de crunch encorpado está muito baixo, e mesmo assim está com ruído (distorção em demasia). O overdrive está só um pouco baixo'.

**Root cause:** Preset gain and volume values.

**Fixes:** [FIX-0234](../FIX_LOG.md#fix-0234) (0.10.0-beta.1)

**Verified:** regression test(s) test_presets_still_at_their_first_quiet_volume_are_raised_on_startup, test_a_copy_still_on_an_earlier_version_of_a_preset_gets_the_current_chain pass (re-run 2026-10-17) (by automated test suite)

**Resolved:** 2026-10-01 · **Closed:** 2026-10-14

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Tone balance; editable in the tone editor.

**Evidence:**

- CLAUDE.md § Tone volume: MORE NEGATIVE IS LOUDER — '**Heard in game, then tuned again** (2026-10-01 ...)'
- commit 1c511fd97e Crunch encorpado louder with less gain, Overdrive a little louder
- found_in_version: the fix commit 1c511fd97e is an ancestor of cb00653 (the first public release, 0.10.0-beta.1), so the faulty code existed only before 0.10.0-beta.1; found_in_build is the fix commit's parent 0d506f9ee5

**History:**

- 2026-10-01 — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-10-01 — Fixed: commit 1c511fd97e
- 2026-10-01 — Verified: automated
- 2026-10-14 — Closed: released in 0.10.0-beta.1

## BUG-0239

**Tone presets still hissed and did not sound clean next to hand-made tones**

| | |
|---|---|
| Detected | 2026-10-04 |
| Reported by | the maintainer (in game) |
| Found in | before 0.10.0-beta.1 |
| Build / commit | 8b9cfbc12b085ae581ee73911c721c06a45b6542 |
| Severity | Medium |
| Priority | P3 |
| Status | Closed |

The driven presets still hissed and none sounded as clean as originals or community tones; a knob a preset left out took the hot catalogue default (the Plexis' Loudness2 at 88, the EQ5 +10 dB at 750 Hz).

**Steps to reproduce:** _pending_

**Expected:** Clean, low-noise tones comparable to community CDLC.

**Observed:** 'o problema continua a ser o hiss ou ruído. E os sons não são tão limpos'.

**Root cause:** No EQ cutting the rumble/hiss band before the amp, drive pedals stacked into amps near full gain, and omitted knobs taking catalogue defaults.

**Fixes:** [FIX-0239](../FIX_LOG.md#fix-0239) (0.10.0-beta.1)

**Verified:** regression test(s) test_driven_presets_cut_the_hiss_band_before_the_amp_and_stack_no_drive, test_a_copy_still_on_an_earlier_version_of_a_preset_gets_the_current_chain pass (re-run 2026-10-17) (by automated test suite)

**Resolved:** 2026-10-04 · **Closed:** 2026-10-14

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Tone quality; editable by hand.

**Evidence:**

- CLAUDE.md § Tone volume: MORE NEGATIVE IS LOUDER — '**Rebuilt on two hand-made tones that sound clean** (2026-10-04 ...)'
- commit adcb02bda9 Rebuild the tone presets on two hand-made tones that sound clean
- found_in_version: the fix commit adcb02bda9 is an ancestor of cb00653 (the first public release, 0.10.0-beta.1), so the faulty code existed only before 0.10.0-beta.1; found_in_build is the fix commit's parent 8b9cfbc12b

**History:**

- 2026-10-04 — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-10-04 — Fixed: commit adcb02bda9
- 2026-10-04 — Verified: automated
- 2026-10-14 — Closed: released in 0.10.0-beta.1

## BUG-0243

**Tone collection could report 'done' with the old list**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | found during development |
| Found in | before 0.10.0-beta.1 |
| Build / commit | d9a79781d73fcb135429af74281a4a4008848cc0 |
| Severity | Low |
| Priority | P4 |
| Status | Fixed |

/tone-collection read the list before the scan status, so a scan ending in between answered 'done' with the old list (a flaky test).

**Steps to reproduce:** _pending_

**Expected:** Fresh list

**Observed:** Stale list after scan

**Root cause:** Read order race.

**Fixes:** [FIX-0243](../FIX_LOG.md#fix-0243) (0.10.0-beta.1)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-10-05 · **Closed:** _pending_

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: Rare race.

**Evidence:**

- commit 2a947fe808 Larger Letra page; hand shapes fuzzed; two small races fixed
- found_in_version: fix 2a947fe808 (2026-10-05) precedes the first public version (cb00653 'First public release is 0.10.0 beta 1', 2026-10-14); found_in_build is the fix's parent d9a79781d7, where the code the fix changes is present

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-10-05 — Fixed: commit 2a947fe808

## BUG-0245

**A swapped tone suggestion could not be undone in the row that showed it**

| | |
|---|---|
| Detected | _pending_ |
| Reported by | the maintainer |
| Found in | before 0.10.0-beta.1 |
| Build / commit | bfb03598146cfc35fe30ad8bfa53913601b956f8 |
| Severity | Low |
| Priority | P4 |
| Status | Closed |

The suggestion table showed 'Distortion (em vez de ...)' for a swap chosen in 'Trocar os tons sugeridos', whose pickers sat above the first track out of sight, so the swap could not be undone where it was seen.

**Steps to reproduce:** _pending_

**Expected:** The swap can be changed or dropped in its own row.

**Observed:** 'Diz que está a distortion, mas eu quero que fique com outro tom … não consigo tirar'.

**Root cause:** Only the picker above the first track could change a swap.

**Fixes:** [FIX-0245](../FIX_LOG.md#fix-0245) (0.10.0-beta.1)

**Verified:** CLAUDE.md: 'verified with Playwright (suggestions faked: the row shows the swap, "o sugerido" sends `swaps: {}`, PT/EN, 1440/760 px, no page errors)' (by the developer (manual check))

**Resolved:** 2026-10-11 · **Closed:** 2026-10-14

**Note:** Recorded retrospectively; severity and priority assigned from the documented impact: UI confusion; the swap could be changed above.

**Evidence:**

- CLAUDE.md § Tone over time + a tone for each part of each track — '**The same picker sits in every part's row**'
- commit 2bda715ed4 Tons: change a suggested tone in its own row, and say what a suggestion is
- found_in_version: the fix commit 2bda715ed4 is an ancestor of cb00653 (the first public release, 0.10.0-beta.1), so the faulty code existed only before 0.10.0-beta.1; found_in_build is the fix commit's parent bfb0359814

**History:**

- _pending_ — Open: recorded on 2026-10-17 from the project history (CHANGELOG/CLAUDE.md/git)
- 2026-10-11 — Fixed: commit 2bda715ed4
- 2026-10-11 — Verified: manual
- 2026-10-14 — Closed: released in 0.10.0-beta.1

## BUG-0327

**A tone with a bad value was accepted and failed the build later**

| | |
|---|---|
| Detected | 2026-10-18 |
| Reported by | code review (Claude, on the maintainer's request) |
| Found in | 0.11.0-beta.2 |
| Build / commit | f64c45e8e176c44bd87c7c7866f741330b443011 |
| Severity | Medium |
| Priority | P3 |
| Status | Verified |

A volume such as "loud" or NaN was stored by a rebuild or the library and only failed at build time.

**Steps to reproduce:** 

1. See the description (found by reading the code)

**Expected:** As described in the solution.

**Observed:** A volume such as "loud" or NaN was stored by a rebuild or the library and only failed at build time.

**Root cause:** Tones were stored unchecked.

**Fixes:** [FIX-0327](../FIX_LOG.md#fix-0327) (0.11.0-beta.4)

**Verified:** tests/test_api.py::test_a_tone_that_cannot_be_built_is_refused_up_front passed, and fails with the fix reverted (by pytest (the test fails on the old code))

**Resolved:** 2026-10-18 · **Closed:** _pending_

**Evidence:**

- code review of the whole codebase (six reviewers), confirmed by reading the code

**History:**

- 2026-10-18 — Open: reported
- 2026-10-18 — Fixed: commit c322940e56
- 2026-10-18 — Verified: its test passes and fails on the old code

## BUG-0338

**A tone change does not follow a sync correction made in the same rebuild**

| | |
|---|---|
| Detected | 2026-10-19 |
| Reported by | Claude, while adding tone-change time editing |
| Found in | 0.11.0-beta.4 |
| Build / commit | _pending_ |
| Severity | Medium |
| Priority | P3 |
| Status | Verified |

Tone change times are stored in the chart's clock and used by the build verbatim, while the notes move with the pending tempo/anchor corrections. The score draws the change moved with its notes (warp(previewScale(t))), so the preview and the rebuild disagree.

**Steps to reproduce:** 

1. Project with a tone change at 6.0 s and first note at 2.0 s
2. Pending sync: first note +1 s (one anchor)
3. Apply and rebuild

**Expected:** The tone change at 7.0 s, still on its note, as the score showed it.

**Observed:** Built first note 3.0 s, tone change still 6.0 s (Playwright on an invented project, 2026-10-19).

**Root cause:** toneSetsForRebuild sends the stored chart times; gp_pipeline uses tone_changes without the per-chart warp.

**Fixes:** [FIX-0338](../FIX_LOG.md#fix-0338) (0.11.1-beta.1)

**Verified:** Playwright, invented GP5 + real rebuilds: a +1 s pending correction moved the first note 2.0 → 3.0 s and the tone change 6.0 → 7.0 s (XML 6.980); per-track, the Bass with no correction kept 6.0 s (by the developer (Playwright))

**Resolved:** 2026-10-19 · **Closed:** _pending_

**Evidence:**

- Playwright, invented GP5: drawn at 7.0 before the rebuild, built at 6.0 with notes moved +1.0 s
- Playwright, invented GP5 + real rebuilds: a +1 s pending correction moved the first note 2.0 → 3.0 s and the tone change 6.0 → 7.0 s (XML 6.980); per-track, the Bass with no correction kept 6.0 s

**History:**

- 2026-10-19 — Open: reported
- 2026-10-19 — In Progress: the maintainer asked for the fix
- 2026-10-19 — Fixed: commit a9ba28fe24
- 2026-10-19 — Verified: checked in the browser with real rebuilds

## BUG-0360

**Using a detected tone one by one listed every project tone as switchable, so a rebuild with 5 or more was refused**

| | |
|---|---|
| Detected | 2026-11-02 |
| Reported by | DrekAnon (GitHub issue #9) |
| Found in | 0.12.0-beta.1 |
| Build / commit | _pending_ |
| Severity | Medium |
| Priority | P2 |
| Status | Fixed |

In the Tones page, 'use' on a detected tone set the switchable tone list to every tone of the project; with five or more tones the rebuild was refused.

**Steps to reproduce:** 

1. Have four or more tones in a project
2. Tones → Detect tone → 'use' on a suggestion
3. Apply and rebuild

**Expected:** The chosen tone takes the place of the one it replaces; the rebuild goes through.

**Observed:** 422 'Rocksmith supports at most 4 switchable tones' (reproduced by a direct rebuild with five names).

**Root cause:** applyOneTone in web/app.js assigned toneNames = jobTones.map(t => t.key).

**Fixes:** [FIX-0359](../FIX_LOG.md#fix-0359) (0.12.0-beta.2)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-11-02 · **Closed:** _pending_

**History:**

- 2026-11-02 — Open: reported
- 2026-11-02 — Fixed: commit 38e0303d1f

## BUG-0361

**A Bass chart with no tones of its own took the song's guitar tones (a guitar amp on the bass)**

| | |
|---|---|
| Detected | 2026-11-02 |
| Reported by | DrekAnon (GitHub issue #9) |
| Found in | 0.12.0-beta.1 |
| Build / commit | _pending_ |
| Severity | Medium |
| Priority | P2 |
| Status | Verified |

A Bass arrangement with no tone set of its own took the song-level tones; after 'Apply best' those are the detected guitar tones, so the bass chart shipped with a guitar amp as its base tone.

**Steps to reproduce:** 

1. A GP project with a Bass chart (alone or beside a guitar)
2. Tones → Detect tone → Apply best → Apply and rebuild

**Expected:** The bass keeps a bass tone (its own, the project's bass tones or the standard one).

**Observed:** The Bass chart's tonebase is the guitar Lead preset.

**Root cause:** GpJobSpec.tones_for falls back to the song's set for every chart, and every chart received all the project's gear.

**Fixes:** [FIX-0360](../FIX_LOG.md#fix-0360) (0.12.0-beta.2)

**Verified:** test: regression tests passed 2026-11-02 (by the developer (pytest))

**Resolved:** 2026-11-02 · **Closed:** _pending_

**Evidence:**

- 2026-11-02: tests/test_song_end.py and test_the_bass_never_takes_the_songs_guitar_tones pass; full suite green

**History:**

- 2026-11-02 — Open: reported
- 2026-11-02 — Fixed: commit 38e0303d1f
- 2026-11-02 — Verified: regression test passed 2026-11-02

## BUG-0367

**The tone collection scan stopped at the first folder or file it could not open (PermissionError), leaving the list at the artists before it**

| | |
|---|---|
| Detected | 2026-11-02 |
| Reported by | DrekAnon (GitHub issue #15) |
| Found in | 0.10.0-beta.2 |
| Build / commit | _pending_ |
| Severity | Medium |
| Priority | P2 |
| Status | Fixed |

Reading the dlc folder for the tone collection stopped with 'PermissionError: [WinError 5] Access is denied' at the first folder or file it could not open; the files are read in name order, so the collection kept only the artists before it (A to T in the report).

**Steps to reproduce:** 

1. Tone builder → Tones of your songs → Read the folder, on a dlc folder holding something without read permission

**Expected:** Every readable song listed; what could not be read counted.

**Observed:** 'The scan failed: PermissionError: [WinError 5] Access is denied'; artists only from A to T.

**Root cause:** _psarcs used Path.rglob + is_file and scan called stat() unguarded; a refused entry raised out of the whole scan.

**Fixes:** [FIX-0366](../FIX_LOG.md#fix-0366) (0.12.0-beta.3)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-11-02 · **Closed:** _pending_

**History:**

- 2026-11-02 — Open: reported
- 2026-11-02 — Fixed: commit f33821321e

## BUG-0368

**The tone detection proposed guitar tones only, so a bass chart could be given a guitar amp from it**

| | |
|---|---|
| Detected | 2026-11-02 |
| Reported by | DrekAnon (GitHub issue #16) |
| Found in | 0.12.0-beta.2 |
| Build / commit | _pending_ |
| Severity | Medium |
| Priority | P2 |
| Status | Fixed |

With a bass arrangement, 'Detect tone' listed Lead and Rhythm guitar tones only; nothing was proposed for the bass, and 'use' on a guitar tone while the bass's own tones were on screen put a guitar amp on the bass.

**Steps to reproduce:** 

1. A project with a Bass chart → Tones → Detect tone
2. Untick 'Same tones on every track', pick the Bass tab, press 'use' on a detected tone

**Expected:** Bass tones proposed for the bass; a guitar tone never applied to the bass.

**Observed:** Only Lead/Rhythm guitar candidates; the guitar tone went on the bass.

**Root cause:** detect_tones analysed the guitar stem only and ranked the guitar libraries; the 'use' buttons wrote into whichever tone set was on screen, the Bass's included.

**Fixes:** [FIX-0367](../FIX_LOG.md#fix-0367) (0.12.0-beta.3)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-11-02 · **Closed:** _pending_

**History:**

- 2026-11-02 — Open: reported
- 2026-11-02 — Fixed: commit 8340afd106

## BUG-0371

**The bass tones the tone detection proposed were always distortion-oriented, a clean bass included**

| | |
|---|---|
| Detected | 2026-11-03 |
| Reported by | DrekAnon (GitHub issue #16) |
| Found in | 0.12.0-beta.3 |
| Build / commit | _pending_ |
| Severity | Low |
| Priority | P3 |
| Status | Fixed |

With a bass in the recording, 'Detect tone' ranked the four bass presets by the gain the guitar analyzer read on the separated bass; the reporter only ever saw distortion-oriented bass tones first, a clean bass included.

**Steps to reproduce:** 

1. A project with a Bass chart and a clean bass in the recording → Tones → Detect tone
2. Look at the order of 'Bass — similar tones'

**Expected:** A clean bass not handed a growl/overdrive first; the bass tones not presented as measured when the measure cannot tell them apart.

**Observed:** A growl or overdrive tone first, with a match %, whatever the bass sounded like.

**Root cause:** The guitar analyzer's gain (crest of the RMS envelope, spectral contrast, flatness, ZCR — calibrated on guitar) reads every bass alike: measured on synthesized bass lines (clean, compressed, growl, overdrive, distortion; eighths, quarters, a mixed riff), 0.43-0.54 for all, between the Growl (0.40) and Overdrive (0.62) fingerprints.

**Fixes:** [FIX-0370](../FIX_LOG.md#fix-0370) (0.12.0-beta.5)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-11-03 · **Closed:** _pending_

**History:**

- 2026-11-03 — Open: reported
- 2026-11-03 — Fixed

## BUG-0377

**Guitar charts took the song's bass tones (a bass amp as their tone)**

| | |
|---|---|
| Detected | 2026-11-04 |
| Reported by | code review (Claude, on the maintainer's request), 2026-11-04 |
| Found in | 0.12.0-beta.6 |
| Build / commit | _pending_ |
| Severity | Medium |
| Priority | P3 |
| Status | Fixed |

With only a bass preset "used" from the tone detection, the song's tone list was that bass tone; a guitar chart with no base named shipped with it (the manifest takes the first tone). A Bass with its own set and no base could likewise start on a guitar tone.

**Steps to reproduce:** 

1. Detetar tom
2. "usar" on a bass preset only
3. rebuild

**Expected:** The guitar charts keep a guitar tone (DLC Builder's default when there is none).

**Observed:** Lead/Combined carry the Bass_ amp tone.

**Root cause:** _tone_setup filtered the song's tones only for the Bass chart (GitHub issue #9), never for the guitar charts.

**Fixes:** [FIX-0376](../FIX_LOG.md#fix-0376) (0.12.0-beta.7)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-11-04 · **Closed:** _pending_

**History:**

- 2026-11-04 — Open: reported
- 2026-11-04 — Triaged: code review 2026-11-04; FIX-0376 (f56b44e)
- 2026-11-04 — In Progress: code review 2026-11-04; FIX-0376 (f56b44e)
- 2026-11-04 — Fixed: code review 2026-11-04; FIX-0376 (f56b44e)

## BUG-0383

**One odd CDLC manifest ended the whole tone-collection scan**

| | |
|---|---|
| Detected | 2026-11-04 |
| Reported by | code review (Claude, on the maintainer's request), 2026-11-04 |
| Found in | 0.12.0-beta.6 |
| Build / commit | _pending_ |
| Severity | Medium |
| Priority | P3 |
| Status | Fixed |

A null knob value, a number where the descriptors go or Entries as a list raised out of read_psarc_tones (outside its try), so the whole scan ended in "error" — the failure GitHub issue #15 fixed for folders.

**Steps to reproduce:** 

1. a dlc folder with one CDLC whose manifest has a null knob
2. Tons das tuas músicas → scan

**Expected:** That tone read or skipped, every other song listed.

**Observed:** The scan ends in error (reproduced).

**Root cause:** float(v) on knob values and list/dict assumptions outside the per-archive try; scan() had no try around read_psarc_tones.

**Fixes:** [FIX-0382](../FIX_LOG.md#fix-0382) (0.12.0-beta.7)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-11-04 · **Closed:** _pending_

**History:**

- 2026-11-04 — Open: reported
- 2026-11-04 — Triaged: code review 2026-11-04; FIX-0382 (995f7ba)
- 2026-11-04 — In Progress: code review 2026-11-04; FIX-0382 (995f7ba)
- 2026-11-04 — Fixed: code review 2026-11-04; FIX-0382 (995f7ba)

## BUG-0389

**A tone knob of NaN or infinity was stored and written into the manifest**

| | |
|---|---|
| Detected | 2026-11-04 |
| Reported by | code review (Claude, on the maintainer's request), 2026-11-04 |
| Found in | 0.12.0-beta.6 |
| Build / commit | _pending_ |
| Severity | Low |
| Priority | P3 |
| Status | Fixed |

Only a tone's volume was checked, so a NaN knob in a rebuild, the library or a tone swap was stored and the build wrote NaN into the manifest, which is not JSON.

**Steps to reproduce:** 

1. send a tone with a knob of NaN

**Expected:** 422.

**Observed:** 202 and a manifest with NaN.

**Root cause:** _pedal_from_dict converted knobs with float() and nothing more.

**Fixes:** [FIX-0388](../FIX_LOG.md#fix-0388) (0.12.0-beta.7)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-11-04 · **Closed:** _pending_

**History:**

- 2026-11-04 — Open: reported
- 2026-11-04 — Triaged: code review 2026-11-04; FIX-0388 (ceebaef)
- 2026-11-04 — In Progress: code review 2026-11-04; FIX-0388 (ceebaef)
- 2026-11-04 — Fixed: code review 2026-11-04; FIX-0388 (ceebaef)

## BUG-0433

**A tone from the game sounded far too distorted and metallic in Listen**

| | |
|---|---|
| Detected | 2026-12-20 |
| Reported by | the maintainer, testing a tone |
| Found in | 0.12.0-beta.17 |
| Build / commit | _pending_ |
| Severity | Medium |
| Priority | P2 |
| Status | Fixed |

The user's Lead (Marshall Plexi, Germanium Drive, Mod Delay, Studio EQ, Studio Chamber; Volume -19.5) came out of Listen as a square wave: 'muito distorcido e metálico. Não é natural'.

**Steps to reproduce:** 

1. Use a tone whose gear comes from the installed game (e.g. a Marshall Plexi with a drive pedal).
2. Press Listen.

**Expected:** A crunch amp that responds to how hard the notes are played; clean amps clean.

**Observed:** Peak/average 3.5 dB, half the samples against the output limiter; the Plexi alone 40-44 % THD at every input level; the Mod Delay wobbled the pitch by about 12 %.

**Root cause:** The WaveShaper cut its input at +-1 before the distortion curve while the game puts +12 dB in front of its distortions; the tone's Volume was never applied; the notes went in far hotter than a guitar through the game's cable; the output's safety clip had no oversampling; the Mod Delay's depth is a share of a 360 ms delay.

**Fixes:** [FIX-0427](../FIX_LOG.md#fix-0427) (0.12.0-beta.18)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-12-20 · **Closed:** _pending_

**Evidence:**

- 2026-12-20: the tone read from the user's project and rendered in the browser with the user's game: before peak/average 3.5 dB and 50 % at the limiter, after 6.9 dB and 16 %; amp-only THD tables before and after (clean 0 %, Plexi 40/19/0 % by note strength).

**History:**

- 2026-12-20 — Open: reported
- 2026-12-20 — Fixed: fixed with tests and a browser check

## BUG-0435

**In Listen the project's Rhythm was about 25 dB quieter than its Lead, and a louder in-game Volume played quieter**

| | |
|---|---|
| Detected | 2026-12-20 |
| Reported by | the maintainer, with recordings of Listen |
| Found in | 0.12.0-beta.17 |
| Build / commit | _pending_ |
| Severity | Medium |
| Priority | P2 |
| Status | Fixed |

Recordings of Listen: the Lead sat at -5 dBFS without moving (a wall of sound), the Rhythm about 25 dB under it and thin. The tone Volume was applied with the wrong sign by FIX-0427.

**Steps to reproduce:** 

1. A project with DLC Builder's default Lead and Rhythm tones and the game installed.
2. Press Listen on each tone card.

**Expected:** The two tones about as loud as their Volumes say (Lead 16.4 a little under Rhythm 18.6).

**Observed:** Rhythm about 25 dB quieter; the Lead pinned at the output limiter.

**Root cause:** The Volume is DLC Builder's scale (stored negated, higher = louder) and was taken off as a cut; and the game's clean and distorted gear differ by 20-25 dB on synthesized notes, because the absolute level of a guitar through the game's cable is unknown.

**Fixes:** [FIX-0428](../FIX_LOG.md#fix-0428) (0.12.0-beta.18)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-12-20 · **Closed:** _pending_

**Evidence:**

- 2026-12-20: the user's three recordings analysed (levels, octave balance, periodicity); after the fix, Lead -22.5 and Rhythm -20.4 dB RMS in the browser, neither at the limiter.

**History:**

- 2026-12-20 — Open: reported
- 2026-12-20 — Fixed: every tone measured and played at one loudness plus its Volume step

## BUG-0449

**Notes of a stretch between tone changes up to 40 ms off in the Wwise sound**

| | |
|---|---|
| Detected | 2026-12-21 |
| Reported by | Claude (AI coding assistant), while making the render faster |
| Found in | 0.12.0-beta.20 |
| Build / commit | _pending_ |
| Severity | Medium |
| Priority | P2 |
| Status | Verified |

The delay the effects add was measured on each stretch between tone changes by itself; on a short one of evenly spaced notes it could be misread and the stretch sounded early.

**Steps to reproduce:** 

1. Open a project with several tone changes, with Wwise 2013 installed and a tone in Testar tom.
2. Listen to the notes over the recording.

**Expected:** Every note sounds where it is drawn.

**Observed:** The notes of some stretches sound up to 40 ms early.

**Root cause:** renderLagSamples ran on every part: few attacks, evenly spaced, let a later lag win.

**Fixes:** [FIX-0440](../FIX_LOG.md#fix-0440) (0.12.0-beta.21)

**Verified:** 2026-12-21: Playwright on an invented two-chart, two-tone project against a fake Wwise that delays by 240 samples: the old page read 2064 samples on one of 14 renders and drew its notes at 17.98 / 19.96 / 21.96 s instead of 18 / 20 / 22; now all four renders read 240 and every note sits on its time. Not heard with a real Wwise. (by Claude (AI coding assistant))

**Resolved:** 2026-12-21 · **Closed:** _pending_

**Evidence:**

- 2026-12-21: reproduced on the invented project (lags 240 and 2064 for the same delay).

**History:**

- 2026-12-21 — Open: found
- 2026-12-21 — Fixed: see FIX-0440
- 2026-12-21 — Verified: manual check

## BUG-0450

**The Wwise render never got past 0 of 3 tracks and Play stayed grey**

| | |
|---|---|
| Detected | 2026-12-21 |
| Reported by | the maintainer (screenshot) |
| Found in | 0.12.0-beta.20 |
| Build / commit | a897505 |
| Severity | High |
| Priority | P1 |
| Status | Verified |

Opening a 5-minute song with three tracks, Play stayed grey at 0 of 3 tracks and never advanced. Introduced on main after beta 20 with the render of every chart ahead; in no published version.

**Steps to reproduce:** 

1. With Wwise 2013 and a tone in Testar tom, started with start.bat, open a project with three tracks and several tones.

**Expected:** The tracks get ready and Play comes back.

**Observed:** 0 of 3 for minutes.

**Root cause:** Reproduced here: every tone of two charts was requested at once, which took all six connections the browser opens to a server; the heartbeat could not go out and the 15 s watchdog shut the server down. Not proven on the maintainer's PC, where two WwiseCLI at once, or a WwiseCLI whose time limit could not end it, may have played a part; all three are gone.

**Fixes:** [FIX-0441](../FIX_LOG.md#fix-0441) (0.12.0-beta.21)

**Verified:** 2026-12-21: the maintainer, with a real Wwise 2013 on Windows, on main at b0ee65f: it works. (by the maintainer)

**Resolved:** 2026-12-21 · **Closed:** _pending_

**Evidence:**

- 2026-12-21: the maintainer's screenshot at 0 of 3.
- 2026-12-21: Playwright, an invented 5-minute project of three charts and four tones, a fake Wwise, the 15 s watchdog on. Before: 8 requests at once, no heartbeat got through, 0 of 3 for 28 s, the server gone. After: never more than one request, 13 heartbeats in 46 s, Play free after 16 s, a chart picked midway goes first, all three ready, the server still up. Not run with a real Wwise.

**History:**

- 2026-12-21 — Open: reported
- 2026-12-21 — Fixed: see FIX-0441; to be confirmed with a real Wwise
- 2026-12-21 — Verified: confirmed by the maintainer with a real Wwise

## BUG-0451

**Play stayed grey: the notes for the Wwise render took minutes to prepare**

| | |
|---|---|
| Detected | 2026-12-21 |
| Reported by | the maintainer (diagnostic report) |
| Found in | 0.12.0-beta.20 |
| Build / commit | e63573e |
| Severity | High |
| Priority | P1 |
| Status | Verified |

The page stayed at 'A preparar esta pista no Wwise' and the log showed no render at all. The slowness was already in the published version, where it only made the render start late.

**Steps to reproduce:** 

1. With Wwise 2013, open a long song with many notes in one tone.

**Expected:** The render starts within seconds.

**Observed:** Nothing reaches the server for minutes.

**Root cause:** The dry notes of a part were scheduled in one OfflineAudioContext, which goes through every note for every block of 128 samples: the time grows with the square of the part's length (120 s of notes: 26 s).

**Fixes:** [FIX-0442](../FIX_LOG.md#fix-0442) (0.12.0-beta.21)

**Verified:** 2026-12-21: the maintainer, with a real Wwise 2013 on Windows, on main at b0ee65f: it works. (by the maintainer)

**Resolved:** 2026-12-21 · **Closed:** _pending_

**Evidence:**

- 2026-12-21: the maintainer's report, with no 'tone render' line in rockforge.log.
- 2026-12-21: Playwright with a fake Wwise, an invented 5-minute project of three charts of 3000 notes in one tone: before, still 'A preparar esta pista no Wwise' after 40 s with no request sent (what the maintainer saw); after, the request goes out at 4.8 s and Play is free at 8.5 s. The samples compared with the old way: equal, but for four notes one sample apart. Not run with a real Wwise.

**History:**

- 2026-12-21 — Open: reported
- 2026-12-21 — Fixed: see FIX-0442; to be confirmed with a real Wwise
- 2026-12-21 — Verified: confirmed by the maintainer with a real Wwise

## BUG-0458

**A chart with no tone of its own is not heard through Wwise**

| | |
|---|---|
| Detected | 2026-12-22 |
| Reported by | the user |
| Found in | 0.12.0-beta.21 |
| Build / commit | cd423ee |
| Severity | Medium |
| Priority | P2 |
| Status | Verified |

A project with only the default tones played the score with the plain voice, even with the player's Wwise there. A bass in a project with only guitar tones was heard through a guitar tone.

**Steps to reproduce:** 

1. Have Wwise 2013
2. Open a project with no tones
3. Play the notes

**Expected:** The notes go through the default tone the chart is built with.

**Observed:** The plain voice.

**Root cause:** The page only knew the project's own tones; the default ones existed only in the build.

**Fixes:** [FIX-0449](../FIX_LOG.md#fix-0449) (0.12.0-beta.22)

**Verified:** manual: Playwright on a local server (by the developer (Playwright))

**Resolved:** 2026-12-22 · **Closed:** _pending_

**Evidence:**

- 2026-12-22: Playwright with the Wwise render faked (PT 1440 / EN 760 px): Combo+Bass and Lead+Rhythm+Bass projects with no tones asked for the Plexi, the AD50 and the Eden, one render each.

**History:**

- 2026-12-22 — Open: reported with a screenshot
- 2026-12-22 — Fixed: commit 523f2fd158
- 2026-12-22 — Verified: Playwright 2026-12-22

## BUG-0468

**"Read the answer" seems to do nothing with a pasted tone answer**

| | |
|---|---|
| Detected | 2026-12-23 |
| Reported by | the user |
| Found in | 0.12.0-beta.22 |
| Build / commit | _pending_ |
| Severity | Medium |
| Priority | P2 |
| Status | Verified |

An AI answer pasted under Tones, From a text, whose opening brace sat outside its ```json block was refused, and the refusal was drawn under the paste box, where it may be off the screen.

**Steps to reproduce:** 

1. Tones, From a text
2. Paste an answer whose first { comes before the ```json line
3. Press "Read the answer"

**Expected:** The tones are shown, or the reason they are not.

**Observed:** Nothing seemed to happen.

**Root cause:** extract_plan looked for the object only whole inside the fence or in the untouched text; the result was never brought into view.

**Fixes:** [FIX-0460](../FIX_LOG.md#fix-0460) (0.12.0-beta.23)

**Verified:** 2026-12-23: tests/test_tone_plan.py passed (its new cases fail without the change); in the browser (PT 1440 px, EN 760 px) an answer shaped like the user's was read and the result, or the refusal, scrolled into view. (by Claude (AI coding assistant))

**Resolved:** 2026-12-23 · **Closed:** _pending_

**Evidence:**

- 2026-12-23: tests/test_tone_plan.py passed (its new cases fail without the change); in the browser (PT 1440 px, EN 760 px) an answer shaped like the user's was read and the result, or the refusal, scrolled into view.

**History:**

- 2026-12-23 — Open: reported by the user with the answer
- 2026-12-23 — Fixed: commit b9f1243bde
- 2026-12-23 — Verified: 2026-12-23: tests/test_tone_plan.py passed (its new cases fail without the change); in the browser (PT 1440 px, EN 760 px) an answer shaped like the user's was read and the result, or the refusal, scrolled into view.

## BUG-0469

**A tone applied to one track is also played by the tracks with no tone chosen**

| | |
|---|---|
| Detected | 2026-12-23 |
| Reported by | the user |
| Found in | 0.12.0-beta.22 |
| Build / commit | _pending_ |
| Severity | Medium |
| Priority | P2 |
| Status | Verified |

Applying an AI answer that names only the LEAD put its tone on every chart that named none.

**Steps to reproduce:** 

1. A project with several tracks and no tones of its own
2. Apply an answer that names only the LEAD
3. Build

**Expected:** Only the LEAD plays the new tone.

**Observed:** Every track plays it.

**Root cause:** A chart whose set names no tone took the first tone of the project; the LEAD's tone became that first one.

**Fixes:** [FIX-0461](../FIX_LOG.md#fix-0461) (0.12.0-beta.23)

**Verified:** 2026-12-23: tests/test_bass_arrangement.py passed; in the browser (PT 1440 px, EN 760 px) an answer for the LEAD applied to an invented Lead + Rhythm + Bass project left the other two on the standard tone, and the PSARC built from it carries the new tone on the Lead only. (by Claude (AI coding assistant))

**Resolved:** 2026-12-23 · **Closed:** _pending_

**Evidence:**

- 2026-12-23: tests/test_bass_arrangement.py passed; in the browser (PT 1440 px, EN 760 px) an answer for the LEAD applied to an invented Lead + Rhythm + Bass project left the other two on the standard tone, and the PSARC built from it carries the new tone on the Lead only.

**History:**

- 2026-12-23 — Open: reported by the user
- 2026-12-23 — Fixed: commit 6909cd32c3
- 2026-12-23 — Verified: 2026-12-23: tests/test_bass_arrangement.py passed; in the browser (PT 1440 px, EN 760 px) an answer for the LEAD applied to an invented Lead + Rhythm + Bass project left the other two on the standard tone, and the PSARC built from it carries the new tone on the Lead only.

## BUG-0470

**The AI answers for every track when the user named only one**

| | |
|---|---|
| Detected | 2026-12-23 |
| Reported by | the user |
| Found in | 0.12.0-beta.22 |
| Build / commit | _pending_ |
| Severity | Medium |
| Priority | P2 |
| Status | Verified |

The passages in 'Where each guitar is heard clearly' were only a hint: the request listed every track and the answer's tones for all of them were taken.

**Steps to reproduce:** 

1. Write only LEAD: 0:45–1:02 in the box
2. Ask the AI, or paste its answer

**Expected:** Tones for the LEAD only.

**Observed:** Tones for every track.

**Root cause:** Neither the request nor the reading of the answer looked at which tracks the notes name.

**Fixes:** [FIX-0462](../FIX_LOG.md#fix-0462) (0.12.0-beta.23)

**Verified:** 2026-12-23: tests/test_tone_plan.py and the tone tests of tests/test_api.py passed (the new cases fail without the change); in the browser (PT 1440 px, EN 760 px), with only LEAD in the box, an answer with tones for LEAD and RHYTHM gave the LEAD's only, said what was left out, and applying it left the other two tracks as they were. No AI service was contacted. (by Claude (AI coding assistant))

**Resolved:** 2026-12-23 · **Closed:** _pending_

**Evidence:**

- 2026-12-23: tests/test_tone_plan.py and the tone tests of tests/test_api.py passed (the new cases fail without the change); in the browser (PT 1440 px, EN 760 px), with only LEAD in the box, an answer with tones for LEAD and RHYTHM gave the LEAD's only, said what was left out, and applying it left the other two tracks as they were. No AI service was contacted.
- 2026-12-23: the user, on their own PC with main: "Já funciona".

**History:**

- 2026-12-23 — Open: reported by the user
- 2026-12-23 — Fixed: commit cfefff86ad
- 2026-12-23 — Verified: 2026-12-23: tests/test_tone_plan.py and the tone tests of tests/test_api.py passed (the new cases fail without the change); in the browser (PT 1440 px, EN 760 px), with only LEAD in the box, an answer with tones for LEAD and RHYTHM gave the LEAD's only, said what was left out, and applying it left the other two tracks as they were. No AI service was contacted.

## BUG-0475

**A default tone cannot be edited: it is not in the tone editor's list**

| | |
|---|---|
| Detected | 2026-12-26 |
| Reported by | the user |
| Found in | 0.13.0-beta.1 |
| Build / commit | _pending_ |
| Severity | Medium |
| Priority | P2 |
| Status | Fixed |

The Tones page shows and plays the default tone of each track, but the tone editor's list did not have it, so there was no way to start from it.

**Steps to reproduce:** 

1. Open a project with no tones of its own
2. Tones → Create / edit tones

**Expected:** The default tones are in the list and can be edited.

**Observed:** The list says there are no tones yet.

**Root cause:** The tone editor listed only the project's own tones; the standard ones are not in the project.

**Fixes:** [FIX-0467](../FIX_LOG.md#fix-0467) (0.13.0-beta.2)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-12-26 · **Closed:** _pending_

**Evidence:**

- 2026-12-26, Playwright on invented projects (Lead + Rhythm + Bass, and a single Lead; PT 1440 / EN 760 px): the old page's list read only 'Ainda sem tons'; now it has the three standard tones, opening one changes nothing and loads the same gear, saving the Lead's changed only the Lead, the Bass's only the Bass, removing the copy went back to the standard one, undo and redo worked, no page errors. A real build wrote the edited Rhythm tone on the Rhythm alone, with a clean PSARC check. Not heard in game.

**History:**

- 2026-12-26 — Open: reported by the user
- 2026-12-26 — Fixed: commit 8632016482

## BUG-0478

**Reading a large dlc folder with subfolders seems to hang**

| | |
|---|---|
| Detected | 2026-12-29 |
| Reported by | CustomsForge forum user |
| Found in | _pending_ |
| Build / commit | _pending_ |
| Severity | Medium |
| Priority | P2 |
| Status | Fixed |

The scan of the dlc folder (Settings, and the tones of your songs) struggles or hangs with a large collection in subfolders.

**Steps to reproduce:** 

1. Have a dlc folder with thousands of songs in subfolders
2. Read the dlc folder

**Expected:** The scan moves on at a steady pace and the app answers.

**Observed:** The scan slows down until it seems stopped.

**Root cause:** The whole collection (tens of MB for thousands of songs) was written every 25 archives, and parsed and sorted again each time the page asked how the scan was going, so the time grew with the square of the library and every other request waited.

**Fixes:** [FIX-0470](../FIX_LOG.md#fix-0470) (0.13.0-beta.4)

**Verified:** _pending_ (by _pending_)

**Resolved:** 2026-12-29 · **Closed:** _pending_

**Evidence:**

- 2026-12-29, invented libraries in subfolders on this Linux machine. 4000 songs: before, 3499 read after 65.5 s and other requests took 0.18 s (median) to 0.85 s; now done in 8.1 s, other requests 0.007 s (median). 12000 songs through the pages with Playwright (tones list, PT 1440 px; AppID in Settings, EN 760 px): 22 s, the progress moving all along, no page errors. Not run on Windows nor on the reporter's folder, so it is not confirmed to be all of what they see.

**History:**

- 2026-12-29 — Open: reported on the CustomsForge forum
- 2026-12-29 — Fixed: commit 31322fbf2b
