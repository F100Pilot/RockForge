# What's new

**Português:** [CHANGELOG.md](CHANGELOG.md)

The changes in each version. Every entry is also in Portuguese, in `CHANGELOG.md`.

## [Unreleased]

## [0.13.0 beta 4] — 2026-12-29

### Fixes

- **Reading a large dlc folder no longer seems to hang.** With thousands of songs the reading got slower and slower and RockForge stopped answering. A test collection of 12,000 songs in subfolders now takes about 20 seconds (it depends on the disk), and the app keeps answering. A subfolder that points at a folder above it no longer traps the reading either.

## [0.13.0 beta 3] — 2026-12-29

### Fixes

- **RockSniffer should now read songs with lyrics.** The lyrics' data inside the `.psarc` was missing fields and had empty ones, which made RockSniffer refuse the whole song. It now has the same fields as the game's own songs, and a song with no year carries 0 instead of nothing. Songs you already made need to be built again.

## [0.13.0 beta 2] — 2026-12-29

### Fixes

- **Port 8000 being in use no longer keeps RockForge from opening.** If another program is using it, RockForge opens on the next free port and says which. If a RockForge is already running, its page is opened instead of an error. A second one is never started, since it would spoil the first one's work. This goes for `start.bat` and the `.exe`. The browser keeps the preferences per address, so on another port they may show as new.
- **The standard tones can be edited.** They were missing from the list in "Create / edit tones". They are there now, under "Standard tones": open one, change what you like and, when you save, a copy of your own goes on the tracks that used it. The other tracks do not change, and the original stays available.
- **Sync corrections that cross are pointed out right away.** A notice above the score says the track and the times, with "Show the correction" and "Undo", and "Build" waits until it is solved. Before, you only found out when the build failed.
- **A build that fails no longer deletes your changes.** On the page of the failure, "Back to my changes" opens the previous version with everything you had changed. And the question that offers to recover saved changes now has a "Recover" button; it said "Remove".

## [0.13.0 beta 1] — 2026-12-23

### Changes

- **Backup of your songs to Google Drive.** In Settings → Backup you choose the Google Drive folder on this computer (or OneDrive's, Dropbox's, one on another disk) and RockForge keeps a copy of each song there after every build: the recording, the Guitar Pro file, the cover and every correction. On a new computer, or if you lose the work folder, "Restore the missing ones" brings everything back. You need the "Google Drive for desktop" program, which is what sends the files. It is off until you choose the folder.
- **Building and using it is faster.** Songs with many arpeggios build in less time, and the home page is only drawn again when something changes.
- **The AI keys leave the work folder, on Windows.** That folder is in Documents, which OneDrive may be sending to the cloud. The keys move to Windows' local app data by themselves, the first time they are needed. If OneDrive keeps your Documents, the safest is to create new keys and delete the old ones on the provider's site.

### Fixes

- **Security: somebody else's project could run code in RockForge.** A `.rfproj` file made for it put code in a pedal's knob, which ran when you opened that tone. Only numbers get in now, and such a file is refused. Update before importing other people's projects.
- **The NVIDIA card is used.** The command RockForge showed for installing the card's PyTorch changed nothing when the CPU-only build was already there. It is right now, and `start.bat` makes the swap by itself when it finds an NVIDIA card (about 2.5 GB, once). In the `.exe`, use "Reinstall" in the extra components, in Settings → Software.
- **The copy button copies only the command** in Settings → Software; it took the note after it as well, and the command failed.

## [0.12.0 beta 23] — 2026-12-23

### Changes

- **Each tone's name says which track plays it.** “LEAD · Main distortion” and “RHYTHM · Main distortion” instead of two equal names, on the cards, in the lists and on the score. The track changes by itself when you give the tone to another one, and a tone nothing uses says “No track”.
- **“From a text” is now called “Tones with AI”.** It is the tool that asks the AI for the tones, or reads the answer you paste.
- **Claude and GPT in "Ask the AI".** In Settings → Tones and AI you can now connect Claude or GPT with your own API key, besides OpenRouter, Gemini and Ollama. The API is paid separately from the subscription, and RockForge asks before each request.
- **The AI can hear the recording.** In Tones → Tones with AI, with an AI that hears audio (Gemini, some GPT and OpenRouter models), you can also send the separated guitar or the full recording. It is off by default and always asks first, because the music leaves your computer.
- **Tell the AI where each guitar is heard.** A new box takes the passages where the Lead and the Rhythm are heard on their own ("LEAD: 0:45–1:02"); set A and B in the player and press the track to write them. Tones are asked only for the tracks you write there; if the answer brings tones for others, they are left out and you are told.
- **The request carries what RockForge measured.** After "Detect tone", the distortion, the brightness and the low end of each section and of each of those passages go too, even when you copy the request to paste it elsewhere.
- **`start.bat` checks the dependencies on every start and downloads what is missing.** Nothing has to be installed first any more: if Python 3.11, Git, ffmpeg or Deno is missing it is installed with winget, and every package is looked for too, not only when the list changes. With no internet it warns and starts with what is there, as long as the essentials are installed. Windows may ask for permission during an install. Wwise is still yours to install.
- **`start.bat` opens RockForge in a window of its own**, with no tabs or address bar, when Chrome is installed. Without Chrome it opens in the default browser, as before.

### Fixes

- **A tone asked for one track stays on that track.** Applying an AI answer (or a suggestion) for the LEAD only made every other track with no tone chosen play that tone too. They now keep what they had, and the preview names them. A project already built that way is put right with “Build”. A track you had left with no tone chosen on purpose now uses the standard tone.
- **“Read the answer” shows what it did and accepts more answers.** RockForge takes you to the result, which was drawn under the box and could be off the screen. It also reads an answer whose first `{` was left outside the block or lost in the copy.
- **The PDF converter no longer upsets the other tools' install.** Installed on its own by `start.bat`, it brought a `numpy` version that stem separation and lyric detection do not accept. The next start puts the right version back.
- **`.m4a` recordings with no warnings when analysed.** RockForge converts them with ffmpeg before measuring attacks, tempo, tuning and tone, instead of using a reader that is going away. The results are the same.

## [0.12.0 beta 22] — 2026-12-22

### Changes

- **A new look and layout.** The project opens on a centre with the cover, the next step and six equal blocks: Sync, Notes, Tones, Lyrics, Cover and Game. Each block opens a screen of its own, with the score on the left and the tools on the right, as equal buttons; only the controls of the tool you picked show. The bar at the bottom jumps from one screen to another. No feature is gone, and "Simple / Advanced" still chooses how many tools show.
- **The score and the neck always fit on the screen.** With the audio bars, the metronome or another view on, or in a low window, everything shrinks a little to fit instead of cutting the neck off. With several views on in a small window, the extra views are what goes below.
- **"Mark as synced" sits beside the tracks' names**, over the score, in Sync.
- **Automatic sync is in Simple too**, in Sync, not only in Advanced. It is still experimental: listen to the result, and one Ctrl+Z takes it all back.
- **New project, Edit info, Batch and Settings use the screen's width.** The cards sit side by side, so there is no scrolling. Long explanations show two lines and open with a click. In Settings, the Rocksmith and Wwise folders and the AppID moved from General to **Game**, and the version and the bug report to **About**.
- **Even boxes.** Boxes side by side on those pages have the same height, fields on the same row line up, and on the tone cards the volume and the listen button sit on the same line from card to card.
- **Standard tones with "Listen".** A song with no tones of your own shows, in Tones, the ones the game will use, with the listen button.
- **3D highway only.** In View, "3D highway only" hides the score and the neck, and the highway takes all of the space. Pick a tool that needs the score and it shows again while you use it.
- **Lighter 3D highway.** It draws the notes together (less than half the draw calls per picture), asks for the laptop's faster graphics card, works out the glow at half the resolution and, when paused, costs nothing. Strings at rest no longer glow.
- **Lighter score.** Only the part of the song on the screen is drawn, not the whole song. Playing, scrolling, switching tracks and every correction cost less, and a project opens faster. The look and the tools are the same.
- **Measure performance**, in Settings → General: plays the open project's music for a few seconds in each configuration and gives a summary to copy. Nothing is sent.
- **Louder metronome.** The click is much louder at the same position, and its volume now goes twice as far, without breaking up.
- **One player on every screen**, with three menus: Loop, Sound and View. The switches that were under the score (fretboard, 3D highway, audio bars, legend, play along) moved to View.
- **"Apply and rebuild" is now called "Build"** and shows how many changes are waiting. When the build ends, you are back on the screen you were on.
- **The project's centre shows the guitar's neck while you listen to the song.** The play button there only had the time bar. Now there is a neck over it drawn like a real one (wood, frets, inlays), with the notes lighting up, the string vibrating and a ring announcing the next note.
- **Reduce effects**, in Settings → General → Appearance, takes away the transparencies and the glow.
- **Only the strings about to be played stand out.** On the fretboard and the 3D highway, the strings with notes in the next second and a half (or still ringing) are clearly visible and the others almost transparent, as in Rocksmith.
- **Arpeggios show the chord they make up.** When the single notes are a chord played one string at a time, its shape and name appear very faintly under them, on the fretboard and the 3D highway, and the name on the score too. RockForge finds them even when the tab does not mark them, with the notes one or two at a time; compared with 616 of the game's official charts, it finds about 8 in 10 of those marked there and also shows others that are not.
- **Those arpeggios go to the game too.** On a rebuild, the chord's shape now goes into the `.psarc` (and the DLC Builder project) even with no let ring in the tab; before, only those that had it went. The notes do not change. If a song does not come out well, turn off "Arpeggios in the game" in Game → Options.

### Fixes

- **"Mark as synced" always counts the first time.** After typing the Start or another value, the first click was lost.
- **Slides shown on strings that have none.** When a whole chord slid into one that does not use every string, the string left out "slid" to the next note on it, even bars later. Now a slide only goes to the note that comes right after it, with no rest between, and an open string never slides. It applies to projects built from now on: on one you already have, press Build.
- **The orange line that marks the end of each lyric line** no longer loses its colour while the music plays.
- **3D highway stutters while playing.** The graphics card had to prepare the effects in the middle of the song, because they were thrown away and made again. They are now ready when the highway opens.
- **The default tone goes through Wwise too.** A track with no tones of your own played with the plain voice; now you hear the standard tone it carries in the game, through Wwise if you have it. A bass in a project with only guitar tones is heard with the standard bass tone, as it is built.
- **3D highway in low, wide panels.** The stage no longer shows green corners, and the neck is drawn larger.
- **The BPM field can be typed into.** In Sync → BPM each key was applied at once: typing "94", the "9" became 25 and the rest was lost. Now the value is applied when you press Enter or leave the field.
- **Notices with a long file path no longer run off the screen.**


## [0.12.0 beta 21] — 2026-12-21

### Fixes

- **"Sync automatically" respects the corrections you already made by hand.** It used to move every bar again, including those you had already put right. Now those stay where you put them and only the bars between them are aligned. If a place comes out wrong, correct it and press again. Corrections still pending count, not those you already applied with a rebuild. To start from scratch, untick "Keep the corrections I already made by hand".
- **The automatic alignment fails less after a rest.** In test songs with no drums and with rests, some bars slipped by more than half a second; now they stay in place. The analysis takes about one second longer per song. Tested on synthesized songs only.
- **The notes' sound for Wwise is prepared in seconds.** Before reaching Wwise it was made in the browser in one go, and the time shot up with the number of notes: a dense song played in a single tone could take minutes, with nothing happening on screen.
- **Notes up to 40 ms early or late in the Wwise sound.** The delay the effects add was measured on each stretch between tone changes, and on a short one it could come out wrong. Now it is measured once per tone.
- **The start of the song no longer loses its correction.** With several corrections, the first beat could fall outside them by less than a thousandth of a second and go back to its old place; it happened on the tracks that follow the "Main track" and could happen in the rebuild.
- **The "preview" button under the score is now called "Notes only" and answers at once.** It played from the start of the song, with all of the intro's silence and the cursor standing still, and seemed to do nothing. Now it starts at the first note from the cursor, with the cursor moving and the same plucked-string sound as the other notes.
- **Choosing a position on the song's bar takes the score there.** With the music stopped, the cursor moved but the score stayed where it was, and you had to go and find it. Now it follows while you drag and ends with the cursor in the middle.

