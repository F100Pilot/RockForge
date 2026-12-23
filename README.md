# <img src="assets/rockforge-256.png" alt="" width="44" valign="middle"> RockForge

**English** · [Português](README.pt.md)

Turn a **Guitar Pro file** — or a PDF or picture of a tab, or a Songsterr link — and the song's
**recording** into a **Rocksmith 2014 custom song (CDLC)**: a playable `.psarc` and a DLC Builder
project. **Beta**: ready to use, still being tested before 1.0.
Line the notes up with the recording by ear, edit notes, tones and lyrics, and install the
song in the game with one click.

[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)
[![Latest version (beta)](https://img.shields.io/github/v/release/F100Pilot/RockForge?include_prereleases)](https://github.com/F100Pilot/RockForge/releases)
[![CI](https://github.com/F100Pilot/RockForge/actions/workflows/ci.yml/badge.svg)](https://github.com/F100Pilot/RockForge/actions/workflows/ci.yml)

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-PayPal-0070ba?style=for-the-badge&logo=paypal&logoColor=white)](https://paypal.me/F100Pilot)

[![RockForge playing a song: the 3D note highway over the score — click for the full tutorial video](docs/media/demo-en.webp)](docs/media/tutorial-en.mp4)

▶ **[Watch the tutorial](docs/media/tutorial-en.mp4)** (9 min, captions and chapters): every page of the app, from a Guitar Pro file to the song installed in the game.

## Features

- **Reads Guitar Pro 3, 4, 5 and 7/8 (`.gp`)** exactly: notes, frets, techniques (bends, slides,
  hammer-ons/pull-offs, palm mute, harmonics, vibrato, ties), capo, tempo changes, sections and
  lyrics. Repeats, voltas and D.S./D.C. jumps are played in order.
- **No Guitar Pro file?** Import the tab from a **Songsterr** link (with the per-bar video timings
  people marked there, or the tab's own tempo map), or convert a **PDF or picture** of the tab with
  [PDF-to-GP5](https://github.com/F100Pilot/PDF-to-GP5).
- **The recording**: your audio file, the audio inside a Guitar Pro 8 file, or the audio of a
  YouTube video.
- **Both outputs, always**: a native, playable **`.psarc`** and a **DLC Builder** project (`.rs2dlc`
  + Song2014 XML + audio + cover), so you can finish or adjust the song in DLC Builder.
- **Lead, Rhythm, Combo, Bass and alternate arrangements**, each synced on its own and named as the
  game names them. A 4- or 5-string bass track becomes the Bass chart (low tunings at A220 if you
  want). Two Guitar Pro tracks can be **merged into one chart**, in the bars you choose.
- **Sync you check by ear**: a *Simple* mode with a four-step guide and an **example project** to
  learn on; song start, a BPM stretch, "Fix from here" (pin a note, measure the tempo from there
  on), tap the bars while the song plays, drag notes or whole passages, align a bar, set a bar's
  tempo. To see where tab and recording differ: the recording's attacks and level bars over the
  score, a metronome on the chart's beats, and an experimental automatic sync. Guitar Pro 8 sync
  points and Songsterr's bar times are used directly.
- **Edit on the score**: frets, techniques, bend and slide shapes, insert, delete or drag notes,
  copy and paste, move notes between two charts shown one above the other, sections, fret-hand
  positions (FHPs). Undo and redo everything; unsaved edits are kept if the page closes.
- **Listen and look**: A–B loop and slower playback; the full mix, a separated instrument (Demucs)
  or each chart synthesized on its own; a fretboard that can show every note of the tuning; a
  **3D note highway** in the style of Rocksmith.
- **Play along (experimental)**: plug in the guitar (Real Tone Cable) and see each note and chord
  marked in time, late, wrong or missed.
- **Tones** with the game's amps, cabinets and pedals; tone changes during the song, per track; a
  tone suggested for each part; an approximate preview; a tone library; the tones
  of the songs you already own, read from your `dlc` folder.
- **Tones with AI**: ask Claude, GPT, Gemini, OpenRouter or a model on your computer (Ollama) for
  the song's tones, for the tracks you choose, or paste the answer of any assistant; you review
  them before applying.
- **Lyrics** from the Guitar Pro file, LRCLIB or the recording (WhisperX), synced to the voice and
  editable word by word, also beside the score.
- **Cover, album and year** looked up online (iTunes, MusicBrainz), from any image link or pasted.
- **A version without one instrument**: a backing track without the separated bass (or guitar,
  vocals…), to play that part yourself.
- **Dynamic difficulty**, chord fingering, hand shapes, linked notes and arpeggios in the native
  `.psarc`.
- **Check the `.psarc`** against the faults that made the game crash before, **install it** in the
  game's `dlc` folder with one click, and choose the AppID it uses.
- **Back to Guitar Pro**: write the corrected tempos into a copy of your file, or export the edited
  chart as a new GP5. Reload an edited Guitar Pro file without redoing the sync.
- **Projects**: save a whole project in one file (`.rfproj`) to move or share it, keep a copy of each
  song in your **Google Drive** folder (or another) by itself, create an album
  at once (batch), go back to the previous version after a rebuild.
- **Portuguese and English** interface. Runs on your computer. Your files stay there, unless you turn on the
  backup to a Google Drive folder; only if you ask an AI
  does the request leave it, and the recording only if you tick it.

| | |
|---|---|
| ![Projects page](docs/media/home-en.webp) | ![A project: its cover, progress and six blocks](docs/media/project-en.webp) |
| ![The Sync screen: the score over the recording's waveform, with the tools on the right](docs/media/score-en.webp) | ![3D note highway](docs/media/highway-en.webp) |
| ![The Tones screen](docs/media/tones-en.webp) | ![The Game screen: the checklist and Install in the game](docs/media/export-en.webp) |
| ![Tones with AI: write where the lead is heard and ask only for its tones](docs/media/tones-ai-en.webp) | ![What the AI answered: each tone and where it comes in, to review before applying (example answer)](docs/media/tones-ai-plan-en.webp) |
| ![New project: a track for each arrangement](docs/media/new-en.webp) | ![Settings](docs/media/settings-en.webp) |

### Tutorial video

[tutorial-en.mp4](docs/media/tutorial-en.mp4) — made with an invented song, every step on screen with a caption:

| | |
|---|---|
| 0:03 | The home page |
| 0:25 | New project: file, tracks, recording, details |
| 1:14 | The project’s centre: progress, the six blocks, Simple and Advanced, the neck |
| 1:57 | The score and the player: tracks, loop, sound, view |
| 2:48 | Sync: start, BPM, "Fix from here", drag, automatic, marking a track |
| 4:01 | Notes: edit, move, add, sections, two tracks |
| 4:35 | The 3D highway and the fretboard |
| 5:20 | Tones |
| 5:49 | Tones with AI: choose the assistant, ask for one track only, review and apply |
| 6:52 | Lyrics and cover |
| 7:19 | Build |
| 7:47 | Game: check, install, download, export |
| 8:16 | Settings and batch (album) |

## What it does not do

- **It does not transcribe audio into notes.** The notes come from a tab (Guitar Pro, Songsterr,
  PDF). Automatic transcription was measured at about one note in three on real songs, so it is not
  offered.
- **Sync is checked by you.** The tools make it quick, but you confirm each track by ear.
- **Guitar Pro 6** (`.gpx`) files are not supported — export them as GP5 or GP7. A 6-string bass
  is charted as a guitar (a Rocksmith bass has four strings; a 5-string one is folded onto four).
- Tones are chosen from the game's gear by character; the real amp of a recording is not
  identified.

## Get started

**Windows — the installer (easiest)**

1. Download `RockForge-<version>-Setup.exe` (or the portable `.zip`) from
   [Releases](https://github.com/F100Pilot/RockForge/releases) — currently a **beta**.
2. Run it. The installer is not code-signed, so Windows SmartScreen may warn: *More info* →
   *Run anyway*. `SHA256SUMS.txt` beside it lets you check the download.
3. Open RockForge from the Start menu. It opens in its own window; no Python, and ffmpeg is
   included.

The installed version covers the whole Guitar Pro → CDLC path. The **extra components** —
importing a **PDF/picture** of the tab, the **detection** features (stems, lyrics, tone, *Fix from
here*) and downloading a **YouTube** video's audio — are installed by the app itself: tick them in
the installer (on by default) or click *Install now* on the home page. RockForge downloads a
Python 3.11 of its own with those packages (about 1 GB, or 3 GB with an NVIDIA GPU) into a folder
that touches nothing else. The app also tells you when a new version is out.

**What you need in both cases**

- For a **playable `.psarc`**: **Wwise** 2019, 2021, 2022 or 2023, installed with the Audiokinetic
  Launcher (free, with an account; its licence does not allow shipping it with the app). Pick
  **2023.1** in the Launcher — the 2024/2025 it offers first will not do. RockForge finds it on any
  drive and warns on the home page while it is missing. Without it you still get the DLC Builder
  project.
- For the song to **appear in the game**: the CDLC patch (`D3DX9_42.dll`) in the Rocksmith 2014
  folder, as for any CDLC.

**Windows — from the source (every feature, updates itself)**

1. `git clone https://github.com/F100Pilot/RockForge.git` (or download the source zip; without Git
   it does not update itself).
2. Double-click `start.bat`. On every start it updates the code, looks for what is missing and
   downloads it: **Python 3.11**, Git, **ffmpeg** and Deno with Windows' winget, and the packages.
   The first run is several GB (stem/lyric/tone detection) and takes a while.
3. The app opens in a Chrome window with no address bar (the default browser without Chrome), at
   `http://localhost:8000`. Closing that window stops it.

**macOS / Linux**

```bash
python3.11 -m pip install -e ".[psarc]"          # add ml,lyrics for the detection features
ROCKFORGE_WORKER_MODE=inprocess python3.11 -m uvicorn rockforge.interfaces.api.app:app --port 8000
```

Then open `http://localhost:8000`. The full installation guide — the GPU, the standalone `.exe`,
Docker and every setting — is in the [technical documentation](docs/TECHNICAL.md).

## Documentation

| | English | Português |
|---|---|---|
| User guide | [GUIDE.en.md](docs/GUIDE.en.md) | [GUIA.md](docs/GUIA.md) |
| Tutorial video | [tutorial-en.mp4](docs/media/tutorial-en.mp4) | [tutorial-pt.mp4](docs/media/tutorial-pt.mp4) |
| Technical documentation (install, configuration, build, Docker) | [TECHNICAL.md](docs/TECHNICAL.md) | [TECNICO.md](docs/TECNICO.md) |
| What's new | [CHANGELOG.en.md](CHANGELOG.en.md) | [CHANGELOG.md](CHANGELOG.md) |
| Tests and the manual checks CI cannot do | [TESTING.md](TESTING.md) | |
| Design and constraints of every feature (for developers) | [CLAUDE.md](CLAUDE.md) | |
| Legal notice | [LEGAL.md](LEGAL.md) | [LEGAL.md](LEGAL.md) |

## Support the project

RockForge is free. If it saves you time, you can buy me a coffee:

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-PayPal-0070ba?style=for-the-badge&logo=paypal&logoColor=white)](https://paypal.me/F100Pilot)

Bug reports and ideas are welcome in [Issues](https://github.com/F100Pilot/RockForge/issues). See
[CONTRIBUTING.md](CONTRIBUTING.md).

## Licence and notices

- The code is under the [MIT licence](LICENSE). Third-party code and data keep their own licences
  ([THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).
- RockForge contains no songs and no Ubisoft content. Use it only with tabs and recordings you have
  the rights to use; distributing CDLC made from copyrighted recordings is unauthorised
  distribution. The terms of Songsterr, YouTube, LRCLIB and the cover services apply to whoever
  uses them. Full text: [LEGAL.md](LEGAL.md).
- Rocksmith is a trademark of Ubisoft Entertainment, and Guitar Pro of Arobas Music. This project
  is not affiliated with or endorsed by either.