### Changes

- **The Wwise tones are ready sooner.** The render starts when the project opens, without waiting for the recording: the track on screen first, then the others behind it. Each tone is now a single render however many changes the song has. If Wwise gets stuck, it is stopped and tried again instead of being waited for without end.
- **Play waits for the tones.** With a tone chosen in "Preview tone", Play is grey when the project opens until Wwise has finished the track on screen, and says which tone and step it is on. If you go to a track that is not ready yet, that one goes first and Play waits for it. It waits again if you change the tone to hear. After you edit notes or the sync, Play stays available and you hear the plain sound until the new render is done. If a render fails, or if you untick "Notes", Play is available at once.
- **The panel beside the score can be collapsed.** The arrow at the top of Sync, Sections and Lyrics reduces the panel to a narrow strip and the score takes the room. Press the arrow or one of the tabs to open it again; the choice is remembered.
- **Scrollbars that match the app.** Those of the score, the pages and the lists were Windows' white ones; now they are dark, thin and rounded. The song's bar is cleaner too, and an open project no longer shows a second vertical bar beside it.

## [0.12.0 beta 20] — 2026-12-21

### Fixes

- **Repeated chords (a power chord played several times in a row, say) no longer have a tail.** In game the tails ran past the next chord, even at 100 %, though RockForge showed a gap. The game's own charts give these chords no sustain, and RockForge now does the same. A chord that needs its tail (vibrato, bend, slide, let ring) keeps it. Projects already made need a rebuild.

## [0.12.0 beta 19] — 2026-12-21

### New

- **Settings → Software checks by itself what used to stay "to confirm":** it asks the AI features' Python whether PyTorch is the GPU build and which card it sees; asks yt-dlp itself whether it has YouTube's challenge solver; and looks for Rocksmith in the Windows registry and the folders of every drive too, to see whether the CDLC patch is there. "Check again" asks once more. Only what still gives no answer (the game on another computer, say) stays "cannot be checked here".

## [0.12.0 beta 18] — 2026-12-21

### New

- **Lyrics from YouTube's subtitles:** on the Lyrics page, "Search YouTube's subtitles" lists the project's video (Songsterr's, or the one the audio came from) and those YouTube finds by the song's name; "Use" puts the lyrics in the editor with the subtitles' times, preferring subtitles written by people to automatic ones. Needs yt-dlp, the same that downloads the audio.
- **Lyrics language:** beside "Detect lyrics in the recording", choose the language or leave it on "Automatic".
- **The fps readout (Settings → Show fps) moves into the project's side panel**, under Export, as a small gauge with the frames per second, a graph of the last frames, the worst frame and those over the limit. It used to be a box over the Settings button.
- **A more real synthetic guitar into Wwise:** the notes that enter the game's effects now have a pick (varying point and strength, a click at the attack), the pitch rise of a freshly plucked string, the colour of a bridge pickup and small differences between strings; chords are strummed. In Settings → General (Advanced), "Synthetic guitar": Realistic (default) or Simple, to compare.

- **The tones' Wwise sound has width, and the notes can be heard over the recording:** the delay, reverb and chamber of the tones are now stereo, as in the game (the "Stereo sound in tones (Wwise)" option in Settings → General, Advanced, on by default; only the example Lead gains width, the Rhythm does not). And the notes' and the DI guitar's volume now starts 4 dB under the recording and rises to +3 dB with the "Notes" control at maximum (before it stayed 10 dB under even at maximum).

- **The score plays without stutters:** the heavy part of the Wwise render (the sums over millions of samples) moved to a worker, and while it plays the page no longer rebuilds the project list or redraws the score unless you ask. On a 3.5-minute song with 1500 notes, frames over 20 ms went from 49 in 10 thousand to almost none. The cursor moves on the graphics card alone, and what needs preparing (the audio and the first notes) is ready when you open the project, not at the first note. In Settings → General (Advanced): "Frames per second of the score" (display maximum, 60 or 30) and "Show fps while the music plays".

- **The Wwise render is much faster, and you can compare the sound:** what took almost a minute on a 3-minute song now takes a fraction (the result is exactly the same; with numpy installed, RockForge's own part dropped from 8.5 s to 0.2 s per pass). In Avançado, every tone has "Listen to approximation" beside "Listen (the game's Wwise)": it plays the same notes through the old approximation, at the same loudness, so you hear only the difference.

- **The audio bars no longer fail for lack of memory:** the recording is analysed in pieces (the peak dropped from 413 to 153 MB on a 4-minute song), and when the PC really is out of memory the page says so — close programs or enlarge the Windows paging file — instead of "Could not measure that audio's attacks".

- **With Wwise: your DI recording plays the whole song, and the auto wahs move:** Áudio ▾ has "My guitar (DI) through the tone" — record your clean guitar playing the song from start to finish (the Tones page keeps it) and RockForge runs it through the game's tone and plays it over the recording, from the instant you set in "Starts at (s)". The auto wahs (US Wah, UK Wah, Auto-Wah and the like) open wider on strong notes, as in the game; the first render of a tone with a wah takes longer (about a minute and a half per 3 minutes of music) and is kept.

- **3D highway: the guitar neck stands upright behind the strings**, see-through and facing the camera as in Rocksmith, with the frets upright and the numbers under the strings. The notes stay in sight all the way to the strings.

- **The `.exe` installs vgmstream too**: it comes with the extra components, and Settings → Software → Extra components has "Install only vgmstream" (a few MB) for anyone who does not want the rest. The Software page says whether it is installed.

- **`start.bat` installs vgmstream by itself** when it is not found (downloaded from vgmstream's GitHub), so Import PSARC uses the sound inside the PSARC.
- **Importing a PSARC:** in **More ▾ → Import PSARC** (or by dropping the `.psarc` on the home page), a `.psarc` becomes a project: each chart becomes a track of a Guitar Pro file with the notes and techniques of the hardest level, the bars stay where they played in the PSARC, and each chart's tones, the tone changes, the lyrics, the cover, the title, artist, album and year come along. The PSARC's audio is used when vgmstream is installed; without it the app asks for the recording. At the end the app says what it had to change.
- **Hear a tone through its gear:** each tone's "Listen", and the score when it plays with a tone, go through that tone's pedals, amp, cabinet and racks, built by RockForge from each piece's knobs (gain, bass, mid, treble, delay time, chorus rate, reverb…) and in the game's order. Two tones built from different gear sound different. Still an approximation: the exact sound only exists in the game.
- **Tones with your game's own values:** with Rocksmith 2014 installed, RockForge reads from your `gears.psarc`, on your PC, how each amp and pedal shapes the sound: the effects it uses, their values and each knob's curve. With that, 55 of the 63 amps and 33 pedals and racks sound in "Listen" with the distortion, distortion type and EQ the game gives them, and each knob (gain, bass, mid, treble…) moves them as in the game. What is read stays in your work folder only; nothing from the game goes into RockForge.
- **The pedals' effects come from your game too:** chorus, flanger, vibe, phaser, tremolo, compressor, limiter, delays and reverbs now sound in "Listen" with the times, feedback, speed, depth and mixes the game gives them, and each knob moves them along the game's curve. With the game installed, 90 of the 100 pedals and racks and 59 of the 63 amps now come from the game. The octave/pitch pedals and the noise gate are left out, and each effect's sound is still our approximation.
- **Your game's cabinets:** with no impulse response file of your own, "Listen" uses the impulse response of each cabinet and microphone from your Rocksmith (443 of the 450 cabinets), read on your PC. Each microphone and position sounds different, as in the game. Nothing from the game goes into RockForge; it stays in your work folder only.
- **Wahs, auto-filters, noise gate and octave pedals from your game:** the wahs open and close with how hard you play, as in the game (and with Auto off, the Pedal knob moves the filter); the noise gate cuts below its threshold; the octave and pitch pedals play the voice the game gives them (an octave down, up, an interval). 97 of the 100 pedals and racks now come from the game. Also fixed: a choice knob (Auto, waveform) exactly on a value read the previous value.
- **Levels closer to the game:** each cabinet microphone plays at the level the game gives it; the compressor and the limiter no longer raise the volume on their own (the browser's added gain the game's does not have); the reverb gives back the energy it takes.
- **Game tones less distorted and no longer metallic; the Notes volume works again with a tone:** the distortion cut the signal before shaping it, the tone's Volume was not applied and the notes went in far hotter than a guitar through the game's cable — clean amps stay clean and crunch amps respond to how hard you play; the modulated delay no longer wobbles the pitch; and the Notes slider now changes the volume you hear.
- **Every tone plays at the same loudness in the preview, and the in-game Volume counts the right way:** each tone is measured once and played at a reference loudness, with its "Volume in game" difference on top (higher = louder); the Rhythm is no longer almost inaudible next to the Lead, and the Lead is no longer a wall of sound. The synthesized notes have a softer attack, with less fizz on distorted tones.
- **Listen in the game's Wwise:** with Wwise 2013 installed (the one the RS Toolkit uses), each tone has a second button that plays the same phrase through the **game's own effects** — the amps, pedals, iZotope Trash and McDSP FutzBox — with your knob values, rendered by your Wwise on your PC; the cabinet is your game's. The first time takes a few seconds; after that it is kept. The notes are still synthesized, and wahs stay where their knobs put them.
- **With Wwise 2013 installed, tones are heard only through the game:** a single "Listen (game's Wwise)" button, and the score played with a tone (the per-note tick and the synthesized source) is rendered by your Wwise too, with the tone marked at each part; the first time takes about a third of the song's length, then it is kept. You can give a DI recording of your guitar or bass for "Listen" to play instead of the synthesized notes. Without Wwise, everything stays as before (the approximation). While it renders, a bar shows the progress (tone and step).
- **Cabinet sound:** on the Tones page (Advanced mode), you can give an impulse response (a WAV recorded from a real cabinet, your own or under a free licence) for every cabinet or just one; the cabinets then sound much more real. The file stays in this browser only.

### Fixes

- **Settings → Software no longer looks like it shows an error when it does not:** the "to confirm" state is now "Cannot be checked here", with the line "Not an error: RockForge cannot see this from here. If that part works, ignore it." A user asked for help because of it, with everything installed.

- **Titles and lyrics with "ã", "õ" or "Í" no longer show a box in the game:** Rocksmith's font does not have those letters, so in the `.psarc` they now go without the accent ("Não" → "Nao") — in the song, artist and album names and in the lyrics. RockForge and the DLC Builder files keep the original text, and the build warns which letters were replaced. Rebuild the project for the PSARC to carry the fix.


- **Lyric detection no longer fails on an intro with no singing:** WhisperX guessed the language from the first 30 seconds of the isolated vocals, and on an instrumental intro it could take a song in English for Norwegian, which no longer has a model to place the words. It now guesses where the singing is loudest; when the language has no such model, the lyrics still come, the words spread over each line. An error that is not the GPU's is no longer retried at another precision or on the CPU, and the page gives the real reason instead of '"lyrics" extra not installed'.
- **Lyric detection uses the GPU again**: the WhisperX RockForge installs needs cuDNN 8 and the CUDA PyTorch brings only 9, so GPU transcription always crashed and fell back to the processor. `start.bat` and the extra components now install cuDNN 8 when there is an NVIDIA card (about 690 MB), and if the GPU fails again the detection log says why. Once installed, reactivate the GPU in Settings.
- **Importing a PSARC without vgmstream** now asks for the recording in a dialog with a "Choose the recording" button: before, only a message showed and the file picker never opened.
- **Importing from Songsterr works again** after Songsterr started refusing RockForge's requests ("Access declined", 403): RockForge asks the way the guitar-pro-youtube-sync tool now asks, and sends the revision's token when asking for the video times. If Songsterr still refuses, a Songsterr window opens and the import carries on through it, as for the person check.
- **A project with a detection left stuck by an earlier session can be deleted**: RockForge says why and offers "Delete anyway".

- **"Buy me a coffee" and "Give it a star" are back in the home page's top bar**, in sight, instead of inside the More menu.

- **Guitar Pro with the edited notes:** a note a little before a bar line was written a sixteenth early (up to 170 ms on a slow song) instead of on the next bar's first beat; and a bend with a single point at the note's end (the usual shape of a rise) made the export fail.
- **Projects live in Documents, not Downloads:** the folder where RockForge keeps the projects' files is now `Documents\RockForge`. It was `Downloads\RockForge`, a folder people and Windows itself (Storage Sense) empty, taking every project's files with it. A folder still in Downloads moves to Documents by itself on the first start.
- **A project without its files:** a project whose folder was deleted or emptied no longer shows "Ready to play" or opens an empty score: its card says "Files missing" and its page says where they were and what to do.
- **Ghost notes are not scored:** a Guitar Pro ghost note (the "(5)") is now a note the game shows but does not score, as in the game's own songs. Until now it was played and counted like any other.
- **Repeated chords as in the game's songs:** in a fast run of one chord, the first is shown whole and the repeats as an empty frame, which is how the game draws them. Before, PSARCs built from Guitar Pro marked the repeats "high density", which Rocksmith 2014's own songs do not use (only those ported from Rocksmith 1).
- **Taps, fingers and vibrato:** a tap carries the right-hand mark and a note with a given finger the left-hand mark, as in the game's songs. Guitar Pro's wide vibrato is wider than a plain one, and the XML no longer writes a vibrato of depth 1 (which DLC Builder turned into an almost flat vibrato).
- **Hand-shape and anchor ends as in the game's own songs:** a hand shape's end now takes every note of its last instant together (an open string beside a bent note no longer cuts it short), and a note ringing past the shape ends it at the shape's end, as the game's own files do, instead of -1. An anchor ending on an unpitched slide ends at that slide's attack. Measured on 4,733 official charts: 99.2% of hand shapes and 97.9% of anchors with notes equal the game's (were 96.3% and 97.5%). Applies to PSARCs built from Guitar Pro and from XML.

## [0.12.0 beta 17] — 2026-12-19

### New

- **A PSARC from Rocksmith XML:** in **More ▾ → PSARC from XML**, the files of a song that already exists as Rocksmith XML (the arrangement, lyrics and lights XMLs, the `.wem` and, for the tones and the cover, the PSARC they came from) are put into a new PSARC. The notes, every difficulty level and the phrases go in as the XMLs have them. The page says what each file is, warns when one belongs to another song, and lets you download the PSARC or install it in the game. Each chord shows its notes inside its frame, and only a repeat of the chord the hand already holds is an empty frame, as in the game's own songs.
- **A cover from the YouTube video:** when the project knows the song's YouTube video (Songsterr's, a GP8 file's YouTube audio, or a link of yours), that video's image is added to the list of covers, cut to a square at the centre without the black bars. The Cover page has a field for the video link, already filled in for projects created with one.

### Fixes

- **Fret numbers on the notes:** RockForge's PSARCs now number the fret on the notes the way the game's own songs do: when a fret comes back on screen (after 3 seconds, or when the hand moves). Until now no note of a PSARC built from Guitar Pro carried a number.

## [0.12.0 beta 16] — 2026-12-14

### New

- **Songsterr's check in a window:** when Songsterr asks for a check that you are a person (importing a tab or looking up the videos' times), a Songsterr window opens; you pass the check there and the import carries on by itself through that window, which closes at the end. `start.bat` now installs pywebview for it (the `.exe` already has it).
- **Quintuplets and septuplets in tab PDFs:** importing an editor's PDF (MuseScore), the notes under a bracketed "5" or "7" now get their exact rhythm (5 or 7 in the time of 4), like triplets; before, that bar's rhythm was estimated.
- **Tuplets in tab pictures:** importing a screenshot or photo of a tab with rhythm, the tuplet's number (3, 5, 6 or 7) in a bracket or under its notes' beam is now read, and the bar gets its exact rhythm. In PDFs, a tuplet of beamed notes with its number and no bracket (as MuseScore prints it) too.
- **Sections in tab pictures:** importing a screenshot of a tab, the section names over the staff with a word such as Intro, Verse, Chorus, Solo or Outro are now read and become sections.
- **rit. / accel. in tab PDFs:** importing an editor's PDF, a "rit.", "rall." or "accel." above the tab now changes the tempo little by little, a step on each beat, to the tempo printed next (without one, to 75 % or 133 %); "a tempo" goes back to the one before. The chart follows that tempo.
- **Guitar Pro chord names in the game:** a chord named in the Guitar Pro file ("Am", "G/B", "C#m7b5" — the symbol above the tab, also in converted PDFs) now has that name in Rocksmith and on the 3D highway, instead of a name worked out from its notes. Chords without one keep the worked-out name.
- **Chord names in the Guitar Pro export:** the Guitar Pro file exported from an arrangement now has each chord's name over its beat, with a diagram of the frets played — the name the chord has in the game (the original file's, or the one worked out from its notes).

### Fixes

- **Songsterr "challenge_required" (429):** when Songsterr asks for a check that you are a person, the message now says what it is, at which address, and what to do — wait a few minutes or export the .gp file on Songsterr and load it here — instead of only "Songsterr refused (429): challenge_required". The request is also asked once more another way.

## [0.12.0 beta 15] — 2026-12-10

### New

- **A more realistic 3D highway, one effect at a time.** The 3D highway's bar has a new menu,
  **Graphics**, with six effects you switch on and off one by one:
  - **real glow**: the light of the notes, the strings and each hit spreads around them;
  - **reflective materials**: metal frets, wound low strings, wood with relief, mother-of-pearl;
  - **vibrating strings**: from the fret played to the end, and on a bend the finger pulls the
    string;
  - **3D gem notes**: solid, bevelled, varnished, with a shadow on the highway;
  - **stage and lights**: lights that change colour each section and flash with the notes;
  - **living camera**: follows the hand smoothly and leans in a little on chords.

  They all start off — the highway looks as it always has — and the choice is remembered.
  **All** turns them on at once. On a slower computer, leave the glow and the stage off.
- **"Play" on the 3D highway too.** With the guitar connected and the 3D highway open, each note
  judged lights up on the strings, in the score's colours: a green ring right and in time, yellow
  early or late (with the ms), red wrong (with the note heard), dashed red missed; on a chord, each
  string gets its own. Top left, the **Streak** counts the notes right in a row, with the accuracy
  and the best streak, and at 10, 25, 50 and 100 in a row a word appears.
- **Speed up the A–B passage**, like Rocksmith's Riff Repeater. In the **Play** panel, with a
  passage marked with A and B: choose where to start (50–95%) and how far to go, and the passage
  repeats with the speed going up 5% or 10% each pass — when you get the chosen share of the notes
  right (70–100%, with the guitar connected) or every 1, 2 or 3 passes (without a guitar). How
  each pass went shows underneath. Playback speed gained 95, 85, 65 and 55%.
- **Difficulty of each phrase on the 3D highway.** With **What goes to the game (.sng)** chosen, a
  graph under the highway shows each phrase as tall as its top level, like Riff Repeater's graph,
  with the level chosen as a line (blue the phrases that reach it, grey those that stay at their
  top), where the music is and, above it, the phrase and the level it plays at. Clicking a phrase
  takes the music to its start, and on the highway each phrase's line says the level it plays at
  and its top.

### Fixes

- **Play with the A–B passage: the notes just before B were never judged.** When the music went
  back to A, the note (or notes) in the last ~0.2 s before B never got a mark, on any pass. They
  are now judged before the jump.

## [0.12.0 beta 14] — 2026-11-30

### New

- **Simple mode for the whole app.** In the project's top bar (and in **Settings → General →
  Level of detail**) you choose **Simple** or **Advanced**. Simple shows only what it takes to
  get a song into the game; Advanced shows every tool, as before. Someone new to RockForge
  starts in Simple; someone who already used it stays in Advanced. Nothing is lost when you
  switch.
- **The next step, in the project's top bar.** Instead of the "Missing: …" chip, a button says
  one thing to do next: sync with the recording, choose the tones (optional), add a cover
  (optional) and install in the game. A click takes you there; the arrow shows the whole path
  and lets you skip an optional step. The home page's cards show the same next step.
- **A simpler home page.** Someone opening RockForge for the first time sees a welcome card with
  two ways in: the example project with its tutorial, or a new project. Import project, Batch,
  Example project, the coffee and the star moved into the **More** menu.

## [0.12.0 beta 13] — 2026-11-21

### New

- **Smooth a Songsterr video's bar times.** The bar times Songsterr keeps for a video are
  marked by hand, and now and then one is out of place: the bar before comes out short, the next
  one long, and that bar's notes arrive early or late. With **Smooth the video's bar times** on
  (step 3 of a new project, or **Export → Build options**), a mark out of place between two
  neighbours that agree with the tab's tempo moves to where the tab puts it. A real change of
  tempo stays as it is, and the warnings say which bars moved. It is off by default.

### Fixes

- **A muted string's X stays inside its chord.** A tab stores a fret for every muted note,
  often unrelated to the chord (in a 10 X 12 octave the X came on fret 5). The game draws the X
  at that fret, outside the chord. A muted string in a chord now sits on the chord's lowest fret,
  where the index finger mutes it. Rebuild the song to see it in game.

## [0.12.0 beta 12] — 2026-11-17

### New

- **Slow down without changing the pitch.** On the Score, **Audio ▾ → Hear it better → Keep the
  pitch when slowed down** (on by default): below 100 % speed the music plays slower without
  dropping in pitch, and the cursor and the notes stay where the music is.
- **A filter on playback**: in the same place, hear only the lows, only the mids or only the
  highs of the music, with an adjustable frequency — it helps hear the beat or each note's
  attack while syncing. The idea came from the Charter editor.
- **Bars too many or too few.** In **Sync → More options**, when the tab has a bar (or a beat)
  the recording does not, or lacks one: insert an empty bar, remove a bar, or insert/remove a
  single beat. Everything after moves by that much and the bars around keep their tempo, instead
  of one stretched bar. It can be done on every track at once. It rebuilds the project straight
  away; undo it with the previous version.
- **Drag the bar lines.** In **Drag** mode, a bar line can be dragged to where the bar starts in
  the recording: the bars between the neighbouring corrections change tempo, and the new BPMs
  show beside the line as you drag. With **Shift**, everything after moves with it. It stays
  pending like the other corrections (Ctrl+Z undoes it).

### Fixes

- **Dead notes (X) no longer show up as frets:** in a chord with a muted string, the neck under
  the score lit that string at the fret the file stores for it, as if it were to be played. It
  now shows a grey X, as the score and the 3D highway do. And the chord's name no longer counts
  the muted string: an octave like 6 X 8 is no longer named "A#5" because of a note nobody plays
  (on the score and in game).

## [0.12.0 beta 11] — 2026-11-14

### Fixes

- **A slide into a note no longer turns the note before it into a slide:** when the tab marks a slide into a note (like "8 /12"), the picked note before it became a slide up to that note (the 8 slid to the 12), which the tab does not have. The note before is now left as it is. When there is room before the note, the slide-in is still a short note a few frets lower, now linked to the note, so the game shows one attack sliding onto it. When there is no room, the note stays plain. Rebuild the song to see the change.

- **Moving a note to another string or fret no longer leaves the old one behind:** if the same rebuild (or a later one) also corrected the sync, the old note stayed on the score and the new one sat at its time from before the correction. Note edits now follow the sync, like sections and tone changes. When you drag a note only onto another string, a small sideways wobble of the mouse no longer changes its time. In a project where this already happened, clear it with "Notes ▾" → "Clear this track" and redo the edit.

- **Editing a note no longer takes away its tremolo or pinch harmonic:** in "Edit notes", changing only the fret (or the length) of a note with tremolo picking or a pinch harmonic removed that technique on the rebuild, because the editor never received it. A note now keeps every technique it had that the edit window does not show, and the score marks them (**T.P.** and **P.H.**), as the 3D highway does. An arpeggio's let ring also stays when one of its notes is edited.

## [0.12.0 beta 10] — 2026-11-11

### Fixes

- **Songsterr lets tabs be imported again ("Access declined"):** Songsterr started refusing with a 403 ("Access declined") requests that do not look like a browser's, so importing a tab and looking up its videos failed. RockForge now asks the way a browser asks, as the guitar-pro-youtube-sync tool did for the same error. If the refusal stands, the message says at which address and what to try (later, or the `.gp` exported from Songsterr). An unpublished tab is still refused at once.

- **A chord with one muted string no longer comes out fully muted in the game:** when the GP file marks only one string of a chord as dead (the X of tab), the `.psarc` muted the whole chord, and the game showed only X. Now only that string is muted. The score also shows those notes as an **X** (they used to look like an ordinary note), and the note editor has **Dead note (X)** to untick it. "Check PSARC" points out this fault in `.psarc` files built before: rebuild them.

## [0.12.0 beta 9] — 2026-11-09

### New

- **Your guitar and your bass:** in Settings → **Tones and AI** you say which pickups you have, how strong they are and the instrument's name. The driven tones the detection and the suggestions propose now come fitted to them (hot or active pickups with less gain and the noise gate a little more closed; single coils and P90s with the noise gate more closed because of their hum; a weak guitar with a little more gain), with a mark that says what changed. It is a rule of thumb, not a measurement: check by ear.

- **Describe the sound:** in the tone editor, you write in a few words the sound you want ("AC/DC crunch") and RockForge makes a tone with the game's gear. It works with an assistant connected (below) or by copying the request into ChatGPT and pasting its answer.

- **Ask the AI without copying and pasting:** in Settings → Tones and AI you connect an assistant — **OpenRouter** (you sign in with your account; there are free models), **Google Gemini** (your key) or **Ollama** (a model on your computer, offline). Then **Ask the AI** in "Import tones from a text" and in "Describe the sound" sends the request and reads the answer. Before a paid model it says how much it should cost and asks. The key stays on your computer only and nothing is asked until you press the button.

### Fixes

- **A Songsterr tab no longer plays at the bass's tempo:** sometimes only the bass part downloaded, and the whole song took its tempo, which on Songsterr changes almost every bar, so the rest drifted from the recording. Each part is now asked for by the number Songsterr stores it under, in both places it can be, so they all arrive. Repeats with different endings (1st and 2nd time) are read too: each ending plays on its own pass. (GitHub #26)

## [0.12.0 beta 8] — 2026-11-08

### New

- **See on the 3D highway what goes to the game:** in the 3D highway's bar, **What goes to the game (.sng)** shows the highway as it ended up in the built `.psarc` instead of the score, at a difficulty **Level**: each phrase at that level, or at its own top when it does not reach it, as the game shows it to someone playing at that level, with the file's hand anchors and phrases. It lets you see the notes and levels without opening the game; it shows the last build and does not replace playing the song in the game.

## [0.12.0 beta 7] — 2026-11-08

### New

- **Example project and tutorial:** on the home page, **Example project** creates an invented song whose recording starts late, is slower than the tab and speeds up at bar 9. The Guide now has a tutorial that syncs it step by step, with the right values to check each step against, and the "How to sync" card links to it.

- **A PSARC without one instrument:** in Export → Build options, **Recording** now has "Without: Bass" (or guitar, vocals…), so you play that instrument over the rest of the song. RockForge puts the other separated instruments together and uses that mix as the audio; the song gains "(no bass)" in its title and sits in game beside the full version. It needs "Separate instruments" first. Separation is never perfect: a trace of the instrument taken out may still be heard.

- **Simpler syncing:** the Sync inspector now has **Simple** and **Advanced**. Simple (the usual one) keeps only the tools most songs need, with a four-step **How to sync** guide: start, tempo, fix where it drifts, apply and confirm. Each step takes you to the right card. The rest (main track, automatic sync, the recording's attacks, the Mark, Excerpt, Move following and Align bar modes) is under Advanced, and switching loses no correction.

- **Each tone has its own volume on the Tones page:** the cards under "Project tones" now have "Volume in game" (higher = louder), without opening the tone editor. In Settings, the target loudness now says it is the recording's, not the tones', and that it only counts for projects you rebuild after saving. (GitHub #24)

### Fixes

- **A Songsterr tab's capo comes in:** Songsterr counts frets from the capo, as Guitar Pro does, but the import ignored it, so a capo-2 tab played two semitones low. The capo now goes into the Guitar Pro file RockForge writes, and the frets are counted from the nut, as everywhere else in the program. A capo that is not a valid fret is ignored, and the warning says so.

- **3D highway:** it no longer draws while its page or panel is not shown, and the note right at the paused position (after a click on a bar, for example) lights up again when Play is pressed.
- **Tab PDFs and pictures:** a digit that is not ASCII ("²", "①") in the PDF or read by OCR no longer stops the import, and a 16-bit greyscale PNG picture is no longer read almost all white.

- **A Songsterr tab no longer comes in at another part's tempo:** each part of a Songsterr tab carries its own tempo, and RockForge used the first imported track's. In a tab whose bass changes tempo almost every bar, the notes of bar 7 came earlier than in the `.gp` of the same tab. It now uses the tempo of the longest part (the first, on a tie), even if that is the drums, and says which one it used when the parts disagree. (GitHub #26)

- **Palm mutes from a Songsterr tab come in:** Songsterr can mark a palm mute on the beat rather than on each note, and RockForge only looked for it on the note, so those palm mutes were lost from the score and the `.psarc`. They now apply to every note of the beat. Tapping, tremolo picking, the pick direction (down / up) and harmonics written another way come in too. (GitHub #23)

- **A version rebuilt during a detection can be deleted again:** if you rebuilt the project while it was separating instruments or detecting tones or lyrics, the new version stayed stuck as "running" and deleting it always failed. It now starts without that status. And in the app (`.exe`), a build or detection left halfway because the app closed now says so when you open it again, instead of waiting forever.

- **Closing the app with work in progress really closes it:** after you answered "Quit anyway?", the `.exe` kept running with no window until its queued work finished, and opening it again meanwhile put two RockForges on the same database.

- **The Lead track's edits are no longer lost when you add or remove the Rhythm track:** on its own, the Lead track is built as Combined; with a Rhythm, as Lead. Changing that in "Edit info" made that track's edited notes, sync, hand positions, tones and tuning stop applying, without a warning. They now move to the new name.

- **Guitar tracks no longer get a bass tone:** if you had only used a bass tone from tone detection, the guitar tracks took it as their tone. Each track now uses only its own instrument's tones.

- **"Sync with the recording" no longer glues words together:** a word split into syllables was glued to the one before it ("she loo- king" became "shelooking") in the text aligned with the recording.

- **The score's keys work on the Score page only:** with notes selected, Backspace deleted them even on the Tones page, in Settings or in a dialog; Ctrl+C/V would not copy text on those pages and Space played the music inside a dialog.

- **Repeated chords show correctly at every difficulty level:** in a riff repeating one chord, the easier levels could show only the condensed strum marks and never draw the chord. The first chord of each run is now shown in full at every level.

- **A failed preview no longer throws the `.psarc` away:** if Wwise converted the song but not the preview clip, you got no `.psarc`. The preview now uses the whole song and the `.psarc` is built.

- **A Wwise 2025 no longer passes as supported:** the Wwise version was read from the whole path, so a Wwise 2025 inside a folder such as `Games2022` counted as 2022. The name of Wwise's own folder now decides.

- **An odd CDLC no longer stops the tone collection:** a manifest with a missing value (a knob with no value, for example) in a single file of the `dlc` folder made the whole reading in "Tones from your songs" fail. That value now takes its default and the other songs are read.

- **Turning the install counter off really deletes the data:** the request to delete what was sent was made only once; with no network, it was never repeated. It is now repeated at every start until the server answers.

- **A GP file with impossible numbers is refused with a message:** a `.gp` (GP7/8) with a 0/4, 4/0 or 1,000,000/4 bar, or a tempo of 0, gave an unexplained error — and the last one kept loading forever. A GP5 with a bar of no beats failed the build with a division by zero. The wizard now says what is wrong straight away.

- **An odd `.psarc` in the `dlc` folder no longer uses too much memory:** reading your songs' tones, one block of an archive could decompress to tens of MB (a file made on purpose reached 141 MB in a single block). Each block now stays the size of a block, and an inconsistent archive is reported as unreadable.

- **Pasting a huge text into "Import tones from a text" answers at once:** a text full of unclosed braces could keep the request working for minutes. The search for the tone block now has a limit and answers immediately.

- **A Songsterr track of more than seven strings is left out and said:** a GP5 holds up to seven strings, and the rest disappeared without a warning. The track now shows among the tracks not included, with its number of strings. A bar like 200/4 no longer gives an error.

- **Track names and tone values are checked:** a track name the app never makes (from a hand-made request) was stored in the project, and a tone knob set to NaN reached the game's manifest, which then was no longer valid JSON. Both are now refused.

- **With Redis stopped, the project says what is going on:** with no task queue, creating or rebuilding a project gave an error and the project stayed "pending" for ever. It is now marked as failed, asking you to check that Redis and the worker are running; a detection is "unavailable" with that line in its log.

- **Several unexplained errors became messages:** a malformed cover link (`http://[::1`), a huge year in "Edit info", an enormous number in a sync file, a `.psarc` or bundle deleted from disk by hand, an answer from LRCLIB or iTunes cut off mid-way, a stored GP file that can no longer be read, and a `.rfproj` project whose tone detection or vocal line had the wrong shape all gave a 500 error. Each is now refused with a message.

- **A section called "noguitar" no longer disappears:** the closing marker the app adds has that name, and every section with that name was removed when reading the score back, so a section of yours with that name was lost on the next rebuild. Now only the last one goes.

- **A short note's bend keeps its curve:** a bent note with no sustain lost its curve (up and back down, for example) when it was read back into the editor.

- **A sung grace note at the start of a bar gets its own syllable:** in a GP5, a grace note before a bar's first beat lasted nothing in the vocal line and its syllable sounded with the next note. It now starts in the bar before, like the note on the score.

- **The game and DLC Builder see the same chord techniques:** the manifest did not recognise a power chord strummed fast (strings 10 ms apart), and the XML said there were power chords and open chords in any track with chords. Both now use the same rule.

- **With a password (Docker), an upload without credentials is refused before it is received:** a file sent without the password was written to disk in full before it was refused. The refusal now comes at once, without reading the file.

- **A huge LRC file is refused:** the LRC sent in the wizard accepted up to 500 MB, which went into memory and the database. The limit is now a lyric's (800 KB).

- **The 3D highway no longer uses more and more memory in an A–B loop:** the notes' shapes were made again on every pass and only freed when the song changed. Each note now frees its own when it leaves the view.

- **The neck and the current tone cost less during playback:** the neck went through every note of the song on every frame, and the current tone label was rewritten 60 times a second. They are now only redone when something changes.

- **The recording's length reads the same everywhere:** 196.9 s showed as 3:17 in the online lyric results and as 3:16 under the score.

## [0.12.0 beta 6] — 2026-11-04

### New

- **A new progress bar while building:** in "Status and export", the steps are no longer chips with technical names (`parse_gp`, `build_arrangements`…). You now see the current step in words, "Step 2 of 6" and the percentage, a bar that fills (green at the end, red if it fails) and the six steps joined by a line: ✓ on the ones done, a turning ring on the current one, ✕ on the step it failed at. The status at the top of the project names the step in words too.

- **The separated bass is measured in tone detection:** with the help of four real basses a user sent, "Detect tone" now listens to the separated bass. When it sounds heavily distorted, the bass tones come from distorted to clean; otherwise from clean to distorted, as before. It only tells a heavily distorted bass from the rest (a light overdrive reads as clean), so there is still no percentage: listen and choose. (GitHub #16)

### Changed

- **The install counter moved to another server:** if you said yes, the install is now counted on a server of the project at Netlify instead of Supabase. It is still only a random number, the version, the kind of install and the system, with no IP address, and turning it off still deletes what was sent. The counts so far were copied over.

## [0.12.0 beta 5] — 2026-11-03

### New

- **The bend's shape in the note editor:** besides how far it rises, you choose whether it rises across the note, rises and holds, rises, holds and releases, or is a pre-bend (which may release), and the seconds when it starts to rise, is fully up and comes back. On the score a teal line over the tail shows the shape, and the preview makes the bend sound. (GitHub #21)

### Fixes

- **A bend set in the note editor did not stay in the song:** the amount was saved but the note was not marked as a bend, so it did not show on the score and the rebuild wrote it without a bend. It is now marked, shown and heard — and bends that come from the Guitar Pro file are heard in the preview too. (GitHub #21)

- **Songsterr refused every tab with a 403:** the same address opened in the browser, but RockForge's request was refused by a page in front of the API. When that happens, RockForge now asks again the way a browser asks; if it is still refused, the message says the answer came from a protection page and not from Songsterr, and suggests the `.gp` file exported from Songsterr. Not yet tried against the real Songsterr. (GitHub #22)

- **Bass tones always distorted:** "Detect tone" offered the bass tones that were almost always distorted, even for a clean bass, because the measure it used (made for the guitar) gave a clean bass and a distorted one practically the same value. The four bass tones now come from clean to distorted, with no percentage and each with **Listen (approximation)**: they are not measured on the recording, listen to them and choose. (GitHub #16)

## [0.12.0 beta 4] — 2026-11-02

### New

- **Song AppID, your choice:** Rocksmith only lists a song if you own the DLC whose AppID it carries. The `.psarc` files always carried that of “Drops of Jupiter” (Train), which is no longer sold; they now carry by default that of “Cherub Rock” (Smashing Pumpkins, 248750), the usual one for CDLC, and in **Settings → General → Song AppID** you pick another: **Read the dlc folder** lists the AppIDs of the songs in your `dlc` folder, your own DLC first, or you type the number. It applies to the `.psarc` files built from then on: rebuild the projects you already have. If your songs stop showing up in the game after updating, pick “Drops of Jupiter” (492989) or another DLC of yours there.

## [0.12.0 beta 3] — 2026-11-02

### New

- **Bass tones in the tone detection:** with a bass arrangement, **Detect tone** also reads the separated bass (Demucs already separates it along with the guitar) and proposes bass tones — clean, growl, overdrive and distortion, with the game's bass gear — ordered by how close they are to the recorded bass. "use" puts the chosen tone on the bass arrangement only. And a guitar tone can no longer go on the bass: with the bass's tones on screen, "use" on a guitar tone is refused and says why.
- **Listen to a tone (approximation):** the project's tones, the tone editor, the library and the tones from your songs have a ▶ **Listen (approximation)** button that plays a short phrase — a guitar riff, or a bass line for a bass tone — with the tone's character: clean, crunch or distortion, dark or bright. It helps tell tones apart in a long list. **It is not the tone's real sound**: RockForge does not simulate amps; the true sound only exists in the game (or in DLC Builder).

### Fixes

- **A Songsterr tab that ended before the recording:** the repeats Songsterr marks (a section played several times) were ignored, so each repeated section played once, bars were missing and the chart ended before the song. The repeats now go into the GP file and each section plays as many times as the tab says; the import warnings say how many bars are written and how many are played. Alternate endings (1st/2nd time) are not read from Songsterr yet — if the tab has them, check those bars. For a project already created, import the tab again from the Songsterr link.
- **Notes out of place in a tab imported from Songsterr:** some notes after dotted rests played too early (a chord at the end of a bar showed up in the middle, say), because the dot of some rests was lost in the conversion. Each beat now lasts what Songsterr plays. For an existing project, import the tab again from the Songsterr link.
- **The tones' "Read the folder" stopped with "Access is denied":** one file or folder without read permission inside the dlc folder stopped the whole scan, and since files are read in name order the list only showed the artists up to there (A to T, say). Now what cannot be read is left out, counted, and the scan reads on to the end.
- **A multi-bar rest with "x19" in a PDF:** when importing a PDF (exported from an editor, with text), an empty bar with "x19" over it now counts as 19 bars of rest; it used to count as one, and the rest of the song came that many bars early. In a scanned PDF (a picture) it is not read yet. The fix is in the PDF-to-GP5 converter RockForge uses.
- **The game skipped the intro when bar 1 starts late:** if the score's first bar only starts long after the recording does (a PDF whose multi-bar rest — "x19" — was not read, or a file that starts at the first note), the game started the song at that bar and the seconds before it were left out. Now, when bar 1 starts more than 8 s in, the beat grid carries on back to the start of the recording, and the song plays from the beginning. Bar numbers do not change. For an existing project, just rebuild.

## [0.12.0 beta 2] — 2026-11-02

### New

- **Slides in the note editor, seen and heard:** in a note's pop-up (**Edit notes** mode), **Slide to** now offers **Slide to the fret** or **Unpitched slide (out)**, and **Lasts (s)** sets how long it takes to slide — shorter than the sustain, the note reaches the fret and rings there to the end (a slide note linked to a held note, as in Rocksmith). **Link to the next note** makes a note carry on into the next one on the same string without a new pick. On the score a slide is a line to the end of the sustain with the fret it lands on (dashed when unpitched), and the preview's notes and the synthesized source glide to the pitch they land on.
- **More tunings, and a custom one:** in **Edit info**, each track's tuning now offers C# Standard, B Standard, Drop A#, Drop A, Double Drop D, DADGAD, Open D, Open G, Open E, Open C and Open A, and **Custom…**, which shows one note per string so you can set any tuning. When you import a PDF, step 2 of the wizard says which tuning was read for each track — a tab that does not print it is read as standard.
- **Song end:** on the Score → Sync → More options, **Song end** chooses the second of the recording where the game ends the song (**= cursor** marks it at the cursor). Empty, the song runs to the end of the recording. It never ends before the last note.

### Fixes

- **LRC with a time on every word:** an LRC that carries each word's time (`[00:41.81]<00:41.81>She's <00:42.30>got …`) showed "<00:41.81>She's" in the lyrics and spread the words evenly over the line. Now each word starts at its own time and lasts until the next (or until the time that closes the line), and a syllable split off by a time stays joined to its word. It applies to an uploaded LRC, one chosen in the wizard or one found online. A project created with such an LRC shows the right lyrics after updating; rebuild it to take them to the game.
- **A bass-only project at A220 would not rebuild:** with the bass written at A220 (chosen in Edit info, or by itself in a tuning below −4 semitones), every **Apply and rebuild** was refused with "cent_offset … greater than or equal to -50": the tuning deviation was read from the bass as −1200, which is how A220 is written, not a deviation of the recording. Now the recording's deviation is read, and A220 is kept.
- **Rocksmith crashed when playing some songs:** two notes on the same string less than 30 ms apart (a fast slide into the note it lands on, a 32nd-note triplet at a fast tempo) were grouped into a "chord" with a link and a slide that pointed at nothing, and the game crashed on play. It depended on the tempo, so it looked tied to a tempo change at a /8 bar. They are now two linked notes, as in DLC Builder, and **Check PSARC** flags an older PSARC with this fault. For an existing project, just rebuild.
- **The song ended 1 second after the last note:** in the game, the song stopped 1 second after the chart's last note even when the recording carried on (an ending of other guitars only, a fade, a drum outro). It now runs to the end of the recording, or to the **Song end** you choose. For an existing project, just rebuild.
- **"Use" on one detected tone after another could stop the rebuild:** every "use" put all the project's tones in the list of switchable tones, and with five or more "Apply and rebuild" was refused ("Rocksmith supports at most 4 switchable tones"). The chosen tone now takes the place of the one it replaces.
- **The bass took the guitar tones:** a bass arrangement with no tones of its own used the project's tones — the detected ones, which are guitar tones — so a guitar amp on the bass. The bass now only uses the project's bass tones, or the standard bass tone, and the Tones page tells you that the detected tones do not go to the bass. Tones you choose for the bass track stay its own.

## [0.12.0 beta 1] — 2026-11-01

### New

- **Play with the guitar (experimental):** on the Score, **Play** opens a panel to connect the guitar — Rocksmith's Real Tone Cable or a sound card — and play the chart along with the music, as in Rocksmith: each single note is marked on the score as it passes (green right and in time, yellow right but early or late with the milliseconds, red the wrong note with the one heard, dashed missed), and the panel counts the right ones, the streak and whether you play early or late on average. **Calibrate the delay** measures, with 8 clicks, the delay between the speakers and the guitar input. It also shows the note coming in (a tuner) and can send the guitar's sound to the speakers. **Chords** count too: a frame around the chord says whether it was in time or wrong, and marks the string that was on another fret (with the fret heard) or was not heard. What counts is what is drawn, also with the music slowed down. Everything runs in the browser; nothing leaves the computer.
- **Metronome on the Score:** in the **Audio ▾** panel, beside the music and note volumes, **Click on every beat** turns on a click on every beat of the score as drawn — with the corrections still to apply — the 1st beat of each bar higher; **Metronome** sets the click's volume. You hear at once whether the bar grid matches the music. The choice and the volume are remembered in this browser.
- **Metronome lane in the Audio bars:** with the metronome on, the **Audio bars** gain, between the recording's attacks and the notes, a lane with one mark per beat — green when an attack of the lane above (the separated drums, for example) falls on that beat, orange when the nearest attack is off it, grey with no attack near. The lane says how many beats match an attack and whether the grid is ahead of or behind the sound (the median, in ms), and the alignment line, with the mouse over it, also gives the nearest beat's distance to its attack.
- **3D highway notes as in Rocksmith:** the notes are transparent, only an outline in the string's colour (and the fret number), and they arrive tilted 30° (chords, with their frame, and open strings always come level): over the last 3 seconds they turn slowly clockwise until they lie level at the instant they reach the string.
- **Curved slides on the 3D highway:** a slide's trail leaves its note and reaches the next one
  with a small curve, instead of a corner.
- **Palm mute on the 3D highway:** instead of the bow tie above the note, a translucent cross in
  the string's colour, from corner to corner inside the note (also while it rests on the string and
  on an open string's bar).
- **Bass at A220:** in **Edit info**, beside the bass tuning, **Bass tuning reference** chooses **A220 (low tuning)**, **A440 (standard)** or **Automatic**. At A220 the bass is written an octave up with the reference at 220 Hz — the same sound, which the game detects better in a low tuning — and the game's tuner asks for A220. Until now this only happened by itself below −4 semitones (which **Automatic** still does); now it also works for, say, Drop C or D Standard. At **A440** a tuning below −4 stays as it is, with a warning that the game may not detect the lowest notes.

### Fixes

- **Audio panel cut off on a narrow screen:** in a narrow window (760 px) the Score's **Audio ▾** panel opened past the left edge and its left-hand controls were out of reach. Menus now always stay inside their column and the window.

## [0.11.1 beta 5] — 2026-10-22

### Fixes

- **Chords lagging when they play on the Score:** each note's sound was made the moment it played, on the page's own thread, and a sustained chord stalled the score for tens of milliseconds — the chord came out late and the cursor jumped. The notes of the next few seconds are now made ahead, in the background, and each is scheduled at the exact instant of the recording — before, it sounded when the screen noticed the note had passed, 19 ms late on average. And a six-string chord only sounded its first three strings: now all of them sound.
- **Lyric drifting further and further off (Songsterr tabs and GP files):** a tied (held) note of the vocal line got a syllable, and every tie pushed all the following words one note on. In a lyric written as a single line, with no point to start again from, the words ended tens of seconds out of place, and the "Vocals (synthesized)" with them. A tied note now gets no syllable, as on Songsterr. In an existing project: Lyrics page → **Back to the score's lyrics**, then **Apply and rebuild**.
- **Song start (Score → Sync):** the value can be typed directly. Before, every key applied the number and the field rewrote itself at once, so a value was almost impossible to type. Now you type the second (with a dot or a comma, or in minutes, 1:02.5) and press Enter. ↑/↓ nudge it 0.01 s (Shift 0.1 s, Alt 0.001 s) and Esc gives up. The **−**/**+** buttons beside it give the fine adjustment: 1 ms a click (Shift 10 ms, Alt 100 ms), repeating while held.
- **Songsterr lyrics tied to the guitar's notes:** Songsterr shows the lyrics over every track, so the text can come in the guitar's track. When it did, the syllables followed the guitar's notes instead of the vocal line's and waited whenever the guitar stopped, which made the lyric late. They now follow the vocal track whenever the tab has one, and the import warning says when this happens. An existing project keeps its old file: import the tab again, into a new project.

## [0.11.1 beta 4] — 2026-10-21

### New

- **Two tracks** (Score, under the staff): shows another track under the score, on the same time axis. Select notes on either — one by one or with a box — and pass (or copy) them to the other, exactly where they were, even when the two tracks carry different sync corrections. With different tunings the fret changes so the sound stays the same. It stays pending until "Apply and rebuild" and Ctrl+Z undoes it.
- **Align to the attacks** (Score → Sync → Song start): compares the notes with the recording's attacks and moves the whole track by the difference — for a track that is early or late by the same amount throughout, as happens with the times of some Songsterr videos. It refuses to guess when the rhythm is so regular that two fits are possible, and warns when the difference grows along the song (then it is the tempo). It stays pending until "Apply and rebuild".
- **Cover from anywhere:** in the wizard's step 4 and on the Cover page, **Or from somewhere else** opens a Google Images search with the band and the album (or the title) and takes the link of the image you find there, from any public site, or the image itself pasted with Ctrl+V. WebP, GIF and other formats are turned into PNG. Only images from public sites are downloaded: a link into your network or your computer is refused.

### Fixes

- **Songsterr tabs' lyrics running late:** a grace note in the vocal line got no syllable, so every syllable after it landed one note later, more and more behind as the song went on. A grace note now gets its syllable, as in Songsterr and Guitar Pro (in GP7/GP8 files too). Songsterr tabs' grace notes now come into the file instead of being dropped. A project already created keeps the old file: import the tab again, into a new project.

## [0.11.1 beta 3] — 2026-10-21

### Fixes

- **Score, fretboard and 3D highway running ahead:** during playback the cursor and the lit notes were ahead of what you hear, by the computer's sound output delay (tens of milliseconds with wired speakers or headphones, a few hundred over Bluetooth). A chart in time looked like its notes were early, and syncing it by eye left it late in game. What you see now follows what you hear; pausing stops where you were listening.
- **Fretboard:** clicking a note on the score lights only that note on the neck. Before, the previous note stayed lit too when the two were less than 0.16 s apart (a short note stayed lit for that minimum, even after the next one began).
- **Songsterr tabs — step 3:** after importing a Songsterr tab, picking another file in step 1 (your own GP or a PDF) no longer carries that tab's times, the video's or its audio along. If fetching the videos from Songsterr fails, the wizard says it failed (instead of saying there are no videos) and lets you try again with "Find videos". A download of the video's audio that finishes after you chose the tab's tempo no longer becomes the recording. A tempo change at a position in the bar RockForge cannot read is now reported.

## [0.11.1 beta 2] — 2026-10-21

### New

- **Score:** with no mode selected, clicking a note takes the cursor to it, and the fretboard shows and picks it ("All notes").
- **Sync:** the song start, the corrections, sections, tone changes, lyrics and intro silence now adjust to the millisecond (three decimals).
- **3D highway — bends:** a bend now shows in teal. The note's trail rises following the bend (up, held, released, pre-bend) and, when the note reaches the strings, it rises on the string as it is bent, up to a dashed frame at the height the bend has to reach — a whole step rises one string gap.
- **Mark by ear — every attack:** a new mode, "I tap on every attack", marks every strum you hear with the B key, without moving the score. The taps sit in green over the staff and are saved with the project, per track; the score shows the notes with no tap and the taps with no note, with "Previous/Next difference". To fix them, "Marked attacks" in "Snap to" takes the notes you drag or add to the taps, and "Snap the selected notes to the taps" moves each note or chord to the nearest tap. Requested by Liam.

### Fixes

- **Songsterr tabs — sync:** a tab imported from Songsterr lost its tempo's decimals (117.85 BPM became 117) and its mid-bar tempo changes, so it started right and drifted away from the recording. The notes now follow the tab's own tempo, bar by bar, as in Songsterr's player. In step 3 you choose which recording you will play — Songsterr's MP3 (or another that follows the tab) or a YouTube video's audio — and each choice says which recording it fits; uploading a file of your own with a video's times shows a warning.
- **Work folder moved:** after moving RockForge's data folder (to another disk or computer), earlier projects could no longer find their bundle, recording, GP file and stems. On start, RockForge now looks for them in the new folder.
- **Songsterr:** a video whose marks start before the video begins (a count-in marked at negative times) was refused when creating the project. It is now accepted, and every bar sits on its own mark. Contributed by mongrelx (#5).
- **Arrangement with no notes:** when the GP track picked for an arrangement has no notes (a vocal, drum or empty track), the error now says which arrangement and which track, and what to do, instead of just "arrangement has no notes".
- **Fretboard — "Only those matching the picked one":** with no note picked, it showed every note on the neck. Now only the equivalents of the picked note show (picked on the neck or clicked on the score), and nothing until you pick one.

## [0.11.1 beta 1] — 2026-10-20

### New

- **Fretboard — All notes:** a new switch beside "Fretboard" names every note of the track's tuning. Click a note to see where else the same sound is, and the same note in another octave. You can show the name with or without the octave, and only the notes matching the picked one or only naturals.
- **Tones:** you can now change when a tone comes in. Drag the change's orange mark on the score, type the seconds in the "Tones of each track" list, or put the cursor in place and press "= cursor".

### Fixes

- **Batch (album):** projects created in a batch bring the score's palm mutes and dead notes again. With the newest versions of one of the app's libraries they were silently dropped.
- **Sections:** sections you edited now follow a sync correction made before the same rebuild, like tone changes. Before, the notes moved and the section stayed at the old time. "+ Add at cursor" puts the section exactly where the cursor is, even with a correction pending.
- **Tones:** a tone change now follows a sync correction made before the same rebuild. Before, the notes moved and the switch stayed at the old time.
- **Rocksmith:** two songs whose names start with the same 30 letters (two live versions, say) no longer replace each other in game, and neither do titles with no Latin letters (Cyrillic, Japanese…). Note: these songs get a new identifier when rebuilt, and the game starts their progress over. Songs with short names do not change.

## [0.11.0 beta 4] — 2026-10-18

### Fixes

- **Projects and files:**
  - A track named "Lead/Rhythm" no longer goes into both arrangements (the build failed).
  - A .gp file locked in Guitar Pro is refused with a message instead of an internal error.
  - A refused new project no longer leaves its recording behind on disk.
  - A project can no longer be deleted while a detection or separation runs on it.
- **Imported score:**
  - A slide in at fret 1 no longer turns an earlier note into a slide lasting seconds.
  - Trills keep their fingering and their final slide.
  - The capo no longer pushes slide targets past fret 24.
  - A GP7 lyric line on a bar that is never played no longer appears at the start.
- **Export to Guitar Pro:**
  - Very fast notes on the same string no longer break the file.
  - Rounding the BPM no longer builds up drift, and the tempo of bars without notes is no longer lost.
  - A tempo correction wins over a tempo left on another track.
- **Lyrics:**
  - UltraStar syllables of one word are joined.
  - An LRC line with several times is sung at each of them.
- **DLC Builder:** a half-step bend and a fully muted chord are now written in the XML.
- **Versions:** when dropping the previous version, the separated instruments go only to a version that uses the same recording, and sibling versions still find them.
- **Downloads:** two bundle downloads at once no longer break it.
- **Tones:** a tone with invalid values is refused straight away, instead of failing the build.
- **Windows:** Japanese or Cyrillic tags or paths no longer make the build fail.
- **.exe:**
  - Without WebView2, it shuts down again when the browser tab is closed.
  - Installing the components no longer hangs forever on a stalled download.
- **Editor:**
  - The note selection and ↑/↓ no longer carry over to the other track.
  - Opening another project quickly no longer shows the previous one's score or recording.
  - The 3D highway closed while loading no longer starts.

## [0.11.0 beta 3] — 2026-10-18

### New

- **Merge two tracks: choose the bars** (New project → Tracks, and Edit info). A grid of the
  song's bars says which go into the arrangement; by default only the bars where the arrangement
  has no notes — so a LEAD with few notes takes the RHYTHM's parts only where it is silent. Click,
  drag or Shift+click to choose. Experimental.

### Fixes

- **Moving notes and chords without spoiling the tempo.** Notes were moved with the "Drag" mode,
  which is a sync tool: each drag stretches the timing around it, changes the bars' BPM and does
  not let a note pass another. Now, in **Edit notes**, dragging a box on empty staff (or
  Ctrl+click) selects a chord or several notes, and dragging one of them moves them all — they can
  pass other notes and the tempo does not change. "Drag" says what it does and warns when a note
  tries to pass its neighbour.
- **What you change during a detection is no longer lost.** While "Detect lyrics", "Detect tone"
  or "Separate instruments" ran, an uploaded cover, "Mark as synced", the main chart, swapped tones
  or "Install in game" were undone by the next progress line.
- **Lyric detection works in the .exe.** It always failed, after minutes of separation.
- **A title or artist with an accent ("Canção", "Beyoncé") gets its .psarc** when Wwise is
  installed. The song's internal name is now unaccented letters only (songs with accents get a new
  internal name; install them in the game again).
- **Editing a note no longer removes its slide**, nor its bend curve, its link to the next note or
  its fingering. Pasting notes keeps the slide too.
- **The sync tools no longer fold the score** when used after setting the "Song start": "Drag",
  "Mark", "Move following", "Correct from here" and "Mark while listening" pin the start and end of
  the song. The notes after used to lose the correction and the rebuild could fail with "beats must
  be in chronological order"; now, if a correction folds the timing, the message says where.
- **The "Cursor" snap works** (it took notes to the song's last beat).
- **"Guitar Pro with the edited notes" keeps the capo.**
- **"Check PSARC" no longer reports a fault** for a song with slap, pop or tap.
- **A refused cover (too big, or not an image) no longer deletes the cover that was there.**
- **A project (.rfproj) or sync file with a wrong value is refused** naming it, instead of taking
  the home page down.
- **GP7/8 files with a piano (two staves) before the guitar** read the right track.

## [0.11.0 beta 2] — 2026-10-18

### New

- **Merge two tracks into one arrangement** (New project → Tracks, and Edit info): for a part the
  file split into two tracks — Songsterr often does this with a single guitarist — the notes of
  the second track go into the chosen arrangement. Both must have the same tuning and capo; where
  both play the same string at the same moment, the arrangement's note stays.
- **Audio bars: a line to see whether they line up.** With the mouse over the bars or the score,
  a line runs down both lanes and the bars say how far the nearest note is before or after the
  attack ("Note 20 ms before the attack", green when it hits). **Ctrl + mouse wheel** zooms where
  the mouse is.

## [0.11.0 beta 1] — 2026-10-18

### New

- **Counting installs, only if you say yes**: the home page asks once whether the install may
  count, so it is known how many people use RockForge (GitHub only shows downloads). Once per
  version it sends a random number, the version, the kind of install and the system — nothing
  about you or your songs, and the IP address is not kept. Turn it off in Settings → General →
  **Count this install**, and what was sent is deleted.
- **Export and import the project** (Export → **RockForge project (.rfproj)**; home page →
  **Import project**): the whole project in one file — the recording, the Guitar Pro file, the
  cover, every correction and, if you want, the separated instruments — to open it on another
  computer, keep a copy or send it to someone. Importing makes a new project, built again.
- **Audio bars above the score** (Score → **Audio bars**): one lane with the recording and one
  with the sound of the track's notes, on the same time axis. Where their peaks do not fall
  together, the score is out of time. The recording's bars show the **attacks** — each strike a
  narrow peak, even on a distorted guitar — or the **volume**, of what is playing, the full mix or
  a separated instrument (the guitar, the bass… and, for the attacks, the drums); the notes' bars
  follow pending corrections. Turned on with nothing separated, they first ask whether to separate
  the instruments (then they move to the track's own); **Cancel** shows the mix's volume without
  separating or analysing anything.
- **3D highway: the hand's frets light up when a note strikes the strings**, as in Rocksmith — a
  glowing rectangle around the frets the hand is in (2–5, for example), lit while the note sounds.

## [0.10.0 beta 17] — 2026-10-18

### New

- **Tones imported from a text show in a chart**, like the per-section suggestions' one: on each
  track, a strip with the tone that sounds at each moment, the sections under it and, after
  **Detect tone**, the recording's distortion above it, to compare. It shows when the answer is
  read and stays in **Tones of each track** once applied (also with the tones you mark by hand);
  clicking a part takes the cursor there.

## [0.10.0 beta 16] — 2026-10-17

### New
- **What's new after every update:** when you open a new version, the home page lists everything
  that changed since the version you last used — the same entries as these notes — until you
  press "Got it". In Settings → General → About RockForge, "What's new in this version" shows
  them again.
- **Select from the cursor to the end** (Notes ▾, or Shift+End): every note of the track from
  there to the end is selected, and in "Drag" mode dragging one moves them all. Asked for by a
  user, to line a song up from start to end.
- **One tempo** (Sync → Tempo): when the score changes tempo midway and the recording does not,
  it puts every bar of the track at the same BPM, the start where it is.
- **Guide: syncing step by step**, on a tab that was never synced (tempo, first bar, then
  lining up along the song).

### Fixed
- **Dragging a selection stretched the notes before it:** with another pending correction (the
  "Song start", for example), the notes between that correction and the selection were partly
  dragged along, and those after the selection lost the correction. Now only the selection moves.

## [0.10.0 beta 15] — 2026-10-17

### New
- **Import tones from a text** (Tones page): "Copy the request" prepares a request for ChatGPT
  (or another assistant) with the song, the tracks, the sections with their bars and times and the
  game's gear; you paste its answer and "Read the answer" shows the tones — amp, cabinet, pedals,
  racks and their settings — and where each one comes in on each track, given by bar, section or
  time. Every adaptation is shown (gear read as the closest one, a knob outside its limits, one
  tone too many on a track); "Apply" changes the tones like an edit of your own, with undo, and
  "Apply and rebuild" saves them.

## [0.10.0 beta 14] — 2026-10-17

### New
- **A star on GitHub:** a "Give it a star" button beside "Buy me a coffee" (and in Settings →
  General → Support the project) opens RockForge on GitHub. Once a first project has been built,
  the home page asks once, quietly, whether you could give it a star — with "Not now" (once more
  in 30 days) and "Don't ask again". Nothing is sent.

## [0.10.0 beta 13] — 2026-10-17

### New
- **Score legend:** the "Legend" switch (beside "Fretboard" and "3D highway") shows what each mark
  on the score means, drawn as it appears — notes, rings, tails, bars, sections, tones,
  corrections, hand position, track tabs and the recording's attacks (the orange circles and
  ticks). The "Recording attacks" card shows its four.
- **About RockForge** (Settings → General): the version and which build of it is running (the
  commit, when it was built, how it was installed), and **"Copy information for a report"**, which
  puts the build, the system, the external software found and the end of the technical log on the
  clipboard for a bug report — without passwords, tokens or your user name.
- **Technical log** in `logs/` inside the work folder (`rockforge.log`, and `rockforge-worker.log`
  for a separate worker): every line with its time, level and part of the app, rotated so it never
  grows past ~12 MB. An unexpected error now gives an id you can quote, and the same id is in the
  log. The level is `ROCKFORGE_LOG_LEVEL`.

### Changed
- **Version numbers follow Semantic Versioning**, `0.10.0-beta.13` and so on, with dev, beta,
  release-candidate and stable stages and fixed rules for what comes next (`docs/VERSIONING.md`).
  Every bug found, every fix and every release is now recorded with a permanent id in
  `tracking/` (`BUG_LOG.md`, `FIX_LOG.md`, `RELEASE_LOG.md`), the whole history included, and a
  version is only published when it meets the release criteria (`docs/RELEASE_PROCESS.md`).
- The `.exe`'s console output moved to `logs/console.log`, with the three previous runs kept;
  `start.bat` keeps the previous `logs\worker.log` as `worker.prev.log`.

### Fixed
- **The 3D highway grabbed the mouse wheel:** scrolling the page with the mouse over the 3D
  highway zoomed the highway instead. The wheel now moves the camera only after you click the
  highway; Esc or a click elsewhere lets go of it.
- **"Wwise not installed" with Wwise installed:** the `WWISEROOT` variable the Audiokinetic Launcher
  leaves in Windows often points at another version (2024/2025), and RockForge took it as final
  without looking for the 2023.1 installed beside it. Only the folder you choose in Settings is
  final now. A Wwise conversion that fails no longer says "Wwise not found" either: it shows
  Wwise's own error. And a .psarc without sound no longer shows as "Playable PSARC" in "Before you
  use it".

## [0.10.0 beta 12] — 2026-10-17

### New
- **Edit notes — drag, and change the fret with the arrows:** in "Edit notes" mode, drag a note to
  another time or string; ↑/↓ move the last clicked note one fret up or down (with Ctrl, an
  octave), and it sounds. With Shift, dragging duplicates the note or chord and moves the copy. The end of a note's tail
  can be dragged to change its length (sustain).

### Fixed
- **A deleted note kept playing until the rebuild:** the note click, the "synthesized" source and
  the fretboard played the chart as built. They now play what is on screen, pending edits included.
- **Inserting a note in a solo made a chord:** the new note snapped to the nearest whole beat,
  which in a fast solo is the previous note's. It now snaps to sixteenths at most (with Alt,
  free).
- **"Song start" after the automatic sync:** moving the start only adjusted the first stretch of
  the song. It now shifts the whole chart, keeping the corrections already made.

## [0.10.0 beta 11] — 2026-10-17

### Fixed
- **Chords "painted" top to bottom in game:** a chord with open strings and no sustain (a 0-0-0
  power chord in a drop tuning, say) went out without the chord notes the game draws it from, and
  showed as a solid block of colour. It now goes out the way DLC Builder writes it. The PSARC check
  (Export → "Before you use it") points the fault out in an older PSARC — just rebuild.

## [0.10.0 beta 10] — 2026-10-16

### New
- **3D highway with a free camera:** drag to turn the view up to 120° either way and from level
  with the highway (0°) to a view from above (90°); the mouse wheel moves closer or further and a
  double-click resets. The same axes are under "Camera", and the view is remembered.
- **Recording attacks — choose the instrument:** "Measure on" picks a separated instrument (the
  guitar by default, the bass on the Bass chart) or the mix. With nothing separated, it asks
  before measuring the mix. On a separated instrument, the faint leftovers of the others (which
  the separation leaves behind) no longer show as false attacks.

### Fixed
- **Recording attacks with an intro silence:** in a project with an intro silence the attacks
  were drawn that much late, and notes in sync sat between the ticks. The automatic sync had
  the same offset.
- **Reload GP file with the file's own audio:** the separated guitar and the tone detection of
  the old recording no longer carry over to the new version (they described another recording).

## [0.10.0 beta 9] — 2026-10-16

### New
- **Recording attacks** (Sync inspector): marks above the score where the recording has attacks
  and highlights the differences with the tab — notes with no attack nearby and strong attacks
  with no note —, with "Previous/Next difference" to get there. For tabs with the wrong rhythm.
  It measures the guitar stem when the instruments have been separated, otherwise the mix. It
  tells when something is played, not which notes; nothing in the score changes.

### Fixed
- **Long notes ring for their whole length in the preview**: the editor's note sound (each
  note's tick and the “synthesized” source) played every note as a short pick, even held ones.
  Each note now lasts the sustain drawn on the score; short notes sound as before.

## [0.10.0 beta 8] — 2026-10-16

### Changed
- **The “A new version is out” notice arrives sooner**: the app asks GitHub at most once an hour
  (it was once a day), and a page left open asks again every hour.

### Fixed
- **A cover from your computer when creating the project**: step 4 of “New project” only offered
  a result of the online search or “No cover”. It now also takes a JPEG or PNG image from your
  computer, which goes into the first build (before, only on the Cover page, after creating).
- **The `.exe` never used the GPU**: the app asked the `.exe` itself whether there was a GPU,
  and the `.exe` carries no PyTorch (it lives in the extra components' Python) — so stem
  separation and tone and lyric detection always ran on the CPU, even with an NVIDIA card. The
  question now goes to the components' Python.

## [0.10.0 beta 7] — 2026-10-15

### New
- **Sync automatically, with a variable tempo — experimental** (Sync inspector): analyses the
  recording and moves each bar to where its notes sound, letting the tempo change over the song.
  It keeps the chart's beats (it cannot read the song at double or half speed), stays as pending
  corrections one Ctrl+Z undoes, and lists the bars to check by ear (those after a rest and those
  that did not match). It can get it wrong: tested on synthetic recordings, not yet on real songs.
- **An icon of its own**: an orange guitar pick with an anvil and a spark. It shows on the
  `.exe`, the taskbar, the shortcuts, the installer and the browser tab.

### Fixed
- **No mode is selected when a project opens.** “Fix from here” was on by default, and the first
  click on a note re-timed the song; now a click only selects or moves the cursor until you pick
  a mode.
- **The black screen that flashed when clicking some buttons in the `.exe`**: it was the console
  window of each program the app runs behind the scenes (ffmpeg, the extra components' Python,
  yt-dlp…). They all run without a window now.
- **Wwise installed but “not detected”**: RockForge now also looks on every drive (up to two
  folders below the root, like `I:\Rocksmith\Wwise_…`) and at the `WWISEROOT` the Wwise installer
  writes to the registry, and when there is a Wwise it cannot use it says which and why — the
  Audiokinetic Launcher installs the newest version (2024/2025) by default, and only 2019–2023
  converts the audio (as in DLC Builder). Before, it only said “ROCKFORGE_WWISE_ROOT is not set”.
- **Short notes without a sustain tail**: every eighth and sixteenth went out with its Guitar Pro
  length as a sustain, so the game drew a tail behind every note of a riff. Now, as in hand-made
  charts, only a note of a beat or longer is sustained, unless the tail is needed (a slide, a
  linked note, a bend, vibrato, let ring, tremolo, a trill).
- **Voltas (1st/2nd time) on the return after a D.C./D.S.**: repeats were already not taken on
  that return, but the 1st ending was played again before the 2nd. It now follows the usual
  convention — no repeats, the last ending only — and, since a Guitar Pro file does not say which
  is meant, the project's warnings say that this is the one assumed.

## [0.10.0 beta 6] — 2026-10-15

### New
- **“Mark by ear”, for tabs that were never synced** (Sync inspector): press play and hit **B** on
  the first beat of every bar (or on every beat), and the notes snap to your taps as you go.
  Backspace takes the last tap back, Esc finishes; you can slow the playback down, and the taps
  are smoothed to remove the shake of the hand. They stay as pending corrections (one Ctrl+Z
  undoes them all) until “Apply and rebuild”.

### Fixed
- **In the `.exe`, the installed extra components were not used** when the “Python for ML”
  setting ended up empty: the card said everything was installed and the rest of the app that
  it was missing. RockForge now finds the components' Python by itself; a path chosen by hand
  still wins.

## [0.10.0 beta 5] — 2026-10-15

Includes what was prepared for beta 4, which was never published.

### New
- **Fret-hand position (FHP) editor.** A lane under the staff shows where the game puts the hand,
  and the new “Fret-hand position (FHP)” mode (key 0) lets you add, change (fret and width) and
  delete positions, track by track; a note outside its position gets a red ring. Your positions
  go into the `.psarc` (at every difficulty level) and the DLC Builder project; Notes ▾ → “Back
  to automatic” returns to the computed ones. The 3D highway follows them.
- **Bass arrangement.** Pick the bass track of the Guitar Pro file in the wizard (or in “Edit
  info”) and the project gains a BASS arrangement, encoded the way DLC Builder does it. A
  5-string bass is folded onto the four strings that lose the fewest notes, with a warning; a very
  low tuning (B standard) is written an octave up at 220 Hz, as DLC Builder does, so the game
  detects the notes. The score, the fretboard and the 3D highway show four strings. Not played in
  game yet — tell us how it goes.
- **New version notice** on the home page: RockForge asks GitHub's Releases, at most once a day,
  whether a newer version is out (turned off in Settings → General). Someone using `start.bat`
  with git does not see it, since that updates itself.
- **The `.exe` installs the extra components by itself**: audio analysis, tone and lyric
  detection, PDF conversion and YouTube audio. The installer offers them (ticked) and so does the
  home page; RockForge downloads a Python 3.11 of its own with the packages (PyTorch with CUDA
  when there is an NVIDIA GPU) and Deno into the account's local app data, and the uninstaller
  removes them. The PDF import now works in the `.exe`.
- **Wwise is found by itself** where the Audiokinetic Launcher installs it, or set in Settings →
  General → “Wwise folder”. The home page and the installer's last page say when it is missing
  (its licence does not allow bundling it).

### Changed
- **The automatic fret-hand positions were redone** from hand-made charts: a chord puts the hand
  where its index finger is, other notes leave the hand where it is while a finger reaches them,
  and the hand only moves at the first note it cannot reach. Against two community CDLC they
  agree on 98% of the notes (80% before), with the same number of moves.
- The XML for DLC Builder now carries the same automatic fret-hand positions as the `.psarc`
  (they used to be worked out two different ways).

### Fixed
- **In the `.exe`, the "Download" buttons did nothing** (and showed no error): the app's own
  window blocked downloads. It now opens the Save As dialog.
- **The Guitar Pro file's capo was ignored.** It is now read (GP3-5 and GP7/8): frets are counted
  from the nut, as in Rocksmith, and the arrangement carries the capo.
- **Without Wwise, the `.psarc` carried the whole WAV** (about 30 MB) where the game never reads
  it. Not any more: the audio stays in the bundle for DLC Builder and the app says Wwise is
  missing.
- A difficulty level holding only open strings had no anchor in the `.psarc` (caught by the PSARC
  check on a bass whose simplest notes are its open roots).

## [0.10.0 beta 3] — 2026-10-15

### New
- A **“Buy me a coffee”** button (PayPal) on the home page and a **Support the project** card in
  Settings → General. RockForge stays free.
- A **tutorial video** (Portuguese and English) and a GIF in the README.

## [0.10.0 beta 2] — 2026-10-15

### Distribution
- **Windows installer and portable zip** on the Releases page, built and tested automatically
  (the `.exe` starts and makes a project before it is published), with a `SHA256SUMS.txt`. They
  need no Python and carry ffmpeg (an LGPL build, with its licence and the link to its source).
- Licences made clear: the code adapted from alphaTab is in two files of its own, under MPL-2.0;
  everything else is MIT.
- Fixed in the `.exe`: a project without tones of its own made no `.psarc` (DLC Builder's default
  tones were missing from the package). Found by the automatic test of the `.exe`.

### Added
- **3D highway with Rocksmith's symbols:** the note no longer carries the fret number — the
  neck's fret number turns amber and glows as a note on that fret comes, and stays lit while it
  sounds ("Fret on the note" puts the number back on the note). The technique letters give way to
  the game's symbols: ▼ hammer-on and ▲ pull-off on the note; above it, a bow tie (palm mute), a
  ring with a dot (harmonic), an eye (pinch), a wide V (tapping), a block with a notch / with a
  peak (slap / pop) and ˄ chevrons for the bend's strength; a double frame (accent); a wavy trail
  (vibrato) and a zigzag one (tremolo picking).
- **Undo / Redo** for everything pending: sync corrections, tempo, notes, lyrics, sections,
  tones and the build options, on any page of the project (buttons in the top bar, Ctrl+Z,
  Ctrl+Shift+Z or Ctrl+Y). Before, only the last note delete could be undone.
- **Changes not yet applied are saved automatically** in this browser: closing the app before
  "Apply and rebuild" no longer loses them, and reopening the project asks whether to recover
  them.
- **Repeat a passage (A–B)** in the transport: mark A and B at the cursor (or [ and ]) and
  playback stays in that passage until you turn it off (L); the passage shows on the score.
  With the speed, it lets you hear a bit slowly until the sync is right.
- **Keyboard shortcuts in sight:** **?** (or the key button) lists them all; **1–9** pick the
  score's mode, with the number beside each one in the Mode ▾ menu.
- **Linked notes:** a Guitar Pro legato slide (the landing note not picked again) reaches the game
  as Rocksmith has it — the note runs on into the next without a new attack, in the DLC Builder
  XMLs and in the PSARC. On the score, an arc over the note. The "Guitar Pro with the edited
  notes" export writes it back as a legato slide.
- **Arpeggios:** single notes let ring over one chord shape (at least three, on three strings,
  in one hand position) now show in game with the chord's shape above them, like the arpeggios of
  the original songs. Guitar Pro does not mark arpeggios, so they are worked out; on the score
  they get an "arpeggio C" bracket underneath.
- The PSARC check ("Before you use it", on the Export page) also checks the links and the
  arpeggios.
- The project's top bar no longer draws the status over "Edit info"/"Previous version" on narrow
  screens: the status and "Pending" shrink and "Download" keeps only its icon.

### Security
- A title, tone name, section or lyric from outside (a GP file, Songsterr, LRCLIB, other
  people's CDLC) can no longer run code in the page: text is now escaped inside attributes too.
- The server only answers to `localhost`/`127.0.0.1`: a web page that points its own domain at
  your computer (DNS rebinding) is refused. Other names go in `ROCKFORGE_ALLOWED_HOSTS`. A
  request with `Origin: null` counts as coming from another site.
- Every response carries `X-Content-Type-Options: nosniff` and cannot be shown inside another
  site.
- Docker: the image now makes the `.psarc` (the `[psarc]` extra was missing).

### Fixed
- A GP8 file's audio in `.opus`, `.webm`, `.aac`, `.mp4` or `.wma` (and a YouTube download in
  those formats) was found but then refused by the build. There is now one list of formats, and
  they can be uploaded too.
- A double click on "Apply and rebuild" created two versions.
- A late answer for a project you had closed (or left for another one) reopened it; and tone/stem
  detection kept polling the new project after you switched.
- `1:60` in the length of lyrics found online and `[00:60.00]` in the exported LRC.
- A negative intro silence was accepted when creating a project and put the corrections out of
  line after a tempo change.
- The "Lead/Rhythm (exp.)" checkbox, which no longer did anything, is gone.
- **The tuning deviation reaches the game.** "Detect tuning" measured how many cents the recording
  is off A440, but the value never reached the `.psarc` (it always said 0). There is now a "Tuning
  deviation (cents)" field (−50 to +50) in Export → Build options, filled by the detection or by
  hand, the same on every track. The six "Tuning (MIDI)" numbers, which did nothing either, are
  gone: the strings' tuning is changed in "Edit info".

## [0.10.0 beta 1] — 2026-10-14

First public version, in beta: ready to use, but waiting for more testing in the game and on
a PC without Python before 1.0.0.

### Creating a project
- Guitar Pro 3, 4, 5 and 7/8 (`.gp`) files: notes, frets, techniques, tempos, sections and lyrics
  read from the file; repeats, voltas and D.S./D.C. jumps in the order they are played; a Guitar
  Pro 8 file's sync points and audio.
- No Guitar Pro file: the tab imported from a Songsterr link (with the per-bar video timings), or a
  PDF or picture of the tab converted by PDF-to-GP5.
- The recording: an audio file, the audio inside the GP8 file, or the audio of a YouTube video.
- A 4-step wizard and a batch mode for whole albums; album, year, cover and synced lyrics looked up
  online and chosen by you.

### Syncing and editing
- Song start, BPM stretch, "Fix from here", dragging notes and passages, aligning bars, per-bar
  tempo, and a main track whose corrections reach the others.
- Each track marked as synced on its own.
- Note editor (frets, techniques, insert, delete, copy and paste) and section editor on the score.
- Rocksmith-style 3D highway.

### Tones and lyrics
- Tone editor with the game's gear, a tone library, and the tones of the songs in your `dlc`
  folder.
- Per-track tones, tone changes, tone detection and a suggested tone for each part.
- Lyrics from the GP file, LRCLIB or the recording (WhisperX), lined up with the voice and editable
  beside the score.

### For the game
- A native, playable `.psarc` (with Wwise) and a DLC Builder project, always both.
- Dynamic difficulty, chord fingering and hand shapes.
- `.psarc` check and installation into the game's `dlc` folder.
- Export back to Guitar Pro: the corrected tempos in a copy of your file, or the edited notes in a
  new GP5.

### Distribution
- MIT licence, third-party notices and legal notice; home page, user guide and technical
  documentation in Portuguese and English; `start.bat` messages in both languages.
