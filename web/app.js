// A stroke icon from the sprite at the top of index.html. A declaration, not a
// const: some tables near the top of this file build their markup at load.
// Whether the keyboard belongs to a field (a text box, a select, an editable
// element): the page's own shortcuts then stay out of the way.
// A shown popup next to the click (below and to the right), kept inside the
// window: to the click's left when it would run off the right edge.
function placePopup(pop, clientX, clientY) {
  const w = pop.offsetWidth, h = pop.offsetHeight;
  let x = clientX + 10, y = clientY + 10;
  if (x + w > window.innerWidth - 8) x = clientX - w - 10;
  if (y + h > window.innerHeight - 8) y = window.innerHeight - h - 8;
  pop.style.left = Math.max(8, x) + 'px';
  pop.style.top = Math.max(8, y) + 'px';
}

function typingInField() {
  const el = document.activeElement;
  const tag = el && el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!(el && el.isContentEditable);
}

function icon(name, cls = '') {
  return `<svg class="ic${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

// ── Fluidez da partitura: medição («Mostrar fps») e limite de imagens por segundo ──
// `perf` only collects while «Mostrar fps» is on (Definições → Geral), so it costs
// nothing otherwise. syncFrame hands it every frame's timestamp; the suspect
// tasks wrap their synchronous slices in perfTask/perfSpan, so a long task the
// browser reports (PerformanceObserver) can say which of them it was. The overlay
// text is rewritten at most 4 times a second. window.__rfPerf: the raw numbers.
const perf = {
  on: false, frames: [], head: 0, tasks: [], long: [], lastTs: 0, drawAt: 0, obs: null, period: 1000 / 60,
};
window.__rfPerf = perf;
// State of the playing score's frame loop (declared up here: some of the functions that use
// it run at load, before the code that owns them).
let _userInputAt = -1e9;      // when the user last did something (showArr waits during play otherwise)
let _showArrDeferred = null;  // the chart to draw once the music stops
let _barWriteAt = 0, _barMax = null;  // the seek bar's last write and range
let _wrapHalf = 0;            // half the score's visible width: read again only when it resizes
let _playheadX = NaN;         // where the playheads were last put
const _syncGate = { next: 0 };  // the frame cap's state (frameDue)
function perfSpan(label) {
  if (!perf.on) return perfSpan.noop;
  const t0 = performance.now();
  return () => {
    const t1 = performance.now();
    if (t1 - t0 < 3) return;
    perf.tasks.push({ label, s: t0, e: t1 });
    if (perf.tasks.length > 300) perf.tasks.splice(0, 100);
    try { performance.measure(`rf:${label}`, { start: t0, end: t1 }); } catch { /* no User Timing */ }
  };
}
perfSpan.noop = () => {};
function perfTask(label, fn) {
  if (!perf.on) return fn();
  const end = perfSpan(label);
  try { return fn(); } finally { end(); }
}
function perfLabelFor(start, dur) {
  let best = null, bestOv = 0;
  for (const t of perf.tasks) {
    const ov = Math.min(t.e, start + dur) - Math.max(t.s, start);
    if (ov > bestOv) { bestOv = ov; best = t.label; }
  }
  return best || '?';
}
function perfFrame(ts) {
  if (!perf.on) return;
  if (perf.lastTs && ts - perf.lastTs < 500) {
    perf.frames.push(ts, ts - perf.lastTs);
    if (perf.frames.length > 40000) { perf.frames.splice(0, 20000); perf.head = Math.max(0, perf.head - 20000); }
  }
  perf.lastTs = ts;
  if (ts - perf.drawAt < 250) return;
  perf.drawAt = ts;
  perfDraw(ts);
}
function perfDraw(ts) {
  const f = perf.frames;
  let i = perf.head;
  while (i < f.length && f[i] < ts - 5000) i += 2;
  perf.head = i;
  let worst = 0, over = 0, sum = 0, n = 0;
  const dts = [];
  for (let k = i; k < f.length; k += 2) { const dt = f[k + 1]; dts.push(dt); sum += dt; n++; if (dt > worst) worst = dt; }
  if (!n) return;
  dts.sort((a, b) => a - b);
  const med = dts[n >> 1];
  if (!maxFps) perf.period = med;  // the display's own rate, as the frames show it
  const expected = maxFps ? 1000 / maxFps : med;
  const limit = Math.max(20, expected * 1.2);
  for (const dt of dts) if (dt > limit) over++;
  let last = null;  // the last long task of the window shown (the last 5 s)
  for (let k = perf.long.length - 1; k >= 0; k--) if (perf.long[k].t >= ts - 5000) { last = perf.long[k]; break; }
  const el = document.getElementById('perfRail');
  if (!el) return;
  el.hidden = false;
  const fps = Math.round(1000 * n / sum);
  const ratio = fps * expected / 1000;
  el.dataset.state = ratio >= 0.9 ? 'ok' : ratio >= 0.6 ? 'warn' : 'bad';
  document.getElementById('perfFps').textContent = String(fps);
  document.getElementById('perfWorst').textContent = Math.round(worst) + ' ms';
  document.getElementById('perfOverLbl').textContent = '>' + Math.round(limit);
  document.getElementById('perfOver').textContent = String(over);
  el.title = T('{fps} fps · pior {worst} ms · {over} imagens acima de {limit} ms', {
    fps, worst: Math.round(worst), over, limit: Math.round(limit),
  });
  // The sparkline: the window's frame times in time order, at most 60 points.
  const step = Math.max(1, Math.ceil(n / 60));
  const top = Math.max(2 * limit, worst);
  const pts = [];
  const count = Math.ceil(n / step);
  for (let j = 0, k = i; k < f.length; j++, k += 2 * step) {
    let m = 0;
    for (let q = 0; q < step && k + 2 * q < f.length; q++) m = Math.max(m, f[k + 2 * q + 1]);
    const x = count > 1 ? (60 * j) / (count - 1) : 30;
    pts.push(x.toFixed(1) + ',' + (22 - (22 * Math.min(m, top)) / top).toFixed(1));
  }
  document.getElementById('perfLine').setAttribute('points', pts.join(' '));
  const ly = (22 - (22 * limit) / top).toFixed(1);
  const lim = document.getElementById('perfLimit');
  lim.setAttribute('y1', ly); lim.setAttribute('y2', ly);
  const lg = document.getElementById('perfLong');
  if (last) {
    lg.hidden = false;
    lg.textContent = Math.round(last.dur) + ' ms · ' + last.label;
    lg.title = T('Última tarefa longa: {ms} ms ({what})', { ms: Math.round(last.dur), what: last.label });
  } else lg.hidden = true;
}
function setShowFps(on) {
  perf.on = !!on;
  if (!perf.on) {
    perf.frames.length = 0; perf.head = 0; perf.lastTs = 0;
    const el = document.getElementById('perfRail');
    if (el) el.hidden = true;
    if (perf.obs) { perf.obs.disconnect(); perf.obs = null; }
    return;
  }
  if (!perf.obs && window.PerformanceObserver && (PerformanceObserver.supportedEntryTypes || []).includes('longtask')) {
    try {
      perf.obs = new PerformanceObserver(list => {
        for (const e of list.getEntries()) {
          perf.long.push({ t: e.startTime, dur: e.duration, label: perfLabelFor(e.startTime, e.duration) });
          if (perf.long.length > 200) perf.long.splice(0, 100);
        }
      });
      perf.obs.observe({ entryTypes: ['longtask'] });
    } catch { perf.obs = null; }
  }
}
// The cap on the score's frames per second ('max' = the display's own rate; never
// above it: a skipped frame is skipped by its rAF timestamp, so a 30 Hz display with
// a cap of 60 just runs every frame). window.RF_MAX_FPS is what highway3d.js reads.
let maxFps = 0;
window.RF_MAX_FPS = 0;
function setMaxFps(v) {
  maxFps = v === '60' || v === 60 ? 60 : v === '30' || v === 30 ? 30 : 0;
  window.RF_MAX_FPS = maxFps;
}
// True when a frame stamped `ts` is due under the cap; `gate` is the loop's own state.
function frameDue(gate, ts) {
  if (!maxFps) { gate.next = 0; return true; }
  const period = 1000 / maxFps;
  if (ts + 1.5 < gate.next) return false;
  gate.next = (gate.next && ts - gate.next < period ? gate.next : ts) + period;
  return true;
}
try {
  setMaxFps(localStorage.getItem('rf-max-fps'));
  setShowFps(localStorage.getItem('rf-show-fps') === '1');
} catch { /* storage blocked: the display's rate, no overlay */ }
(function initFluidity() {
  const chk = document.getElementById('sShowFps'), sel = document.getElementById('sMaxFps');
  if (chk) {
    chk.checked = perf.on;
    chk.addEventListener('change', () => {
      setShowFps(chk.checked);
      try { localStorage.setItem('rf-show-fps', chk.checked ? '1' : '0'); } catch { /* no storage */ }
    });
  }
  if (sel) {
    sel.value = maxFps ? String(maxFps) : 'max';
    sel.addEventListener('change', () => {
      setMaxFps(sel.value);
      try { localStorage.setItem('rf-max-fps', sel.value); } catch { /* no storage */ }
    });
  }
})();

// ── Modern file inputs ───────────────────────────────────────────────────────
document.querySelectorAll('.file-drop').forEach(drop => {
  const inp = drop.querySelector('input[type="file"]');
  const txt = drop.querySelector('.file-drop-text');
  const placeholder = txt.textContent;
  txt.dataset.default = placeholder;  // so the wizard reset can restore it
  inp.addEventListener('change', () => {
    if (inp.files.length) {
      txt.textContent = inp.files.length > 1
        ? T('{n} ficheiros ({first}, …)', { n: inp.files.length, first: inp.files[0].name }) : inp.files[0].name;
      drop.classList.add('has-file');
    } else {
      txt.textContent = placeholder;
      drop.classList.remove('has-file');
    }
  });
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('drag-over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('drag-over'));
  drop.addEventListener('drop', () => drop.classList.remove('drag-over'));
});

// ── "Novo projeto" creation wizard ────────────────────────────────────────────
// Steps: 1 GP file (→ inspect), 2 tracks, 3 recording+offset, 4 details.
// Step 1 is its own form (submit = inspect); steps 2-4 share gpJobForm
// (submit = create). Nav is a shared footer; "Seguinte" on step 1 triggers the
// inspect, which advances to step 2 on success.
let wizardStep = 1;
const WIZARD_MAX = 4;

function setWizardStep(n) {
  wizardStep = Math.min(WIZARD_MAX, Math.max(1, n));
  document.querySelectorAll('#newJobOverlay .wizard-pane').forEach(p => {
    p.hidden = Number(p.dataset.step) !== wizardStep;
  });
  document.querySelectorAll('#wizardSteps .wz-dot').forEach(d => {
    const s = Number(d.dataset.s);
    d.classList.toggle('active', s === wizardStep);
    d.classList.toggle('done', s < wizardStep);
    d.classList.toggle('later', s > wizardStep);
  });
  const name = document.querySelector(`#wizardSteps .wz-dot[data-s="${wizardStep}"] .wz-lbl`)?.textContent || '';
  document.getElementById('wizardStepLabel').textContent =
    T('Passo {n} de {m} · {name}', { n: wizardStep, m: WIZARD_MAX, name });
  document.querySelector('#newJobOverlay .pv-scroll').scrollTop = 0;
  // Step 1 has no data yet → hide "Anterior"; last step swaps "Seguinte" for "Criar".
  document.getElementById('wizardPrev').style.visibility = wizardStep > 1 ? '' : 'hidden';
  document.getElementById('wizardNext').style.display = wizardStep < WIZARD_MAX ? '' : 'none';
  document.getElementById('wizardCreate').style.display = wizardStep < WIZARD_MAX ? 'none' : '';
  if (wizardStep === WIZARD_MAX) { maybeAutoAlbumSearch(); maybeAutoLyricsSearch(); }
}

function wizardSlotTrack(slot) {
  return document.querySelector(`#gpJobForm select[name=${slot}_track]`).value;
}
// Validate the current step before advancing. Returns true if OK.
function validateWizardStep() {
  if (wizardStep === 1) {
    if (!document.querySelector('#gpInspectForm input[name=file]').files.length && !songsterrImported) {
      toast(T('Escolhe um ficheiro Guitar Pro, um PDF ou uma imagem da tab, ou importa a tab do Songsterr.')); return false;
    }
  } else if (wizardStep === 2) {
    const anyTrack = ['lead_track', 'rhythm_track', 'combo_track', 'alt_lead_track', 'alt_rhythm_track', 'bass_track']
      .some(n => document.querySelector(`#gpJobForm select[name=${n}]`).value !== '');
    if (!anyTrack) { toast(T('Atribui pelo menos uma pista.')); return false; }
    const merge = readMergePickers(document.getElementById('wzMerge'), wizardSlotTrack);
    if (typeof merge === 'string') { toast(merge); return false; }
  } else if (wizardStep === 3) {
    if (!usingEmbeddedAudio() && !ytAudio && !document.querySelector('#gpJobForm input[name=audio]').files.length) {
      toast(T('Escolhe a gravação (áudio) da música ou descarrega a do vídeo.')); return false;
    }
  }
  return true;
}

// A GP8 file can carry its own recording — the exact audio its sync points were
// made against. When it does, the wizard uses it instead of asking for an
// upload (an upload of the ORIGINAL file can start earlier: tools that build
// these files trim the intro before embedding, and that is a constant offset).
function usingEmbeddedAudio() {
  const row = document.getElementById('gpEmbeddedAudioRow');
  return !row.hidden && document.getElementById('useEmbeddedAudio').checked;
}
function applyEmbeddedAudioChoice() {
  // The GP8 file's own audio, or the chosen YouTube video's (fetched), both
  // stand in for an upload.
  const provided = usingEmbeddedAudio() || !!ytAudio;
  document.getElementById('gpAudioUploadField').hidden = provided;
  // The file's own recording is the right one; a download would be another.
  document.getElementById('ytBlock').hidden = usingEmbeddedAudio();
  // `required` would block the submit on a field the user never needs to fill.
  document.querySelector('#gpJobForm input[name=audio]').required = !provided;
  refreshSongsterrAudioWarn();
}
// The chosen YouTube video's audio, fetched by /youtube/audio: {token, videoId, name, size}.
let ytAudio = null;
document.getElementById('useEmbeddedAudio').addEventListener('change', applyEmbeddedAudioChoice);

// Songsterr's per-measure timestamps for the chosen video (null = not used).
// Only the times travel; the recording is the user's own.
let songsterrSong = null;
let songsterrPoints = null;
// A tab imported from Songsterr: its own tempo map as bar times
// ({times, count, decimal, song, revision}), and which timing step 3 uses —
// 'tab' (that map, for the MP3 Songsterr plays) or 'video' (a video's times).
let songsterrTab = null;
let songsterrSyncMode = 'video';
// The start a video's times put in "Início", so switching away resets only that.
let songsterrVideoStart = null;
// The import could not fetch Songsterr's videos (a failed request, not "none"):
// the video block stays in sight with its error and its "Procurar vídeos".
let songsterrVideosFailed = false;
// The video id whose audio is being downloaded, so a second download of it is
// not started while the first runs.
let ytDownloading = null;
const SONGSTERR_FEATURES = {
  alternative: T('vídeo alternativo'), backing: 'backing track', solo: 'solo', playthrough: 'playthrough',
};
function resetSongsterr() {
  songsterrSong = null; songsterrPoints = null; songsterrTab = null;
  songsterrVideoStart = null; songsterrVideosFailed = false;
  document.getElementById('songsterrChoice').hidden = true;
  document.getElementById('songsterrBlock').hidden = false;
  document.getElementById('songsterrAudioWarn').hidden = true;
  document.getElementById('songsterrBlock').open = false;  // an extra: closed unless wanted
  document.getElementById('songsterrLink').value = '';
  document.getElementById('songsterrVideo').hidden = true;
  document.getElementById('songsterrInfo').textContent = '';
  document.getElementById('songsterrSmoothRow').hidden = true;
}
// Step 1 took another file (a GP upload or a PDF) after a Songsterr import:
// that tab's times — its tempo map, a video's points, the video's audio and
// the start they set — belong to the tab, not to this file.
function forgetSongsterrForNewFile() {
  const vids = songsterrSong && songsterrSong.videos ? songsterrSong.videos : [];
  if (ytAudio && vids.some(v => v.video_id === ytAudio.videoId)) {
    ytAudio = null;
    document.getElementById('ytAudioInfo').textContent = '';
  }
  const offset = document.querySelector('#gpJobForm input[name=offset_s]');
  if (songsterrVideoStart !== null && offset.value === songsterrVideoStart) offset.value = '0';
  resetSongsterr();
  applyEmbeddedAudioChoice();
}
function resetYtAudio() {
  ytAudio = null;
  document.getElementById('ytBlock').open = false;
  document.getElementById('ytLink').value = '';
  document.getElementById('ytAudioInfo').textContent = '';
  document.getElementById('ytCookies').value = '';
}
// The 11-character id of a YouTube video from a link (watch?v=, youtu.be/,
// shorts/, embed/, live/) or a bare id; null when there is none. Only the id
// is sent to the server, which builds the URL itself.
function youtubeVideoId(text) {
  const s = String(text || '').trim();
  const ID = /^[A-Za-z0-9_-]{11}$/;
  if (ID.test(s)) return s;
  let u;
  try { u = new URL(s.includes('://') ? s : `https://${s}`); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.split('/')[1];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = u.searchParams.get('v');
    if (!id) {
      const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/);
      id = m && m[1];
    }
  }
  return id && ID.test(id) ? id : null;
}
// The Songsterr video whose times are in use, or null.
function songsterrChosenVideo() {
  const sel = document.getElementById('songsterrVideo');
  return songsterrSong && sel.value !== '' ? songsterrSong.videos[Number(sel.value)] : null;
}
function applySongsterrVideo() {
  const sel = document.getElementById('songsterrVideo');
  const info = document.getElementById('songsterrInfo');
  const v = songsterrSong && sel.value !== '' ? songsterrSong.videos[Number(sel.value)] : null;
  songsterrPoints = v ? v.points : null;
  document.getElementById('songsterrSmoothRow').hidden = !v;
  if (v) {
    // The recording these times belong to is that video's audio: its link
    // goes to the download block, one click away.
    document.getElementById('ytLink').value = v.url;
    document.getElementById('ytBlock').open = true;
  }
  // Audio fetched for ANOTHER video does not match these times.
  if (ytAudio && v && ytAudio.videoId !== v.video_id) {
    ytAudio = null;
    document.getElementById('ytAudioInfo').textContent = '';
    applyEmbeddedAudioChoice();
  }
  if (!v) { info.textContent = T('Tempos do Songsterr não usados.'); refreshSongsterrAudioWarn(); return; }
  const start = v.points[0];
  // Bar 1's instant in THAT video — right as the start when the MP3 is the
  // whole video; a trimmed copy starts earlier, and the user adjusts.
  document.querySelector('#gpJobForm input[name=offset_s]').value = start.toFixed(3);
  songsterrVideoStart = start.toFixed(3);
  refreshSongsterrAudioWarn();
  info.innerHTML = `${icon('check')} ` + T('{n} compassos com tempo marcado.', { n: v.points.length }) + ' ' +
    T('Os tempos são do vídeo {link} — a gravação tem de ser o áudio desse vídeo (descarrega-o em "Não tens o áudio?", acima, ou carrega um MP3 convertido dele; o áudio do próprio Songsterr é outro e não bate).',
      { link: `<a href="${esc(v.url)}" target="_blank" rel="noopener">${esc(v.url)}</a>` }) + ' ' +
    T('O compasso 1 começa em <b>{s} s</b> desse vídeo; já pus esse valor em "Início da música".', { s: start.toFixed(3) }) + ' ' +
    T('Se o teu MP3 foi cortado no início, ajusta-o.');
}
document.getElementById('songsterrVideo').addEventListener('change', applySongsterrVideo);
document.getElementById('songsterrFetch').addEventListener('click', async () => {
  const found = await fetchSongsterrVideos();
  if (found && songsterrTab) {
    songsterrVideosFailed = false;
    setSongsterrSyncMode(readSongsterrSyncPref());
  }
});
async function fetchSongsterrVideos() {
  const link = document.getElementById('songsterrLink').value.trim();
  const info = document.getElementById('songsterrInfo');
  const sel = document.getElementById('songsterrVideo');
  if (!link) { toast(T('Cola o link da música no Songsterr.')); return; }
  info.textContent = T('a procurar no Songsterr…');
  const hint = songsterrCheckHint(info);
  try {
    songsterrSong = await getJSON(`/songsterr?song=${encodeURIComponent(link)}`);
  } catch (err) {
    songsterrSong = null; songsterrPoints = null; sel.hidden = true;
    document.getElementById('songsterrSmoothRow').hidden = true;
    info.textContent = T('Erro: {m}', { m: err.message || err });
    return;
  } finally {
    clearTimeout(hint);
  }
  sel.innerHTML = `<option value="">${T('— não usar os tempos do Songsterr —')}</option>` +
    songsterrSong.videos.map((v, i) =>
      `<option value="${i}">${esc(v.feature ? (SONGSTERR_FEATURES[v.feature] || v.feature) : T('Vídeo principal'))}` +
      ` · ${T('{n} compassos', { n: v.points.length })} · ${esc(v.url)}</option>`).join('');
  sel.value = '0';
  sel.hidden = false;
  applySongsterrVideo();
  return true;
}

// Step 3's choice for a tab imported from Songsterr: whose timing the chart
// follows. Each fits ONE kind of recording, which the card says, so the user
// knows what they are choosing (the tab's tempo was cut to whole BPM in the
// GP5, and a video's times never fit the MP3 Songsterr plays).
function songsterrHasVideos() {
  return !!(songsterrSong && songsterrSong.videos && songsterrSong.videos.length);
}
function setSongsterrTab(b) {
  songsterrTab = b.songsterr_bar_times && b.songsterr_bar_times.length ? {
    times: b.songsterr_bar_times, count: b.songsterr_tempo_count || 1,
    decimal: !!b.songsterr_tempo_decimal, song: b.songsterr_song, revision: b.songsterr_revision,
    bpm: b.tempo,
  } : null;
  const info = document.getElementById('songsterrTabInfo');
  if (!songsterrTab) { info.textContent = ''; return; }
  info.textContent = songsterrTab.count > 1 || songsterrTab.decimal
    ? T('Esta tab tem {n} andamentos diferentes{dec} — sinal de que foi feita a seguir uma gravação.',
      { n: songsterrTab.count, dec: songsterrTab.decimal ? T(', com casas decimais') : '' })
    : T('Esta tab tem um só andamento ({bpm} BPM): bate com uma gravação tocada a tempo fixo; numa gravação que varie, acerta-se depois na partitura.',
      { bpm: songsterrTab.bpm });
}
function readSongsterrSyncPref() {
  try { return localStorage.getItem('rf-songsterr-sync') === 'tab' ? 'tab' : 'video'; } catch { return 'video'; }
}
function setSongsterrSyncMode(mode, { remember = false } = {}) {
  if (!songsterrTab) return;
  if (mode === 'video' && !songsterrHasVideos()) mode = 'tab';
  const changed = mode !== songsterrSyncMode;
  songsterrSyncMode = mode;
  if (remember) { try { localStorage.setItem('rf-songsterr-sync', mode); } catch { /* storage blocked */ } }
  document.getElementById('songsterrChoice').hidden = false;
  document.querySelectorAll('#songsterrChoice input[name=songsterr_sync]').forEach(r => {
    r.checked = r.value === mode;
    r.disabled = r.value === 'video' && !songsterrHasVideos();
  });
  document.getElementById('songsterrVideoNone').hidden = songsterrHasVideos() || songsterrVideosFailed;
  document.getElementById('songsterrVideoFailed').hidden = !songsterrVideosFailed;
  // The video's times and the video picker belong to the other choice — unless
  // fetching them failed: then the block holds the error and the retry.
  document.getElementById('songsterrBlock').hidden = mode === 'tab' && !songsterrVideosFailed;
  const offset = document.querySelector('#gpJobForm input[name=offset_s]');
  if (mode === 'tab') {
    // A video's audio and its bar-1 instant do not fit another recording.
    const fromVideo = ytAudio && songsterrHasVideos() && songsterrSong.videos.some(v => v.video_id === ytAudio.videoId);
    if (fromVideo) { ytAudio = null; document.getElementById('ytAudioInfo').textContent = ''; }
    if (songsterrVideoStart !== null && offset.value === songsterrVideoStart) offset.value = '0';
    songsterrVideoStart = null;
    document.getElementById('ytBlock').open = false;
    applyEmbeddedAudioChoice();
  } else if (changed || !ytAudio) {
    applySongsterrVideo();
    const v = songsterrChosenVideo();
    if (v && !ytAudio && ytDownloading !== v.video_id) downloadYtAudio({ auto: true });
  }
  refreshSongsterrAudioWarn();
}
document.querySelectorAll('#songsterrChoice input[name=songsterr_sync]').forEach(r =>
  r.addEventListener('change', () => { if (r.checked) setSongsterrSyncMode(r.value, { remember: true }); }));
document.getElementById('songsterrUseTab').addEventListener('click', () => setSongsterrSyncMode('tab', { remember: true }));
// A file of the user's own while a video's times are in use: they fit that
// video's audio only, so say so before the project is built on them.
function refreshSongsterrAudioWarn() {
  const box = document.getElementById('songsterrAudioWarn');
  const file = document.querySelector('#gpJobForm input[name=audio]').files[0];
  const v = songsterrChosenVideo();
  const usingVideoTimes = v && !(songsterrTab && songsterrSyncMode === 'tab');
  box.hidden = !(file && usingVideoTimes && !ytAudio && !usingEmbeddedAudio());
  if (box.hidden) return;
  document.getElementById('songsterrAudioWarnText').innerHTML =
    T('Escolheste um ficheiro teu ({name}), mas estão em uso os tempos do vídeo {link}. Só batem se esse ficheiro for o áudio desse vídeo.',
      { name: esc(file.name), link: `<a href="${esc(v.url)}" target="_blank" rel="noopener">${esc(v.url)}</a>` }) + ' ' +
    (songsterrTab
      ? T('Se é o MP3 do Songsterr, usa o andamento da tab.')
      : T('Se é outra gravação, escolhe «não usar os tempos do Songsterr» abaixo e acerta a sincronização na partitura.'));
  document.getElementById('songsterrUseTab').hidden = !songsterrTab;
}
document.querySelector('#gpJobForm input[name=audio]').addEventListener('change', refreshSongsterrAudioWarn);
// The bar times /jobs/gp gets, and where they came from (JobOut.sync_source).
function wizardBarTimes() {
  if (songsterrTab && songsterrSyncMode === 'tab') {
    return { times: songsterrTab.times, source: `songsterr-tab:${songsterrTab.song}:${songsterrTab.revision}` };
  }
  if (songsterrPoints) {
    return { times: songsterrPoints, source: `songsterr:${songsterrSong.song_id}:${songsterrSong.revision_id}` };
  }
  return null;
}

async function downloadYtAudio(opts = {}) {
  const info = document.getElementById('ytAudioInfo');
  const videoId = youtubeVideoId(document.getElementById('ytLink').value);
  if (!videoId) {
    info.textContent = T('Cola o link de um vídeo do YouTube (youtube.com/watch?v=… ou youtu.be/…).');
    return;
  }
  const url = `https://youtu.be/${videoId}`;
  const btn = document.getElementById('ytAudioBtn');
  const browser = document.getElementById('ytCookies').value;
  btn.disabled = true;
  ytDownloading = videoId;
  // Started for a Songsterr video's times (by itself or by the button)?
  const forVideoTimes = !!opts.auto || !!(songsterrTab && songsterrSyncMode === 'video'
    && songsterrHasVideos() && songsterrSong.videos.some(v => v.video_id === videoId));
  info.textContent = T('A descarregar o áudio de {url}… (pode demorar um minuto)', { url });
  try {
    const b = await getJSON('/youtube/audio', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ video_id: videoId, cookies_browser: browser || null }),
    });
    // Started for the video's times, finished after the user chose the tab's
    // tempo instead: that audio is not the recording they will use.
    if (forVideoTimes && songsterrTab && songsterrSyncMode === 'tab') {
      info.textContent = '';
      return;
    }
    ytAudio = { token: b.audio_token, videoId, name: b.name, size: b.size_bytes };
    const sv = songsterrChosenVideo();
    info.innerHTML = `${icon('check')} ` +
      T('Áudio do vídeo descarregado ({mb} MB) — vai ser usado como gravação; não precisas de carregar nenhum ficheiro.',
        { mb: (b.size_bytes / 1048576).toFixed(1) }) +
      (sv && sv.video_id !== videoId
        ? ' ' + T('<b>Atenção:</b> não é o vídeo dos tempos do Songsterr escolhidos, e esses tempos não vão bater com ele.')
        : '');
  } catch (err) {
    ytAudio = null;
    // The server's message already says what to do (install the JS runtime,
    // pick another browser, log in); only the always-true fallback is added.
    info.textContent = T('Não consegui descarregar: {m}. Também podes carregar um MP3 do vídeo.', { m: err.message });
  } finally {
    if (ytDownloading === videoId) ytDownloading = null;
    btn.disabled = false;
    applyEmbeddedAudioChoice();
  }
}
document.getElementById('ytAudioBtn').addEventListener('click', downloadYtAudio);

function openNewJobModal() {
  document.getElementById('newJobOverlay').hidden = false;
  document.getElementById('gpInspectForm').reset();
  document.getElementById('gpJobForm').reset();
  document.getElementById('gpEmbeddedAudioRow').hidden = true;  // until a file says it has one
  applyEmbeddedAudioChoice();
  resetSongsterr();
  resetYtAudio();
  resetWizardAlbum();
  resetWizardLyrics();
  songsterrImported = false;
  document.getElementById('songsterrImportInfo').textContent = '';
  document.getElementById('pdfImportInfo').textContent = '';
  document.querySelectorAll('#newJobOverlay .file-drop').forEach(d => {
    d.classList.remove('has-file');
    const t = d.querySelector('.file-drop-text');
    if (t) t.textContent = t.dataset.default || t.textContent;
  });
  gpToken = null;
  setWizardStep(1);
}
// Anything chosen or typed would be lost, so leaving asks first (the page is
// full-screen now: "Voltar" is one click from throwing a half-made project away).
function wizardStarted() {
  return wizardStep > 1 || !!document.querySelector('#gpInspectForm input[name=file]').files.length
    || songsterrImported || !!document.getElementById('songsterrImportLink').value.trim();
}
async function closeNewJobModal() {
  if (wizardStarted() && !await confirmModal(T('Sair do novo projeto? O que escolheste e preencheste perde-se.'))) return;
  document.getElementById('newJobOverlay').hidden = true;
}
// The rail: a done step goes back to it; the next one is "Seguinte".
document.querySelectorAll('#wizardSteps .wz-dot').forEach(d => d.addEventListener('click', () => {
  const s = Number(d.dataset.s);
  if (s < wizardStep) setWizardStep(s);
  else if (s === wizardStep + 1) document.getElementById('wizardNext').click();
}));
document.getElementById('newJobClose').addEventListener('click', closeNewJobModal);
document.getElementById('wizardPrev').addEventListener('click', () => setWizardStep(wizardStep - 1));
document.getElementById('wizardNext').addEventListener('click', () => {
  if (!validateWizardStep()) return;
  // Step 1's "Seguinte" runs the inspect; its success handler advances to step 2.
  if (wizardStep === 1) {
    if (songsterrImported && !document.querySelector('#gpInspectForm input[name=file]').files.length) {
      setWizardStep(2); return;
    }
    document.getElementById('gpInspectForm').requestSubmit(); return;
  }
  setWizardStep(wizardStep + 1);
});
// Modals that hold typed input (new project, batch, info edit, tones,
// settings) close ONLY from their own ✕/Cancelar — never from a click on the
// backdrop. A press that starts in a field (selecting text, a trackpad tap
// that drifts) and is released outside the box is dispatched as a click on
// the backdrop, so "click outside to close" threw away a half-filled wizard.
// Only the read-only ⓘ box and the confirm dialog still close from outside.
//
// A file dropped anywhere that is not a drop zone must not reach the browser:
// its default action is to OPEN the file, navigating away from the app (the
// wizard and everything typed in it gone).
const isDropZone = t => !!(t && t.closest) && !!t.closest('.file-drop, #homeDrop');
document.addEventListener('dragover', e => {
  if (isDropZone(e.target)) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'none';
});
document.addEventListener('drop', e => { if (!isDropZone(e.target)) e.preventDefault(); });
document.querySelectorAll('[data-new]').forEach(b => {
  b.addEventListener('click', () => openNewJobModal(b.dataset.new));
});
// The home page's drop card: a Guitar Pro file dropped on it opens the wizard
// with that file already chosen, as if it had been picked in step 1.
const homeDrop = document.getElementById('homeDrop');
homeDrop.addEventListener('dragover', e => { e.preventDefault(); homeDrop.classList.add('drag-over'); });
homeDrop.addEventListener('dragleave', () => homeDrop.classList.remove('drag-over'));
homeDrop.addEventListener('drop', e => {
  e.preventDefault();
  homeDrop.classList.remove('drag-over');
  if (!e.dataTransfer || !e.dataTransfer.files.length) return;
  // A project exported from RockForge opens as a project, not in the wizard.
  if (/\.rfproj$/i.test(e.dataTransfer.files[0].name)) { importProject(e.dataTransfer.files[0]); return; }
  if (/\.psarc$/i.test(e.dataTransfer.files[0].name)) { importPsarc(e.dataTransfer.files[0]); return; }
  openNewJobModal('gp');
  const inp = document.querySelector('#gpInspectForm input[type=file]');
  inp.files = e.dataTransfer.files;
  inp.dispatchEvent(new Event('change'));
});
let buildInfo = null;  // GET /version: the version and which build of it this is
fetch('/version').then(r => r.json()).then(d => {
  buildInfo = d;
  // A pre-release reads "v0.10.0 beta 1", not "0.10.0-beta.1".
  const el = document.getElementById('appVersion');
  el.textContent = 'v' + (d.display || prettyVersion(d.version));
  el.title = d.full || d.version;
  renderAboutCard();
  checkWhatsNew();
}).catch(() => {});

// Definições → Geral → "Sobre o RockForge": which version AND which build is
// running (a git checkout moves on after a release; only the commit tells two
// "beta 12"s apart), and a report to paste into a bug report.
function renderAboutCard() {
  const box = document.getElementById('aboutInfo');
  if (!box || !buildInfo) return;
  const d = buildInfo;
  const source = {
    exe: T('o .exe (instalador ou zip)'), git: T('um clone git (start.bat)'),
    source: T('uma cópia do código sem git'), bundle: T('um pacote'), unknown: T('desconhecida'),
  }[d.source] || d.source;
  const rows = [
    [T('Versão'), d.display || prettyVersion(d.version)],
    [T('Build'), d.full || d.version],
    [T('Commit'), d.commit ? d.commit.slice(0, 10) + (d.dirty ? ' ' + T('(com alterações locais)') : '') : T('desconhecido')],
    [d.source === 'git' ? T('Data do commit') : T('Construído em'), d.built_at || T('desconhecido')],
    [T('Instalação'), source],
  ];
  box.replaceChildren(...rows.flatMap(([k, v]) => {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v;
    return [dt, dd];
  }));
}
document.getElementById('copyDiagReport').addEventListener('click', async () => {
  try {
    const r = await getJSON('/diagnostic-report');
    await navigator.clipboard.writeText(r.text);
    toast(T('Copiado. Cola-o no relatório do erro.'), 'ok');
  } catch (e) {
    toast(T('Não foi possível copiar: {err}', { err: e.message || e }), 'err');
  }
});

// ── Batch processing: several (GP, audio) pairs, created one job at a time ───
// No new backend endpoint — this loops the same /gp/inspect + /jobs/gp calls
// the single-project wizard makes, so each pair gets exactly the same
// auto-pick-tracks / metadata-fallback behavior as creating one job by hand.
let batchPairs = [];  // [{gp: File, audio: File|null, own: bool, ignored: File|null, status: 'pending'|'working'|'done'|'error', jobId, error}]
// /gp/inspect's answer per chosen GP file (read as soon as it is picked, so a
// file carrying its own audio is known before pairing): File → body | {error}.
const batchInspected = new Map();

function batchStem(f) { return f.name.replace(/\.[^.]+$/, '').toLowerCase(); }

// ownAudio(gp): the GP file carries its own recording (Guitar Pro 8). That one
// is used — it is the audio its sync points describe — and takes no recording
// from the list; a recording named like it is set aside (`ignored`) rather
// than handed to another song.
function pairBatchFiles(gpFiles, audioFiles, ownAudio = () => false) {
  const audioByStem = new Map(audioFiles.map(f => [batchStem(f), f]));
  const used = new Set();
  const pairs = gpFiles.map(gp => {
    const m = audioByStem.get(batchStem(gp));
    const matched = m && !used.has(m) ? m : null;
    if (matched) used.add(matched);
    if (ownAudio(gp)) return { gp, audio: null, own: true, ignored: matched, status: 'pending' };
    return { gp, audio: matched, own: false, ignored: null, status: 'pending' };
  });
  // Fill unmatched GP files with leftover audio files, in the order both were chosen.
  const leftover = audioFiles.filter(f => !used.has(f));
  let li = 0;
  for (const p of pairs) if (!p.own && !p.audio && li < leftover.length) p.audio = leftover[li++];
  return pairs;
}

const BATCH_STATUS = {
  pending: ['unk', 'clock', () => T('Por criar')],
  working: ['run', 'clock', () => T('A criar…')],
  done: ['ok', 'check', () => T('Criado')],
  error: ['err', 'x', () => T('Erro')],
};
function renderBatchPairs() {
  const el = document.getElementById('batchPairsList');
  const submitBtn = document.getElementById('batchSubmit');
  const summary = document.getElementById('batchSummary');
  if (!batchPairs.length) {
    el.innerHTML = `<span class="meta">${T('Escolhe os ficheiros GP e as gravações acima.')}</span>`;
    submitBtn.disabled = true;
    summary.textContent = T('Escolhe os ficheiros GP e as gravações acima.');
    return;
  }
  const reading = batchPairs.some(p => !batchInspected.has(p.gp));
  el.innerHTML = batchPairs.map(p => {
    const ins = batchInspected.get(p.gp);
    const target = !ins ? T('a ler o ficheiro…')
      : ins.error ? `<span style="color:#f08a8a">${T('não consegui ler o ficheiro ({e})', { e: esc(ins.error) })}</span>`
      : p.own ? `${icon('headphones')} ${T('o áudio que vem dentro do ficheiro GP')}` +
          (p.ignored ? ` (${T('{name} fica de fora', { name: esc(p.ignored.name) })})` : '')
      : p.audio ? esc(p.audio.name)
      : `<span style="color:#f08a8a">${T('sem gravação — não vai ser criado')}</span>`;
    const [cls, ico, label] = (!batchCreatable(p) && p.status === 'pending')
      ? ['warn', 'alert', () => T('Não vai ser criado')] : BATCH_STATUS[p.status] || BATCH_STATUS.pending;
    return `<div class="batch-row">
      <span class="pv-chip ${cls}">${icon(ico)}${label()}</span>
      <span class="batch-name" title="${esc(p.gp.name)}">${esc(p.gp.name)}</span>
      <span class="batch-arrow">${icon('forward')}</span>
      <span class="batch-target">${target}</span>
      ${p.error ? `<span class="batch-err">${esc(p.error)}</span>` : ''}
    </div>`;
  }).join('');
  const ready = batchPairs.filter(p => batchCreatable(p) && p.status === 'pending').length;
  const done = batchPairs.filter(p => p.status === 'done').length;
  summary.textContent = reading ? T('a ler os ficheiros…')
    : [ready ? T('{n} por criar', { n: ready }) : '', done ? (done === 1 ? T('1 criado') : T('{n} criados', { n: done })) : '']
      .filter(Boolean).join(' · ') || T('Nada para criar');
  submitBtn.disabled = reading || !ready;
}
function batchCreatable(p) {
  const ins = batchInspected.get(p.gp);
  return !!ins && !ins.error && (p.own || !!p.audio);
}

function openBatchModal() {
  document.getElementById('batchGpFiles').value = '';
  document.getElementById('batchAudioFiles').value = '';
  document.getElementById('batchArtist').value = '';
  document.getElementById('batchAlbum').value = '';
  document.getElementById('batchYear').value = '';
  batchPairs = [];
  batchInspected.clear();
  renderBatchPairs();
  document.getElementById('batchOverlay').hidden = false;
}
// Files chosen and not yet created would have to be picked again: ask first.
async function closeBatchModal() {
  const pending = batchPairs.some(p => (p.status === 'pending' && batchCreatable(p)) || p.status === 'working');
  if (pending && !await confirmModal(T('Sair do lote? Os projetos que ainda não foram criados perdem-se.'))) return;
  document.getElementById('batchOverlay').hidden = true;
}
document.getElementById('openBatchModal').addEventListener('click', openBatchModal);
document.getElementById('batchClose').addEventListener('click', closeBatchModal);
// ── PSARC a partir de XML do Rocksmith ─────────────────────────────────────
// The files go up once (/xml-psarc/inspect); the page then chooses among them
// by name and asks for a build. Nothing here becomes a project.
let xmlPsarc = null;      // the last /xml-psarc/inspect answer
let xmlPsarcBusy = false;
let xmlPsarcBuilt = null; // the last build answer
function xmlPsarcEl(id) { return document.getElementById(id); }
function xmlPsarcOptions(sel, items, { none = null, pick = null } = {}) {
  sel.replaceChildren();
  const opt = (label, value) => { const o = document.createElement('option'); o.value = value; o.textContent = label; return o; };
  if (none !== null) sel.append(opt(none, ''));
  for (const it of items) sel.append(opt(it.label, it.value));
  if (pick !== null) sel.value = pick;
}
function xmlPsarcList(ul, lines) {
  ul.replaceChildren(...lines.map(t => { const li = document.createElement('li'); li.textContent = t; return li; }));
  ul.hidden = !lines.length;
}
function renderXmlPsarc() {
  const d = xmlPsarc;
  for (const id of ['xmlPsarcChartsCard', 'xmlPsarcPartsCard', 'xmlPsarcSongCard']) xmlPsarcEl(id).hidden = !d;
  xmlPsarcList(xmlPsarcEl('xmlPsarcWarnings'), d ? d.warnings : []);
  if (!d) { refreshXmlPsarcSummary(); return; }
  const box = xmlPsarcEl('xmlPsarcCharts');
  box.replaceChildren();
  if (!d.charts.length) {
    const p = document.createElement('p');
    p.className = 'set-desc';
    p.textContent = T('Nenhum XML de arranjo entre os ficheiros.');
    box.append(p);
  }
  for (const c of d.charts) {
    const row = document.createElement('label');
    row.className = 'xp-row';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.dataset.xpChart = c.file;
    chk.checked = !c.error && (!d.song.prefix || c.prefix === d.song.prefix);
    chk.disabled = !!c.error;
    chk.addEventListener('change', refreshXmlPsarcSummary);
    const name = document.createElement('span');
    name.className = 'xp-name';
    name.textContent = c.error ? c.file : `${c.arrangement} · ${c.file}`;
    const meta = document.createElement('span');
    meta.className = 'xp-meta';
    if (!c.error) meta.textContent = T('{notes} notas · {levels} níveis · {phrases} frases',
      { notes: c.notes, levels: c.levels, phrases: c.phrases });
    row.append(chk, name, meta);
    if (c.error) {
      const err = document.createElement('span');
      err.className = 'xp-err';
      err.textContent = T('Não se lê: {error}', { error: c.error });
      row.append(err);
    } else if (c.tones.length) {
      const tones = document.createElement('span');
      tones.className = 'xp-tones';
      tones.append(T('Tons: '));
      c.tones.forEach((t, i) => {
        if (i) tones.append(', ');
        const s = document.createElement('span');
        s.textContent = t.from === 'psarc' ? t.name
          : t.from === 'collection' ? T('{name} (da coleção de tons)', { name: t.name })
            : T('{name} (sem equipamento — vai o tom por defeito)', { name: t.name });
        if (!t.from) s.className = 'bad';
        tones.append(s);
      });
      row.append(tones);
    }
    box.append(row);
  }
  const wem = d.audio.filter(a => a.kind === 'wem');
  xmlPsarcOptions(xmlPsarcEl('xmlPsarcAudio'), d.audio.map(a => ({
    value: a.file, label: a.kind === 'wem' ? a.file : T('{file} (gravação — precisa do Wwise)', { file: a.file }),
  })), { none: d.audio.length ? null : T('Nenhum áudio entre os ficheiros'), pick: (wem[0] || d.audio[0])?.file ?? '' });
  const vocals = d.vocals.filter(v => !v.error);
  xmlPsarcOptions(xmlPsarcEl('xmlPsarcVocals'), vocals.map(v => ({
    value: v.file, label: v.same_song ? v.file : T('{file} (de outra música)', { file: v.file }),
  })), { none: T('Sem letra'), pick: vocals.find(v => v.same_song)?.file ?? '' });
  xmlPsarcOptions(xmlPsarcEl('xmlPsarcLights'), d.showlights.map(v => ({
    value: v.file, label: v.same_song ? v.file : T('{file} (de outra música)', { file: v.file }),
  })), { none: T('Sem luzes'), pick: d.showlights.find(v => v.same_song)?.file ?? '' });
  xmlPsarcOptions(xmlPsarcEl('xmlPsarcCover'), d.images.map(f => ({ value: f, label: f })), {
    none: d.album_art_in_psarc ? T('A do PSARC original') : T('Sem capa'), pick: '',
  });
  xmlPsarcEl('xmlPsarcTitle').value = d.song.title || '';
  xmlPsarcEl('xmlPsarcArtist').value = d.song.artist || '';
  xmlPsarcEl('xmlPsarcAlbum').value = d.song.album || '';
  xmlPsarcEl('xmlPsarcYear').value = d.song.year || '';
  refreshXmlPsarcAudioNote();
  refreshXmlPsarcSummary();
}
function refreshXmlPsarcAudioNote() {
  const note = xmlPsarcEl('xmlPsarcAudioNote');
  const file = xmlPsarcEl('xmlPsarcAudio').value;
  const a = xmlPsarc?.audio.find(x => x.file === file);
  note.hidden = !a || a.kind === 'wem';
  if (a && a.kind !== 'wem') note.textContent = xmlPsarc.wwise
    ? T('A gravação é convertida para .wem com o Wwise instalado.')
    : T('Não há Wwise utilizável: para uma gravação é preciso o Wwise (Definições → Software). Com o .wem da música não é.');
}
xmlPsarcEl('xmlPsarcAudio').addEventListener('change', () => { refreshXmlPsarcAudioNote(); refreshXmlPsarcSummary(); });
function xmlPsarcChosen() {
  return [...document.querySelectorAll('[data-xp-chart]')].filter(c => c.checked).map(c => c.dataset.xpChart);
}
function refreshXmlPsarcSummary() {
  const n = xmlPsarc ? xmlPsarcChosen().length : 0;
  xmlPsarcEl('xmlPsarcSummary').textContent = xmlPsarcBusy ? T('a trabalhar…')
    : !xmlPsarc ? T('Escolhe os ficheiros')
      : n === 1 ? T('1 arranjo escolhido') : T('{n} arranjos escolhidos', { n });
  xmlPsarcEl('xmlPsarcBuild').disabled = xmlPsarcBusy || !n || !xmlPsarcEl('xmlPsarcAudio').value;
}
function setXmlPsarcStatus(text) {
  const el = xmlPsarcEl('xmlPsarcStatus');
  el.textContent = text || '';
  el.hidden = !text;
}
async function inspectXmlPsarcFiles() {
  const files = [...xmlPsarcEl('xmlPsarcFiles').files];
  if (!files.length) return;
  const fd = new FormData();
  for (const f of files) fd.append('files', f, f.name);
  xmlPsarc = null;
  xmlPsarcBuilt = null;
  xmlPsarcEl('xmlPsarcResult').hidden = true;
  xmlPsarcBusy = true;
  renderXmlPsarc();
  setXmlPsarcStatus(T('A enviar e a ler {n} ficheiro(s)…', { n: files.length }));
  try {
    xmlPsarc = await getJSON('/xml-psarc/inspect', { method: 'POST', body: fd });
    setXmlPsarcStatus('');
  } catch (err) {
    setXmlPsarcStatus(T('Não foi possível ler os ficheiros: {error}', { error: err.message }));
  } finally {
    xmlPsarcBusy = false;
    renderXmlPsarc();
  }
}
xmlPsarcEl('xmlPsarcFiles').addEventListener('change', inspectXmlPsarcFiles);
async function buildXmlPsarc() {
  if (!xmlPsarc || xmlPsarcBusy) return;
  const year = parseInt(xmlPsarcEl('xmlPsarcYear').value, 10);
  const body = {
    charts: xmlPsarcChosen(),
    audio: xmlPsarcEl('xmlPsarcAudio').value,
    vocals: xmlPsarcEl('xmlPsarcVocals').value || null,
    showlights: xmlPsarcEl('xmlPsarcLights').value || null,
    cover: xmlPsarcEl('xmlPsarcCover').value || null,
    title: xmlPsarcEl('xmlPsarcTitle').value,
    artist: xmlPsarcEl('xmlPsarcArtist').value,
    album: xmlPsarcEl('xmlPsarcAlbum').value,
    year: Number.isFinite(year) ? year : null,
  };
  xmlPsarcBusy = true;
  refreshXmlPsarcSummary();
  setXmlPsarcStatus(T('A construir o PSARC…'));
  try {
    xmlPsarcBuilt = await getJSON(`/xml-psarc/${xmlPsarc.token}/build`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    setXmlPsarcStatus('');
    const r = xmlPsarcBuilt;
    xmlPsarcEl('xmlPsarcResultText').textContent = T('{name} ({size} MB) — {charts}', {
      name: r.name, size: (r.size / 1048576).toFixed(1), charts: r.charts.join(', '),
    });
    xmlPsarcList(xmlPsarcEl('xmlPsarcResultWarnings'), r.warnings);
    const a = xmlPsarcEl('xmlPsarcDownload');
    a.href = r.download;
    a.setAttribute('download', r.name);
    xmlPsarcEl('xmlPsarcInstallText').hidden = true;
    xmlPsarcEl('xmlPsarcResult').hidden = false;
    xmlPsarcEl('xmlPsarcResult').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } catch (err) {
    setXmlPsarcStatus('');
    toast(T('Não foi possível construir o PSARC: {error}', { error: err.message }));
  } finally {
    xmlPsarcBusy = false;
    refreshXmlPsarcSummary();
  }
}
xmlPsarcEl('xmlPsarcBuild').addEventListener('click', buildXmlPsarc);
xmlPsarcEl('xmlPsarcInstall').addEventListener('click', async () => {
  if (!xmlPsarc || !xmlPsarcBuilt) return;
  const btn = xmlPsarcEl('xmlPsarcInstall');
  btn.disabled = true;
  try {
    const r = await getJSON(`/xml-psarc/${xmlPsarc.token}/install`, { method: 'POST' });
    const out = xmlPsarcEl('xmlPsarcInstallText');
    out.textContent = T('Copiado para {path}', { path: r.path }) + (r.duplicates.length
      ? ' — ' + T('há outra cópia com o mesmo nome em {paths}: o jogo mostra a música duas vezes', { paths: r.duplicates.join(', ') })
      : '');
    out.hidden = false;
  } catch (err) {
    toast(err.message);
  } finally {
    btn.disabled = false;
  }
});
function openXmlPsarc() {
  xmlPsarcEl('xmlPsarcFiles').value = '';
  xmlPsarc = null;
  xmlPsarcBuilt = null;
  xmlPsarcEl('xmlPsarcResult').hidden = true;
  setXmlPsarcStatus('');
  renderXmlPsarc();
  xmlPsarcEl('xmlPsarcOverlay').hidden = false;
}
async function closeXmlPsarc() {
  if (xmlPsarcBusy && !await confirmModal(T('Sair? O que está a ser feito perde-se.'))) return;
  xmlPsarcEl('xmlPsarcOverlay').hidden = true;
}
document.getElementById('openXmlPsarc').addEventListener('click', openXmlPsarc);
xmlPsarcEl('xmlPsarcClose').addEventListener('click', closeXmlPsarc);
function refreshBatchPairing() {
  const gpFiles = [...document.getElementById('batchGpFiles').files];
  const audioFiles = [...document.getElementById('batchAudioFiles').files];
  const own = gp => !!batchInspected.get(gp)?.embedded_audio;
  batchPairs = gpFiles.length ? pairBatchFiles(gpFiles, audioFiles, own) : [];
  renderBatchPairs();
}
// Each GP file is read once, as soon as it is chosen (one at a time, like the
// submit): whether it carries its own audio decides the pairing.
async function inspectBatchGpFiles() {
  refreshBatchPairing();
  for (const gp of [...document.getElementById('batchGpFiles').files]) {
    if (batchInspected.has(gp)) continue;
    try {
      const form = new FormData();
      form.append('file', gp);
      batchInspected.set(gp, await getJSON('/gp/inspect', { method: 'POST', body: form }));
    } catch (e) {
      batchInspected.set(gp, { error: (e && e.message) || T('erro') });
    }
    refreshBatchPairing();
  }
}
document.getElementById('batchGpFiles').addEventListener('change', inspectBatchGpFiles);
document.getElementById('batchAudioFiles').addEventListener('change', refreshBatchPairing);

document.getElementById('batchSubmit').addEventListener('click', async () => {
  const submitBtn = document.getElementById('batchSubmit');
  submitBtn.disabled = true;
  const artist = document.getElementById('batchArtist').value.trim();
  const album = document.getElementById('batchAlbum').value.trim();
  const year = document.getElementById('batchYear').value.trim();
  let okCount = 0, errCount = 0;
  for (const p of batchPairs) {
    if (!batchCreatable(p) || p.status !== 'pending') continue;
    p.status = 'working';
    renderBatchPairs();
    try {
      const insBody = batchInspected.get(p.gp);
      const jobForm = new FormData();
      jobForm.append('gp_token', insBody.gp_token);
      if (p.own) jobForm.append('use_embedded_audio', 'true');
      else jobForm.append('audio', p.audio);
      // Where bar 1 sits in the file's own audio (GP8 sync), as the wizard offers.
      if (p.own && insBody.sync_start_s != null) jobForm.append('offset_s', insBody.sync_start_s.toFixed(3));
      if (artist) jobForm.append('artist', artist);
      if (album) jobForm.append('album', album);
      if (year) jobForm.append('year', year);
      // Track fields left blank on purpose: the backend's auto_pick_tracks
      // heuristic (name-based) fills Lead/Rhythm in, same as a lone-track pick
      // in the normal wizard when nothing is assigned.
      const jobR = await fetch('/jobs/gp', { method: 'POST', body: jobForm });
      const jobBody = await jobR.json();
      if (!jobR.ok) throw new Error(jobBody.detail || T('falha ao criar o projeto'));
      p.status = 'done';
      p.jobId = jobBody.id;
      okCount++;
    } catch (e) {
      p.status = 'error';
      p.error = (e && e.message) || T('erro');
      errCount++;
    }
    renderBatchPairs();
  }
  toast(errCount ? T('Lote concluído: {ok} criado(s), {err} com erro.', { ok: okCount, err: errCount })
    : T('Lote concluído: {ok} criado(s).', { ok: okCount }), errCount ? 'err' : 'ok');
  refreshJobs();
});

// ── Definições: a full-screen page, one section of the rail at a time ────────
const SETTINGS_PAGES = ['geral', 'ai', 'software', 'ml', 'stems', 'volume', 'gpu'];
function showSettingsPage(name) {
  if (!SETTINGS_PAGES.includes(name)) name = 'geral';
  for (const el of document.querySelectorAll('[data-settings-page]')) el.hidden = el.dataset.settingsPage !== name;
  for (const b of document.querySelectorAll('[data-settings-tab]')) b.classList.toggle('active', b.dataset.settingsTab === name);
  try { localStorage.setItem('rf-settings-page', name); } catch { /* storage blocked */ }
}
for (const b of document.querySelectorAll('[data-settings-tab]'))
  b.addEventListener('click', () => showSettingsPage(b.dataset.settingsTab));

// What "Guardar" would send, and the same as last loaded/saved: the top bar
// counts the fields that differ, so leaving the page can warn about them.
function settingsPayload() {
  return {
    stem_separator: document.querySelector('input[name=sepBackend]:checked')?.value || 'demucs',
    banquet_repo: document.getElementById('sBanquetRepo').value.trim(),
    banquet_ckpt: document.getElementById('sBanquetCkpt').value.trim(),
    banquet_queries: document.getElementById('sBanquetQueries').value.trim(),
    loudness_target: parseFloat(document.getElementById('sLoudness').value),
    whisperx_compute_type: document.getElementById('sWhisperxCompute').value,
    ml_python: document.getElementById('sMlPython').value.trim(),
    rocksmith_dir: document.getElementById('sRocksmithDir').value.trim(),
    wwise_root: document.getElementById('sWwiseRoot').value.trim(),
    check_updates: document.getElementById('sCheckUpdates').checked,
    app_id: document.getElementById('sAppId').value.trim(),
  };
}
let settingsSaved = null;
function settingsChangeCount() {
  if (!settingsSaved) return 0;
  const now = settingsPayload();
  return Object.keys(now).filter(k => String(now[k]) !== String(settingsSaved[k])).length;
}
function updateSettingsDirty() {
  const n = settingsChangeCount();
  const chip = document.getElementById('settingsDirty');
  chip.hidden = !n;
  chip.textContent = n === 1 ? T('1 alteração por guardar') : T('{n} alterações por guardar', { n });
  if (n) document.getElementById('settingsInfo').textContent = '';
}
document.getElementById('settingsOverlay').addEventListener('input', updateSettingsDirty);
document.getElementById('settingsOverlay').addEventListener('change', updateSettingsDirty);

// The loudness target: a slider, the exact number and three presets, one value.
function setLoudnessField(v, from) {
  const n = document.getElementById('sLoudness'), r = document.getElementById('sLoudnessRange');
  if (from !== n) n.value = v;
  if (from !== r) r.value = v;
  for (const b of document.querySelectorAll('[data-loudness]'))
    b.classList.toggle('active', parseFloat(b.dataset.loudness) === parseFloat(v));
}
document.getElementById('sLoudness').addEventListener('input', e => setLoudnessField(e.target.value, e.target));
document.getElementById('sLoudnessRange').addEventListener('input', e => setLoudnessField(e.target.value, e.target));
for (const b of document.querySelectorAll('[data-loudness]'))
  b.addEventListener('click', () => { setLoudnessField(b.dataset.loudness); updateSettingsDirty(); });

function toggleBanquetConfig() {
  const on = document.querySelector('input[name=sepBackend]:checked')?.value === 'banquet';
  document.getElementById('banquetConfig').style.display = on ? '' : 'none';
}
// The settings page's ready / missing marks.
const OK_MARK = '<span style="color:#3fdc8a">✓</span>', BAD_MARK = '<span style="color:#e88">✗</span>';
function renderBanquetValidation(b) {
  document.getElementById('sVrepo').innerHTML = b.repo_ok ? OK_MARK : BAD_MARK;
  document.getElementById('sVckpt').innerHTML = b.ckpt_ok ? OK_MARK : BAD_MARK;
  document.getElementById('sVqueries').innerHTML = b.queries_ok ? OK_MARK : BAD_MARK;
  const names = b.query_names || [];
  document.getElementById('sQueryNames').textContent = names.length
    ? T('Stems detetados: {names}', { names: names.join(', ') }) : '';
}
// Which extras the interpreter that will actually RUN the ML has — asked of
// IT, in a subprocess, not of the API process (which must never import torch,
// and in the .exe is a different Python entirely).
function renderMlPythonInfo(i) {
  const el = document.getElementById('sMlPythonInfo');
  if (!el) return;
  if (!i.path) {
    // In the .exe there is no fallback: its own interpreter is the executable.
    el.innerHTML = i.frozen
      ? `<span style="color:#e0a54a">${T('Por definir — sem isto o .exe não faz stems, tom, letra nem «Corrigir daqui».')}</span>`
      : T('Vazio: usa o próprio Python do RockForge.');
    return;
  }
  if (!i.python_ok) {
    el.innerHTML = `${BAD_MARK} ${T('esse caminho não arrancou como Python — aponta ao <code>python.exe</code> do Python 3.11.')}`;
    return;
  }
  const auto = i.auto
    ? `<div>${T('Detetado sozinho: o Python dos componentes extra ({path}). Deixa o campo vazio para continuar a usá-lo.', { path: esc(i.path) })}</div>`
    : '';
  el.innerHTML = auto + `${OK_MARK} ${T('Python encontrado')} &nbsp; ` +
    `${i.ml_ok ? OK_MARK : BAD_MARK} <code>[ml]</code> (${T('stems, tom, «Corrigir daqui»')}) &nbsp; ` +
    `${i.lyrics_ok ? OK_MARK : BAD_MARK} <code>[lyrics]</code> (${T('letra')}) &nbsp; ` +
    `${i.torch_ok ? OK_MARK : BAD_MARK} PyTorch`;
}

function fillSettings(s) {
  for (const r of document.querySelectorAll('input[name=sepBackend]'))
    r.checked = r.value === (s.stem_separator || 'demucs');
  document.getElementById('sBanquetRepo').value = s.banquet_repo || '';
  document.getElementById('sBanquetCkpt').value = s.banquet_ckpt || '';
  document.getElementById('sBanquetQueries').value = s.banquet_queries || '';
  setLoudnessField(s.loudness_target ?? -12);
  document.getElementById('gpuOk').style.display = s.gpu_broken ? 'none' : '';
  document.getElementById('gpuBroken').style.display = s.gpu_broken ? '' : 'none';
  document.getElementById('sWhisperxCompute').value = s.whisperx_compute_type || '';
  document.getElementById('sMlPython').value = s.ml_python || '';
  renderMlPythonInfo(s.ml_python_info || {});
  document.getElementById('sRocksmithDir').value = s.rocksmith_dir || '';
  document.getElementById('sRocksmithDir').placeholder = s.rocksmith_dir_detected
    ? T('encontrada: {path}', { path: s.rocksmith_dir_detected })
    : 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Rocksmith2014';
  document.getElementById('sWwiseRoot').value = s.wwise_root || '';
  document.getElementById('sWwiseRoot').placeholder = s.wwise_root_detected
    ? T('encontrada: {path}', { path: s.wwise_root_detected })
    : 'C:\\Program Files (x86)\\Audiokinetic\\Wwise2023.1.x';
  document.getElementById('sCheckUpdates').checked = s.check_updates !== false;
  appIdDefault = s.app_id_default || appIdDefault;
  document.getElementById('sAppId').value = s.app_id || '';
  renderAppIdPick();
  toggleBanquetConfig();
  renderBanquetValidation(s.banquet || {});
  settingsSaved = settingsPayload();
  updateSettingsDirty();
}
// The external-software report. `found` is a TRI-STATE: null means "cannot be
// checked from here" (the CDLC loader patch — we don't know where the game is;
// a CUDA build of torch — only importing it would tell), which is a different
// and more honest answer than "missing", so it gets its own marker.
const SYS_STATE = {
  true: { cls: 'ok', ico: 'check', label: () => T('Instalado') },
  false: { cls: 'err', ico: 'x', label: () => T('Em falta') },
  null: { cls: 'unk', ico: 'info', label: () => T('Não verificável aqui') },
};

function renderSystemCheck(data) {
  const el = document.getElementById('sysCheck');
  if (!el) return;
  const reqs = data.requirements || [];
  const rows = reqs.map(r => {
    const st = SYS_STATE[String(r.found)] || SYS_STATE.null;
    // Only spell out the cost and the fix for what is actually missing or
    // unknown — a wall of install commands next to every ✅ is noise.
    const gap = r.found !== true;
    // "Cannot be checked here" read as an error to users on the forum, who
    // asked for help with everything installed: say plainly that it is not one.
    const unknown = r.found !== true && r.found !== false
      ? `<div class="set-req-text"><b>${T('Não é um erro:')}</b> ${T('o RockForge não consegue ver isto a partir daqui. Se essa parte funciona, ignora.')}</div>`
      : '';
    const why = gap
      ? unknown + `<div class="set-req-text"><b>${T('Sem ele:')}</b> ${esc(r.without_it)}</div>` +
        `<div class="set-code"><code>${esc(r.install)}</code>` +
        `<button type="button" data-copy="${esc(r.install)}" title="${T('Copiar')}" aria-label="${T('Copiar')}">${icon('copy')}</button></div>`
      : '';
    const flag = r.required ? `<span class="meta">${T('obrigatório')}</span>` : '';
    return `<div class="set-req${r.found === false ? ' missing' : ''}">
      <div class="set-req-ico ${st.cls}">${icon(st.ico)}</div>
      <div><div class="set-req-name">${esc(r.name)}${flag}</div>
        <div class="set-req-text">${esc(r.detail)}</div>${why}</div>
      <span class="pv-chip ${st.cls}">${st.label()}</span></div>`;
  });
  const missing = data.missing_required || [];
  const banner = missing.length
    ? `<div class="pv-hint" style="border-left-color:var(--err)">
         ${icon('alert')} ${T('Falta software <b>obrigatório</b> ({names}) — nenhum job vai chegar ao fim até o instalares.',
    { names: missing.map(esc).join(', ') })}</div>`
    : '';
  el.innerHTML = banner + rows.join('');
  const count = v => reqs.filter(r => r.found === v).length;
  const chip = (cls, ico, text, title = '') =>
    `<span class="pv-chip ${cls}"${title ? ` title="${esc(title)}"` : ''}>${icon(ico)}${text}</span>`;
  const summary = [];
  if (count(true)) summary.push(chip('ok', 'check', T('{n} instaladas', { n: count(true) })));
  if (count(false)) summary.push(chip('err', 'x', T('{n} em falta', { n: count(false) })));
  if (count(null)) summary.push(chip('unk', 'info', T('{n} não verificáveis aqui', { n: count(null) }),
    T('Não é um erro: o RockForge não consegue ver estas a partir daqui. Se essas partes funcionam, ignora.')));
  document.getElementById('sysSummary').innerHTML = summary.join('');
  document.getElementById('sysRailDot').hidden = !missing.length;
}
document.getElementById('sysCheck').addEventListener('click', async e => {
  const b = e.target.closest('[data-copy]');
  if (!b) return;
  try { await navigator.clipboard.writeText(b.dataset.copy); toast(T('Copiado.'), 'ok'); }
  catch { toast(T('Não foi possível copiar.'), 'err'); }
});

async function loadSystemCheck(fresh = false) {
  const el = document.getElementById('sysCheck');
  if (el) el.textContent = T('a verificar…');
  document.getElementById('sysSummary').innerHTML = '';
  try {
    renderSystemCheck(await getJSON(fresh === true ? '/system-check?fresh=1' : '/system-check'));
  } catch {
    if (el) el.textContent = T('não foi possível verificar (o servidor não respondeu)');
  }
}

// The appid every new .psarc carries (GitHub issue #20). The picker lists the
// appids the songs of the player's dlc folder carry (the tone collection's scan
// reads them), a DLC of their own first — the game accepts those — and "Outro
// número…" for one they know. The number field is what "Guardar" sends.
let appIdDefault = '248750';
let appIdItems = [];
const APP_ID_OTHER = '__other__';
function appIdLabel(i) {
  const name = i.song ? `${i.song}${i.artist ? ' — ' + i.artist : ''}` : T('AppID {id}', { id: i.app_id });
  const id = i.song ? ` (${i.app_id})` : '';
  if (i.official) return `${name}${id} · ${T('DLC teu')}`;
  const used = i.cdlc === 1 ? T('usado por 1 CDLC') : T('usado por {n} CDLC', { n: i.cdlc });
  const eg = !i.song && i.example ? ` · ${T('ex.: {song}', { song: i.example })}` : '';
  return `${name}${id} · ${used}${eg}`;
}
function renderAppIdPick() {
  const sel = document.getElementById('sAppIdPick');
  const input = document.getElementById('sAppId');
  const current = input.value.trim() || appIdDefault;
  sel.textContent = '';
  const add = (value, label) => {
    const o = document.createElement('option');
    o.value = value; o.textContent = label; sel.appendChild(o);
  };
  add(appIdDefault, `Cherub Rock — Smashing Pumpkins (${appIdDefault}) · ${T('por omissão')}`);
  for (const i of appIdItems) if (i.app_id !== appIdDefault) add(i.app_id, appIdLabel(i));
  add(APP_ID_OTHER, T('Outro número…'));
  const known = [...sel.options].some(o => o.value === current);
  sel.value = known ? current : APP_ID_OTHER;
  document.getElementById('sAppIdOtherRow').hidden = known;
}
document.getElementById('sAppIdPick').addEventListener('change', e => {
  const other = e.target.value === APP_ID_OTHER;
  document.getElementById('sAppIdOtherRow').hidden = !other;
  const input = document.getElementById('sAppId');
  if (other) input.focus();
  else input.value = e.target.value === appIdDefault ? '' : e.target.value;
  updateSettingsDirty();
});
function appIdInfoText(d) {
  const off = appIdItems.filter(i => i.official).length;
  if (!d.folder) return T('A pasta dlc ainda não foi lida.');
  return T('{n} AppID encontrados na pasta dlc ({off} de DLC teus).', { n: appIdItems.length, off });
}
async function loadAppIds() {
  try {
    const d = await getJSON('/app-ids');
    appIdItems = d.items || [];
    if (d.default) appIdDefault = d.default;
    renderAppIdPick();
    document.getElementById('sAppIdInfo').textContent = appIdInfoText(d);
  } catch { /* the field still takes a number */ }
}
document.getElementById('sAppIdScan').addEventListener('click', async () => {
  const btn = document.getElementById('sAppIdScan');
  const info = document.getElementById('sAppIdInfo');
  let folder = null;
  try {
    const c = await getJSON('/tone-collection?limit=1');
    folder = c.folder || c.suggested_folder;
  } catch { /* asked below */ }
  if (!folder) {
    info.textContent = T('Não sei onde está a pasta dlc: indica a pasta do Rocksmith 2014 acima e guarda, ou lê-a em Tons → Tons das tuas músicas.');
    return;
  }
  const started = await fetchOrToast('/tone-collection/scan', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ folder }),
  });
  if (!started) return;
  btn.disabled = true;
  try {
    for (;;) {
      await new Promise(r => setTimeout(r, 1200));
      const c = await getJSON('/tone-collection?limit=1');
      const st = c.status || {};
      if (st.state !== 'scanning') {
        if (st.state === 'error') toast(st.error || T('erro'), 'err');
        break;
      }
      info.textContent = T('A ler a pasta dlc: {done} de {total}…', { done: st.done || 0, total: st.total || '?' });
    }
  } catch { /* the list below says what there is */ }
  btn.disabled = false;
  const keep = document.getElementById('sAppId').value;
  await loadAppIds();
  document.getElementById('sAppId').value = keep;
  renderAppIdPick();
});

// ── Definições → Tons e IA ────────────────────────────────────────────────────
// The player's instruments (/guitar-profile) and the AI that answers the tone
// requests (/ai-assistant). Saved as they change, in files of their own: not
// part of settingsPayload / "Guardar".
let aiState = null;          // GET /ai-assistant: the choice, never a key
const aiModels = {};         // provider -> [{id, name, free, prompt_price, completion_price}]
const GP_FIELDS = [['guitar', 'Guitar'], ['bass', 'Bass']];

async function loadGuitarProfile() {
  let p;
  try { p = await getJSON('/guitar-profile'); } catch { return; }
  for (const [part, id] of GP_FIELDS) {
    const v = p[part] || {};
    document.getElementById(`gp${id}Pickups`).value = v.pickups || '';
    document.getElementById(`gp${id}Output`).value = v.output || '';
    document.getElementById(`gp${id}Name`).value = v.name || '';
  }
}
let gpSaveTimer = null;
function saveGuitarProfile(delay = 0) {
  clearTimeout(gpSaveTimer);
  gpSaveTimer = setTimeout(async () => {
    const body = {};
    for (const [part, id] of GP_FIELDS) {
      body[part] = {
        pickups: document.getElementById(`gp${id}Pickups`).value,
        output: document.getElementById(`gp${id}Output`).value,
        name: document.getElementById(`gp${id}Name`).value,
      };
    }
    const info = document.getElementById('gpInfo');
    try {
      await getJSON('/guitar-profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      info.textContent = T('Guardado.');
    } catch (e) { info.textContent = T('Não foi possível guardar: {err}', { err: e.message || e }); }
  }, delay);
}
for (const [, id] of GP_FIELDS) {
  document.getElementById(`gp${id}Pickups`).addEventListener('change', () => saveGuitarProfile());
  document.getElementById(`gp${id}Output`).addEventListener('change', () => saveGuitarProfile());
  document.getElementById(`gp${id}Name`).addEventListener('input', () => saveGuitarProfile(700));
}

async function loadAiAssistant() {
  try { aiState = await getJSON('/ai-assistant'); } catch { return null; }
  renderAiAssistant();
  return aiState;
}
async function putAi(body) {
  try {
    aiState = await getJSON('/ai-assistant', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    renderAiAssistant();
    return true;
  } catch (e) {
    toast(e.message || String(e));
    return false;
  }
}
// "US$ 3 / milhão" from a price per token.
function aiPerMillion(p) {
  const v = (Number(p) || 0) * 1e6;
  return v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(2) : v.toFixed(3);
}
function aiModelLabel(m) {
  if (m.free) return `${m.name} · ${T('grátis')}`;
  if (m.prompt_price == null) return m.name;
  return `${m.name} · ${T('US$ {i} / {o} por milhão de tokens', { i: aiPerMillion(m.prompt_price), o: aiPerMillion(m.completion_price) })}`;
}
function renderAiAssistant() {
  const st = aiState;
  if (!st) return;
  const prov = st.provider || '';
  document.querySelectorAll('input[name=aiProvider]').forEach(r => { r.checked = r.value === prov; });
  document.getElementById('aiOpenrouterBox').hidden = prov !== 'openrouter';
  document.getElementById('aiGeminiBox').hidden = prov !== 'gemini';
  document.getElementById('aiOllamaBox').hidden = prov !== 'ollama';
  document.getElementById('aiModelRow').hidden = !prov;
  const orKey = !!st.has_key.openrouter, geKey = !!st.has_key.gemini;
  document.getElementById('aiOrState').textContent = orKey ? T('Ligado: a chave está guardada neste computador.') : T('Ainda não ligado.');
  document.getElementById('aiOrForget').hidden = !orKey;
  document.getElementById('aiGeState').textContent = geKey ? T('Chave guardada neste computador.') : T('Ainda sem chave.');
  document.getElementById('aiGeForget').hidden = !geKey;
  const url = document.getElementById('aiOlUrl');
  if (document.activeElement !== url) url.value = st.ollama_url || '';
  const sel = document.getElementById('aiModel');
  const current = (st.models || {})[prov] || '';
  const list = aiModels[prov] || [];
  const opts = [];
  if (!list.length) opts.push(`<option value="${esc(current)}">${esc(current || T('— carrega «Ver os modelos» —'))}</option>`);
  else {
    if (current && !list.some(m => m.id === current)) opts.push(`<option value="${esc(current)}">${esc(current)}</option>`);
    const free = list.filter(m => m.free), paid = list.filter(m => !m.free);
    const group = (label, ms) => ms.length
      ? `<optgroup label="${esc(label)}">${ms.map(m => `<option value="${esc(m.id)}">${esc(aiModelLabel(m))}</option>`).join('')}</optgroup>` : '';
    opts.push(prov === 'openrouter' ? group(T('Grátis'), free) + group(T('Pagos'), paid)
      : list.map(m => `<option value="${esc(m.id)}">${esc(aiModelLabel(m))}</option>`).join(''));
  }
  sel.innerHTML = opts.join('');
  sel.value = current;
  const m = list.find(x => x.id === current);
  document.getElementById('aiModelInfo').textContent = !prov ? ''
    : m && m.free ? T('Grátis — os modelos grátis têm limites de pedidos por dia.')
    : m && m.prompt_price != null ? T('Pago: cada pedido de tons custa cerca de US$ {c}. É perguntado antes de cada pedido.', { c: aiCostOf(m, 20000, 3000).toFixed(3) })
    : prov === 'gemini' ? T('O custo depende do teu plano do Google AI Studio (há uma quota grátis).') : '';
  document.getElementById('aiInfo').textContent = prov && !st.ready
    ? (prov === 'ollama' || current ? T('Falta ligar o assistente (a chave) para poder perguntar.') : T('Falta escolher o modelo.'))
    : st.ready ? T('Pronto: «Perguntar à IA» está ligado.') : '';
}
function aiCostOf(m, promptChars, outTokens) {
  const inTok = Math.ceil(promptChars / 3.5);
  return inTok * (Number(m.prompt_price) || 0) + outTokens * (Number(m.completion_price) || 0);
}
document.querySelectorAll('input[name=aiProvider]').forEach(r => r.addEventListener('change', async () => {
  if (!r.checked) return;
  await putAi({ provider: r.value });
  if (r.value && !(aiModels[r.value] || []).length && (r.value !== 'gemini' || aiState?.has_key.gemini)) loadAiModels();
}));
async function loadAiModels() {
  const prov = aiState?.provider;
  if (!prov) return;
  const info = document.getElementById('aiModelInfo');
  info.textContent = T('A pedir a lista de modelos…');
  try {
    aiModels[prov] = await getJSON(`/ai-assistant/models?provider=${encodeURIComponent(prov)}`);
  } catch (e) {
    info.textContent = T('Não foi possível ver os modelos: {err}', { err: e.message || e });
    return;
  }
  const list = aiModels[prov];
  if (!(aiState.models || {})[prov] && list.length) {
    // nothing chosen yet: the free router, a Flash model, or the first one
    const pick = list.find(m => m.id === 'openrouter/free') || list.find(m => /flash/i.test(m.id)) || list[0];
    await putAi({ model_provider: prov, model: pick.id });
  } else renderAiAssistant();
}
document.getElementById('aiModelsLoad').addEventListener('click', loadAiModels);
document.getElementById('aiModel').addEventListener('change', e => {
  if (aiState?.provider) putAi({ model_provider: aiState.provider, model: e.target.value });
});
for (const [btn, input, prov] of [['aiOrKeySave', 'aiOrKey', 'openrouter'], ['aiGeKeySave', 'aiGeKey', 'gemini']]) {
  document.getElementById(btn).addEventListener('click', async () => {
    const el = document.getElementById(input);
    if (!el.value.trim()) { toast(T('Cola primeiro a chave.')); return; }
    if (await putAi({ key_provider: prov, key: el.value.trim() })) {
      el.value = '';
      toast(T('Chave guardada.'), 'ok');
      if (prov === 'gemini' && !(aiModels.gemini || []).length) loadAiModels();
    }
  });
}
document.getElementById('aiOrForget').addEventListener('click', () => putAi({ forget_key: 'openrouter' }));
document.getElementById('aiGeForget').addEventListener('click', () => putAi({ forget_key: 'gemini' }));
document.getElementById('aiOlUrl').addEventListener('change', e => putAi({ ollama_url: e.target.value }));
let aiLoginTimer = null;
document.getElementById('aiOrLogin').addEventListener('click', async () => {
  let r;
  try { r = await getJSON('/ai-assistant/openrouter/login', { method: 'POST' }); } catch (e) { toast(e.message || String(e)); return; }
  window.open(r.url, '_blank', 'noopener');
  document.getElementById('aiOrState').textContent = T('Acaba a entrada na página do OpenRouter que abriu; esta página atualiza-se sozinha.');
  clearInterval(aiLoginTimer);
  const until = Date.now() + 10 * 60 * 1000;
  aiLoginTimer = setInterval(async () => {
    if (Date.now() > until) { clearInterval(aiLoginTimer); renderAiAssistant(); return; }
    let st;
    try { st = await getJSON('/ai-assistant'); } catch { return; }
    if (st.has_key.openrouter) {
      clearInterval(aiLoginTimer);
      aiState = st;
      renderAiAssistant();
      toast(T('OpenRouter ligado.'), 'ok');
      if (!(aiModels.openrouter || []).length) loadAiModels();
    }
  }, 2000);
});

// Before a request goes to the AI: one is chosen and ready, and a paid model
// says what the request should cost and asks. Returns false to stop.
async function aiReadyToAsk(promptChars, outTokens) {
  const st = await loadAiAssistant() || aiState;
  if (!st || !st.ready) {
    toast(T('Escolhe primeiro a IA em Definições → Tons e IA.'));
    openSettings('ai');
    return false;
  }
  if (st.provider !== 'openrouter') return true;
  const model = (st.models || {}).openrouter;
  if (!(aiModels.openrouter || []).length) {
    try { aiModels.openrouter = await getJSON('/ai-assistant/models?provider=openrouter'); } catch { aiModels.openrouter = []; }
  }
  const m = (aiModels.openrouter || []).find(x => x.id === model);
  if (m && m.free) return true;
  if (!m || m.prompt_price == null) {
    return confirmModal(T('Não sei o preço do modelo {m}. Pode ser pago. Perguntar mesmo assim?', { m: model }), T('Perguntar'));
  }
  const cost = aiCostOf(m, promptChars, outTokens);
  return confirmModal(T('O modelo {m} é pago: este pedido deve custar cerca de US$ {c} (cobrado na tua conta do OpenRouter). Perguntar?', { m: m.name, c: cost.toFixed(3) }), T('Perguntar'));
}

async function openSettings(pageWanted) {
  document.getElementById('settingsInfo').textContent = '';
  try {
    fillSettings(await getJSON('/settings'));
  } catch { /* keep defaults */ }
  let page = 'geral';
  try { page = localStorage.getItem('rf-settings-page') || page; } catch { /* storage blocked */ }
  if (uiSimple && document.querySelector(`[data-settings-tab="${page}"]`)?.hasAttribute('data-adv')) page = 'geral';
  showSettingsPage(typeof pageWanted === 'string' ? pageWanted : page);
  document.getElementById('settingsOverlay').hidden = false;
  loadGuitarProfile();
  loadAiAssistant();
  loadSystemCheck();
  pollComponents();
  loadAppIds();
}

// ── Extra components: the .exe installs its own Python 3.11 with the ML,
// lyrics, PDF and YouTube packages, and Deno (infrastructure/components.py) ──
let compState = null;
let compTimer = null;
function compNames() {
  return {
    python: T('Python 3.11 (só do RockForge)'),
    ml: T('Análise de áudio (Demucs, librosa)'),
    lyrics: T('Deteção de letra (WhisperX)'),
    youtube: T('Áudio do YouTube (yt-dlp)'),
    pdf: T('Conversor de PDF (PDF-to-GP5)'),
    deno: T('Deno (para o YouTube)'),
    vgmstream: T('vgmstream (som dos PSARC importados)'),
  };
}
function compStepName(step) {
  return { python: 'Python', torch: 'PyTorch', packages: T('pacotes'), deno: 'Deno', vgmstream: 'vgmstream' }[step] || step || '…';
}
function renderComponents(c) {
  const card = document.getElementById('compCard');
  card.hidden = !c.supported;
  if (!c.supported) return;
  const running = c.status === 'running';
  const have = c.installed || {};
  const names = compNames();
  document.getElementById('compList').innerHTML = running ? '' : Object.keys(names).map(k =>
    `<div class="comp-item ${have[k] ? 'ok' : 'no'}">${icon(have[k] ? 'check' : 'x')}${esc(names[k])}</div>`).join('');
  document.getElementById('compNote').textContent = c.gpu
    ? T('Tens uma GPU NVIDIA: é instalado o PyTorch com CUDA (descarrega cerca de 3 GB).')
    : T('Sem GPU NVIDIA: é instalado o PyTorch para CPU (descarrega cerca de 1 GB). A análise funciona, só mais devagar.');
  document.getElementById('compInstall').disabled = running;
  const vgm = document.getElementById('compVgm');
  vgm.hidden = running || have.vgmstream !== false;
  document.getElementById('compInstallLbl').textContent = running ? T('A instalar…')
    : c.complete ? T('Reinstalar') : have.python ? T('Completar a instalação') : T('Instalar componentes extra');
  document.getElementById('compState').textContent = running
    ? T('passo: {step}', { step: compStepName(c.step) })
    : c.status === 'error' ? T('A instalação falhou: {error}', { error: c.error })
    : c.complete ? T('Tudo instalado.') : '';
  const log = document.getElementById('compLog');
  log.hidden = !(c.log && c.log.length);
  log.textContent = (c.log || []).join('\n');
  log.scrollTop = log.scrollHeight;
}
async function pollComponents() {
  clearTimeout(compTimer);
  let c;
  try { c = await getJSON('/components'); } catch { return; }
  const was = compState && compState.status;
  compState = c;
  renderComponents(c);
  renderHomeNotices();
  if (c.status === 'running') { compTimer = setTimeout(pollComponents, 2000); return; }
  if (was === 'running') {
    toast(c.status === 'done' ? T('Componentes extra instalados.') : T('A instalação dos componentes falhou.'),
      c.status === 'done' ? 'ok' : 'err');
    if (!document.getElementById('settingsOverlay').hidden) loadSystemCheck();
    loadHomeChecks();
  }
}
async function installComponents() {
  try {
    const r = await fetch('/components/install', { method: 'POST' });
    const b = await r.json();
    if (!r.ok) { toast(b.detail || T('erro'), 'err'); return; }
    compState = b;
    renderComponents(b);
    renderHomeNotices();
    compTimer = setTimeout(pollComponents, 1000);
  } catch { toast(T('O servidor não respondeu.'), 'err'); }
}
document.getElementById('compInstall').addEventListener('click', installComponents);
document.getElementById('compVgm').addEventListener('click', async () => {
  const btn = document.getElementById('compVgm');
  btn.disabled = true;
  try {
    const b = await getJSON('/components/vgmstream', { method: 'POST' });
    compState = b;
    renderComponents(b);
    toast(T('vgmstream instalado: os PSARC importados já trazem o seu som.'), 'ok');
    if (!document.getElementById('settingsOverlay').hidden) loadSystemCheck();
  } catch (err) {
    toast(T('Não foi possível instalar o vgmstream: {err}', { err: err.message }), 'err');
  } finally { btn.disabled = false; }
});

// ── Home notices: a newer version, missing components, no Wwise ─────────────
let updateInfo = null;
let wwiseFound = null;
// The opt-in install counter (infrastructure/install_counter.py): the answer is
// the server's, so it is asked once per install, not once per browser.
let installCount = null;
async function loadInstallCount() {
  try { installCount = await getJSON('/install-count'); } catch { installCount = null; }
  renderInstallCount();
  renderHomeNotices();
}
async function setInstallCount(enabled) {
  try {
    installCount = await getJSON('/install-count', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled }) });
    toast(enabled ? T('Obrigado! Esta instalação passa a contar.') : T('Não conta. O que já tinha sido enviado é apagado.'), 'ok');
  } catch (err) { toast(T('Não foi possível guardar: {err}', { err: err.message }), 'err'); }
  renderInstallCount();
  renderHomeNotices();
}
function renderInstallCount() {
  const card = document.getElementById('installCountCard');
  if (!card) return;
  card.hidden = !(installCount && installCount.available);
  document.getElementById('sInstallCount').checked = !!(installCount && installCount.enabled);
}
document.getElementById('sInstallCount').addEventListener('change', e => setInstallCount(e.target.checked));
function noticeDismissed(id) {
  try { return (JSON.parse(localStorage.getItem('rf-notice-dismissed') || '{}'))[id] === true; } catch { return false; }
}
function dismissNotice(id) {
  try {
    const all = JSON.parse(localStorage.getItem('rf-notice-dismissed') || '{}');
    all[id] = true;
    localStorage.setItem('rf-notice-dismissed', JSON.stringify(all));
  } catch { /* storage blocked: it comes back next time */ }
  renderHomeNotices();
}
// The GitHub star: a button beside the coffee one, and ONE gentle ask on the home
// page — only once a project has been built, never on the first day, "Agora não"
// asks once more 30 days later, and a click on any star link (or "Não perguntar
// mais") ends it. All in this browser; nothing is sent anywhere, and RockForge
// cannot know whether a star was given — only that the link was clicked.
const STAR_REPO = 'https://github.com/F100Pilot/RockForge';
const STAR_LATER_DAYS = 30;
function starState() {
  try { return JSON.parse(localStorage.getItem('rf-star') || '{}') || {}; } catch { return {}; }
}
function setStarState(state) {
  try { localStorage.setItem('rf-star', JSON.stringify({ ...starState(), ...state })); } catch { /* blocked */ }
}
function firstSeenDay() {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const seen = localStorage.getItem('rf-first-seen');
    if (seen) return seen;
    localStorage.setItem('rf-first-seen', today);
  } catch { /* storage blocked: never ask, rather than ask every time */ return null; }
  return today;
}
const appFirstSeen = firstSeenDay();
// Simples or Avançado (setUiLevel), decided once: someone who already used RockForge
// before this choice existed keeps every tool (Avançado), someone new starts in
// Simples and gets the welcome card. Blocked storage = new, every time.
const uiLevelAtStart = (() => {
  try {
    const stored = localStorage.getItem('rf-ui-level');
    if (stored === 'simple' || stored === 'advanced') return stored;
    const before = !!appFirstSeen && appFirstSeen !== new Date().toISOString().slice(0, 10);
    const level = before ? 'advanced' : 'simple';
    localStorage.setItem('rf-ui-level', level);
    if (localStorage.getItem('rf-welcome') === null) localStorage.setItem('rf-welcome', before ? 'hidden' : 'show');
    return level;
  } catch { return 'simple'; }
})();
function shouldAskForStar() {
  const s = starState();
  if (s.done || !appFirstSeen) return false;
  if (appFirstSeen === new Date().toISOString().slice(0, 10)) return false;
  if (!jobsCache.some(j => j.status === 'completed')) return false;
  if (s.later) return (s.asks || 0) < 2 && Date.now() - s.later >= STAR_LATER_DAYS * 86400e3;
  return true;
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-star-link]')) { setStarState({ done: true }); renderHomeNotices(); }
});

function prettyVersion(v) {
  // "0.10.0-beta.12", "v0.10.0-rc.1", or the older "0.10.0b3" → "0.10.0 beta 12" etc.
  const m = String(v || '').replace(/^v/, '').match(/^(\d+\.\d+\.\d+)(?:[-.]?(dev|alpha|a|beta|b|rc)\.?(\d+))?/i);
  if (!m) return String(v || '');
  const stage = { dev: 'dev', alpha: 'alpha', a: 'alpha', beta: 'beta', b: 'beta', rc: 'RC' }[(m[2] || '').toLowerCase()];
  return m[1] + (stage ? ` ${stage} ${m[3]}` : '');
}
// ── "What's new": every change since the version this browser last showed ──
// After an update the home page lists the changelog's entries between the
// version last seen here (localStorage rf-seen-version) and this one, read by
// the server from the changelogs themselves (GET /whats-new), until "Percebido".
// A first start with no project has nothing to tell and just records the
// version; someone upgrading from before this existed (projects, no record)
// sees this version's own entries. Storage blocked = never shown.
let whatsNew = null;        // the /whats-new answer being shown, or null
let whatsNewChecked = false;
let jobsLoaded = false;
function seenVersion() {
  try { return localStorage.getItem('rf-seen-version'); } catch { return undefined; }
}
function setSeenVersion(v) {
  try { localStorage.setItem('rf-seen-version', v); } catch { /* blocked: nothing to remember */ }
}
async function checkWhatsNew() {
  if (whatsNewChecked || !buildInfo || !jobsLoaded) return;
  whatsNewChecked = true;
  const current = buildInfo.version;
  const seen = seenVersion();
  if (seen === undefined || seen === current) return;
  if (seen === null && !jobsCache.length) { setSeenVersion(current); return; }
  try {
    const r = await getJSON('/whats-new' + (seen ? `?since=${encodeURIComponent(seen)}` : ''));
    if (!r.available || !r.releases.length) { setSeenVersion(current); return; }
    whatsNew = r;
  } catch { whatsNewChecked = false; return; }
  renderHomeNotices();
}
// A changelog item's Markdown, escaped first: **bold** and `code` only.
function mdInline(text) {
  return esc(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
}
function whatsNewHtml(releases) {
  return releases.map(r => `<div class="wn-rel"><div class="wn-head">${esc(r.display)}` +
    (r.date ? ` <span class="wn-date">${esc(r.date)}</span>` : '') + '</div>' +
    r.groups.map(g => (g.title ? `<div class="wn-group">${esc(g.title)}</div>` : '') +
      `<ul>${g.items.map(i => `<li>${mdInline(i)}</li>`).join('')}</ul>`).join('') + '</div>').join('');
}
document.getElementById('aboutWhatsNew').addEventListener('click', async () => {
  try {
    const r = await getJSON('/whats-new');
    document.getElementById('infoTitle').textContent = T('Novidades desta versão');
    document.getElementById('infoBody').innerHTML = r.available && r.releases.length
      ? `<div class="wn-list wn-full">${whatsNewHtml(r.releases)}</div>`
      : `<p>${T('Esta instalação não traz a lista de alterações — vê o CHANGELOG no GitHub.')}</p>`;
    document.querySelector('#infoOverlay .modal').classList.remove('modal-keys');
    document.getElementById('infoOverlay').hidden = false;
  } catch (e) { toast(T('Não foi possível ler as novidades: {err}', { err: e.message || e })); }
});

function renderHomeNotices() {
  if (!homeShown()) return;  // drawn again when the page comes back (closeDetail)
  const box = document.getElementById('homeNotices');
  const items = [];
  const notice = (cls, ico, html, actions) => items.push(
    `<div class="home-notice ${cls}">${icon(ico)}<div class="grow">${html}</div>${actions.join('')}</div>`);
  if (whatsNew) {
    const n = whatsNew.releases.length;
    notice('news', 'info', (n > 1
      ? T('O RockForge foi atualizado para a <b>{v}</b>. O que mudou desde a {seen}:', {
        v: esc(prettyVersion(whatsNew.current)), seen: esc(prettyVersion(seenVersion() || '')) })
      : T('O RockForge foi atualizado para a <b>{v}</b>. O que mudou:', { v: esc(prettyVersion(whatsNew.current)) })) +
      `<div class="wn-list">${whatsNewHtml(whatsNew.releases)}</div>`,
    [`<button type="button" class="pv-btn pv-primary" data-notice-act="whats-new-seen">${T('Percebido')}</button>`]);
  }
  const u = updateInfo;
  if (u && u.newer && u.kind !== 'git' && !noticeDismissed('update:' + u.latest)) {
    notice('', 'download', T('Há uma versão nova do RockForge: <b>{latest}</b> (tens a {current}).',
      { latest: esc(prettyVersion(u.latest)), current: esc(prettyVersion(u.current)) }), [
      `<a class="pv-btn pv-primary" href="${esc(u.url)}" target="_blank" rel="noopener">${icon('download')}${T('Descarregar')}</a>`,
      `<button type="button" class="pv-btn" data-notice-dismiss="${esc('update:' + u.latest)}">${T('Mais tarde')}</button>`]);
  }
  const c = compState;
  if (c && c.supported && c.status === 'running') {
    notice('', 'download', T('A instalar os componentes extra (passo: {step})…', { step: esc(compStepName(c.step)) }),
      [`<button type="button" class="pv-btn" data-notice-act="components">${T('Ver')}</button>`]);
  } else if (c && c.supported && !c.complete && !c.declined) {
    notice('', 'package', T('Faltam os <b>componentes extra</b>: análise de áudio, deteção de tom e de letra, PDF e YouTube. O RockForge instala-os sozinho, numa pasta só sua.'), [
      `<button type="button" class="pv-btn pv-primary" data-notice-act="install">${T('Instalar agora')}</button>`,
      `<button type="button" class="pv-btn" data-notice-act="decline">${T('Agora não')}</button>`]);
  }
  if (c && c.supported && wwiseFound === false && !noticeDismissed('wwise')) {
    notice('warn', 'alert', T('O .psarc vai sair <b>sem som</b>: falta o <b>Wwise</b> (gratuito, da Audiokinetic, com conta). A licença não permite incluí-lo — instala o <b>Wwise 2023.1</b> pelo Audiokinetic Launcher (o 2024 e o 2025 não servem) e o RockForge encontra-o sozinho. Em Definições → Software vês o que foi encontrado.'), [
      `<a class="pv-btn" href="https://www.audiokinetic.com/download/" target="_blank" rel="noopener">${T('Descarregar o Wwise')}</a>`,
      `<button type="button" class="pv-btn" data-notice-dismiss="wwise">${T('Ocultar')}</button>`]);
  }
  if (!items.length && installCount && installCount.available && installCount.enabled === null) {
    notice('', 'info', T('Posso contar esta instalação? Ajuda a saber quantas pessoas usam o RockForge. Envia só um número ao acaso, a versão, o tipo de instalação e o sistema (Windows/macOS/Linux) — nada sobre ti nem sobre as tuas músicas — e podes desligar em Definições → Geral.'), [
      `<button type="button" class="pv-btn pv-primary" data-notice-act="count-yes">${T('Sim, contar')}</button>`,
      `<button type="button" class="pv-btn" data-notice-act="count-no">${T('Não')}</button>`]);
  }
  if (!items.length && shouldAskForStar()) {
    notice('star', 'star', T('O RockForge está a ser-te útil? Uma estrela no GitHub ajuda outras pessoas a encontrá-lo.'), [
      `<a class="pv-btn pv-star" data-star-link href="${STAR_REPO}" target="_blank" rel="noopener">${icon('star')}${T('Dar uma estrela')}</a>`,
      `<button type="button" class="pv-btn" data-notice-act="star-later">${T('Agora não')}</button>`,
      `<button type="button" class="pv-btn" data-notice-act="star-never">${T('Não perguntar mais')}</button>`]);
  }
  box.innerHTML = items.join('');
  box.hidden = !items.length;
}
document.getElementById('homeNotices').addEventListener('click', async e => {
  const dismiss = e.target.closest('[data-notice-dismiss]');
  if (dismiss) { dismissNotice(dismiss.dataset.noticeDismiss); return; }
  const act = e.target.closest('[data-notice-act]');
  if (!act) return;
  if (act.dataset.noticeAct === 'whats-new-seen') {
    setSeenVersion(whatsNew ? whatsNew.current : buildInfo.version);
    whatsNew = null;
    renderHomeNotices();
  } else if (act.dataset.noticeAct === 'count-yes' || act.dataset.noticeAct === 'count-no') {
    setInstallCount(act.dataset.noticeAct === 'count-yes');
  } else if (act.dataset.noticeAct === 'star-later') {
    setStarState({ later: Date.now(), asks: (starState().asks || 0) + 1 });
    renderHomeNotices();
  } else if (act.dataset.noticeAct === 'star-never') {
    setStarState({ done: true });
    renderHomeNotices();
  } else if (act.dataset.noticeAct === 'install') { installComponents(); openSettings('software'); }
  else if (act.dataset.noticeAct === 'components') openSettings('software');
  else if (act.dataset.noticeAct === 'decline') {
    try { compState = await getJSON('/components/decline', { method: 'POST' }); } catch { /* offline */ }
    renderHomeNotices();
  }
});
async function loadHomeChecks() {
  if (!(compState && compState.supported)) return;
  try {
    const sys = await getJSON('/system-check');
    const w = (sys.requirements || []).find(r => r.key === 'wwise');
    wwiseFound = w ? w.found : null;
  } catch { wwiseFound = null; }
  renderHomeNotices();
}
async function loadUpdateInfo() {
  try { updateInfo = await getJSON('/update-check'); } catch { updateInfo = null; }
  renderHomeNotices();
}
loadUpdateInfo();
loadInstallCount();
// The server asks GitHub at most once an hour; asking it again keeps a page left open all day
// up to date (an answer from its cache costs nothing).
setInterval(loadUpdateInfo, 3600 * 1000);
(async () => {
  try { compState = await getJSON('/components'); } catch { return; }
  renderHomeNotices();
  if (!compState.supported) return;
  loadHomeChecks();
  // The installer's «install the extra components» task: do it now.
  if (compState.auto_install && compState.status === 'idle' && !compState.complete) {
    installComponents();
    openSettings('software');
  } else if (compState.status === 'running') {
    pollComponents();
  }
})();
document.getElementById('sysCheckRefresh').addEventListener('click', () => loadSystemCheck(true));
async function closeSettings() {
  if (settingsChangeCount() && !await confirmModal(T('Há alterações por guardar nas definições. Sair sem guardar?'))) return;
  document.getElementById('settingsOverlay').hidden = true;
  gameDlc = null;  // the game folder may have just been set
  if (selectedJob) renderInstallRow(selectedJob);
}
document.getElementById('openSettings').addEventListener('click', openSettings);
document.querySelectorAll('[data-open-settings]').forEach(b => b.addEventListener('click', openSettings));
document.getElementById('settingsClose').addEventListener('click', closeSettings);
document.getElementById('gpuReset').addEventListener('click', async () => {
  try {
    const r = await fetch('/gpu-reset', { method: 'POST' });
    const b = await r.json();
    if (!r.ok) { toast(b.detail || T('erro'), 'err'); return; }
    fillSettings(b);
    toast(T('GPU reativada — a próxima deteção vai tentar a GPU.'), 'ok');
  } catch { toast(T('falha ao reativar a GPU'), 'err'); }
});
for (const r of document.querySelectorAll('input[name=sepBackend]'))
  r.addEventListener('change', toggleBanquetConfig);
document.getElementById('settingsSave').addEventListener('click', async () => {
  const payload = settingsPayload();
  const backend = payload.stem_separator;
  const b = await fetchOrToast('/settings', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  if (!b) return;
  fillSettings(b);  // re-renders ✓/✗ from the saved values
  loadSystemCheck();  // the ML rows follow the interpreter, so they change too
  const info = document.getElementById('settingsInfo');
  if (backend === 'banquet' && !b.banquet.ready)
    info.innerHTML = `<span style="color:#e0a54a">${T('Guardado — mas o Banquet ainda não está pronto (verifica os ✗ em Stems).')}</span>`;
  else
    info.textContent = T('Guardado.');
  toast(T('Definições guardadas.'), 'ok');
});

// ── The project's pages (the rail on the left of the project view) ──────────
// Exportar lives outside #review: it is also what shows while a job builds,
// when the other pages have nothing to show and their rail buttons are off.
const PROJECT_PAGES = ['partitura', 'tons', 'letras', 'capa', 'exportar'];
// The score's own keys (transport, modes, note edits) belong to the Partitura
// page of an open project, with no dialog or full-screen page over it.
function onScorePage() {
  if (!selectedJob || document.getElementById('detailOverlay').hidden) return false;
  if (document.getElementById('detail').dataset.page !== 'partitura') return false;
  return !document.querySelector('.modal-overlay:not([hidden]), .settings-view:not([hidden])');
}
function showSection(name) {
  for (const s of PROJECT_PAGES) {
    const el = document.getElementById('section' + s.charAt(0).toUpperCase() + s.slice(1));
    if (el) el.hidden = (s !== name);
  }
  for (const btn of document.querySelectorAll('.pv-rail [data-section]'))
    btn.classList.toggle('active', btn.dataset.section === name);
  const view = document.getElementById('detail');
  view.dataset.page = name;
  view.scrollTop = 0;
  // The tone changes' times are shown as the score draws them, so a sync edit
  // made on the score since they were listed must reach the list.
  if (name === 'tons' && arrangements.length) renderToneChangesList(false);
}
document.querySelectorAll('.pv-rail [data-section]').forEach(b =>
  b.addEventListener('click', () => showSection(b.dataset.section)));
document.querySelectorAll('[data-goto]').forEach(b =>
  b.addEventListener('click', () => showSection(b.dataset.goto)));
function setReviewReady(ready) {
  document.getElementById('review').style.display = ready ? '' : 'none';
  document.querySelectorAll('.needs-review').forEach(el => { el.hidden = !ready; });
  for (const btn of document.querySelectorAll('.pv-rail [data-section]'))
    if (btn.dataset.section !== 'exportar') btn.disabled = !ready;
  // Rebuilding needs a built chart to edit, as before (the button used to
  // live inside #review), and "pending" describes edits to that chart.
  document.getElementById('applyAll').hidden = !ready;
  document.getElementById('pendingChangesInfo').hidden = !ready;
}
// The Partitura page's right-hand inspector: Sincronização | Secções | Letra.
// The panel beside the score folds to a strip, so the score takes its room. Remembered;
// whatever needs one of its tabs (a tab, "Próximo passo", a word of the lyrics) opens it.
function setInspFolded(on) {
  document.querySelector('.pv-inspector').classList.toggle('folded', on);
  const b = document.getElementById('inspFold');
  b.title = on ? T('Abrir o painel') : T('Recolher o painel');
  b.setAttribute('aria-label', b.title);
  b.setAttribute('aria-expanded', String(!on));
  try { localStorage.setItem('rf-insp-folded', on ? '1' : '0'); } catch { /* no storage */ }
}
document.getElementById('inspFold').addEventListener('click', () =>
  setInspFolded(!document.querySelector('.pv-inspector').classList.contains('folded')));
try { if (localStorage.getItem('rf-insp-folded') === '1') setInspFolded(true); } catch { /* no storage */ }

function showInspector(name, open = true) {
  if (open) setInspFolded(false);
  document.getElementById('inspSync').hidden = name !== 'sync';
  document.getElementById('inspSections').hidden = name !== 'sections';
  document.getElementById('inspLyrics').hidden = name !== 'lyrics';
  document.querySelectorAll('.pv-seg [data-insp]').forEach(b => {
    b.classList.toggle('active', b.dataset.insp === name);
    b.setAttribute('aria-selected', String(b.dataset.insp === name));
  });
}
document.querySelectorAll('.pv-seg [data-insp]').forEach(b =>
  b.addEventListener('click', () => showInspector(b.dataset.insp)));

// ── "Estado do PSARC" completeness checklist ─────────────────────────────────
// Reads the signals JobOut already exposes (psarc_available, has_tones,
// cover_art, sync_edited, lyrics_status) and surfaces what would leave the
// bundle incomplete or poor, each with a jump-button to fix it. Nothing is
// blocked (honesty principle): the user can still download, but won't silently
// ship a tone-less / cover-less / unsynced PSARC.
const COMPLETE_ACTIONS = {
  tones: () => { showSection('tons'); openToneBuilder(); },
  cover: () => { showSection('capa'); },
  sync:  () => { showSection('partitura'); showInspector('sync'); },
  syncok:   () => setSyncConfirmed(true),
  syncundo: () => setSyncConfirmed(false),
  lyrics: () => { showSection('letras'); },
  software: () => openSettings('software'),
  appid: () => openSettings('geral'),
};

// Each chart is named as Rocksmith names it in game ("LEAD 1", "LEAD 2",
// "RHYTHM", "COMBO"): /arrangements' game_name, numbered the way the PSARC's
// SongPartition is. The game's own words, so the same in every language.
const GAME_PATH = { Lead: 'LEAD', Rhythm: 'RHYTHM', Combined: 'COMBO', 'Alternate Lead': 'LEAD', 'Alternate Rhythm': 'RHYTHM', Bass: 'BASS' };
function arrLabel(kind) {
  const a = arrangements.find(x => x.kind === kind);
  return (a && a.game_name) || GAME_PATH[kind] || kind;
}
// A chart counts as in sync only when the user marked it. A file timed
// elsewhere (Guitar Pro 8's sync points, Songsterr's bar times) is a hint that
// it probably is, never the user's word: "está a verde, mas ainda não
// sincronizei nenhuma das pistas".
function arrSynced(a) { return !!a && !!a.sync_confirmed; }
function updateArrTabs() {
  document.querySelectorAll('#arrTabs button').forEach((btn, i) => {
    const a = arrangements[i];
    if (!a) return;
    const synced = arrSynced(a);
    btn.classList.toggle('synced', synced);
    btn.title = synced ? T('Pista sincronizada') : '';
    btn.innerHTML = `${synced ? icon('check') : ''}${esc(arrLabel(a.kind))} (${a.note_count}n/${a.chord_count}c)`;
  });
}

// Mark the song (arrangement = null: every chart) or ONE chart as in sync.
async function setSyncConfirmed(confirmed, arrangement = null) {
  if (!selectedJob) return;
  try {
    const j = await getJSON(`/jobs/${selectedJob.id}/sync-confirmed`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmed, arrangement }),
    });
    selectedJob.sync_confirmed = j.sync_confirmed;
    selectedJob.sync_source = j.sync_source;
    selectedJob.synced_arrangements = j.synced_arrangements;
    for (const a of arrangements) a.sync_confirmed = (j.synced_arrangements || []).includes(a.kind);
    updateArrTabs();
    renderCompleteness(selectedJob);  // also re-sets the top bar's status chip
    refreshJobs();  // the project card's badge
  } catch (err) {
    toast(T('Não foi possível guardar: {m}', { m: err.message }));
  }
}

// What is known about the sync (JobOut.sync_source), for the badge on the
// project card, the Sincronização tab and the checklist. Only 'confirmed' is
// "synced"; 'gp'/'songsterr' say where the timing came from, as a hint.
const SYNC_SOURCE_TEXT = {
  confirmed: T('Marcada por ti como sincronizada.'),
  gp: T('O ficheiro traz os pontos de sincronização do Guitar Pro 8, por isso as notas devem seguir o áudio com que foi sincronizado. Ouve e, quando baterem, marca cada pista.'),
  songsterr: T('Temporizada pelos tempos de cada compasso de um vídeo do YouTube no Songsterr: batem com o áudio desse vídeo, não com outra gravação. Ouve e, quando as notas baterem, marca cada pista.'),
  songsterr_tab: T('Temporizada pelo andamento da tab do Songsterr, compasso a compasso e com as casas decimais: bate com uma gravação que siga a tab, como o MP3 do Songsterr, se o Início estiver no compasso 1. Ouve e, quando as notas baterem, marca cada pista.'),
  psarc: T('Temporizada pelo PSARC de onde veio: cada compasso começa onde começava nesse PSARC. Bate com o áudio desse PSARC; com outra gravação, acerta o Início. Ouve e, quando as notas baterem, marca cada pista.'),
  adjusted: T('Fizeste correções de início/andamento. Quando as notas baterem com a gravação, marca-a como sincronizada.'),
};
// Each track is synchronised on its own, so the card speaks for the chart on
// screen: mark it (its tab turns green), and see how many are done.
// The Simples guide: a hint when the file already brings its timing, and step 4
// ticked once the chart on screen is marked in sync.
function renderSyncGuide(j) {
  const a = arrangements[currentArr];
  const hint = document.getElementById('syncGuideHint');
  if (hint) {
    const timed = !!j && ['gp', 'songsterr', 'songsterr_tab', 'psarc'].includes(j.sync_source);
    hint.hidden = !timed;
    if (timed) hint.textContent = T('Esta tab já traz os seus tempos. Começa por ouvir: se as notas baterem com a gravação, salta para o passo 4.');
  }
  document.getElementById('syncGuideDone')?.classList.toggle('done', arrSynced(a));
}
function renderSyncState(j) {
  renderSyncMain(j);
  renderSyncGuide(j);
  const card = document.getElementById('syncStateCard');
  if (!card) return;
  const a = arrangements[currentArr];
  const gp = !!j && j.source_type === 'gp' && j.status === 'completed' && !!a;
  card.hidden = !gp;
  if (!gp) return;
  const label = esc(arrLabel(a.kind));
  const marked = arrangements.filter(x => x.sync_confirmed).length;
  const whole = ['gp', 'songsterr', 'songsterr_tab', 'psarc'].includes(j.sync_source) ? `<br>${esc(SYNC_SOURCE_TEXT[j.sync_source])}` : '';
  const count = arrangements.length > 1
    ? `<br>${T('{n} de {m} pistas marcadas.', { n: marked, m: arrangements.length })}` : '';
  document.getElementById('syncStateText').innerHTML = (a.sync_confirmed
    ? `${icon('check')} ${T('Pista <b>{label}</b> marcada por ti como sincronizada.', { label })}`
    : T('Pista <b>{label}</b>: quando as notas baterem com a gravação, marca-a.', { label })) + whole + count;
  const btn = document.getElementById('syncStateBtn');
  btn.textContent = a.sync_confirmed ? T('Desmarcar esta pista') : T('Marcar esta pista como sincronizada');
  btn.onclick = () => setSyncConfirmed(!a.sync_confirmed, a.kind);
}

// "Instalar no jogo": the game's dlc folder is asked once (and again after
// Definições closes — the game folder may have just been set there).
let gameDlc = null;
async function renderInstallRow(j) {
  const row = document.getElementById('installRow');
  if (!row) return;
  row.hidden = !j.psarc_available;
  if (!j.psarc_available) return;
  if (gameDlc === null) {
    try { gameDlc = await getJSON('/game-dlc'); } catch { gameDlc = { dlc_dir: null, target: null }; }
  }
  if (!selectedJob || selectedJob.id !== j.id) return;
  const info = document.getElementById('installInfo');
  const label = document.getElementById('installBtnLabel');
  row.classList.toggle('in-game', j.in_game === 'this');
  if (!gameDlc.target) {
    info.textContent = T('Não encontrei a pasta do Rocksmith 2014 — indica-a em Definições → Geral.');
    label.textContent = T('Abrir Definições');
  } else if (j.in_game === 'this') {
    info.textContent = T('Esta versão está no jogo: {path}', { path: j.in_game_path });
    label.textContent = T('Reinstalar');
  } else if (j.in_game === 'older') {
    info.textContent = T('No jogo está uma versão anterior desta música ({path}) — instala esta para a substituir.', { path: j.in_game_path });
    label.textContent = T('Instalar esta versão');
  } else {
    info.textContent = T('Copia o PSARC para {dir} (fecha o jogo antes; para a música aparecer, reinicia-o).', { dir: gameDlc.target });
    label.textContent = T('Instalar no jogo');
  }
}
// "Projeto RockForge (.rfproj)": the whole project in one file. What it holds
// and its size come from /project-info, read once per version.
let projectInfo = null;  // {job, ready, missing, cover, stems, base_bytes, stems_bytes}
const sizeMB = bytes => (bytes < 1048576 ? '<1' : String(Math.round(bytes / 1048576)));
async function renderProjectExport(j) {
  const row = document.getElementById('projectExportRow');
  if (!row) return;
  row.hidden = j.source_type !== 'gp';
  if (row.hidden) return;
  if (!projectInfo || projectInfo.job !== j.id) {
    try {
      projectInfo = { job: j.id, ...await getJSON(`/jobs/${j.id}/project-info`) };
    } catch { projectInfo = null; return; }
  }
  if (!selectedJob || selectedJob.id !== j.id) return;
  const p = projectInfo;
  const info = document.getElementById('projectExportInfo');
  const missing = p.missing.map(m => (m === 'recording' ? T('a gravação') : T('o ficheiro Guitar Pro')));
  info.textContent = p.ready
    ? T('Tamanho: cerca de {mb} MB.', { mb: sizeMB(p.base_bytes) })
    : T('Não se pode exportar: {what} já não existe neste computador.', { what: missing.join(', ') });
  document.getElementById('projectExportBtn').disabled = !p.ready;
  const lbl = document.getElementById('projectExportStemsLbl');
  lbl.hidden = !p.ready || !p.stems.length;
  document.getElementById('projectExportStemsText').textContent =
    T('Incluir os instrumentos separados ({names}, +{mb} MB) — quem abrir não precisa de os separar outra vez',
      { names: p.stems.map(n => STEM_LABELS[n] || n).join(', '), mb: sizeMB(p.stems_bytes) });
}
document.getElementById('projectExportBtn').addEventListener('click', async () => {
  if (!selectedJob) return;
  const job = selectedJob.id;
  const pending = document.getElementById('pendingChangesInfo').textContent.trim();
  if (pending && !await confirmModal(T(
    'Há alterações por aplicar ({changes}). O ficheiro leva o projeto tal como foi construído pela última vez — para as incluir, carrega primeiro em "Aplicar e reconstruir". Exportar mesmo assim?',
    { changes: pending }), T('Exportar'))) return;
  if (!selectedJob || selectedJob.id !== job) return;
  const stems = !document.getElementById('projectExportStemsLbl').hidden
    && document.getElementById('projectExportStems').checked;
  const a = document.createElement('a');
  a.href = `/jobs/${job}/export-project${stems ? '?stems=true' : ''}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  toast(T('A preparar o ficheiro do projeto…'), 'ok');
});

// "Importar projeto": a .rfproj becomes a new project, built again.
async function importProject(file) {
  if (!file) return;
  if (!/\.(rfproj|zip)$/i.test(file.name)) {
    toast(T('Escolhe um ficheiro de projeto do RockForge (.rfproj).'), 'err');
    return;
  }
  const btn = document.getElementById('importProjectBtn');
  btn.disabled = true;
  toast(T('A importar {name}…', { name: file.name }), 'ok');
  try {
    const fd = new FormData();
    fd.append('file', file);
    const job = await getJSON('/projects/import', { method: 'POST', body: fd });
    toast(T('Projeto importado: {title} — a construir.', { title: job.title }), 'ok');
    await refreshJobs();
    selectJob(job.id);
  } catch (e) {
    toast(T('Não foi possível importar: {error}', { error: e.message }), 'err');
  } finally {
    btn.disabled = false;
  }
}
document.getElementById('importProjectBtn').addEventListener('click', () => document.getElementById('importProjectFile').click());
// "Importar PSARC": a .psarc taken apart into a project (POST /psarc/import) —
// a Guitar Pro file with a track per chart, its tones, lyrics and cover. Its own
// audio needs vgmstream; without it the server answers 409 needs_recording and
// the recording is asked for, then the same .psarc is sent again with it.
let psarcPending = null;
async function importPsarc(file, audio = null) {
  if (!file) return;
  if (!/\.psarc$/i.test(file.name)) {
    toast(T('Escolhe um ficheiro .psarc.'), 'err');
    return;
  }
  const btn = document.getElementById('importPsarcBtn');
  btn.disabled = true;
  toast(T('A desmontar {name}…', { name: file.name }), 'ok');
  try {
    const fd = new FormData();
    fd.append('psarc', file);
    if (audio) fd.append('audio', audio);
    const r = await fetch('/psarc/import', { method: 'POST', body: fd });
    const body = await r.json().catch(() => ({}));
    if (r.status === 409 && body.detail && body.detail.code === 'needs_recording') {
      // A file picker opened after a network wait is blocked by the browser
      // (no click left to open it), so the question is a dialog whose own
      // button opens it.
      const ask = T('O som que vem dentro do PSARC só se aproveita com o programa vgmstream instalado, e não o encontrei. Escolhe um ficheiro de áudio da mesma música (MP3, WAV…) e a importação continua com ele.');
      if (await confirmModal(ask, T('Escolher a gravação'))) {
        psarcPending = file;
        document.getElementById('importPsarcAudio').click();
      } else {
        toast(T('Importação cancelada.'), 'ok');
      }
      return;
    }
    if (!r.ok) throw new Error(typeof body.detail === 'string' ? body.detail : `HTTP ${r.status}`);
    const job = body.job;
    if (body.warnings && body.warnings.length) {
      document.getElementById('infoTitle').textContent = T('Importado: {title}', { title: job.title });
      document.getElementById('infoBody').innerHTML = '<p>' +
        esc(T('O projeto está a ser construído. O que a importação teve de mudar:')) + '</p><ul>' +
        body.warnings.map(w => `<li>${esc(w)}</li>`).join('') + '</ul>';
      document.querySelector('#infoOverlay .modal').classList.remove('modal-keys');
      document.getElementById('infoOverlay').hidden = false;
    } else {
      toast(T('Projeto importado: {title} — a construir.', { title: job.title }), 'ok');
    }
    await refreshJobs();
    selectJob(job.id);
  } catch (e) {
    toast(T('Não foi possível importar: {error}', { error: e.message }), 'err');
  } finally {
    btn.disabled = false;
  }
}
document.getElementById('importPsarcBtn').addEventListener('click', () => document.getElementById('importPsarcFile').click());
document.getElementById('importPsarcFile').addEventListener('change', e => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  importPsarc(file);
});
document.getElementById('importPsarcAudio').addEventListener('change', e => {
  const audio = e.target.files && e.target.files[0];
  e.target.value = '';
  const file = psarcPending;
  psarcPending = null;
  if (file && audio) importPsarc(file, audio);
});

// "Projeto de exemplo": an invented song whose recording starts late, plays
// slower and speeds up at bar 9 — the guide's tutorial walks through it.
document.getElementById('exampleProjectBtn').addEventListener('click', async () => {
  const btn = document.getElementById('exampleProjectBtn');
  btn.disabled = true;
  try {
    const job = await getJSON('/projects/example', { method: 'POST' });
    toast(T('Projeto de exemplo criado — a construir. O tutorial do Guia segue-o passo a passo.'), 'ok');
    await refreshJobs();
    selectJob(job.id);
  } catch (e) {
    toast(T('Não foi possível criar o exemplo: {error}', { error: e.message }), 'err');
  } finally {
    btn.disabled = false;
  }
});
// The welcome card, for someone new (see uiLevelAtStart): the example project and
// its tutorial, or a project of their own. "Não mostrar outra vez" ends it, and so
// does opening the example — remembered in this browser (rf-welcome).
function welcomeShown() {
  try { return localStorage.getItem('rf-welcome') === 'show'; } catch { return false; }
}
function hideWelcome() {
  try { localStorage.setItem('rf-welcome', 'hidden'); } catch { /* storage blocked */ }
  document.getElementById('homeWelcome').hidden = true;
}
document.getElementById('homeWelcome').hidden = !welcomeShown();
document.getElementById('welcomeHide').addEventListener('click', hideWelcome);
document.getElementById('welcomeExample').addEventListener('click', () => {
  // One example is enough: open the newest one there is, else make it.
  const made = jobsCache.filter(j => j.artist === 'RockForge' && j.source_type === 'gp')
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))[0];
  hideWelcome();
  if (made) selectJob(made.id);
  else document.getElementById('exampleProjectBtn').click();
});
document.getElementById('importProjectFile').addEventListener('change', e => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  importProject(file);
});

document.getElementById('installBtn').addEventListener('click', async () => {
  if (!selectedJob) return;
  if (gameDlc && !gameDlc.target) { showSettingsPage('geral'); openSettings(); return; }
  const btn = document.getElementById('installBtn');
  btn.disabled = true;
  try {
    const r = await getJSON(`/jobs/${selectedJob.id}/install`, { method: 'POST' });
    selectedJob = r.job;
    toast(r.removed ? T('Instalado em {path} (a cópia anterior, {old}, foi apagada).', { path: r.path, old: r.removed })
      : T('Instalado em {path}.', { path: r.path }), 'ok');
    for (const dup of r.duplicates)
      toast(T('Há outra cópia desta música em {path} — apaga-a, senão o jogo mostra-a duas vezes.', { path: dup }), 'err');
    renderInstallRow(selectedJob);
  } catch (e) {
    toast(e.message, 'err');
  } finally {
    btn.disabled = false;
  }
});

// "Verificar PSARC": the built file is read back and checked once per version
// (psarc/verify.py); the result is a row of "Antes de usar".
let psarcCheck = { id: null, data: null };
function psarcCheckRow(j) {
  if (psarcCheck.id !== j.id) {
    psarcCheck = { id: j.id, data: null };
    getJSON(`/jobs/${j.id}/psarc-check`)
      .then(d => { if (psarcCheck.id === j.id) psarcCheck.data = d; })
      .catch(e => { if (psarcCheck.id === j.id) psarcCheck.data = { failed: e.message }; })
      .finally(() => { if (selectedJob && selectedJob.id === j.id) renderCompleteness(selectedJob); });
  }
  const d = psarcCheck.data;
  if (!d) return { state: 'info', ico: 'clock', title: T('A verificar o PSARC…'), note: T('A ler o ficheiro construído e a confirmar as regras que já fizeram o jogo crashar.') };
  if (d.failed) return { state: 'info', ico: 'alert', title: T('PSARC não verificado'), note: d.failed };
  if (d.ok) return { state: 'ok', ico: 'check', title: T('PSARC verificado'),
    note: T('{n} pista(s) lida(s) do ficheiro, sem nenhuma das falhas conhecidas. Não substitui tocar no jogo.', { n: d.charts.length }) };
  const lines = d.problems.slice(0, 6).map(p => {
    const where = [p.arrangement, p.level != null ? T('nível {n}', { n: p.level }) : '', p.time != null ? `${p.time.toFixed(2)} s` : '']
      .filter(Boolean).join(' · ');
    return `${p.text}${p.count > 1 ? ` (×${p.count})` : ''}${where ? ` — ${where}` : ''}`;
  });
  if (d.problems.length > 6) lines.push(T('… e mais {n}', { n: d.problems.length - 6 }));
  return { state: 'err', ico: 'x', title: T('O PSARC tem falhas conhecidas'), short: T('falhas no PSARC'),
    note: lines.join(' · ') };
}

function renderCompleteness(j) {
  renderSyncState(j);
  const el = document.getElementById('completeness');
  if (!el) return;
  if (!(j.status === 'completed' && j.bundle_available)) { el.innerHTML = ''; return; }
  const isGp = j.source_type === 'gp';
  const rows = [];

  if (j.psarc_available && j.psarc_has_audio === false) {
    // Built, but with no .wem: it would play silence. Say why — a Wwise that
    // was found but failed to convert is not "Wwise not installed".
    rows.push({ state: 'err', ico: 'x', title: T('PSARC sem som'), short: T('som do PSARC (Wwise)'),
      act: 'software', actLabel: T('Ver o Wwise em Definições'),
      note: j.wem_error
        ? `${T('O Wwise foi encontrado, mas a conversão do áudio falhou. O erro do Wwise:')} ${j.wem_error.slice(-400)}`
        : T('Não foi encontrado um Wwise que sirva (2019, 2021, 2022 ou 2023), por isso o .psarc não tem som. Em Definições → Software vês o que foi encontrado e porquê.') });
    rows.push(psarcCheckRow(j));
  } else if (j.psarc_available) {
    rows.push({ state: 'ok', ico: 'check', title: T('PSARC jogável gerado'), note: T('.psarc pronto para o jogo.') });
    rows.push(psarcCheckRow(j));
  } else
    rows.push({ state: 'err', ico: 'x', title: T('PSARC não gerado'), short: T('gerar o PSARC (Wwise)'),
      note: T('Só saiu o bundle (DLC Builder). Falta o Wwise/.wem para produzir o .psarc jogável — vê o README.') });

  if (j.has_tones)
    rows.push({ state: 'ok', ico: 'check', title: T('Tons definidos'), note: T('O som in-game usa os teus tons.') });
  else
    rows.push({ state: 'info', ico: 'wave', title: T('Tons standard'), act: 'tones', actLabel: T('Criar tons próprios'),
      note: T('Não criaste tons: cada pista usa o tom por defeito do DLC Builder — Lead e Combo: Marshall Plexi; Rhythm: Orange AD50.') });

  if (j.cover_art)
    rows.push({ state: 'ok', ico: 'check', title: T('Capa do álbum'), note: T('Incluída no bundle.') });
  else
    rows.push({ state: 'warn', ico: 'image', title: T('Sem capa'), short: T('capa'), act: 'cover', actLabel: T('Carregar capa'),
      note: T('O albumArt fica vazio (sem arte no jogo).') });

  if (isGp) {
    if (j.sync_source === 'confirmed')
      rows.push({ state: 'ok', ico: 'check', title: T('Sincronização confirmada'), act: 'syncundo', actLabel: T('Desfazer'),
        note: T('Marcaste que as notas batem com a gravação.') });
    else if (['gp', 'songsterr', 'songsterr_tab', 'psarc'].includes(j.sync_source))
      rows.push({ state: 'warn', ico: 'timer', short: T('confirmar a sincronização'),
        title: j.sync_source === 'gp' ? T('Temporizada no Guitar Pro — confirma')
          : j.sync_source === 'songsterr_tab' ? T('Temporizada pela tab do Songsterr — confirma')
          : j.sync_source === 'psarc' ? T('Temporizada pelo PSARC — confirma')
            : T('Temporizada pelo Songsterr — confirma'),
        act: 'syncok', actLabel: T('Está sincronizada'), act2: 'sync', act2Label: T('Abrir partitura'),
        note: SYNC_SOURCE_TEXT[j.sync_source] });
    else if (j.sync_edited)
      rows.push({ state: 'ok', ico: 'check', title: T('Sincronização ajustada'), act: 'syncok', actLabel: T('Marcar como sincronizada'),
        note: T('Fizeste pelo menos uma correção de início/andamento.') });
    else
      rows.push({ state: 'warn', ico: 'timer', title: T('Confirmaste a sincronização?'), short: T('confirmar a sincronização'),
        act: 'syncok', actLabel: T('Está sincronizada'), act2: 'sync', act2Label: T('Abrir partitura'),
        note: T('Não há ajustes de início/andamento. Se já ouviste e as notas batem com a gravação (p. ex. vinha sincronizada do Guitar Pro), confirma aqui.') });
  }

  if (j.has_lyrics)
    rows.push({ state: 'ok', ico: 'check', title: T('Letra incluída'), note: T('A letra vai aparecer no jogo.') });
  else
    rows.push({ state: 'info', ico: 'mic', title: T('Letra (opcional)'), act: 'lyrics', actLabel: T('Detetar / editar'),
      note: T('Sem letra — o arranjo de vocais não é obrigatório.') });

  rows.push({ state: 'info', ico: 'key', title: T('AppID / propriedade'),
    note: T('O .psarc usa o AppID de uma DLC (por omissão «Cherub Rock», 248750); o jogador tem de a possuir para a música aparecer na lista. Causa nº1 de "não aparece no jogo". Escolhe outra em Definições → Geral → AppID das músicas.'),
    act: 'appid', actLabel: T('Escolher o AppID') });

  const alerts = rows.filter(r => r.state === 'warn' || r.state === 'err');
  let html = `<div class="complete-card"><h4>${T('Antes de usar')}</h4>`;
  const parts = alerts.map(r => r.short || r.title.toLowerCase());
  if (alerts.length)
    html += `<div class="complete-banner">${icon('alert')} ${T('Ainda falta: <b>{parts}</b>. Podes descarregar na mesma, mas o PSARC fica mais pobre.', { parts: esc(parts.join(', ')) })}</div>`;
  renderNextStep(j, rows.find(r => r.state === 'err') || null);
  for (const r of rows) {
    const cls = r.state === 'err' ? ' err' : r.state === 'warn' ? ' warn' : r.state === 'ok' ? ' ok' : '';
    const acts = [[r.act, r.actLabel], [r.act2, r.act2Label]].filter(([a]) => a)
      .map(([a, label]) => `<button type="button" class="secondary" data-act="${esc(a)}">${esc(label)}</button>`);
    const btn = acts.length > 1 ? `<span class="complete-acts">${acts.join('')}</span>` : acts.join('');
    html += `<div class="complete-row${cls}"><span class="complete-ico">${icon(r.ico)}</span>`
      + `<span class="complete-body"><span class="complete-title">${esc(r.title)}</span>`
      + `<span class="complete-note">${esc(r.note)}</span></span>${btn}</div>`;
  }
  html += '</div>';
  el.innerHTML = html;
  el.querySelectorAll('[data-act]').forEach(b =>
    b.addEventListener('click', () => COMPLETE_ACTIONS[b.dataset.act] && COMPLETE_ACTIONS[b.dataset.act]()));
}

// ── ⓘ info modal ─────────────────────────────────────────────────────────────
const wwiseTonesHelp = () => T('<p><strong>Com o Wwise 2013 instalado</strong> (o que o RS Toolkit usa), os tons ouvem-se <strong>só pelos efeitos do próprio jogo</strong>: o "Ouvir" de cada tom e a partitura a tocar com um tom (o tique por nota e a fonte "sintetizada") são renderizados pelo teu Wwise, com os valores dos teus botões, e a coluna é a do teu jogo. A primeira vez demora (cerca de um terço da duração da música); depois fica guardado. Enquanto renderiza, as notas tocam sem tom. As notas continuam sintetizadas (no "Ouvir" podes usar uma gravação DI tua) e os wahs ficam onde os botões os põem. Sem o Wwise, ouve-se a aproximação.</p>');
const INFO = {
  'stems': {
    title: T('Fonte de áudio (stems + sintetizada)'),
    body: T('<p>O dropdown "Fonte de áudio" tem três tipos de fonte:</p>') +
      T('<p><strong>Mistura completa</strong> — a gravação original.</p>') +
      T('<p><strong>… (sintetizada)</strong> — uma referência limpa das notas de cada arranjo (Lead/Rhythm), gerada a partir do próprio ficheiro. É uma guitarra <em>isolada</em> e limpa dessa faixa, útil para conferir o sync de cada arranjo por ouvido. Não precisa do Demucs e está sempre disponível. Reflete a sincronização pendente no momento em que a escolhes — volta a escolhê-la para atualizar depois de mais edições.</p>') +
      T('<p><strong>Stems separados</strong> (botão "Separar instrumentos") — usa o Demucs para separar a gravação real por instrumento (guitarra, baixo, voz, piano, outros; a bateria é descartada). Sola a <strong>guitarra</strong> para ouvir melhor as notas reais. <em>Limite honesto:</em> o Demucs separa por <em>tipo</em> de instrumento — a faixa "guitarra" é <strong>todas as guitarras misturadas</strong>; não é possível separar a Lead da Rhythm a partir da gravação. Requer o extra <code>[ml]</code> e demora alguns minutos.</p>')
  },
  'listen-help': {
    title: T('Ouvir melhor'),
    body: T('<p><strong>Ao abrandar, manter o tom</strong>: com a velocidade abaixo de 100%, a música toca mais devagar sem ficar mais grave, para ouvir as notas como elas são enquanto sincronizas ou marcas a ouvir. O som é esticado no momento (WSOLA), por isso pode soar um pouco "aos soluços" nos ataques, mais a 50% ou menos. Desligado, abranda como antes, com o tom a descer.</p>') +
      T('<p><strong>Filtro</strong>: deixa passar só uma parte das frequências da música. <em>Só os graves</em> destaca o bombo e o baixo, que marcam o tempo; <em>só os médios</em>, a guitarra e a voz; <em>só os agudos</em>, os pratos e o ataque da palhetada. Ajusta a frequência de corte com o deslizador. As notas da partitura, o metrónomo e os tiques não são filtrados. Não precisa da separação de instrumentos, mas separa muito menos: é um filtro, não um instrumento isolado.</p>') +
      T('<p>Ideias vindas do editor Charter.</p>')
  },
  'tone-preview': {
    title: T('Testar tom na partitura'),
    body: wwiseTonesHelp() + T('<p>Ouve os <strong>tons que criaste</strong> aplicados às notas (no tique por nota e na fonte "sintetizada"), para comparares o <em>carácter</em> — limpo, crunch, distorcido — sem teres de entrar no Rocksmith de cada vez que ajustas uma definição.</p>') +
      T('<p><strong>Voz simples (sem tom)</strong> = só o tique seco da nota, sem coloração. Ao escolher um tom, as notas passam por uma <strong>simulação de guitarra</strong>: corda dedilhada (Karplus-Strong) + distorção (conforme o ganho do tom) + cabine (EQ de corpo e corte de agudos).</p>') +
      T('<p><strong>Seguir partitura</strong>: se marcaste mudanças de tom na música, esta opção troca automaticamente de tom em cada ponto, tal como o criaste — e o <strong>tom atual aparece na partitura</strong> (etiqueta âmbar 🎸 em cada mudança + junto ao BPM). Ou escolhe um tom específico para o ouvir sozinho em toda a música. O seletor fica desativado até criares o primeiro tom.</p>') +
      T('<p>Nota: dois tons só soam <em>diferentes</em> se o gear diferir (ganho, EQ do amp, pedais). Dois tons com as <strong>mesmas definições</strong> soam iguais — é esperado. Em "Seguir partitura", se não marcaste nenhuma mudança, toca sempre o tom base.</p>') +
      T('<p><strong>Limite honesto:</strong> o RockForge <em>não</em> modela amplificadores. Isto é uma <strong>aproximação do carácter</strong> (ganho/distorção + brilho), calculada a partir dos descritores do tom, do knob de Gain do amp e dos pedais de drive — <strong>não é o som real</strong> do amp/cabine. O som verdadeiro só existe no jogo / DLC Builder, que gera o áudio a partir do gear que gravamos no bundle.</p>')
  },
  'tone-library': {
    title: T('Biblioteca de tons'),
    body: T('<p>Guarda um tom que afinaste (amp + cabine + efeitos) na <strong>biblioteca</strong> para o reutilizares noutros projetos, sem teres de o reconstruir a cada música — tal como a biblioteca de tons do DLC Builder.</p>') +
      T('<p><strong>★ Guardar na biblioteca</strong> guarda o tom em edição; <strong>⬇ Carregar</strong> adiciona o tom escolhido a este projeto (fica editável, e uma cópia — não afeta o original na biblioteca); 🗑 remove-o da biblioteca.</p>') +
      T('<p>A biblioteca é partilhada por todos os projetos (guardada em <code>work_dir/tone_library.json</code>). Guardar um tom com uma chave já existente substitui o anterior.</p>')
  },
  'tone-collection': {
    title: T('Tons das tuas músicas'),
    body: T('<p>Como no DLC Builder: o RockForge lê os ficheiros <code>.psarc</code> da tua pasta <code>dlc</code> do Rocksmith (oficiais e CDLC) e lista os tons de cada música — amplificador, cabine e efeitos com os valores exatos. <strong>Usar neste projeto</strong> copia o tom para este projeto (fica editável); <strong>★</strong> guarda-o na biblioteca.</p>') +
      T('<p>Os ficheiros só são <strong>lidos</strong>, nunca alterados, e só os manifestos (alguns KB), não o áudio. O resultado fica guardado: voltar a ler a pasta só abre os ficheiros novos ou alterados. Para incluir as músicas do disco (<code>songs.psarc</code>), indica a pasta do jogo em vez da pasta <code>dlc</code>.</p>') +
      T('<p>A pasta costuma ser <code>Steam\\steamapps\\common\\Rocksmith2014\\dlc</code>. Precisa do extra <code>[psarc]</code>, o mesmo que cria os PSARC.</p>')
  },
  'new-job': {
    title: T('Criar um novo projeto'),
    body: T(`<p><strong>A partir de Guitar Pro</strong>: notas, trastes, técnicas e secções vêm <b>exatas</b> do ficheiro GP3/GP4/GP5/GP7. Assistente de 4 passos: <b>Ficheiro</b> (escolhe o GP e inspeciona as pistas) → <b>Pistas</b> (atribui Lead/Rhythm/Combo) → <b>Gravação</b> (o áudio + o início aproximado) → <b>Detalhes</b> (título/banda, opcionais).</p>
<p>Os <b>tons</b>, a <b>capa</b> e a <b>sincronização fina</b> fazem-se depois de criar. A lista <b>"Antes de usar"</b>, na página Exportar, mostra o que ainda falta.</p>`)
  },
  'xml-psarc': {
    title: T('PSARC a partir de XML'),
    body: T('<p>Para uma música que já existe como XML do Rocksmith (Song2014), por exemplo tirada de um PSARC: os arranjos são compilados <b>tal como estão</b> — todos os níveis de dificuldade, frases, âncoras, formas de mão e mudanças de tom — sem passar pela partitura do RockForge.</p>') +
      T('<p><b>Áudio:</b> o .wem vai tal como está. Uma gravação (.ogg, .wav, .mp3…) é convertida com o Wwise instalado.</p>') +
      T('<p><b>Tons e capa:</b> vêm do PSARC original, se o juntares aos ficheiros (um pacote grande com várias músicas também serve). Um tom que lá não esteja é procurado na coleção de tons; sem nenhum, vai o tom por defeito.</p>') +
      T('<p><b>Limites:</b> o PSARC é uma música nova (outra chave), não substitui a original. Os XML não guardam tudo o que o jogo guarda: alguns pormenores dos acordes sem notas por corda e a numeração dos trastes podem sair diferentes dos ficheiros originais. Não fica nenhum projeto; os ficheiros enviados apagam-se ao fim de um dia.</p>')
  },
  'batch': {
    title: T('Processamento em lote'),
    body: T('<p>Cria vários projetos de uma vez a partir de vários ficheiros Guitar Pro + as gravações correspondentes — útil para converter um álbum inteiro sem repetir o assistente música a música.</p>') +
      T('<p><strong>Emparelhamento:</strong> cada ficheiro GP é associado à gravação com o <strong>mesmo nome</strong> (sem extensão) — ex. <code>faixa1.gp5</code> com <code>faixa1.mp3</code>. Quando não há correspondência pelo nome, o RockForge empareha pela <strong>ordem</strong> em que escolheste os ficheiros. Confirma a lista de pares antes de criar.</p>') +
      T('<p><strong>Pistas:</strong> cada projeto usa a mesma heurística automática do assistente normal (escolhe as pistas de 6 cordas pelo nome — "lead"/"rhythm" — e a de baixo, de 4 ou 5 cordas, chamada "bass" ou a única) em vez de perguntares música a música. Se uma escolha ficar errada, corrige depois em "Editar info" desse projeto (não precisas de recriar o lote todo).</p>') +
      T('<p>Banda/álbum/ano ficam <strong>partilhados</strong> por todos os pares; título/artista específicos vêm do próprio ficheiro GP ou das tags do áudio, como no assistente normal.</p>') +
      T('<p>Os projetos são criados um a um (mesmo caminho que criar um único projeto, repetido); acompanha o progresso na lista de pares e depois na lista de projetos.</p>')
  },
  'gp-format': {
    title: T('Formatos Guitar Pro suportados'),
    body: T('<p>Suportados: <strong>GP3, GP4, GP5</strong> (via PyGuitarPro) e <strong>GP7/GP8 (.gp)</strong> (parser GPIF nativo).<br><strong>Só GP6 (.gpx) não é suportado</strong> — exporta como GP5 ou GP7 no Guitar Pro ou TuxGuitar antes de importar.</p>')
  },
  'gp-offset': {
    title: T('Início da música na gravação (s)'),
    body: T('<p>O segundo em que a primeira nota é ouvida na tua gravação. A partitura e a letra são deslocadas para esse instante (a gravação fica intacta — o teu intro serve de lead-in).<br>Ouve a gravação, anota a que segundo entra a música e escreve esse valor. Se a partitura e o áudio ainda estiverem dessincronizados, ajusta o valor e reconstrói.<br>Mínimo de 2s de lead-in (exigido pelo DLC Builder); se puseres menos, o silêncio em falta é acrescentado automaticamente.</p>')
  },
  'lead-in': {
    title: T('Silêncio inicial (s)'),
    body: T('<p>Silêncio extra acrescentado mesmo no início, <strong>por cima</strong> do lead-in automático de 2s. Empurra a música inteira (áudio + notas + letra) para a frente em conjunto — útil para teres uns segundos de silêncio antes da música começar no jogo.<br>0 = nenhum. Podes alterar depois no painel de sincronização e reconstruir.</p>')
  },
  'lrc': {
    title: T('Letra sincronizada (LRC / UltraStar)'),
    body: T('<p>Para timing exato de letra usa um ficheiro <strong>LRC</strong> (<code>[mm:ss.xx]texto</code>) ou um <strong>.txt do UltraStar Creator</strong> (timing por sílaba, convertido automaticamente a partir do BPM/GAP do ficheiro).<br>A letra embutida no GP só tem tempo ao nível da linha; usa o painel "Letras" após a criação para afinar o timing por palavra.</p>')
  },
  'tuning': {
    title: T('Afinação e BPM'),
    body: T('<p>O <b>desvio</b> é quanto a gravação está afastada do Lá a 440 Hz, em cents (um cent é 1/100 de meio-tom): uma banda que afina a 432 Hz fica perto de −32. O jogo usa-o para o afinador te pedir a guitarra afinada como a gravação. É o mesmo em todas as pistas, porque a gravação é uma só.<br>"Detetar afinação" mede-o na gravação e preenche o campo; aplica-se em "Aplicar e reconstruir". Fica entre −50 e +50: mais do que isso já é outra nota.<br>A afinação das cordas (Drop D, Eb…) vem do ficheiro GP e muda-se em cada pista em "Editar info" → "Arranjos e afinação".</p>')
  },
  'sync-offset': {
    title: T('Sincronização — início e tique'),
    body: T('<p>Dá play à gravação: o cursor percorre as notas e ouves um <strong>tique</strong> em cada nota. Ajusta o slider "Início da música" até os tiques baterem certo com a gravação.<br><strong>Este valor é por pista</strong> — muda de separador (Lead/Rhythm/Combined) e o campo passa a mostrar e corrigir o início dessa pista, sem mexer nas outras. Útil quando o Lead e o Rhythm foram tabulados com um pickup/compasso de entrada diferente. A afinação continua partilhada por todos.<br>"Início = cursor" trava o valor na posição do leitor; "Detetar 1ª nota" é o mesmo fluxo guiado de 3 cliques. "Acertar pelos ataques" mede os ataques da gravação (como "Ataques da gravação"), procura o deslocamento até 0,3 s que põe mais notas em cima de um ataque e move a pista inteira por ele — para quando a pista está toda adiantada ou atrasada a mesma quantidade (por exemplo, os tempos de um vídeo do Songsterr). Se o ritmo for tão regular que dois encaixes servem igualmente, não mexe; e avisa quando a diferença cresce ao longo da música, que é um acerto de andamento. A correção fica pendente e grava com o botão normal "Aplicar e reconstruir".</p>')
  },
  'bar-sync': {
    title: T('Sincronizar por compasso'),
    body: T(`<p>Útil quando uma pista só entra a tocar mais tarde na música — por exemplo, o Rhythm tem compassos de silêncio no início e a primeira nota real coincide com o <b>compasso 7</b>. "Início desta pista" só alinha a 1ª nota; este painel deixa-te alinhar <b>qualquer compasso</b>, escolhido pelo número.</p>
<p><b>= cursor:</b> escolhe o compasso, dá play/pausa exatamente onde ele deve soar, e clica — o compasso escolhido (e tudo depois dele) alinha com o cursor.</p>
<p><b>Sincronizar com outra pista:</b> como o número do compasso é o mesmo em todas as pistas do ficheiro Guitar Pro (vêm da mesma partitura), se já tiveres o Lead bem sincronizado podes alinhar o compasso 7 do Rhythm diretamente com o compasso 7 do Lead — sem teres de ouvir/procurar à mão.</p>
<p><b>Andamento (BPM do compasso):</b> escreve o BPM que o compasso deve ter (vem preenchido com o atual) e, se quiseres, até que compasso aplicar — todos passam a esse BPM. O que vem depois <b>não muda de andamento</b>: só se desloca pela diferença, por isso cada compasso seguinte continua com o seu. O compasso fica marcado a âmbar na partitura, e "Guitar Pro com os andamentos corrigidos" (Exportar) grava-o no ficheiro.</p>
<p>Como as outras ferramentas de sincronização, cria uma correção pendente por pista — grava com "Aplicar e reconstruir".</p>`)
  },
  'bar-edit': {
    title: T('Compassos a mais ou a menos'),
    body: T(`<p>Quando a tab tem um compasso que a gravação não tem (uma repetição a mais, um compasso de silêncio que ninguém toca), ou lhe falta um, esticar o tempo não resolve: o compasso ao lado ficava com o tempo todo e os tempos dele deixavam de ser tempos. Aqui muda a grelha: <b>Inserir</b> acrescenta um compasso vazio igual ao escolhido (os mesmos tempos), <b>Remover</b> tira-o com as notas que tiver, e tudo o que vem depois anda exatamente esse tempo. Os compassos à volta mantêm o andamento.</p>
<p><b>Tempo</b> faz o mesmo com um só tempo de um compasso: um compasso que na gravação tem um tempo a mais ou a menos do que na tab (um 5/4 escrito como 4/4).</p>
<p><b>= cursor</b> escolhe o compasso onde está o cursor; <b>Quantos</b> repete a operação. Com <b>Em todas as pistas</b>, cada pista recebe o mesmo compasso, no sítio onde o mostra.</p>
<p>O projeto é reconstruído logo, com as outras alterações pendentes. As edições de notas, as posições da mão, as secções, as mudanças de tom e a letra que segue a partitura andam com a música; as que estavam dentro de um compasso removido saem (ou ficam no início dele). Para desfazer, abre a versão anterior.</p>
<p>Limites: a partir do compasso editado, a numeração muda. Os compassos escolhidos em "Juntar duas pistas" continuam a ser os da partitura original, e "Guitar Pro com os andamentos corrigidos" deixa de fora os compassos inseridos, que o ficheiro não tem.</p>`)
  },
  'backing': {
    title: T('Gravação sem um instrumento'),
    body: T('<p>Constrói esta versão com a gravação <b>sem um dos instrumentos</b> — por exemplo sem o baixo, para o tocares tu por cima da música. O RockForge junta os outros instrumentos da mesma separação (a bateria incluída) e usa essa mistura como áudio do PSARC.</p><p>Precisa de "Separar instrumentos" (no menu Áudio ▾ da Partitura, ou o botão aqui). O título da música ganha "(sem baixo)", por isso no jogo é outra música, ao lado da que tem todos os instrumentos; instalá-la não apaga a outra.</p><p>A separação nunca é perfeita: pode ouvir-se um resto do instrumento tirado, e os outros podem soar um pouco diferentes. Aplica-se em "Aplicar e reconstruir"; "Completa" volta à gravação inteira.</p>')
  },
  'sync-guide': {
    title: T('Como sincronizar'),
    body: T('<p>Em <b>Simples</b> ficam só as ferramentas que a maioria das músicas precisa, pela ordem em que se usam: o início, o andamento, corrigir onde a partitura foge e, por fim, marcar a pista como sincronizada. "Mostrar" leva-te ao cartão de cada passo.</p><p>Em <b>Avançado</b> aparece o resto: a pista principal, o slider do início e "Detetar 1ª nota", a sincronização automática, os ataques da gravação e os modos Marcar, Excerto, Mover seguintes e Alinhar compasso. Nada se perde ao mudar: as correções que já fizeste continuam lá.</p><p>Cada pista sincroniza-se à parte. Tudo fica pendente até "Aplicar e reconstruir".</p>')
  },
  'sync-tempo': {
    title: T('Sincronização — andamento'),
    body: T('<p>Se a tabulatura e a gravação se vão afastando ao longo da música (o GP foi escrito num andamento ligeiramente diferente do que foi gravado), ajusta o <strong>andamento</strong>: estica/comprime a música toda de uma vez. As notas movem-se sobre a forma de onda para confirmares o alinhamento.</p>')
  },
  'beat-sync': {
    title: T('Sincronizar automaticamente (experimental)'),
    body: T('<p><b>Experimental — pode errar.</b> Para uma tab que não bate certo com a gravação porque o andamento da gravação varia: a gravação é analisada, e cada tempo da partitura é levado para onde as notas desse tempo soam — mantendo os tempos todos, pela ordem, e deixando o andamento mudar devagar. Como a partitura diz quantos tempos há, não pode ler a música ao dobro ou a metade.</p><p><b>Antes:</b> acerta o início do compasso de onde partes (Passo 1, ou "= cursor"), com uns décimos de segundo de folga, e o andamento aproximado. <b>Depois:</b> ouve. Os compassos onde as notas não bateram com o que se ouve ficam de fora (seguem os vizinhos) e aparecem em "Verifica de ouvido", com os primeiros a seguir a uma pausa — sem som, nada segura o andamento, e aí o alinhamento pode escorregar um tempo inteiro.</p><p><b>As correções que já fizeste à mão</b> e ainda estão pendentes ficam onde as puseste, e só os compassos entre elas são alinhados (o início sozinho não conta: é o ponto de partida, afinado até um quarto de segundo). Se a primeira tentativa falhar num sítio, corrige-o à mão e carrega outra vez: o resto alinha-se à volta dessa correção. As que já foram aplicadas com uma reconstrução não contam. Para recomeçar do zero, desliga "Manter as correções que já fiz à mão".</p><p>Tudo fica como correções pendentes (Passo 3), desfaz-se de uma vez com Ctrl+Z e só vai para o PSARC com "Aplicar e reconstruir". Precisa da análise de áudio (o extra [ml], ou os componentes extra no .exe). Testado em gravações sintéticas, ainda não em músicas reais — diz-nos como correu.</p>')
  },
  'pair': {
    title: T('Duas pistas'),
    body: T('<p>Mostra outra pista <b>por baixo da partitura</b>, no mesmo eixo do tempo (anda e faz zoom com ela), com as correções de sincronização e as edições de notas que tiver pendentes. Serve para passar notas de uma pista para a outra — por exemplo, quando uma tab dividiu por duas pistas o que é um só guitarrista.</p><p><b>Selecionar:</b> na pista de baixo, clica numa nota, Ctrl+clique junta ou tira, Shift+clique escolhe tudo entre duas notas, e arrastar num sítio vazio desenha uma caixa (só as notas dentro dela, cordas incluídas). Na partitura de cima, a seleção de sempre (clique, Ctrl/Shift+clique), e com "Duas pistas" ligado arrastar num sítio vazio também desenha uma caixa — aí escolhe-se pelo tempo, com os acordes inteiros.</p><p><b>Passar:</b> "↓ Passar para baixo" e "↑ Passar para cima" tiram as notas de uma pista e põem-nas na outra <b>exatamente onde estavam desenhadas</b>, na mesma corda; com "Copiar em vez de passar" ficam nas duas. Se as duas pistas tiverem afinações diferentes, o traste muda para o som ficar o mesmo (à oitava mais próxima — entre guitarra e baixo fica o mesmo traste). Ficam de fora, e é dito, as notas numa corda que a outra pista não tem, fora do braço ou fora da música dela; se já houver outra nota nesse sítio, nada é passado.</p><p>São edições de notas pendentes nas duas pistas: desfazem-se de uma vez com Ctrl+Z e só vão para o PSARC com "Aplicar e reconstruir".</p>')
  },
  'practice': {
    title: T('Tocar com a guitarra (experimental)'),
    body: T('<p>Liga a guitarra ao computador — o <b>Real Tone Cable</b> do Rocksmith, ou uma placa de som — escolhe-a na lista e carrega em <b>"Ligar a guitarra"</b> (o browser pede autorização para usar a entrada de áudio). Depois toca a pista com a música: cada nota é avaliada quando a reprodução passa por ela — <b>verde</b> certa e a tempo, <b>amarelo</b> certa mas cedo ou tarde (com os milissegundos), <b>vermelho</b> a nota errada (com a que se ouviu), <b>vermelho tracejado</b> falhada.</p><p><b>Acordes:</b> uma moldura à volta do acorde diz se foi a tempo (verde ou amarelo) ou errado (vermelho); só as cordas com problema levam marca — a vermelho a que estava noutro traste (com o traste que se ouviu), a tracejado a que não se ouviu. Num acorde de quatro cordas ou mais, falhar uma ainda conta como certo; um traste errado não. Uma corda que repete outra uma oitava abaixo não se distingue dela e conta como ouvida. Cada acorde precisa de ser palhetado.</p><p><b>Calibrar o atraso:</b> entre a música sair das colunas e o som da guitarra chegar à página passa algum tempo. Com a reprodução parada, carrega em "Calibrar o atraso" e toca uma corda solta em cada um dos 8 cliques; o atraso medido fica guardado neste browser (e podes acertá-lo à mão, em ms). Sem calibrar, as notas tendem a aparecer como tarde.</p><p><b>O que conta numa nota:</b> a nota certa (até 60 cêntimos de desafinação, ou uma oitava acima ou abaixo), de 120 ms antes a 150 ms depois do sítio dela. Uma nota igual à anterior precisa de ser tocada outra vez (um ataque); um hammer-on, pull-off ou tapping não. Um bend conta em qualquer ponto entre o traste e o alvo. As notas abafadas e os harmónicos ficam de fora e são contados à parte.</p><p>Conta o que está desenhado — correções de sincronização e edições de notas pendentes incluídas — e podes abrandar a música. "Ouvir a guitarra" manda o som da guitarra para as colunas, sem efeitos e com algum atraso. Nada sai do teu computador.</p>') +
      T('<p><b>Na Pista 3D:</b> com a pista aberta, cada nota avaliada acende-se também nas cordas, com as mesmas cores — um anel à volta da nota, com os milissegundos, a nota ouvida ou o traste ouvido por cima — e, em cima à esquerda, a <b>sequência</b> conta as notas certas seguidas (uma errada ou falhada volta a zero), com a percentagem de acerto e a melhor sequência. Aos 10, 25, 50 e 100 seguidas aparece um aviso.</p>')
  },
  'riff': {
    title: T('Subir a velocidade no trecho A–B'),
    body: T('<p>Para aprender uma passagem difícil como no Riff Repeater do Rocksmith: marca o trecho com <b>A</b> e <b>B</b> (os botões junto ao play, ou <b>[</b> e <b>]</b>), escolhe a velocidade de onde começar e até onde ir, e liga <b>"Subir a velocidade no trecho A–B"</b>. O trecho repete-se e, no fim de cada passagem, a velocidade sobe um degrau (5% ou 10%) — <b>quando acertas</b> pelo menos a percentagem escolhida das notas dessa passagem (precisa da guitarra ligada em "Tocar"), ou <b>a cada passagem</b> (ou a cada 2 ou 3), sem guitarra. Nunca passa do alvo.</p><p>A música abranda sem mudar de tom quando "Ao abrandar, manter o tom" está ligado (Áudio ▾). Por baixo aparece como correu cada passagem. Deixa o B um pouco depois da última nota do trecho, para ela também contar. Desligar deixa a velocidade onde está; mudar o início recomeça daí.</p>')
  },
  'attacks': {
    title: T('Ataques da gravação'),
    body: T('<p>Para uma tab cujo <b>ritmo</b> não bate com a gravação (comum nas tabs feitas à pressa): a gravação é analisada e cada <b>ataque</b> — o instante em que algo é tocado — fica marcado por cima da pauta. Os traços azuis são ataques com uma nota da pauta perto; a <b>laranja</b>, as diferenças: um círculo é uma nota sem ataque perto na gravação, um traço é um ataque forte sem nota na pauta. "Diferença anterior/seguinte" leva o cursor a cada uma, para ouvires e corrigires no editor de notas.</p><p>Não usa a amplitude do som, que quase não desce numa guitarra distorcida, mas o <b>fluxo espectral</b> (energia nova em cada 10 ms), que apanha cada palhetada. Em <b>Medir em</b> escolhes onde: num instrumento já separado (Áudio ▾ → Separar instrumentos) — por omissão a guitarra, e o baixo na pista Bass — ou na mistura, onde a bateria e a voz também dão ataques (sem nada separado, pede confirmação antes). A comparação segue a sincronização que está no ecrã, por isso sincroniza primeiro.</p><p>Limites: diz <b>quando</b> se toca, nunca que notas nem para que lado é a palhetada; o stem tem todas as guitarras juntas, por isso com dois guitarristas aparecem os ataques dos dois; a tolerância é de 60 ms. Não muda nada na partitura. Precisa da análise de áudio (o extra [ml], ou os componentes extra no .exe).</p>')
  },
  'tap-sync': {
    title: T('Marcar a ouvir'),
    body: T('<p>Para uma tab que nunca foi sincronizada — escrita à mão num só andamento, por exemplo no Songsterr — o mais fiável é <b>marcar tu</b> quando começa cada compasso, como as pessoas fazem no Songsterr para os vídeos.</p><p>Escolhe o compasso de onde partir (o 1 começa do início da gravação; os outros, do cursor — põe-no um pouco antes) e se tocas <b>em cada compasso</b> (no primeiro tempo) ou <b>em cada tempo</b> (mais toques, mais preciso). Carrega em "Começar a marcar", ouve e carrega em <b>B</b> (ou no botão grande) a tempo. Cada toque leva esse compasso para o instante em que tocaste, e a partitura acompanha enquanto tocas. <b>Backspace</b> tira o último toque; <b>Esc</b> termina. Podes parar a meio: o que vem depois do último toque mantém o seu andamento e só se desloca com ele.</p><p>Dica: abranda a reprodução no seletor de velocidade junto ao play (90%, 75%…) para marcar com calma — os toques ficam no tempo real da gravação. "Suavizar os toques" tira o tremor da mão (alinha cada toque com os vizinhos) sem apagar as mudanças de andamento.</p><p>Tudo fica como correções pendentes (aparecem no Passo 3 e desfazem-se com Ctrl+Z, de uma vez) até "Aplicar e reconstruir". Depois afina o que faltar com "Corrigir daqui" ou arrastando notas.</p>')
  },
  'marked-attacks': {
    title: T('Ataques marcados'),
    body: T('<p>Em "Marcar a ouvir", escolhe <b>"Toco em cada ataque"</b>, põe o cursor um pouco antes da passagem e carrega em "Começar a marcar": a cada palhetada que ouves, carrega em <b>B</b>. Os toques <b>não mexem na partitura</b> — ficam por cima dela, a verde, para veres onde o ritmo da tab não bate com o que se ouve. Abranda a reprodução (90%, 75%…) para marcar com calma; os toques ficam no tempo real da gravação.</p><p><b>Traço verde</b>: um toque que bate com uma nota. <b>Traço alto com linha tracejada</b>: tocaste e a partitura não tem nota ali. <b>Quadrado</b>: uma nota sem toque perto (até 80 ms). "Diferença anterior/seguinte" leva o cursor a cada uma.</p><p>Para corrigir: escolhe <b>"Ataques marcados"</b> em "Encaixar em" e as notas que arrastas ou acrescentas em "Editar notas" vão para os teus toques; ou seleciona notas e carrega em <b>"Encaixar as notas selecionadas nos toques"</b> — cada nota ou acorde vai para o toque mais perto (até 250 ms). Isto muda as notas, não o andamento, e fica pendente até "Aplicar e reconstruir".</p><p>Os toques ficam guardados com o projeto, uma lista por pista. Marcar outra vez uma passagem substitui só os toques entre onde começaste e o último toque. "Desfazer" volta atrás nas mudanças desta sessão.</p>')
  },
  'auto-sync': {
    title: T('Sincronização automática'),
    body: T('<p>Deteta o andamento e o início da gravação (como o CDLC.AI) e propõe um ajuste. Os valores ficam em pré-visualização — confirma na partitura e clica em "Aplicar e reconstruir".<br><b>Dica importante:</b> se já tiveres corrido <b>"Separar instrumentos"</b>, a deteção do andamento passa a ser feita na <b>bateria isolada</b> — muito mais fiável em música rápida e densa (na mistura completa, o detetor de batidas engana-se no nível métrico). Separa primeiro para um resultado bem melhor.<br>Requer o extra <code>ml</code> (librosa). Refina depois com os modos manuais.</p>')
  },
  'auto-sync-dynamic': {
    title: T('Sincronização dinâmica (segue o andamento real)'),
    body: T('<p>A sincronização automática acima aplica UM andamento médio — não chega quando o tempo da gravação varia (o problema típico das tabs de IA). Esta segue a <b>curva de andamento real</b>: usa a grelha de batidas para o tempo local, e afina cada âncora encaixando as notas da própria tab nos ataques do áudio.<br><b>Corre "Separar instrumentos" primeiro:</b> a grelha de batidas passa a vir da <b>bateria isolada</b> e os ataques da <b>guitarra isolada</b> — muito mais fiável que a mistura completa (onde o detetor de batidas se engana no andamento). Sem separação, usa a mistura e avisa-te.<br><b>Começa na primeira nota:</b> define primeiro o início no Passo 1 (ou com "🎯 Detetar 1ª nota") — a primeira âncora é exatamente esse ponto e o alinhamento aplica-se daí para a frente.<br>Substitui as correções pendentes da pista atual por esta proposta; fica em pré-visualização — vê o <b>♩BPM por compasso</b> na partitura (âmbar = alterado pelas âncoras) e confirma com "Aplicar e reconstruir".<br><b>Limite honesto:</b> secções onde as notas da tab não batem com o áudio são assinaladas com ⚠ — aí o problema é o conteúdo da tab (notas/compassos errados), que nenhuma sincronização corrige; ajusta essas partes no Guitar Pro. Requer o extra <code>ml</code> (librosa).</p>')
  },
  'export-gp': {
    title: T('Exportar Guitar Pro corrigido'),
    body: T('<p>Escreve as correções de <b>andamento</b> que aceitaste numa <b>cópia</b> do teu ficheiro Guitar Pro, para a correção ficar permanente no próprio Guitar Pro e não só no RockForge. <b>O teu ficheiro original nunca é alterado.</b><br>Tudo o resto é preservado: notas, técnicas, afinação, faixas, secções, letra — e as mudanças de andamento que tu próprio tenhas escrito também sobrevivem.<br><b>Formatos:</b> <code>.gp3</code>/<code>.gp4</code>/<code>.gp5</code> e <code>.gp</code> (GP7/8). O <code>.gpx</code> (GP6) <b>não é escrito por ferramenta nenhuma</b> — nem o Guitar Pro o exporta para si próprio; exporta como GP5 ou GP7 primeiro.<br><b>Limite honesto:</b> os formatos binários (gp3/4/5) guardam o andamento como número <b>inteiro</b>, por isso 119,085 fica 119 — dizemos-te sempre o que foi mesmo escrito. O <code>.gp</code> mantém as casas decimais.<br><b>Só andamento:</b> um <b>salto</b> não é exprimível como mudança de BPM (seria preciso inserir/remover um compasso), por isso não vai no ficheiro — corrige esse no Guitar Pro.</p>')
  },
  'analyse-sync': {
    title: T('Analisar sincronização'),
    body: T('<p>Não corrige nada — <b>diagnostica</b>. Todas as outras ferramentas respondem "onde deve ficar cada nota"; esta responde <b>"que tipo de problema é este"</b>, que é o que decide a correção certa.<br>Encaixa as notas da tab nos ataques reais da gravação e analisa a curva de desvio:<br>• <b>Desvio progressivo</b> — a diferença cresce a um ritmo constante: o andamento da tab não é bem o da gravação. Corrige-se com um <b>BPM novo, só naquele troço</b>.<br>• <b>Salto</b> — a diferença dá um degrau: compasso a mais/menos, pausa em falta, repetição. <b>Nunca</b> se corrige com BPM — isso espalharia um erro local por música que estava correta.<br>• <b>Diferença estrutural</b> — as notas da tab não correspondem ao áudio ali; nenhuma correção temporal resolve, é o conteúdo que está errado.<br><b>Separa os instrumentos primeiro:</b> as notas são encaixadas nos ataques da <b>guitarra isolada</b>, bem mais fiável que a mistura.<br>Cada conclusão é aceite ou rejeitada individualmente e só entra em pré-visualização — o "Aplicar e reconstruir" continua a ser quem grava.<br><b>Limite honesto:</b> num trecho de ritmo muito regular, um compasso a mais/menos pode ser matematicamente indistinguível de notas em falta — aí verás "sincronizado" e notas sem par, não um salto.</p>')
  },
  'sync-from-stem': {
    title: T('Sincronizar pela bateria (IA)'),
    body: T('<p>O equivalente ao MIDI do RIPX, mas <b>feito dentro do RockForge</b> — sem exportares nada de um DAW. Corre um detetor de batidas <b>neural</b> (muito mais fiável que o automático normal em música rápida e densa, onde o detetor clássico se engana no nível métrico) sobre a gravação, deteta o <b>início de cada compasso</b> e alinha cada compasso da tab a esse tempo real — a mesma âncora-por-compasso do mapa de tempo MIDI.<br><b>Corre "Separar instrumentos" primeiro:</b> a deteção passa a ser feita na <b>bateria isolada</b> (o sinal de batida mais limpo); sem separação usa a mistura completa e avisa-te.<br>Respeita o <b>Passo 1</b> (fixa a 1.ª nota, o alinhamento cresce daí) e fica em pré-visualização — revê o <b>♩BPM por compasso</b> na partitura e confirma com "Aplicar e reconstruir".<br><b>Limite honesto:</b> é uma <b>estimativa neural</b>, forte mas não é verdade absoluta como um MIDI do RIPX conferido à mão — se falhar em material invulgar, importa o MIDI. Requer o extra <code>beatthis</code> (Beat This! + torch); pode demorar algum tempo.</p>')
  },
  'sync-from-midi': {
    title: T('Importar mapa de tempo (MIDI)'),
    body: T('<p>Quando a sincronização automática não fica perfeita, dá-lhe a <b>verdade em vez de uma estimativa</b>: um MIDI com o andamento por compasso (exportado do RIPX ou de qualquer DAW a partir da mesma gravação). Em vez de adivinhar o tempo pelo áudio, o RockForge lê o mapa de tempo do MIDI e alinha <b>cada compasso da tab ao seu tempo real</b> — uma âncora por compasso, o "BPM por compasso".<br>Continua a respeitar o <b>Passo 1</b>: fixa a 1.ª nota e o alinhamento cresce daí. Fica em pré-visualização — revê na partitura e confirma com "Aplicar e reconstruir".<br><b>Para resultar:</b> o MIDI tem de começar no 1.º compasso da tab (corta um intro que a tab não tenha) e ter a mesma estrutura de compassos. A precisão é a da deteção do RIPX. Só formato PPQ (o normal).</p>')
  },
  'highway-3d': {
    title: T('Pista 3D'),
    body: T('<p>As notas da pista escolhida a descer para as cordas, como no Rocksmith: cada corda na sua cor (Mi grave vermelho em cima) e uma linha até ao traste onde se toca. Como no Rocksmith, a nota não tem número: o número do traste no braço passa a âmbar e brilha à medida que se aproxima uma nota desse traste, e fica aceso enquanto ela soa ("Traste na nota" volta a pôr o número na nota). Quando a nota chega à corda, a corda brilha, um retângulo acende à volta dos trastes onde está a mão (por exemplo 2–5), como no Rocksmith, e a nota fica pousada na corda enquanto soa.</p>') +
      T('<p>A afinação está escrita na pestana do headstock. Acordes têm moldura e nome; uma corda solta é uma barra ao longo da zona da mão (a faixa azul), que a câmara segue. As técnicas têm os símbolos do Rocksmith: ▼ hammer-on e ▲ pull-off na nota; cruz translúcida dentro da nota = palm mute; por cima, anel com ponto = harmónico, olho = harmónico pinch, V largo = tapping, bloco com entalhe = slap, com bico = pop, chevrons ˄ verde-água = bend (um = meio tom, dois = um tom, três = mais), com o rasto verde-água a subir com o bend, e na corda a nota sobe à medida que é dobrada, até à moldura tracejada da altura que o bend alcança; moldura dupla = acento; rasto ondulado = vibrato, em zigue-zague = tremolo picking; X = nota abafada.</p>') +
      T('<p><strong>Câmara:</strong> arrasta a pista para a rodar — para os lados até 120° de cada lado, e de rente à pista (0°) até vista de cima (90°); depois de clicares na pista, a roda do rato aproxima ou afasta (antes disso a roda desloca a página; Esc ou um clique fora largam a pista), e um duplo clique (ou "Repor câmara") volta à vista inicial. Os mesmos três eixos estão em "Câmara", com controlos deslizantes, e a vista fica guardada para o próximo projeto.</p>') +
      T('<p><strong>Gráficos:</strong> seis efeitos, cada um com o seu interruptor (todos desligados de início, e a escolha fica guardada): <strong>brilho real</strong> (a luz das notas, das cordas e dos acertos espalha-se à volta), <strong>materiais que refletem</strong> (trastes e carrilhões de metal, as quatro cordas mais graves enroladas, madeira com relevo e verniz, embutidos de madrepérola), <strong>cordas que vibram</strong> (a corda tocada vibra do traste até ao fim enquanto soa; num bend, o dedo puxa-a), <strong>notas em gema 3D</strong> (notas sólidas com relevo e verniz, e uma sombra suave na pista), <strong>palco e luzes</strong> (projetores atrás da pista que mudam de cor em cada secção da música, piscam na cor da corda quando uma nota bate e balançam ao ritmo) e <strong>câmara viva</strong> (segue a mão como uma mola, sem solavancos, balança ligeiramente e aproxima-se um pouco nos acordes; parada se o sistema pedir menos movimento). "Todos" e "Nenhum" ligam ou desligam tudo — "Nenhum" é o aspeto de sempre. O brilho e o palco são os que mais pedem à placa gráfica: num computador mais lento, desliga-os primeiro.</p>') +
      T('<p>Segue a gravação e as correções de sincronização <strong>ainda por aplicar</strong>, tal como a partitura por baixo — serve para confirmar a sincronização a ver as notas chegar. Precisa de WebGL (aceleração gráfica) no browser.</p>') +
      T('<p><strong>O que vai para o jogo (.sng):</strong> em vez da partitura, mostra a pista como ficou no .psarc construído — o ficheiro que o jogo lê — com o nível de dificuldade escolhido: cada frase no nível escolhido, ou no seu máximo quando não chega lá, como o jogo a mostra a quem toca nesse nível. As âncoras da mão e as frases são as do .sng. Mostra a última construção: as correções pendentes só lá entram depois de "Aplicar e reconstruir". É a nossa leitura do ficheiro: serve para ver as notas, as âncoras e os níveis sem abrir o jogo, mas não substitui tocar a música no jogo.</p>') +
      T('<p><strong>Dificuldade de cada frase:</strong> com "O que vai para o jogo" escolhido, um gráfico por baixo da pista mostra cada frase da música com a altura do seu nível máximo, como o gráfico do Riff Repeater. A linha âmbar é o nível escolhido: as frases que chegam lá (a azul) tocam-se nele; as outras (a cinzento) ficam no seu máximo. A risca branca é onde a música vai, e por cima diz a frase e o nível em que toca. Clicar numa frase leva a música para o início dela. Na pista, a linha de cada frase diz o nível em que toca e o máximo dela (por exemplo p3 · 8/12).</p>')
  },
  'tab-viewer': {
    title: T('Partitura — legenda'),
    get body() { return scoreLegendHtml(); },
  },
  'sync-modes': {
    title: T('Modos de correção da partitura'),
    body: T(`<p><strong>Arrastar nota:</strong> arrasta uma nota horizontalmente para o instante correto — cria um ponto de correção; as notas entre pontos são esticadas/comprimidas.</p>
<p><strong>Encaixar nos tempos (beats):</strong> com o encaixe ligado, a nota salta de beat em beat (a grelha da partitura, mostrada com marcas no fundo) em vez de deslizar de forma contínua. Mantém <strong>Alt</strong> premido durante o arrasto para colocar livremente (afinação sub-beat). Escolhe <strong>"Cursor de reprodução"</strong> na grelha para arrastar a nota diretamente para a posição atual do leitor (em vez do beat mais próximo) — a forma mais fiável de alinhar com o cursor.</p>
<p><strong>Marcar no cursor:</strong> clica numa nota para a ancorar na posição atual do cursor de reprodução — útil para alinhar enquanto o áudio toca.</p>
<p><strong>Selecionar excerto:</strong> arrasta uma caixa sobre as notas e depois arrasta uma delas — o excerto move-se em bloco (também com encaixe nos beats).</p>
<p><strong>Mover seguintes:</strong> pausa o áudio no instante certo e clica na nota deslocada — essa nota e todas as seguintes deslocam-se em bloco para o cursor.</p>
<p><strong>Novo beat (detetar):</strong> clica numa nota onde o andamento muda — o RockForge mede o andamento da gravação a partir desse instante e re-espaça as notas seguintes.</p>
<p><strong>Alinhar compasso:</strong> pausa a gravação onde um compasso deve soar e clica numa nota — abre um popup com o número do compasso (o da nota, já escolhido). Confirma com "= cursor" e esse compasso alinha-se ao cursor, arrastando as notas seguintes; ou "= pista" para o alinhar ao mesmo compasso de outra pista já sincronizada. Feito várias vezes ao longo da música, corrige o desvio compasso a compasso.</p>
<p><strong>Secção:</strong> clica numa nota para nomear onde começa uma secção (intro/verso/refrão…) — nada a ver com sincronização, é só estrutura da música. Ver o painel "🏷️ Secções" abaixo.</p>
<p><strong>Editar notas:</strong> clica numa nota existente para a editar (traste, sustain, técnicas, bend, slide) ou removê-la; <strong>duplo-clique</strong> no pentagrama vazio insere uma nota nova, encaixada na grelha de sincronização (um clique simples no vazio move o cursor, como nos outros modos). Muda o <em>conteúdo</em> da partitura — as notas deixam de vir só do ficheiro Guitar Pro — e fica pendente (contorno tracejado verde-água) até "Aplicar e reconstruir".</p>`)
  },
  'sections': {
    title: T('Secções da música'),
    body: T('<p>Marca e nomeia a estrutura da música (intro/verso/refrão/solo…) diretamente na partitura — útil para navegar e para o <strong>Riff Repeater</strong> no jogo, sem teres de voltar ao Guitar Pro.</p>') +
      T('<p><strong>Adicionar:</strong> ativa o modo "Secção" e clica numa nota para a nomear, ou usa "+ Adicionar no cursor" para marcar a posição atual do leitor sem precisares de acertar numa nota.</p>') +
      T('<p><strong>Editar:</strong> a lista abaixo tem o tempo e o nome de cada secção editáveis diretamente — muda o número para reposicionar, o texto para renomear, ou remove-a.</p>') +
      T('<p>As secções são <strong>partilhadas por todos os arranjos</strong> (Lead/Rhythm/Combined) — tal como as mudanças de tom, marcadas uma vez e aplicadas a todos. Ficam em pré-visualização (etiqueta 🏷️ verde-água na partitura) até confirmares com "Aplicar e reconstruir"; sem qualquer edição, a música mantém as secções que já vinham do ficheiro Guitar Pro.</p>')
  },
  'lyrics': {
    title: T('Deteção automática de letra'),
    body: T('<p>Isola a voz com o Demucs e transcreve com o WhisperX — pode demorar alguns minutos (Demucs na CPU é lento).<br>Requer <code>pip install -e ".[lyrics]"</code>.<br>Depois podes editar palavras e tempos à mão, ou criar tudo manualmente sem detetar.</p>')
  },
  'album-lookup': {
    title: T('Álbum, ano e capa automáticos'),
    body: T('<p>Procura a música pelo <strong>título e banda</strong> no iTunes e no MusicBrainz (capas do Cover Art Archive) e mostra os álbuns onde ela aparece. <strong>Escolhes tu</strong> o certo: o clique preenche o álbum e o ano e usa essa capa.</p>') +
      T('<p>A pesquisa é por texto, por isso pode trazer versões de outros artistas, compilações ou reedições — cada cartão mostra a faixa encontrada e a fonte para o veres. "Sem capa" não usa imagem nenhuma. Precisa de internet; sem ela, preenche à mão como antes.</p>') +
      T('<p>Quando se sabe qual é o vídeo do YouTube da música (o do Songsterr, o áudio do YouTube de um ficheiro GP8, ou um link teu), a imagem desse vídeo também entra na lista, cortada ao centro em quadrado.</p>') +
      T('<p>A capa escolhida é descarregada quando o projeto é criado. Num projeto que já existe, usa "Procurar capa online" na página Capa.</p>')
  },
  'wz-lyrics': {
    title: T('Letra sincronizada (ao criar)'),
    body: T('<p>Procura a letra da música no <b>LRCLIB</b> (base aberta, sem conta) pelo título e pela banda — corre sozinha quando chegas a este passo. A melhor versão <b>com tempos</b> fica escolhida e entra logo no primeiro build; clica noutra para mudar, ou em "Escolhida ✓" para não usar nenhuma.</p>') +
      T('<p>Os tempos são os da gravação original. Se a tua versão tiver outra introdução, ajusta-os depois na página <b>Letra</b> ("1ª palavra = cursor", −/+, ou "Sincronizar com a gravação"). Se o ficheiro GP já trouxer letra, nada fica escolhido sozinho — uma letra daqui substituiria a do GP. Um ficheiro LRC carregado abaixo tem sempre prioridade.</p>') +
      T('<p>Remixes de fãs e músicas feitas por IA raramente estão no LRCLIB.</p>')
  },
  'insp-lyrics': {
    title: T('Acertar a letra na partitura'),
    body: T('<p>As mesmas edições da página <b>Letra</b>, ao lado das notas onde a ouves. Clica numa palavra na partitura para a escolher (arrastá-la também a move).</p>') +
      T('<p><b>Daqui em diante = cursor</b> — põe o cursor onde a palavra devia soar: ela vai para lá e todas as seguintes acompanham-na, as anteriores ficam onde estão. É a forma rápida de corrigir uma letra que sai do tempo a meio: vai de palavra em palavra onde começa a desviar. <b>Só esta = cursor</b> move apenas essa palavra; −/+ movem-na com as seguintes pelo passo indicado em cima.</p>') +
      T('<p><b>1ª palavra = cursor</b> e −/+ em "Letra toda" movem a letra inteira (adiantada ou atrasada por igual). Tudo fica pendente até "Aplicar e reconstruir".</p>') +
      T('<p><b>Acompanha as correções de sincronização da partitura</b> — quando a letra vem da própria pauta, está presa às notas: se corriges o início, o andamento ou arrastas notas, as palavras mudam com elas. Segue a pista indicada (a primeira: Lead, senão Rhythm, senão Combo). Vem desligado para uma letra do LRCLIB ou detetada na gravação, que está presa à gravação e não às notas.</p>')
  },
  'lyrics-lookup': {
    title: T('Procurar a letra e sincronizá-la'),
    body: T('<p>Procura a letra no <strong>LRCLIB</strong> (base de dados aberta de letras) pelo título e banda do projeto. Muitas letras vêm <strong>sincronizadas</strong> por linha; outras são <strong>só texto</strong>.</p>') +
      T('<p><strong>Usar</strong> carrega a letra sincronizada no editor com os tempos da versão em que foi feita (normalmente a oficial). Se a tua gravação é essa versão, já bate certo; se tem uma introdução diferente, <strong>1ª palavra = cursor</strong> (põe o cursor onde começa a voz) ou os botões −/+ deslocam a letra toda.</p>') +
      T('<p><strong>Sincronizar com a gravação</strong> usa o WhisperX para medir na voz da <em>tua</em> gravação o tempo de <em>cada palavra</em> da letra que está no editor — as palavras ficam as certas, só os tempos são medidos. Numa letra só texto procura na música inteira (menos fiável). Precisa dos extras <code>[ml,lyrics]</code> e demora alguns minutos.</p>') +
      T('<p>A letra fica pendente até "Aplicar e reconstruir". Remixes de fãs e músicas feitas por IA raramente estão no LRCLIB — aí usa "Detetar letra" ou escreve-a no editor.</p>')
  },
  'lyrics-youtube': {
    title: T('A letra nas legendas do YouTube'),
    body: T('<p>Muitos vídeos de uma música trazem a letra nas <strong>legendas</strong>. Primeiro aparece o vídeo do projeto (o do Songsterr ou o de onde veio o áudio), depois os que o YouTube encontra pelo nome da música. <strong>Usar</strong> põe a letra no editor, cada palavra no tempo das legendas.</p>') +
      T('<p>As legendas escritas por pessoas são preferidas às <strong>automáticas</strong>, que o YouTube faz a ouvir o vídeo e podem ter palavras erradas. Com um <strong>Idioma da letra</strong> escolhido, são lidas as desse idioma.</p>') +
      T('<p>Os tempos são os do vídeo escolhido: se a tua gravação é o áudio desse vídeo, já batem; senão, usa <strong>1ª palavra = cursor</strong> ou <strong>Sincronizar com a gravação</strong>. Precisa do yt-dlp (o mesmo que descarrega o áudio). A letra fica pendente até "Aplicar e reconstruir".</p>')
  },
  'songsterr-import': {
    title: T('Importar a tab do Songsterr'),
    body: T('<p>Em vez de um ficheiro Guitar Pro, cola o link da música no <strong>Songsterr</strong>. O RockForge descarrega as pistas da tab e cria com elas um ficheiro Guitar Pro 5, que segue o caminho normal (escolhes as pistas no passo 2).</p>') +
      T('<p>No passo 3 aparecem os <strong>vídeos do YouTube</strong> dessa música com o tempo de cada compasso marcado por pessoas, e o áudio do vídeo escolhido é descarregado para ser a gravação (ou carregas um MP3 convertido dele). Com isso, as notas seguem a gravação compasso a compasso, sem acertos manuais.</p>') +
      T('<p>Limites: a API do Songsterr não é pública e pode mudar; as pistas de bateria ficam de fora; notas de ornamento (grace) não são incluídas. A letra vem quando a tab a tem, com cada sílaba na nota da pista em que está escrita (normalmente a da voz); se não tiver, procura-a no passo 4 ou na página Letra. O ficheiro criado pode ser exportado e aberto no Guitar Pro.</p>')
  },
  'pdf-import': {
    title: T('Converter um PDF ou uma imagem da tab'),
    body: T('<p>Em vez de um ficheiro Guitar Pro, escolhe o <strong>PDF</strong> da tablatura (uma tab em texto, ou exportada do Guitar Pro, MuseScore ou TuxGuitar) ou uma <strong>imagem</strong> dela (PNG, JPEG ou WebP). O RockForge converte-a num ficheiro Guitar Pro 5 com o conversor do <strong>PDF-to-GP5</strong>, e o assistente continua como com um ficheiro Guitar Pro.</p>') +
      T('<p>Várias pistas: escolhe vários ficheiros de uma vez, <strong>um por pista</strong>, pela ordem das pistas (até 7).</p>') +
      T('<p>Limites: a leitura de imagens (OCR) é experimental — lê os números, as linhas das cordas, as barras de compasso e as técnicas escritas (H/P, P.M., let ring, harmónicos), os slides, o vibrato, as ligaduras e os bends; numa tab sem notação rítmica o ritmo é estimado pelo espaçamento. Confere sempre as notas na partitura depois de criar o projeto. Precisa do conversor instalado (⚙️ Definições → Software externo).</p>')
  },
  'smooth-bars': {
    title: T('Suavizar os tempos do vídeo'),
    body: T('<p>Os tempos de compasso que o Songsterr guarda para um vídeo são marcados à mão (ou gerados), e às vezes um fica fora do sítio: o compasso antes dele fica curto, o seguinte fica comprido, e as notas desse compasso chegam cedo ou tarde. Sem esta opção, o RockForge põe cada compasso exatamente na sua marca.</p>') +
      T('<p>Com ela, uma marca que fica a mais de 80 ms de onde o andamento da tab a põe entre as duas vizinhas passa para esse sítio — só quando essas duas vizinhas batem com o andamento à volta. Um compasso segurado de propósito (uma fermata) ou uma mudança de andamento verdadeira não muda. Os avisos técnicos da construção dizem que compassos mudaram.</p>') +
      T('<p>É uma suposição sobre as marcas, não uma medição da gravação: se a música varia mesmo nesses compassos, deixa-a desligada.</p>')
  },
  'songsterr-sync': {
    title: T('Sincronizar uma tab do Songsterr'),
    body: T('<p>O RockForge escreve a tab num ficheiro Guitar Pro. Um ficheiro assim guarda o andamento em BPM inteiros e só no início de cada compasso, por isso não consegue seguir sozinho uma tab cujo andamento acompanha uma gravação (117,85 BPM, uma mudança a meio do compasso). O tempo de cada compasso vem então de uma de duas fontes, e cada uma só bate com a sua gravação:</p>') +
      T('<p><strong>O andamento da tab</strong> — o que o leitor do Songsterr segue, com as casas decimais e as mudanças a meio do compasso. Bate com uma gravação que siga a tab: o MP3 que o Songsterr toca, ou a gravação de que a IA do Songsterr fez a tab. O RockForge não sabe onde começa o compasso 1 nessa gravação: põe-no em "Início" (ou usa «Detetar 1ª nota» na partitura). Uma tab escrita à mão, a um só andamento, só bate com uma gravação tocada a tempo fixo.</p>') +
      T('<p><strong>Os tempos de um vídeo do YouTube</strong> — o instante de cada compasso que o Songsterr guarda para um vídeo (marcado por pessoas ou gerado pelo Songsterr), com o áudio desse vídeo descarregado aqui. Batem compasso a compasso só com o áudio desse vídeo; outra gravação, mesmo da mesma música, tem outra introdução e outros tempos.</p>') +
      T('<p>Em ambos os casos o resto acerta-se na partitura, e no fim marcas cada pista como sincronizada. A escolha fica lembrada para a próxima tab.</p>')
  },
  'youtube-audio': {
    title: T('Áudio do vídeo do YouTube'),
    body: T('<p>Cola o link de um vídeo do YouTube com a música: o RockForge descarrega o áudio com o <strong>yt-dlp</strong> e usa-o como gravação do projeto — já não precisas de o converter à mão. Serve para qualquer ficheiro GP, também um feito por ti. A sincronização acerta-se depois na partitura.</p>') +
      T('<p>Com os <strong>tempos por compasso do Songsterr</strong> tem de ser o vídeo em que esses tempos foram marcados — ao escolheres o vídeo lá, o link aparece aqui sozinho.</p>') +
      T('<p><strong>Precisa de duas coisas instaladas:</strong> o yt-dlp com o solucionador do YouTube (<code>pip install -U "yt-dlp[default]"</code>) e um <strong>motor JavaScript</strong>, o Deno (<code>winget install DenoLand.Deno</code>; o Node também serve). O YouTube só entrega o áudio a quem resolver um desafio em JavaScript — sem o motor recusa, mesmo sem pedir login. Depois de instalar, reinicia o RockForge. ⚙️ Definições → Software externo mostra o que falta.</p>') +
      T('<p><strong>Se o YouTube pedir uma sessão</strong> ("confirma que não és um robô"), escolhe em "Sessão do browser" um browser onde tenhas o YouTube aberto. No Windows usa o <strong>Firefox</strong>: o yt-dlp não consegue ler a sessão do Chrome, do Edge nem dos outros baseados no Chromium.</p>') +
      T('<p>Se o YouTube mudar e os downloads falharem, atualizar o yt-dlp costuma resolver. Descarregar do YouTube vai contra os termos do YouTube fora das funções que ele oferece — usa só para uso pessoal, com música a que tens direito.</p>')
  },
  'cover-art': {
    title: T('Capa do álbum'),
    body: T('<p>Imagem JPG ou PNG incluída no bundle como <code>cover.*</code> e referenciada no <code>rockforge.rs2dlc</code> — usa-a como capa ao abrir o projeto no DLC Builder (que gera as texturas DDS do jogo).<br>O upload não reconstrói o bundle — clica em "Aplicar e reconstruir" na tab Partitura para incluir a capa.</p>')
  },
  'tones': {
    title: T('Tons (amp, cabine, efeitos)'),
    body: T(`<p>Define os tons da CDLC com <strong>gear real</strong> (amplificador, cabine e pedais/racks da biblioteca do Rocksmith). São gravados no <code>rockforge.rs2dlc</code> e no <code>.psarc</code>, por isso funcionam no jogo sem teres de os recriar no DLC Builder.</p>
<p><strong>Criar:</strong> clica em "+ Criar / editar tons", depois "+ Novo tom". Escolhe o amplificador e a cabine (obrigatórios) e adiciona efeitos opcionais. Cada botão de knob vem com o valor por defeito do catálogo.</p>
<p><strong>Atribuir:</strong> escolhe o <strong>Tom base</strong> (o que toca no início) e marca até <strong>4</strong> tons "extra" que poderás trocar ao longo da música.</p>
<p><strong>Trocar a meio:</strong> com o modo "Mudança de tom" ativo, clica numa nota na partitura para colocar lá uma troca para um dos tons extra. Para mudar o tempo em que entra, arrasta a marca laranja na partitura, ou escreve o tempo (ou carrega em "= cursor") na lista "Tons de cada pista".</p>
<p><strong>Por pista:</strong> no jogo os tons são <strong>por arranjo</strong>. Com "Mesmos tons em todas as pistas" marcado, todas usam o mesmo conjunto; desmarcado, cada pista (a que está aberta na partitura) tem o seu tom base, extras e trocas — o Lead pode ir para um tom de solo enquanto o Rhythm fica no crunch. Os tons criados são partilhados.</p>
<p><strong>Ouvir (aproximação):</strong> o botão ▶ num tom toca uma frase curta pelo equipamento dele: o RockForge monta, com código próprio, os pedais, o amplificador, a coluna e os racks na ordem do jogo, a partir dos botões de cada peça (ganho, graves, médios, agudos, tempo do delay, velocidade do chorus…). A partitura, ao tocar com um tom, passa pela mesma cadeia. Em "Som das colunas" podes dar uma resposta a impulso (um WAV de uma coluna real, teu ou de licença livre) para as colunas soarem muito mais reais. <strong>Continua a ser uma aproximação</strong>: o som exato só existe no jogo, que tem os seus próprios modelos; os pedais de afinação (oitavas) e o noise gate ainda não são simulados.</p>
<p>Só se aplicam a projetos de Guitar Pro. Sem tons definidos, o DLC Builder marca "tone missing" e resolves com a biblioteca dele.</p>`) + wwiseTonesHelp()
  },
  'tone-describe': {
    title: T('Descrever o som'),
    body: T(`<p>Escreve em poucas palavras o som que queres — "crunch dos AC/DC", "o solo de Comfortably Numb", "limpo com chorus dos anos 80" — e o RockForge faz <strong>um tom</strong> com o equipamento do jogo.</p>
<p><strong>"Perguntar à IA"</strong> pergunta ao assistente escolhido em Definições → Tons e IA (OpenRouter, Google Gemini ou Ollama no teu computador). Antes de um modelo pago, diz quanto deve custar e pergunta. <strong>Copiar o pedido</strong> põe o mesmo pedido no clipboard para o colares no ChatGPT ou noutro assistente; depois cola a resposta em "Ou cola a resposta" e carrega em "Ler a resposta".</p>
<p>O pedido leva a tua guitarra (ou o teu baixo), se a descreveste em Definições. O tom entra no projeto e abre aqui no editor: ouve, ajusta e guarda. Cada adaptação que foi preciso fazer (um equipamento lido como o mais parecido, um controlo fora dos limites) aparece por baixo.</p>
<p><strong>Limites honestos:</strong> é a opinião do assistente, não uma medição — confere de ouvido, no jogo.</p>`)
  },
  'tone-plan': {
    title: T('Importar tons de um texto'),
    body: T(`<p>Para quando sabes — ou queres perguntar — que tons a música usa. <strong>"Copiar o pedido"</strong> põe no clipboard um pedido pronto para o ChatGPT (ou outro assistente): a música e o artista, as pistas, as secções com o compasso e o tempo de cada uma, o formato da resposta e todo o equipamento do jogo com os limites de cada controlo. Cola-o no assistente, copia a resposta toda e cola-a aqui.</p>
<p><strong>"Ler a resposta"</strong> encontra o bloco JSON no meio do texto e mostra o que vai mudar: os tons, onde entra cada um em cada pista e <strong>cada adaptação</strong> que foi preciso fazer — um nome de equipamento lido como o mais parecido, um controlo fora dos limites, uma coluna escolhida para o amplificador, um tom a mais numa pista (o Rocksmith só troca entre 4 por pista: ficam os que soam mais tempo). Um texto que não traz o bloco é recusado; nada é adivinhado.</p>
<p>Os momentos podem vir como "start", "bar 33", o nome de uma secção (com #2 para a segunda vez que aparece) ou um tempo da gravação ("1:23.5"). "all" são todas as guitarras; o baixo só quando é nomeado. Uma pista que a resposta não refere fica com os tons que tem.</p>
<p><strong>"Aplicar"</strong> é como uma edição tua: desfazer/refazer, rascunho, e só fica gravado com "Aplicar e reconstruir".</p>
<p><strong>Limites honestos:</strong> é a opinião do assistente, não uma medição — pode enganar-se no equipamento, nas regulações ou nos momentos, e só conhece as fontes que diz conhecer. O equipamento é o do jogo, que imita o real. Confere de ouvido.</p>`)
  },
  'tone-sections': {
    title: T('Sugestões de tom por secção'),
    body: T(`<p>O "Detetar tom" mede o som da guitarra <strong>ao longo da música</strong> (janelas de 4 s): onde está mais limpo, onde distorce mais. Aqui, esse som é lido contra o que <strong>cada pista toca</strong> em cada parte (as secções da música, ou grupos de 8 compassos):</p>
<ul><li><strong>Limpo</strong> — a gravação está limpa ali, ou a pista deixa soar acordes/arpejos sem palm mute;</li>
<li><strong>Solo</strong> — notas soltas com bends, vibrato, ligados ou na casa 12 e acima;</li>
<li><strong>Ritmo</strong> — acordes, palm mute.</li></ul>
<p>Para cada parte escolhe o tom mais parecido dessa família, e diz porquê e com que confiança. Uma parte onde a pista não toca mantém o tom anterior; partes seguidas com o mesmo tom juntam-se; cada pista fica com <strong>no máximo 4 tons</strong> (os espaços A–D do Rocksmith, com o base incluído para se poder voltar a ele).</p>
<p><strong>Limites honestos:</strong> a separação dá TODAS as guitarras juntas, por isso a diferença entre pistas vem da partitura, não do áudio. Os tons são escolhidos pelo <em>carácter</em> (distorção, brilho, graves) — não identificam o amplificador real. As partes e tempos são os da última reconstrução.</p>`) +
      T('<p><strong>Trocar os tons sugeridos:</strong> fica com os pontos onde a app troca de tom, mas com os tons que tu queres. Para cada tom sugerido escolhe outro — dos tons do projeto, da biblioteca ou dos teus PSARC (a lista de tons das tuas músicas) — e depois "Aplicar". Escolher o mesmo tom para dois sugeridos junta-os, e a troca entre eles desaparece.</p>')
  },
};

document.getElementById('infoClose').addEventListener('click', () => {
  document.getElementById('infoOverlay').hidden = true;
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') document.getElementById('infoOverlay').hidden = true;
});
document.getElementById('infoOverlay').addEventListener('click', e => {
  if (e.target.id === 'infoOverlay') document.getElementById('infoOverlay').hidden = true;
});
document.addEventListener('click', e => {
  const btn = e.target.closest('.info-btn');
  if (!btn || !btn.dataset.info) return;
  const info = INFO[btn.dataset.info];
  if (!info) return;
  document.getElementById('infoTitle').textContent = info.title;
  document.getElementById('infoBody').innerHTML = info.body;
  document.querySelector('#infoOverlay .modal').classList.remove('modal-keys');
  document.getElementById('infoOverlay').hidden = false;
});

// ── Keyboard shortcuts: the "?" list, and 1–9 for the modes ──────────────────
function showShortcuts() {
  const k = (...keys) => keys.map(x => `<kbd>${esc(x)}</kbd>`).join(' ');
  const modes = SYNC_MODE_BUTTONS.map(([id], i) =>
    `${k(modeKey(i))} ${esc(document.getElementById(id)?.dataset.name || '')}`).join(' · ');
  const groups = [
    [T('Reprodução'), [
      [k(T('Espaço')), T('play / pausa')],
      [`${k('←')} ${k('→')}`, T('recua / avança 1 s (com Shift, 5 s)')],
      [k('Home'), T('vai ao início')],
      [`${k('[')} ${k(']')}`, T('marca no cursor o início (A) / o fim (B) do trecho a repetir')],
      [k('L'), T('liga / desliga a repetição do trecho A–B')],
    ]],
    [T('Partitura'), [
      [`${k('1')}…${k('9')} ${k('0')}`, `${T('escolhe o modo (o mesmo número outra vez tira-o):')} ${modes}`],
      [`${k('+')} ${k('−')}`, T('zoom')],
      [`${k('Ctrl')} + ${T('roda do rato')}`, T('zoom onde está o rato')],
      [T('Shift+clique'), T('seleciona da nota anterior até esta')],
      [T('Ctrl+clique'), T('junta ou tira uma nota da seleção')],
      [`${k('Shift')}+${k('End')}`, T('seleciona todas as notas do cursor até ao fim (depois, em "Arrastar", arrasta uma para as mover todas)')],
      [T('Alt a arrastar'), T('move sem encaixar na grelha')],
      [T('Arrastar a linha de um compasso'), T('em "Arrastar", muda o andamento dos compassos de cada lado (com Shift, move também o que vem depois)')],
      [T('Duplo clique'), T('em "Editar notas", insere uma nota no espaço vazio')],
      [T('Arrastar uma nota'), T('em "Editar notas", leva-a para outro tempo ou outra corda (o mesmo traste)')],
      [T('Shift+arrastar uma nota'), T('em "Editar notas", duplica a nota ou o acorde e leva a cópia')],
      [T('Arrastar o fim da cauda'), T('em "Editar notas", muda a duração (sustain) da nota')],
      [`${k('↑')} ${k('↓')}`, T('em "Editar notas", sobe ou desce um traste à última nota clicada (com Ctrl, uma oitava)')],
      [`${k('B')} · ${k('Backspace')} · ${k('Esc')}`, T('em "Marcar a ouvir": marca o compasso (ou tempo) · tira o último toque · termina')],
    ]],
    [T('Edição'), [
      [`${k('Delete')}`, T('apaga as notas selecionadas')],
      [`${k('Ctrl')}+${k('C')} · ${k('Ctrl')}+${k('V')}`, T('copia a seleção · cola no cursor')],
      [`${k('Ctrl')}+${k('Z')}`, T('desfaz (em qualquer página do projeto)')],
      [`${k('Ctrl')}+${k('Shift')}+${k('Z')} · ${k('Ctrl')}+${k('Y')}`, T('refaz')],
    ]],
    [T('Geral'), [
      [k('?'), T('esta lista')],
      [k('Esc'), T('fecha um menu, popup ou esta janela')],
    ]],
  ];
  document.getElementById('infoTitle').textContent = T('Atalhos de teclado');
  document.getElementById('infoBody').innerHTML =
    `<p>${T('Fora dos campos de texto. Os de reprodução, partitura e edição de notas valem na página Partitura.')}</p>` +
    groups.map(([title, rows]) => `<div class="keys-group">${esc(title)}</div><table class="keys-table">` +
      rows.map(([keys, what]) => `<tr><td>${keys}</td><td>${what}</td></tr>`).join('') + '</table>').join('');
  document.querySelector('#infoOverlay .modal').classList.add('modal-keys');
  document.getElementById('infoOverlay').hidden = false;
}
document.getElementById('shortcutsBtn').addEventListener('click', showShortcuts);
document.addEventListener('keydown', e => {
  if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (typingInField()) return;
  if (!selectedJob || document.getElementById('detailOverlay').hidden) return;
  if (document.querySelector('.modal-overlay:not([hidden]), .settings-view:not([hidden])')) return;
  e.preventDefault();
  showShortcuts();
});

let selectedJob = null, arrangements = [], currentArr = 0, pollTimer = null;
let arrangementsLoadedFor = null;  // job id whose chart+audio are already loaded (avoids re-decoding on every poll)
// Visual sync (GP): MIN_LEAD must match gp_pipeline.MIN_LEAD_S and MIN_OFFSET
// gp_pipeline.MIN_OFFSET_S (a GP whose bar 1 comes before the recording starts
// has a negative offset_s; the build pads the audio by that much more).
const MIN_LEAD = 2.0;
const MIN_OFFSET = -60.0;
let tabPx = 80, tabH = 280, scoreShift = 0, offsetLive = 0;
// Tempo (BPM) live-preview: builtScale is the tempo_scale baked into the
// arrangement currently loaded; tempoScaleLive is the value being previewed;
// gpBpm is the GP file's original tempo (before any scaling).
let builtScale = 1, tempoScaleLive = 1, gpBpm = 0;
// Extra intro silence the current bundle was built with (seconds). Adds to the
// lead-in so the viewer's notes/playhead stay aligned after a rebuild with it.
let leadInBuilt = 0;
const BASE_PX = 80;
let zoomLevel = 1.25;  // start 25% more zoomed in than the base scale
// Staff layout constants (showArr recomputes H/SB/ROW/R identically every
// call — they never vary with zoom/song) hoisted here so the note editor's
// click handler can convert a click's Y position to a string index without
// duplicating showArr's internals.
// The band under the staff holds, top to bottom: the correction pins, the tone
// labels, the fret-hand positions (FHP) and the chord names.
const STAFF_H = 330, STAFF_SB = STAFF_H - 85, STAFF_ROW = 40, NOTE_R = 13;

function setZoom(z, clientX) {
  // Keep the currently-centered time in view across the zoom change — tabPx
  // (px/second) changes but #tabwrap's scrollLeft doesn't, so without this the
  // same pixel offset silently jumps to a different part of the song, making
  // zoom useless for framing one fast passage precisely. With the pointer's
  // x (Ctrl + wheel), the time under the pointer stays under it instead.
  const wrap = document.getElementById('tabwrap');
  const at = clientX === undefined ? wrap.clientWidth / 2 : clientX - wrap.getBoundingClientRect().left - wrap.clientLeft;
  const centerT = arrangements.length ? xToTime(wrap.scrollLeft + at) : 0;
  zoomLevel = Math.min(8, Math.max(0.25, z));
  document.getElementById('zoomLevel').textContent = `${Math.round(zoomLevel * 100)}%`;
  if (arrangements.length) {
    showArr(currentArr);
    wrap.scrollLeft = Math.max(0, timeToX(centerT) - at);
  }
}
document.getElementById('zoomIn').addEventListener('click', () => setZoom(zoomLevel * 1.5));
document.getElementById('zoomOut').addEventListener('click', () => setZoom(zoomLevel / 1.5));
document.getElementById('zoomReset').addEventListener('click', () => setZoom(1));
document.getElementById('zoomLevel').textContent = `${Math.round(zoomLevel * 100)}%`;
let audioCtx = null, syncRaf = null, tickIdx = 0;
// Decoded recording peaks for the tab-viewer waveform: max |amplitude| per
// 1/WAVE_HZ second bin, plus the audio duration. Reset per job.
let wavePeaks = null, waveDuration = 0;
// Web Audio playback engine. We play the recording through an
// AudioBufferSourceNode (decoded once for the waveform), NOT the <audio>
// element: the element seeks by estimating a byte offset from time, which is
// accurate near the start but drifts further in for VBR/seek-table-less
// sources — exactly the "aligned from the start, off in the middle" symptom.
// A buffer source seeks sample-accurately and its clock is audioCtx.currentTime,
// so playback, the waveform and the notes share one exact timeline.
let playBuffer = null;       // decoded recording (null => use <audio> fallback)
let audioSourceName = '';    // '' => full mix; else a Demucs stem name (guitar/…)
let playGain = null;         // GainNode for music volume control
let playSource = null;       // active AudioBufferSourceNode while playing
let playFade = null;         // per-source GainNode for the anti-click seek/pause fade
let playStartCtx = 0;        // audioCtx.currentTime when the current source started
let playStartOffset = 0;     // buffer offset (s) the current source started at
let playing = false;         // buffer-backend transport state
let pausedAt = 0;            // buffer-backend position (s) while paused/stopped
let playbackRate = 1.0;      // playback speed (<1 slows down; lowers pitch on the buffer source)
// Slowed down, the music keeps its pitch (stretch-worklet.js: WSOLA on the audio
// thread) unless this is off; the buffer source at a lower rate lowers the pitch.
let keepPitch = (() => { try { return localStorage.getItem('rf-keep-pitch') !== '0'; } catch { return true; } })();
let stretch = null;          // {ctx, ok, failed, keeper, buf, id, loading} for the worklet
let stretchSeq = 0;
// A frequency filter on the music only ("Ouvir melhor"): the notes, ticks and
// metronome go straight to the output. Two biquads in a row (24 dB/octave), so
// what is cut is really out of the way.
let playFilterType = '';
let playFilterHz = 0;
let playFilterNodes = [];
const FILTER_MIN_HZ = 40, FILTER_MAX_HZ = 10000;
const FILTER_DEFAULT_HZ = { lowpass: 250, bandpass: 1000, highpass: 3000 };
// A buffer source stopped/started mid-waveform (every seek/pause) is a hard
// amplitude discontinuity — an audible click. Scrubbing back and forth stacks
// those clicks into "noise". A ~6 ms gain ramp at start (fade in) and before
// stop (fade out) removes it; on a seek the outgoing fade-out and the incoming
// fade-in briefly overlap into a click-free crossfade.
const AUDIO_FADE_S = 0.006;
// Most attacks one animation frame may sound (see the drain loop in
// syncFrame): a stalled frame must not fire its whole backlog at one instant.
const MAX_TICKS_PER_FRAME = 3;
// Notes this close together are one attack (a chord) for that cap.
const CHORD_TICK_S = 0.03;
let seekDragging = false, seekWasPlaying = false;
const WAVE_HZ = 100;
// No mode on entry: a click on the score then just selects or seeks, and a mode
// is something the user picks ("sempre que entro … existe um modo que está
// selecionado e não devia" — "Corrigir daqui" used to be on by default, so the
// first click on a note re-timed the song). Back to none when a project closes.
let syncMode = null; // null | 'drag' | 'tap' | 'excerpt' | 'newbeat' | ...
let snapToBeats = true;   // note drag snaps to the beat grid (hold Alt = free drag)
let snapDiv = 1;          // snap grid: 'bars' | 1 (beat) | 2/3/4 (subdivisions per beat)
let snapPositions = [];   // grid display-positions cached for the duration of one drag
let selectionAnchor = null;  // chart time of the last plainly-clicked note (Shift-range pivot)
// Guided "detect first note" flow: null → idle; 'audio' → waiting for the click
// on the waveform where the 1st note sounds; 'note' → waiting for the click on
// the 1st note to align it there. firstNoteAudioT is that recording second.
// Always pins the CURRENT arrangement's first note (a per-track anchor) —
// see setTrackStart.
let firstNoteFlow = null;
let firstNoteAudioT = 0;
let currentPlayheadT = 0; // display time of playhead; updated by syncFrame and seeks
// In-app lyrics editor rows: {time, length, lyric, lineBreak}. lyric excludes
// the trailing "+" — lineBreak controls whether it's re-appended on save.
let lyricsEvents = [];
// Lyrics timed on the SCORE (the GP file's own) are tied to its notes, so a
// sync correction of the chart — "Início", tempo, a dragged note — has to move
// them too; lyrics timed to the RECORDING (LRCLIB, detection) must stay put.
// The server says which (follow_chart); the Letra tab's checkbox can change it.
let lyricsFollowChart = false;
// serializeLyrics() of the rows as last loaded — what makes "Pendente: letra"
// mean changed since the build.
let lyricsBuilt = '[]';
// Tone editor state (GP jobs). jobTones: full gear dicts (see gear_catalogue
// .tone_from_dict); toneBase/toneNames reference them by key; toneChanges are
// the timed switches placed on the partitura ({time(bundle s), name(key)}).
let gearCatalogue = null;     // {amps, cabinets, pedals, racks, descriptors}
let jobTones = [];            // [{key,name,volume,descriptors,amp,cabinet,pre,post,racks}]
let toneBase = null;
let toneNames = [];
let toneChanges = [];
// Rocksmith's tones are per arrangement. The four globals above are the set
// being EDITED: the song's, or — once "Mesmos tons em todas as pistas" is
// unticked — the set of the chart on screen, swapped on every tab change the
// way syncAnchorsByKind is. The gear definitions (jobTones) stay shared.
let songToneSet = { tone_base: null, tone_names: [], tone_changes: [] };
let toneSetByKind = {};       // kind → its own set, only while tonesPerTrack
let tonesPerTrack = false;
let toneSetKind = null;       // whose set the globals hold (null = the song's)
let toneSuggestions = null;   // last GET /tone-suggestions answer
let editingToneKey = null;    // key of the tone open in the builder form
let toneLibrary = [];         // cross-project saved tones (GET /tone-library)
// Section-editor state (GP jobs). Shared across arrangements (like
// toneChanges) — bundle-clock {time, name} pairs. songSections is seeded from
// arrangements[0].sections on load (whatever the GP file authored, or a prior
// override); sectionsTouched gates whether it's sent on rebuild at all, so an
// untouched job never overwrites GP-authored sections with their own mirror.
let songSections = [];
let sectionsTouched = false;
// The sections came from the editor (params["section_overrides"]): the build
// keeps their times as given, so they are sent where they are shown — see
// sectionsForRebuild.
let sectionsEdited = false;
let lyricsPollTimer = null;
// Current cent_offset (fine-tuning deviation from A440), pre-filled from the
// built arrangement and updated by "Detetar afinação" / sent on rebuild.
let centOffsetLive = 0;
let centOffsetBuilt = 0;  // as the current build has it, for "Pendente"

// Safe in text AND in a quoted attribute: serialising a text node escapes only
// & < >, so a title like  x" onanimationstart="…  would close an attribute and
// add a handler (third-party text — GP files, Songsterr, LRCLIB, other people's
// CDLC tones — reaches dozens of value="…"/aria-label="…" sites).
const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ESC_MAP[c]);

function toast(message, kind = 'err') {
  const el = document.createElement('div');
  el.className = `toast ${kind === 'ok' ? 'ok' : ''}`;
  el.textContent = message;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => el.remove(), 5000);
}

// A last-resort net: anything that still escapes surfaces as a toast instead of
// a silent console error, so a failed action is never invisible to the user.
window.addEventListener('unhandledrejection', ev => {
  const msg = (ev.reason && ev.reason.message) || String(ev.reason || '');
  if (msg) toast(T('erro: {msg}', { msg }), 'err');
});

// ---- Server reachability ----------------------------------------------------
// The app deliberately shuts itself down when the tab closes (see
// ROCKFORGE_IDLE_SHUTDOWN_S), and a machine can sleep, so the API really can
// vanish while this page stays open. Before this, every fetch that went
// `(await fetch(...)).json()` threw an unhandled rejection and the action just
// did nothing — indistinguishable from a broken feature. getJSON() surfaces it
// once, as a persistent banner, instead of failing silently N times.
let serverOffline = false;

function setServerOffline(down) {
  if (down === serverOffline) return;
  serverOffline = down;
  let el = document.getElementById('serverOffline');
  if (down) {
    if (!el) {
      el = document.createElement('div');
      el.id = 'serverOffline';
      el.setAttribute('role', 'status');
      el.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:999;padding:.5rem 1rem;' +
        'background:#7a2520;color:#fff;font-size:.85rem;text-align:center';
      el.textContent = T('Sem ligação ao RockForge — a app terminou ou perdeu-se a rede. Reinicia o start.bat e recarrega esta página.');
      document.body.appendChild(el);
    }
  } else if (el) {
    el.remove();
  }
}

// Fetch + parse JSON, raising on a non-2xx so a failure can never be mistaken
// for an empty result. Network errors flip the offline banner.
async function getJSON(url, opts) {
  let r;
  try {
    r = await fetch(url, opts);
  } catch (err) {
    setServerOffline(true);
    throw err;
  }
  setServerOffline(false);
  if (!r.ok) {
    let detail = `HTTP ${r.status}`;
    try {
      const body = await r.json();
      if (body && body.detail) detail = typeof body.detail === 'string'
        ? body.detail : JSON.stringify(body.detail);
    } catch { /* not a JSON error body; keep the status */ }
    throw new Error(detail);
  }
  return r.json();
}

// Asks /jobs/<the project open now>/<path> every 3 s and hands each answer to
// onData(answer, jobId) until it returns true (finished). Bound to that
// project: opening another one, or closing it, stops it instead of polling —
// and drawing — the new project. A request that fails is skipped (offline: the
// banner says so). Returns the interval, for clearInterval.
function pollJob(path, onData) {
  const jobId = selectedJob?.id;
  const timer = setInterval(async () => {
    if (!selectedJob || selectedJob.id !== jobId) { clearInterval(timer); return; }
    let d;
    try { d = await getJSON(`/jobs/${jobId}/${path}`); } catch { return; }
    if (!selectedJob || selectedJob.id !== jobId) return;
    if (onData(d, jobId)) clearInterval(timer);
  }, 3000);
  return timer;
}

// getJSON for a button's request: a failure is shown as a toast (the server's
// own reason when it gave one) and answers null, so the caller just returns.
async function fetchOrToast(url, opts) {
  try {
    return await getJSON(url, opts);
  } catch (err) {
    toast(err.message || T('erro'));
    return null;
  }
}

// `okLabel` names a yes that is not a removal (the button then is not red).
function confirmModal(text, okLabel = null) {
  const overlay = document.getElementById('confirmOverlay');
  document.getElementById('confirmText').textContent = text;
  const ok = document.getElementById('confirmOk');
  ok.textContent = okLabel || T('Remover');
  ok.className = okLabel ? '' : 'danger';
  overlay.hidden = false;
  return new Promise(resolve => {
    const cleanup = result => { overlay.hidden = true; resolve(result); };
    document.getElementById('confirmOk').onclick = () => cleanup(true);
    document.getElementById('confirmCancel').onclick = () => cleanup(false);
    overlay.onclick = e => { if (e.target === overlay) cleanup(false); };
  });
}

function closeDetail() {
  stopPendingHistory();
  clearLoop(false);
  window.Highway3D?.close();  // nothing to draw once the project is closed
  hw3dLastSong = null;
  practiceDisconnect();  // the guitar input is let go with the project
  practiceResults = new Map();
  selectedJob = null;
  tonesReadyFor = null;
  stopWwiseWait();
  arrangementsLoadedFor = null;
  openJobId = null;
  clearTimeout(pollTimer);
  clearInterval(lyricsPollTimer);
  clearInterval(_toneDetectionPoll); _toneDetectionPoll = null;
  clearInterval(_stemsPoll); _stemsPoll = null;
  stopArrangementPreview();
  stopPlayback();
  playBuffer = null; playGain = null; pausedAt = 0; playing = false;
  const au = document.getElementById('syncAudio');
  if (au) { au.removeAttribute('src'); au.load(); }
  document.getElementById('detailOverlay').hidden = true;
  sectionShownFor = null;
  setSyncMode(null);
  refreshJobs();
}
document.getElementById('detailClose').onclick = closeDetail;

// ── Edit song info (title/artist/album/year) ──
const TUNING_PRESETS = {
  'Manter': null,
  'Standard E': [0, 0, 0, 0, 0, 0],
  'Eb Standard': [-1, -1, -1, -1, -1, -1],
  'Drop D': [-2, 0, 0, 0, 0, 0],
  'D Standard': [-2, -2, -2, -2, -2, -2],
  'Drop C#': [-3, -1, -1, -1, -1, -1],
  'Drop C': [-4, -2, -2, -2, -2, -2],
  'C Standard': [-4, -4, -4, -4, -4, -4],
  'Drop B': [-5, -3, -3, -3, -3, -3],
  'C# Standard': [-3, -3, -3, -3, -3, -3],
  'B Standard': [-5, -5, -5, -5, -5, -5],
  'Drop A#': [-6, -4, -4, -4, -4, -4],
  'Drop A': [-7, -5, -5, -5, -5, -5],
  'Double Drop D': [-2, 0, 0, 0, 0, -2],
  'DADGAD': [-2, 0, 0, 0, -2, -2],
  'Open D': [-2, 0, 0, -1, -2, -2],
  'Open G': [-2, -2, 0, 0, 0, -2],
  'Open E': [0, 2, 2, 1, 0, 0],
  'Open C': [-4, -2, -2, 0, 1, 0],
  'Open A': [0, 0, 2, 2, 2, 0],
};
// Each string's choices in "Personalizada": an octave down to a fifth up.
const TUNING_CUSTOM_RANGE = [-12, 7];
const CUSTOM_TUNING = '__custom__';
// Standard tuning (low E to high e) as MIDI: an open string's pitch is this
// + the arrangement's tuning offset; a note's adds its fret.
const STD_TUNING_MIDI = [40, 45, 50, 55, 59, 64];
// A bass (string_count 4) is E1 A1 D2 G2, an octave below — its offsets are
// measured from there, as the game does.
const BASS_TUNING_MIDI = [28, 33, 38, 43, 47, 52];
function isBassArr(a) { return !!a && a.string_count === 4; }
// A Guitar Pro track a Bass chart can be made from (5 strings fold onto 4).
function isBassTrackStrings(n) { return n === 4 || n === 5; }
function stringCount(a) { return isBassArr(a) ? 4 : 6; }
// The open string's real pitch. A very low bass is written an octave up at
// 220 Hz (DLC Builder's low-tuning fix, cent offset -1200): undo that here.
function openMidi(a, str) {
  const base = (isBassArr(a) ? BASS_TUNING_MIDI : STD_TUNING_MIDI)[str];
  const off = (a && a.tuning_offsets && a.tuning_offsets[str]) || 0;
  const fixed = isBassArr(a) && (a.cent_offset || 0) <= -1100 ? 12 : 0;
  return base + off - fixed;
}
// A note's pitch: an open string under a capo sounds at the capo.
function noteMidi(a, str, fret) { return openMidi(a, str) + (fret || (a && a.capo) || 0); }
// The staff keeps its height; a bass's four lines are spread over it.
function staffRow(a) { return isBassArr(a) ? STAFF_ROW * 5 / 3 : STAFF_ROW; }
function _presetFromOffsets(off, n = 6) {
  for (const [name, o] of Object.entries(TUNING_PRESETS)) {
    if (o && o.slice(0, n).every((v, i) => v === off[i])) return name;
  }
  return CUSTOM_TUNING;
}
// "Personalizada": one note per string (low to high), each an offset from the
// standard string (GitHub issue #13: the presets did not cover every tuning).
function customTuningRow(kind, std, offsets) {
  const [lo, hi] = TUNING_CUSTOM_RANGE;
  const cells = std.map((base, s) => {
    let opts = '';
    for (let off = hi; off >= lo; off--) {
      const m = base + off;
      opts += `<option value="${off}"${off === (offsets[s] || 0) ? ' selected' : ''}>${NOTE_NAMES[m % 12]}${Math.floor(m / 12) - 1}</option>`;
    }
    // numbered as guitarists do: string 1 is the highest
    return `<label class="meta" style="display:flex;flex-direction:column;gap:.15rem">${T('Corda {n}', { n: std.length - s })}
      <select data-custom-str="${s}" style="width:auto">${opts}</select></label>`;
  }).join('');
  return `<div class="tuning-custom" data-kind="${esc(kind)}" style="flex:1 1 100%;display:flex;flex-wrap:wrap;gap:.4rem;align-items:flex-end">${cells}
    <span class="meta" style="flex:1 1 100%">${T('Da corda mais grave para a mais aguda.')}</span></div>`;
}
function customOffsets(kind) {
  const row = document.querySelector(`#metaTunings .tuning-custom[data-kind="${kind}"]`);
  return row ? [...row.querySelectorAll('select[data-custom-str]')].map(s => parseInt(s.value, 10)) : null;
}

async function openMetaEdit() {
  if (!selectedJob) return;
  document.getElementById('metaTitle').value = selectedJob.title || '';
  document.getElementById('metaArtist').value = selectedJob.artist || '';
  document.getElementById('metaAlbum').value = selectedJob.album || '';
  document.getElementById('metaYear').value = selectedJob.year ?? '';
  const gp = document.getElementById('metaGp');
  gp.style.display = 'none';
  document.getElementById('metaHeadSub').textContent =
    [selectedJob.title, selectedJob.artist].filter(Boolean).join(' — ');
  metaSaved = metaValues();
  updateMetaDirty();
  document.getElementById('metaOverlay').hidden = false;
  document.getElementById('metaTitle').focus();
  // GP jobs: load the track list + current arrangements so the user can re-map
  // tracks to arrangements and re-tune each, all rebuilt on save.
  try {
    const [tr, arrs] = await Promise.all([
      fetch(`/jobs/${selectedJob.id}/gp-tracks`).then(r => r.ok ? r.json() : null),
      fetch(`/jobs/${selectedJob.id}/arrangements`).then(r => r.ok ? r.json() : []),
    ]);
    if (!tr) return;  // not a GP job (or file gone) — leave the GP section hidden
    const optsFor = keep => '<option value="">—</option>' + tr.tracks
      .filter(t => !t.is_percussion && keep(t.string_count))
      .map(t => `<option value="${t.index}">${t.index}: ${esc(t.name)}</option>`).join('');
    const opts = optsFor(n => n === 6);
    const bassOpts = optsFor(isBassTrackStrings);
    const SLOTS = [['lead', T('Pista {label}', { label: 'Lead' })], ['rhythm', T('Pista {label}', { label: 'Rhythm' })],
                   ['combo', T('Pista {label}', { label: 'Combo' })],
                   ['alt_lead', T('Pista Lead alternativo (no jogo: LEAD 2)')],
                   ['alt_rhythm', T('Pista Rhythm alternativo (no jogo: RHYTHM 2)')],
                   ['bass', T('Pista {label}', { label: 'Bass' })]];
    document.getElementById('metaTracks').innerHTML = SLOTS.map(([slot, label]) =>
      `<div class="field" style="flex:1 1 11rem"><label>${label}</label>
        <select data-slot="${slot}" style="width:100%">${slot === 'bass' ? bassOpts : opts}</select></div>`).join('');
    for (const [slot] of SLOTS) {
      const v = tr.assignment[slot];
      if (v !== null && v !== undefined)
        document.querySelector(`#metaTracks select[data-slot="${slot}"]`).value = String(v);
    }
    renderMergePickers(document.getElementById('metaMerge'), tr.tracks, tr.merge_tracks, {
      barsUrl: `/jobs/${selectedJob.id}/gp-bars`,
      slotTrack: slot => document.querySelector(`#metaTracks select[data-slot="${slot}"]`).value,
    });
    const presetOpts = Object.keys(TUNING_PRESETS)
      .map(n => `<option value="${n}">${n === 'Manter' ? T('Manter') : n}</option>`).join('') +
      `<option value="${CUSTOM_TUNING}">${T('Personalizada…')}</option>`;
    document.getElementById('metaTunings').innerHTML = arrs.map(a => {
      const ov = (tr.tuning_overrides || {})[a.kind];
      const std = isBassArr(a) ? BASS_TUNING_MIDI : STD_TUNING_MIDI;
      const n = stringCount(a);
      // A bass override is its four strings; a bass the build wrote an octave
      // up at 220 Hz reads 12 lower (its real strings).
      const built = (a.tuning_offsets || [0, 0, 0, 0, 0, 0]).slice(0, n)
        .map(v => v - (isBassArr(a) && (a.cent_offset || 0) <= -1100 ? 12 : 0));
      const offs = ov ? ov.slice(0, n).map((m, i) => m - std[i]) : built;
      const cur = _presetFromOffsets(offs, n);
      const field = `<div class="field" style="flex:1 1 11rem"><label>${T('Afinação {arr}', { arr: esc(arrLabel(a.kind)) })}</label>
        <select data-kind="${esc(a.kind)}" style="width:100%">${presetOpts}</select></div>`
        .replace(`value="${cur}"`, `value="${cur}" selected`);
      const custom = customTuningRow(a.kind, std.slice(0, n), offs);
      return field + (isBassArr(a) ? bassReferenceField(tr.bass_reference) : '') + custom;
    }).join('');
    const showCustom = () => {
      for (const sel of document.querySelectorAll('#metaTunings select[data-kind]')) {
        const row = document.querySelector(`#metaTunings .tuning-custom[data-kind="${sel.dataset.kind}"]`);
        if (row) row.hidden = sel.value !== CUSTOM_TUNING;
      }
    };
    document.getElementById('metaTunings').onchange = e => {
      // a preset picked fills the custom row with its notes, so switching to
      // "Personalizada" starts from it
      const sel = e.target.closest('select[data-kind]');
      const off = sel && TUNING_PRESETS[sel.value];
      if (off) {
        const row = document.querySelector(`#metaTunings .tuning-custom[data-kind="${sel.dataset.kind}"]`);
        row?.querySelectorAll('select[data-custom-str]').forEach((s, i) => { s.value = String(off[i]); });
      }
      showCustom();
    };
    showCustom();
    gp.style.display = '';
    metaSaved = metaValues();  // the loaded track map + tunings are the baseline
    updateMetaDirty();
  } catch { /* leave the GP section hidden on any error */ }
}
// The Bass chart's reference pitch: A220 writes it an octave up at 220 Hz so the
// game registers a low-tuned bass (GpJobSpec.bass_reference).
function bassReferenceField(current) {
  const opts = [['auto', T('Automático (A220 abaixo de −4 meios-tons)')],
                ['a220', T('A220 (afinação grave)')], ['a440', T('A440 (padrão)')]];
  return `<div class="field" style="flex:1 1 11rem"><label>${T('Referência de afinação do baixo')}</label>
    <select id="metaBassRef" style="width:100%" title="${esc(T('Em A220 o baixo fica escrito uma oitava acima, com a referência a 220 Hz: o mesmo som, que o jogo deteta melhor numa afinação grave. No jogo, o afinador pede A220.'))}">${
      opts.map(([v, l]) => `<option value="${v}"${v === (current || 'auto') ? ' selected' : ''}>${l}</option>`).join('')}</select></div>`;
}
// Reached from onclick="openMetaEdit()" inside the job-row template strings,
// which ESLint cannot trace — inline handlers resolve through global scope, so
// say so explicitly instead of leaving it looking unused.
window.openMetaEdit = openMetaEdit;

// What the page holds now, split into what only needs a PATCH (the song's
// info) and what needs a rebuild (track map + tunings, GP jobs). Compared with
// what was loaded: the top bar counts the changes, the save button says when
// it will rebuild, and a save that touched no track/tuning no longer forks a
// rebuild just because the section was shown.
let metaSaved = null;
function metaValues() {
  const v = id => document.getElementById(id).value.trim();
  const info = { title: v('metaTitle'), artist: v('metaArtist'), album: v('metaAlbum'), year: v('metaYear') };
  const gp = {};
  if (document.getElementById('metaGp').style.display !== 'none') {
    for (const sel of document.querySelectorAll('#metaTracks select[data-slot]')) gp['t:' + sel.dataset.slot] = sel.value;
    for (const sel of document.querySelectorAll('#metaMerge select[data-merge]')) gp['m:' + sel.dataset.merge] = sel.value;
    gp['m:bars'] = mergeStateKey(document.getElementById('metaMerge'));
    for (const sel of document.querySelectorAll('#metaTunings select[data-kind]')) {
      gp['u:' + sel.dataset.kind] = sel.value === CUSTOM_TUNING
        ? `${CUSTOM_TUNING}:${customOffsets(sel.dataset.kind).join(',')}` : sel.value;
    }
    const ref = document.getElementById('metaBassRef');
    if (ref) gp['r:bass'] = ref.value;
  }
  return { info, gp };
}
function metaChanges() {
  if (!metaSaved) return { info: 0, gp: 0 };
  const now = metaValues();
  const diff = (a, b) => Object.keys(a).filter(k => a[k] !== b[k]).length;
  return { info: diff(now.info, metaSaved.info), gp: diff(now.gp, metaSaved.gp) };
}
function updateMetaDirty() {
  const c = metaChanges(), n = c.info + c.gp;
  const chip = document.getElementById('metaDirty');
  chip.hidden = !n;
  chip.textContent = n === 1 ? T('1 alteração por guardar') : T('{n} alterações por guardar', { n });
  document.getElementById('metaSaveLabel').textContent = c.gp ? T('Guardar e reconstruir') : T('Guardar');
}
document.getElementById('metaOverlay').addEventListener('input', updateMetaDirty);
document.getElementById('metaOverlay').addEventListener('change', updateMetaDirty);
function closeMeta() { document.getElementById('metaOverlay').hidden = true; }
document.getElementById('metaClose').onclick = async () => {
  const c = metaChanges();
  if ((c.info || c.gp) && !await confirmModal(T('Sair sem guardar as alterações à informação da música?'))) return;
  closeMeta();
};
document.getElementById('metaSave').onclick = async () => {
  if (!selectedJob) return;
  const title = document.getElementById('metaTitle').value.trim();
  const artist = document.getElementById('metaArtist').value.trim();
  if (!title || !artist) { alert(T('Título e artista são obrigatórios.')); return; }
  const metaMergeSlot = slot => document.querySelector(`#metaTracks select[data-slot="${slot}"]`).value;
  const mergeCheck = document.getElementById('metaGp').style.display !== 'none'
    ? readMergePickers(document.getElementById('metaMerge'), metaMergeSlot) : {};
  if (typeof mergeCheck === 'string') { toast(mergeCheck); return; }
  const yearRaw = document.getElementById('metaYear').value.trim();
  const body = {
    title, artist,
    album: document.getElementById('metaAlbum').value.trim(),
    year: yearRaw ? parseInt(yearRaw, 10) : null,
  };
  const r = await fetch(`/jobs/${selectedJob.id}/metadata`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!r.ok) { alert(T('Erro ao guardar a informação.')); return; }
  selectedJob = await r.json();
  // GP: if the arrangements/tuning section is shown, a change there needs a full
  // rebuild (re-parse) — fork a new job with the new track map + tunings.
  const gp = document.getElementById('metaGp');
  if (gp.style.display !== 'none' && metaChanges().gp) {
    const merge_tracks = mergeCheck;
    const tracks = {};
    for (const sel of document.querySelectorAll('#metaTracks select[data-slot]'))
      tracks[sel.dataset.slot] = sel.value === '' ? null : parseInt(sel.value, 10);
    const tuning_overrides = {};
    for (const sel of document.querySelectorAll('#metaTunings select[data-kind]')) {
      const off = sel.value === CUSTOM_TUNING ? customOffsets(sel.dataset.kind) : TUNING_PRESETS[sel.value];
      if (off) tuning_overrides[sel.dataset.kind] = sel.dataset.kind === 'Bass'
        ? off.slice(0, 4).map((v, i) => BASS_TUNING_MIDI[i] + v)
        : off.map((v, i) => STD_TUNING_MIDI[i] + v);
    }
    const rr = await fetch(`/jobs/${selectedJob.id}/rebuild`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tracks, tuning_overrides, merge_tracks,
        bass_reference: document.getElementById('metaBassRef')?.value || null }),
    });
    if (!rr.ok) { const e = await rr.json(); alert(e.detail || T('Erro ao reconstruir.')); return; }
    const nj = await rr.json();
    closeMeta();
    toast(T('Arranjos/afinação aplicados — a reconstruir.'), 'ok');
    refreshJobs(); selectJob(nj.id);
    offerDropPrevious(nj.id);
    return;
  }
  closeMeta();
  // Refresh the header + the job list titles (no chart reload needed).
  renderDetailHead(selectedJob);
  refreshJobs();
};

// ── Home: the projects as cards ──────────────────────────────────────────────
let jobsCache = [];
let jobFilter = 'all';
const JOB_FILTERS = {
  all: () => true,
  ready: j => j.status === 'completed',
  busy: j => j.status === 'pending' || j.status === 'running',
  failed: j => j.status === 'failed',
};
// What a card says about its project: the same gaps the Exportar page lists.
function jobCardStatus(j) {
  if (j.status === 'failed') return ['err', T('Falhou'), 'x'];
  if (j.status === 'pending') return ['run', T('Na fila…'), 'clock'];
  if (j.status === 'running') return ['run', T('A construir…'), 'clock'];
  if (j.files_missing) return ['err', T('Ficheiros em falta'), 'alert'];
  if (!j.bundle_available) return ['warn', T('Sem ficheiros'), 'alert'];
  if (!j.psarc_available) return ['err', T('Falta: {list}', { list: 'PSARC' }), 'alert'];
  if (j.psarc_has_audio === false) return ['err', T('PSARC sem som'), 'alert'];
  // The same next step as the project's top bar ("Próximo passo").
  const cur = currentStep(projectSteps(j));
  return cur ? [cur.optional ? 'unk' : 'warn', T('Próximo: {step}', { step: cur.short }), cur.optional ? 'info' : 'alert']
    : ['ok', T('Pronto a jogar'), 'check'];
}
function renderJobCards() {
  const grid = document.getElementById('jobsGrid');
  grid.querySelectorAll('.proj-card, .home-empty').forEach(el => el.remove());
  const q = (document.getElementById('jobSearch').value || '').trim().toLowerCase();
  const shown = jobsCache.filter(JOB_FILTERS[jobFilter])
    .filter(j => !q || `${j.title} ${j.artist}`.toLowerCase().includes(q));
  if (jobsCache.length && !shown.length) {
    grid.insertAdjacentHTML('beforeend', '<p class="home-empty">' + T('Nenhum projeto corresponde a este filtro.') + '</p>');
  }
  for (const j of shown) {
    const [kind, text, ico] = jobCardStatus(j);
    const card = document.createElement('article');
    card.className = 'proj-card';
    card.innerHTML = `
      <button type="button" class="proj-open" aria-label="${T('Abrir {title}', { title: esc(j.title) })}">
        <div class="proj-cover">${j.cover_art ? `<img src="/jobs/${j.id}/cover" alt="" loading="lazy">` : icon('music')}</div>
        <div class="proj-meta">
          <div class="proj-title">${esc(j.title)}</div>
          <div class="proj-artist">${esc(j.artist)}</div>
          <span class="pv-chip ${kind}">${icon(ico)}${esc(text)}</span>
        </div>
      </button>
      <button type="button" class="proj-del" title="${T('Remover projeto')}" aria-label="${T('Remover {title}', { title: esc(j.title) })}">${icon('trash')}</button>`;
    card.querySelector('.proj-open').onclick = () => selectJob(j.id);
    const img = card.querySelector('.proj-cover img');
    if (img) img.onerror = () => { img.replaceWith(document.createRange().createContextualFragment(icon('music'))); };
    card.querySelector('.proj-del').onclick = async () => {
      const running = j.status === 'running';
      const msg = running
        ? T('O projeto "{title}" ainda está a correr. Forçar a remoção? Só o deves fazer se estiver encravado (o worker morreu ou pendurou) — apaga também o bundle gerado.', { title: j.title })
        : T('Remover o projeto "{title}"? Isto apaga também o bundle gerado.', { title: j.title });
      const ok = await confirmModal(msg);
      if (!ok) return;
      const url = running ? `/jobs/${j.id}?force=true` : `/jobs/${j.id}`;
      let r = await fetch(url, { method: 'DELETE' });
      if (r.status === 409 && !running) {
        // A detection the server still thinks is running: often one a closed
        // session left behind, which nothing will ever finish. Say so and let
        // the user remove it anyway.
        const detail = (await r.json().catch(() => ({}))).detail || '';
        const force = await confirmModal(T('{detail}. Se nada estiver a correr (por exemplo, ficou presa de uma sessão anterior), podes apagar o projeto mesmo assim.', { detail: String(detail).replace(/\.$/, '') }), T('Apagar mesmo assim'));
        if (!force) return;
        r = await fetch(`/jobs/${j.id}?force=true`, { method: 'DELETE' });
      }
      if (!r.ok && r.status !== 204) { toast((await r.json().catch(() => ({}))).detail || T('erro'), 'err'); return; }
      if (selectedJob && selectedJob.id === j.id) closeDetail();
      refreshJobs();
    };
    grid.appendChild(card);
  }
}
document.querySelectorAll('.home-filters [data-filter]').forEach(b => b.addEventListener('click', () => {
  jobFilter = b.dataset.filter;
  document.querySelectorAll('.home-filters [data-filter]').forEach(x => x.classList.toggle('active', x === b));
  renderJobCards();
}));
document.getElementById('jobSearch').addEventListener('input', renderJobCards);

// The home page (the project cards, the notices, what's new) is only drawn while it
// is on screen: every 5 s this ran with a project open — redrawing a hidden page —
// and not at all while the music plays. closeDetail draws it when it comes back.
function homeShown() { return document.getElementById('detailOverlay').hidden; }
async function refreshJobs() {
  if (audioIsPlaying() && !homeShown()) return;  // nothing on screen needs it
  try {
    jobsCache = await getJSON('/jobs');
  } catch {
    return;  // the offline banner already says why; don't blank the cards
  }
  jobsLoaded = true;
  if (!homeShown()) return;
  perfTask('refreshJobs', () => { renderJobCards(); renderHomeNotices(); });
  checkWhatsNew();
}

// The project view's top bar: title, and a line with artist/album/year and
// the actions on the song's details.
function renderDetailHead(j) {
  const bits = [j.artist, j.album, j.year].filter(Boolean).map(esc).join(' · ');
  document.getElementById('detailHead').innerHTML =
    `<div class="pv-title">${esc(j.title)}</div>
     <div class="pv-sub"><span>${bits}</span>
       <button type="button" onclick="openMetaEdit()" title="${T('Editar título, artista, álbum, ano')}">${icon('edit')}${T('Editar info')}</button>
       ${j.rebuilt_from ? `<button type="button" onclick="selectJob('${j.rebuilt_from}')" title="${T('Abrir a versão de onde esta foi reconstruída — a anterior nunca é apagada')}">${icon('undo')}${T('Versão anterior')}</button>` : ''}
     </div>`;
}
// The chip beside the title while a project builds or failed: what is going on.
// Clicking it opens the Exportar page, where the build's progress and errors are.
// A built project shows its next step instead (renderNextStep).
function setStatusChip(kind, text, ico) {
  const chip = document.getElementById('pvStatusChip');
  chip.className = `pv-chip ${kind}`;
  chip.innerHTML = `${icon(ico)}${esc(text)}`;
  chip.title = text;
  chip.hidden = false;
  nextStepState = null;
  document.getElementById('nextStepMore').hidden = true;
  document.getElementById('nextStepMenu').hidden = true;
}

// ── "Próximo passo": one thing to do next, in the project's top bar ──────────
// It replaces the old "Falta: …" chip ("a aplicação é confusa … não sabem o que
// fazer", 2026-11-27). Four steps in order: sync (the chart against the
// recording, every track marked), tones and cover (optional), install in the game.
// A step is done by what the project says (JobOut), or skipped by the user
// (PATCH /skipped-steps — the sync can never be skipped). Something that keeps the
// game from reading the song (the checklist's red rows: no Wwise, a broken PSARC)
// comes before any step. A click goes to the step's page; the arrow lists them all.
const PROJECT_STEPS = [
  { key: 'sync', label: () => T('Sincronizar com a gravação'), short: () => T('sincronizar') },
  { key: 'tones', label: () => T('Escolher os tons'), short: () => T('tons (opcional)'), optional: true },
  { key: 'cover', label: () => T('Pôr uma capa'), short: () => T('capa (opcional)'), optional: true },
  { key: 'install', label: () => T('Instalar no jogo'), short: () => T('instalar no jogo'), skippable: true },
];
function projectSteps(j) {
  const skipped = new Set(j.skipped_steps || []);
  const done = {
    sync: j.source_type !== 'gp' || j.sync_source === 'confirmed',
    tones: !!j.has_tones,
    cover: !!j.cover_art,
    install: j.in_game === 'this',
  };
  return PROJECT_STEPS.map(d => ({
    key: d.key, label: d.label(), short: d.short(), optional: !!d.optional,
    skippable: !!(d.optional || d.skippable), done: done[d.key],
    skipped: !done[d.key] && skipped.has(d.key),
  }));
}
const currentStep = steps => steps.find(s => !s.done && !s.skipped) || null;
let nextStepState = null;  // {job, steps, cur, blocker} of the project on screen
function stepDots(steps, cur) {
  return '<span class="step-dots" aria-hidden="true">' + steps.map(s =>
    `<span class="${s === cur ? 'cur' : s.done ? 'done' : s.skipped ? 'skip' : 'todo'}"></span>`).join('') + '</span>';
}
function renderNextStep(j, blocker) {
  const chip = document.getElementById('pvStatusChip');
  const steps = projectSteps(j);
  const cur = currentStep(steps);
  nextStepState = { job: j.id, steps, cur, blocker };
  if (blocker) {
    chip.className = 'pv-chip step err';
    chip.innerHTML = `${icon(blocker.ico || 'alert')}<span class="step-txt"><span class="step-name">${esc(blocker.title)}</span></span>`;
    chip.title = blocker.note || blocker.title;
  } else if (!cur) {
    chip.className = 'pv-chip step ok';
    chip.innerHTML = `${icon('check')}<span class="step-txt"><span class="step-name">${T('Pronto a jogar')}</span></span>`;
    chip.title = T('Todos os passos feitos: a música está no jogo.');
  } else {
    const i = steps.indexOf(cur) + 1;
    chip.className = `pv-chip step ${cur.optional ? 'opt' : 'now'}`;
    chip.innerHTML = `<span class="step-txt"><span class="step-k">${T('Próximo passo {i} de {n}', { i, n: steps.length })}` +
      `${cur.optional ? ` · ${T('opcional')}` : ''}</span><span class="step-name">${esc(cur.label)}</span></span>${stepDots(steps, cur)}`;
    chip.title = T('Próximo passo: {step}. Clica para ir lá; a seta mostra o caminho todo.', { step: cur.label });
  }
  chip.hidden = false;
  document.getElementById('nextStepMore').hidden = false;
  renderNextStepMenu();
}
function renderNextStepMenu() {
  const menu = document.getElementById('nextStepMenu');
  const st = nextStepState;
  if (!st) { menu.innerHTML = ''; return; }
  let html = `<div class="dd-cap">${T('O caminho deste projeto')}</div>`;
  if (st.blocker) {
    html += `<div class="ns-block">${icon('alert')}<span><b>${esc(st.blocker.title)}</b>` +
      `${st.blocker.note ? `<span>${esc(st.blocker.note.slice(0, 300))}</span>` : ''}</span></div>`;
  }
  st.steps.forEach((s, i) => {
    const state = s === st.cur ? 'cur' : s.done ? 'done' : s.skipped ? 'skip' : 'todo';
    const what = s.done ? T('Feito') : s.skipped ? T('Saltado') : s === st.cur ? T('Agora') : T('Depois');
    const acts = [`<button type="button" class="secondary" data-step-go="${s.key}">${T('Ir')}</button>`];
    if (s.skipped) acts.push(`<button type="button" class="secondary" data-step-skip="${s.key}" data-skip="0">${T('Retomar')}</button>`);
    else if (s.skippable && !s.done) acts.push(`<button type="button" class="secondary" data-step-skip="${s.key}" data-skip="1">${s.key === 'install' ? T('Já tratei disto') : T('Saltar')}</button>`);
    html += `<div class="ns-row ${state}"><span class="ns-num">${s.done ? icon('check') : i + 1}</span>` +
      `<span class="ns-txt"><b>${esc(s.label)}</b><span>${what}${s.optional ? ` · ${T('opcional')}` : ''}</span></span>` +
      `<span class="ns-acts">${acts.join('')}</span></div>`;
  });
  menu.innerHTML = html;
}
function closeNextStepMenu() {
  document.getElementById('nextStepMenu').hidden = true;
  document.getElementById('nextStepMore').setAttribute('aria-expanded', 'false');
}
function flashCard(id) {
  const card = document.getElementById(id);
  if (!card || card.hidden) return;
  card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  card.classList.add('guide-flash');
  setTimeout(() => card.classList.remove('guide-flash'), 1500);
}
function goToStep(key) {
  if (key === 'sync') {
    showSection('partitura');
    showInspector('sync');
    flashCard(uiSimple ? 'syncGuide' : 'syncStateCard');
  } else if (key === 'tones') showSection('tons');
  else if (key === 'cover') showSection('capa');
  else { showSection('exportar'); flashCard('installRow'); }
}
async function setStepSkipped(key, skip) {
  const j = selectedJob;
  if (!j) return;
  const steps = new Set(j.skipped_steps || []);
  if (skip) steps.add(key); else steps.delete(key);
  try {
    const out = await getJSON(`/jobs/${j.id}/skipped-steps`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ steps: [...steps] }) });
    if (selectedJob !== j) return;
    j.skipped_steps = out.skipped_steps;
    renderCompleteness(j);
    refreshJobs();
  } catch (e) {
    toast(T('Não foi possível guardar: {m}', { m: e.message }));
  }
}
document.getElementById('pvStatusChip').addEventListener('click', () => {
  const st = nextStepState;
  if (!st || !selectedJob || st.job !== selectedJob.id) { showSection('exportar'); return; }
  if (st.blocker) {
    if (st.blocker.act && COMPLETE_ACTIONS[st.blocker.act]) COMPLETE_ACTIONS[st.blocker.act]();
    else showSection('exportar');
  } else if (st.cur) goToStep(st.cur.key);
  else showSection('exportar');
});
document.getElementById('nextStepMenu').addEventListener('click', e => {
  const go = e.target.closest('[data-step-go]');
  if (go) { closeNextStepMenu(); goToStep(go.dataset.stepGo); return; }
  const skip = e.target.closest('[data-step-skip]');
  if (skip) setStepSkipped(skip.dataset.stepSkip, skip.dataset.skip === '1');
});
let sectionShownFor = null;  // the job whose first "ready" view opened Partitura

// The project the user asked to see. A poll (or a slow first load) for another
// one that answers after the user moved on, or closed the project, must not
// reopen it, take over selectedJob or re-arm its own poll.
let openJobId = null;

// The build's stages, as the worker names them, in the user's words.
function stageLabel(stage) {
  return {
    ingest: T('Receber os ficheiros'),
    normalize: T('Preparar o áudio'),
    parse_gp: T('Ler a partitura'),
    build_arrangements: T('Construir os arranjos'),
    lyrics: T('Letra'),
    package: T('Criar o PSARC e o bundle'),
  }[stage] || stage;
}

// The progress card on the Exportar page: what is happening, one bar, and the
// steps — done ones ticked, the running one turning, the one it failed on red.
function renderBuildProgress(j) {
  const bar = document.getElementById('stagesBar');
  const stages = j.stages || [];
  const n = stages.length;
  const idx = stages.indexOf(j.stage);
  const done = j.status === 'completed';
  const failed = j.status === 'failed';
  const running = j.status === 'running';
  const state = done ? 'done' : failed ? 'fail' : running ? 'run' : 'wait';
  const doneCount = done ? n : Math.max(0, idx);
  const pct = n ? (done ? 100 : Math.round(100 * (doneCount + (running && idx >= 0 ? 0.5 : 0)) / n)) : 0;
  const current = idx >= 0 ? stageLabel(stages[idx]) : '';
  const title = done ? T('Construção concluída')
    : failed ? (current ? T('Falhou em: {stage}', { stage: current }) : T('A construção falhou'))
    : running ? (current || T('A construir…'))
    : T('Na fila…');
  const ico = done ? 'check' : failed ? 'x' : 'clock';
  const sub = done ? T('{n} de {n} passos', { n })
    : running && idx >= 0 ? T('Passo {i} de {n}', { i: idx + 1, n })
    : '';
  bar.className = `stages is-${state}`;
  bar.innerHTML =
    `<div class="bp-head"><div class="bp-title">${icon(ico)}<span>${esc(title)}</span></div>` +
    `<div class="bp-sub">${esc(sub)}${sub ? ' · ' : ''}${pct}%</div></div>` +
    `<div class="bp-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${esc(T('Progresso da construção'))}">` +
    `<div class="bp-fill" style="width:${pct}%"></div></div>` +
    `<ol class="bp-steps" style="--n:${n}">` + stages.map((s, i) => {
      const cls = done || i < idx ? 'done'
        : i === idx && running ? 'now'
        : i === idx && failed ? 'fail' : '';
      const mark = cls === 'done' ? icon('check') : cls === 'fail' ? icon('x') : String(i + 1);
      return `<li class="bp-step ${cls}"${cls === 'now' ? ' aria-current="step"' : ''}>` +
        `<span class="bp-dot">${mark}</span><span class="bp-label">${esc(stageLabel(s))}</span></li>`;
    }).join('') + '</ol>';
}

async function selectJob(id, { poll = false, force = false } = {}) {
  if (!poll) openJobId = id;
  else if (openJobId !== id) return;
  let j;
  try {
    j = await getJSON(`/jobs/${id}`);
  } catch (err) {
    if (openJobId !== id) return;
    // Keep the poll alive across a blip: the banner already says the server is
    // unreachable, and dropping the timer here would leave a job that finished
    // meanwhile stuck showing "running" until the user clicks something.
    if (poll) { clearTimeout(pollTimer); pollTimer = setTimeout(() => selectJob(id, { poll }), 2500); }
    else toast(T('não foi possível abrir o projeto: {msg}', { msg: err.message }), 'err');
    return;
  }
  if (openJobId !== id) return;
  selectedJob = j;
  maybeDropPrevious(j);
  document.getElementById('detailOverlay').hidden = false;
  renderDetailHead(j);

  renderBuildProgress(j);

  // An error stays in plain sight; the pipeline's technical warnings fold
  // into one line, so they no longer push everything else down the page.
  const warns = j.warnings || [];
  document.getElementById('warnings').innerHTML =
    (j.files_missing ? `<div class="errbox">${icon('alert')} <b>${T('Os ficheiros deste projeto já não estão no disco.')}</b> ` +
      `${T('Estavam em {path}, e essa pasta foi apagada ou esvaziada. Se tens uma cópia, repõe-na lá e volta a abrir o RockForge; senão, cria o projeto de novo a partir do ficheiro Guitar Pro e da gravação.', { path: esc(j.files_dir || '') })}</div>` : '') +
    (j.error ? `<div class="errbox">${icon('x')} ${esc(j.error)}</div>` : '') +
    (warns.length
      ? `<details class="pv-warn"><summary>${warns.length === 1 ? T('1 aviso técnico') : T('{n} avisos técnicos', { n: warns.length })}</summary>` +
        warns.map(w => `<div class="warnbox">${esc(w)}</div>`).join('') + '</details>'
      : '');

  if (j.status === 'completed' && j.bundle_available) renderCompleteness(j);
  else {
    renderCompleteness(j);
    if (j.status === 'failed') setStatusChip('err', T('Falhou'), 'x');
    else if (j.files_missing) setStatusChip('err', T('Ficheiros em falta'), 'alert');
    else if (j.status === 'completed') setStatusChip('warn', T('Concluído sem ficheiros'), 'alert');
    else setStatusChip('run', j.status === 'pending' ? T('Na fila…')
      : `${T('A construir…')}${j.stage ? ` ${stageLabel(j.stage)}` : ''}`, 'clock');
  }

  const dl = document.getElementById('downloads');
  dl.innerHTML = '';
  if (j.psarc_available)
    dl.innerHTML += `<a class="dl-card" href="/jobs/${j.id}/psarc">${icon('gamepad')}<b>${T('PSARC para o jogo')}</b><span>${T('pronto a copiar para a pasta dlc do Rocksmith')}</span></a>`;
  if (j.bundle_available)
    dl.innerHTML += `<a class="dl-card" data-adv href="/jobs/${j.id}/bundle">${icon('package')}<b>${T('Bundle DLC Builder')}</b><span>${T('XML, áudio e projeto .rs2dlc para abrir no DLC Builder')}</span></a>`;
  if (j.bundle_available && !j.psarc_available) dl.innerHTML += `<span class="meta">${T('PSARC requer Wwise — ver README')}</span>`;
  if (!j.bundle_available) dl.innerHTML = '<span class="meta">' + (j.files_missing
    ? T('Os ficheiros deste projeto já não estão no disco.')
    : T('Os ficheiros aparecem aqui quando a construção terminar.')) + '</span>';
  renderInstallRow(j);
  renderProjectExport(j);
  document.getElementById('noteCountsInfo').textContent =
    T('Notas por pista: {list}', { list: Object.entries(j.note_counts || {}).map(([k, v]) => `${k} ${v}`).join(' · ') || '—' });

  // A job that is still building (or failed) only has its Exportar page.
  const ready = j.status === 'completed' && j.bundle_available;
  if (!ready) { setReviewReady(false); showSection('exportar'); }
  else if (sectionShownFor !== j.id) showSection('partitura');
  sectionShownFor = ready ? j.id : null;

  loadCoverArt(j);

  document.getElementById('muteChk').checked = j.import_mutes !== false;
  document.getElementById('ddChk').checked = j.dynamic_difficulty !== false;
  document.getElementById('arpChk').checked = j.broken_chords !== false;
  document.getElementById('smoothBarChk').checked = !!j.smooth_bar_times;
  document.getElementById('smoothBarRow').hidden = !j.video_bar_times;
  renderBackingRow();
  if (j.status === 'completed' && j.bundle_available) {
    // Load arrangements (heavy: decodes the full recording, resets the audio
    // <src>) only ONCE per job. Re-running it on every status poll would reset
    // au.src — stopping playback — and null wavePeaks, making the waveform
    // flicker. force=true is used after a rebuild, when the chart did change.
    if (force || arrangementsLoadedFor !== id) {
      arrangementsLoadedFor = id;
      try {
        await loadArrangements(id);
      } catch (e) {
        arrangementsLoadedFor = null;  // allow a retry on the next click
        toast(T('erro a carregar arranjos: {msg}', { msg: (e && e.message) || e }));
      }
    }
  } else {
    arrangementsLoadedFor = null;
    setReviewReady(false);
    clearInterval(lyricsPollTimer);
    lyricsEvents = [];
    lyricsBuilt = '[]';
  }

  // Re-arm with setTimeout (not setInterval): the next poll is scheduled only
  // after this one finishes, so a slow render can't stack overlapping calls.
  if (openJobId !== id) return;
  clearTimeout(pollTimer);
  if (j.status === 'pending' || j.status === 'running')
    pollTimer = setTimeout(() => selectJob(id, { poll: true }), 2500);
  refreshJobs();
}

// A response that arrives after the user opened another project belongs to the
// old one: applied, it put project A's charts, lyrics, tones or recording into
// project B (and B's "Aplicar e reconstruir" then sent A's).
function staleFor(id) { return !selectedJob || selectedJob.id !== id; }

async function loadArrangements(id) {
  if (tapState && tapState.mode === 'attacks') finishMarkedRun();  // saved on the version it was marked on
  tapState = null;
  renderTapUi();
  stopPendingHistory();
  if (arrangementsLoadedFor !== id) practiceResults = new Map();  // another project's notes
  clearLoop(false);  // a loop belongs to the recording it was set on  // the previous version's steps do not apply to this one
  const fetched = await getJSON(`/jobs/${id}/arrangements`);
  if (staleFor(id)) return;
  arrangements = fetched;
  hw3dForgetSng();
  autoPlacedByKind = {};
  syncAnchorsByKind = {};  // fresh pending corrections per arrangement
  tonesReadyFor = null;
  stopWwiseWait();
  tempoScaleByKind = {};
  resetLyricFollow();
  // Seed the pending note edits from the ones ALREADY COMMITTED for each
  // arrangement, instead of starting empty. applyAll() always sends the whole
  // dict, so starting empty meant a rebuild for any unrelated reason (a tuning
  // change, say) sent {} and the backend — which REPLACES the stored value —
  // silently erased every note edit the user had applied.
  noteOverridesByKind = {};
  for (const a of arrangements) {
    if (a.note_overrides && a.note_overrides.length) {
      noteOverridesByKind[a.kind] = a.note_overrides.map(o => ({ ...o }));
    }
  }
  // Snapshot of what is ALREADY built, so "pendente" means changed-since-build
  // rather than "this job has note edits" (which it now legitimately does).
  noteOverridesBuilt = JSON.stringify(noteOverridesByKind);
  fhpByKind = {};
  for (const a of arrangements) {
    if (a.hand_positions_edited) fhpByKind[a.kind] = (a.hand_positions || []).map(h => ({ time: h.time, fret: h.fret, width: h.width }));
  }
  fhpBuilt = JSON.stringify(fhpByKind);
  markedByKind = {};
  markedSaved = {};
  markedUndo = [];
  for (const a of arrangements) {
    if (a.marked_attacks && a.marked_attacks.length) markedByKind[a.kind] = a.marked_attacks.slice();
    markedSaved[a.kind] = JSON.stringify(a.marked_attacks || []);
  }
  closeFhpPopup();
  noteClipboard = [];  // avoid pasting a previous song's notes into this one
  resetAttacks();  // they were measured on another project's recording
  noteDeleteUndo = null;
  syncAnchors = [];
  selectedTimes = new Set();
  currentArr = 0;  // reset before initSync redraws, so a stale index can't go out of range
  wavePeaks = null; waveDuration = 0;
  stopPlayback(); playBuffer = null; playGain = null; pausedAt = 0;
  if (!arrangements.length) return;
  setReviewReady(true);
  const a0 = arrangements[0];
  // The recording's own deviation, not the chart's: a bass written an octave up
  // at A220 (the low-tuning fix) carries CentOffset -1200 in its XML, and sending
  // that back as the recording's offset was refused (GitHub issue #9).
  const cents0 = recordingCents(a0);
  centOffsetLive = cents0;
  songSections = (a0.sections || []).map(s => ({ time: s.time, name: s.name }));
  sectionsTouched = false;
  sectionsEdited = !!a0.sections_edited;
  document.getElementById('tuningInfo').innerHTML =
    `<p class="meta">${T('offsets: [{offsets}] · desvio: <span id="centOffsetVal">{cents}</span> cents · BPM médio: {bpm}', { offsets: a0.tuning_offsets.join(', '), cents: cents0.toFixed(1), bpm: a0.average_bpm.toFixed(1) })}</p>`;
  centOffsetBuilt = cents0;
  document.getElementById('centOffsetInput').value = cents0.toFixed(1);
  document.getElementById('detectTuningInfo').textContent = '';
  document.getElementById('arrTabs').innerHTML = arrangements.map((a, i) =>
    `<button type="button" class="${i ? '' : 'active'}" onclick="showArr(${i})"></button>`).join('');
  updateArrTabs();
  document.getElementById('applyToAllLabel').style.display = arrangements.length > 1 ? '' : 'none';
  document.getElementById('applyToAllChk').checked = false;
  initSync(selectedJob);
  showArr(0);
  if (hw3dOn) setHw3d(true);  // remembered on: open the highway on this project too
  document.getElementById('tabwrap').scrollLeft = 0;
  renderSectionsList();
  updateClipboardInfo();
  updateSelectionInfo();
  try {
    await loadLyrics(id);
    await loadTones(id);
  } finally {
    if (!staleFor(id)) { tonesReadyFor = id; renderAllCharts(); }
  }
  if (staleFor(id)) return;
  startPendingHistory();
  // Resume polling if tone detection is in progress.
  if (selectedJob && selectedJob.tone_detection_status === 'detecting') {
    document.getElementById('toneDetectionWrap').style.display = '';
    pollToneDetection();
  }
}

// String colors low E -> high e: red, yellow, blue, orange, green, purple.
const STRING_COLORS = ['#e6483c', '#f5dc3c', '#3f9bdc', '#f0973c', '#5cc24a', '#b56cdc'];
// Note names, so the staff can label each string with its REAL pitch =
// STD_TUNING_MIDI + the arrangement's tuning offset (e.g. Drop C# shows
// C# G# C# F# A# D# instead of E A D G B e).
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
function stringLabel(str, offsets) {
  const off = (offsets && offsets[str] != null) ? offsets[str] : 0;
  const midi = STD_TUNING_MIDI[str] + off;
  return NOTE_NAMES[((midi % 12) + 12) % 12];
}

// Short on-tab labels for each technique (fallback / tooltip text).
const TECH_ABBR = {
  bend: 'B', hammerOn: 'H', pullOff: 'P', slide: 'S', harmonic: 'HA',
  palmMute: 'PM', vibrato: 'V', tap: 'T', slap: 'SL', pluck: 'PO', accent: 'A',
};

// Graphical tab-notation glyphs drawn above a note for its techniques.
// Expressive techniques get a real symbol (bend arrow, vibrato wave, slide
// line, hammer/pull slur, harmonic diamond); the rest fall back to a short
// text badge. Each glyph is authored around a local origin (0,0) that sits
// just above the note and extends upward (negative y).
// Bend and vibrato are NOT here: they're drawn at the note itself (bend = a
// rising curved arrow from the note; vibrato = a wavy sustain line), not as a
// small glyph above it.
const TECH_GLYPH = {
  slide: '<line x1="-6" y1="0" x2="6" y2="-8" stroke="#fff" stroke-width="1.6"/>',
  harmonic: '<path d="M0,-11 L5,-5 L0,1 L-5,-5 Z" fill="none" stroke="#fff" stroke-width="1.4"/>',
  hammerOn: '<path d="M-6,-2 q6,-6 12,0" fill="none" stroke="#fff" stroke-width="1.4"/><text x="0" y="-8" fill="#fff" font-size="8" font-weight="700" text-anchor="middle">h</text>',
  pullOff: '<path d="M-6,-2 q6,-6 12,0" fill="none" stroke="#fff" stroke-width="1.4"/><text x="0" y="-8" fill="#fff" font-size="8" font-weight="700" text-anchor="middle">p</text>',
};
const TECH_TEXT = {
  palmMute: 'P.M.', tap: 'T', slap: 'SL', pluck: 'PO', accent: '›', pinchHarmonic: 'P.H.', tremolo: 'T.P.',
};

function techGlyphs(techs, cx, topY) {
  const slot = 15, n = techs.length;
  let out = '';
  techs.forEach((t, i) => {
    const gx = cx - (n - 1) * slot / 2 + i * slot;
    const body = TECH_GLYPH[t]
      || `<text x="0" y="-2" fill="#fff" font-size="9" font-weight="700" text-anchor="middle">${TECH_TEXT[t] || TECH_ABBR[t] || t}</text>`;
    out += `<g transform="translate(${gx},${topY})">${body}</g>`;
  });
  return out;
}

// A vibrato note's held time is drawn as a wave (the sustain line itself
// oscillating) instead of a straight bar — the standard vibrato notation.
// Path of alternating half-wavelength bumps from (x,y) rightwards over width w.
function sustainWave(x, y, w) {
  const amp = 4, half = 6;
  let d = `M${x.toFixed(1)},${y}`, cur = x, up = true;
  while (cur < x + w - 0.5) {
    const nx = Math.min(cur + half, x + w);
    const mid = (cur + nx) / 2;
    d += ` Q${mid.toFixed(1)},${(y + (up ? -amp : amp)).toFixed(1)} ${nx.toFixed(1)},${y}`;
    cur = nx; up = !up;
  }
  return d;
}

// Bend magnitude → tab label (semitones: 1=½, 2=full/whole step, 3=1½…).
function bendLabel(semis) {
  if (!semis) return '';
  if (semis === 1) return '½';
  if (semis === 2) return 'full';
  return `${Math.floor(semis / 2)}${semis % 2 ? '½' : ''}`;
}

// Bend: a near-vertical arrow rising from the note, curving right near the top,
// with the bend amount ("full", "½", …) above the arrowhead — the standard
// Guitar-Pro/tab bend notation. Rises in fixed px so it reads at any zoom.
function bendArrow(x, y, r, label) {
  const x0 = x, y0 = y - r + 2;          // start just inside the note's top
  const rise = 30, tipX = x + 9, tipY = y0 - rise;
  let out = `<path d="M${x0},${y0} C${x0},${(y0 - rise * 0.6).toFixed(1)} ${tipX},${(y0 - rise * 0.5).toFixed(1)} ${tipX},${tipY + 5}" fill="none" stroke="#fff" stroke-width="2"/>`;
  out += `<path d="M${tipX - 4},${tipY + 6} L${tipX},${tipY} L${tipX + 4},${tipY + 6} Z" fill="#fff"/>`;
  if (label) out += `<text x="${tipX}" y="${tipY - 3}" fill="#fff" font-size="10" font-weight="700" text-anchor="middle">${label}</text>`;
  return out;
}

// The bend's shape along the tail (GitHub issue #21): a teal line that rises
// as the string is bent and comes back down when it is released, read from
// the note's curve — when it starts to rise, how long it is held up.
function bendCurveSvg(x, y, susW, n) {
  const peak = n.bend_semitones || 0;
  if (!(peak > 0)) return '';
  const d = bendDur(n.sustain);
  let curve = (Array.isArray(n.bend_curve) && n.bend_curve.length ? n.bend_curve : [[d, peak]])
    .map(([t, st]) => [Math.min(1, Math.max(0, t / d)), st]);
  if (curve[0][0] > 0) curve = [[0, 0], ...curve];
  if (curve[curve.length - 1][0] < 1) curve.push([1, curve[curve.length - 1][1]]);
  const H = 11, top = y - 7;
  const pts = curve.map(([f, st]) => `${(x + f * susW).toFixed(1)},${(top - (st / Math.max(peak, 1)) * H).toFixed(1)}`);
  return `<polyline points="${pts.join(' ')}" fill="none" stroke="#3ddcc4" stroke-width="2" stroke-linejoin="round"><title>${esc(T('Forma do bend'))}</title></polyline>`;
}

// ---- The score's legend: every mark the score draws, drawn the same way ----
// Each swatch is a small SVG in the score's own units (viewBox 60×36), so it
// looks like what it explains. Shown by the "Legenda" switch under the score
// and by the score's ⓘ; the attacks card shows its own four.
function legendItem(svg, text) {
  return `<div class="lg-item"><svg class="lg-sw" viewBox="0 0 60 36" aria-hidden="true">${svg}</svg><span>${text}</span></div>`;
}
function legendNote(x, y, fret, color, chord = false) {
  return (chord
    ? `<rect x="${x - 13}" y="${y - 13}" width="26" height="26" rx="4" fill="${color}"/>`
    : `<circle cx="${x}" cy="${y}" r="13" fill="${color}"/>`)
    + `<text x="${x}" y="${y + 5}" fill="#14151a" font-size="14" font-weight="700" text-anchor="middle">${fret}</text>`;
}
const LG_BLUE = '#3f9bdc';
function practiceLegendItems() {
  const chordSw = (stroke, dash = '') => `<rect x="24" y="4" width="12" height="12" rx="3" fill="${LG_BLUE}"/><rect x="24" y="20" width="12" height="12" rx="3" fill="#ffd23f"/>`
    + `<rect x="18" y="1" width="24" height="34" rx="6" fill="none" stroke="${stroke}" stroke-width="2.5"${dash}/>`;
  const ring = (stroke, w, dash = '') => `<circle cx="30" cy="22" r="17" fill="none" stroke="${stroke}" stroke-width="${w}"${dash}/>`;
  return [
    legendItem(legendNote(30, 22, 5, LG_BLUE) + ring('#3fdc8a', 3), T('Tocada certa e a tempo')),
    legendItem(legendNote(30, 22, 5, LG_BLUE) + ring('#ffd479', 3) + '<text x="52" y="10" fill="#ffd479" font-size="11" font-weight="700" text-anchor="middle">+76</text>',
      T('Certa, mas cedo (−) ou tarde (+), em ms')),
    legendItem(legendNote(30, 22, 5, LG_BLUE) + ring('#ff5a5f', 3) + '<text x="52" y="10" fill="#ff5a5f" font-size="11" font-weight="700" text-anchor="middle">C#3</text>',
      T('Nota errada (e a que se ouviu)')),
    legendItem(legendNote(30, 22, 5, LG_BLUE) + ring('#ff5a5f', 2.5, ' stroke-dasharray="4,3"'), T('Falhada: não se ouviu')),
    legendItem(chordSw('#3fdc8a'), T('Acorde certo e a tempo (amarelo: cedo ou tarde)')),
    legendItem(chordSw('#ff5a5f') + '<rect x="21" y="18" width="18" height="18" rx="4" fill="none" stroke="#ff5a5f" stroke-width="2.5"/><text x="44" y="31" fill="#ff5a5f" font-size="10" font-weight="700">4?</text>',
      T('Acorde errado: a corda marcada estava noutro traste')),
    legendItem(chordSw('#3fdc8a') + '<rect x="21" y="18" width="18" height="18" rx="4" fill="none" stroke="#ff5a5f" stroke-width="2" stroke-dasharray="3,2"/>',
      T('Uma corda do acorde não se ouviu')),
    legendItem(chordSw('#ff5a5f', ' stroke-dasharray="5,4"'), T('Acorde falhado: não se ouviu o ataque')),
  ];
}
function legendGroup(title, items) {
  return `<div class="lg-group"><div class="lg-title">${title}</div><div class="lg-items">${items.join('')}</div></div>`;
}
function attacksLegendItems() {
  const note = legendNote(30, 27, 5, LG_BLUE);
  return [
    legendItem(`<line x1="30" y1="2" x2="30" y2="13" stroke="#5ec8f2" stroke-width="3"/>${legendNote(30, 27, 5, LG_BLUE)}`,
      T('Ataque ouvido na gravação que bate com uma nota (mais alto = mais forte)')),
    legendItem(`<line x1="30" y1="8" x2="30" y2="13" stroke="#5ec8f2" stroke-width="3" opacity=".35"/>`,
      T('Ataque fraco sem nota (outra guitarra, ruído) — não conta como diferença')),
    legendItem(`<line x1="30" y1="13" x2="30" y2="36" stroke="#ff9f43" stroke-width="1.5" stroke-dasharray="3,4" opacity=".6"/><line x1="30" y1="0" x2="30" y2="13" stroke="#ff9f43" stroke-width="3.5"/>`,
      T('Ataque forte na gravação sem nota na partitura: falta uma nota, ou está noutro sítio?')),
    legendItem(`<line x1="30" y1="13" x2="30" y2="36" stroke="#ff9f43" stroke-width="1.5" stroke-dasharray="1,4" opacity=".7"/><circle cx="30" cy="7" r="5" fill="none" stroke="#ff9f43" stroke-width="2.5"/>${note}`,
      T('Bola laranja: nota sem ataque perto na gravação — nota a mais, ou fora de tempo?')),
  ];
}
function scoreLegendHtml() {
  const c = STRING_COLORS;
  const strings = c.map((col, i) => `<span style="color:${col}">${['E', 'A', 'D', 'G', 'B', 'e'][i]}</span>`).join(' ');
  const notes = [
    legendItem(legendNote(30, 18, 5, LG_BLUE), T('Nota. A cor é a corda, como no Rocksmith ({cordas}, do grave para o agudo); o número é o traste.', { cordas: strings })),
    legendItem(`${legendNote(20, 18, 7, c[2], true)}${legendNote(44, 18, 5, c[1], true)}`, T('Nota de um acorde (quadrada); o nome do acorde aparece por baixo da pauta')),
    legendItem(`${legendNote(30, 18, 5, LG_BLUE)}<circle cx="30" cy="18" r="13" fill="none" stroke="#fff" stroke-width="2.5" stroke-dasharray="3,3"/><text x="30" y="4" fill="#fff" font-size="9" font-weight="700" text-anchor="middle">PM</text>`,
      T('Nota com técnica (contorno tracejado branco); a sigla por cima diz qual — passa o cursor sobre a nota para ver todas')),
    legendItem(legendNote(30, 18, 'X', LG_BLUE), T('X: nota abafada (dead note) — no jogo, essa corda toca-se abafada; o traste vê-se ao passar o cursor')),
    legendItem(`<rect x="12" y="15" width="44" height="6" fill="${LG_BLUE}" opacity=".4" rx="3"/>${legendNote(12, 18, 5, LG_BLUE)}`, T('Cauda: a nota fica a soar (sustain)')),
    legendItem(`<path d="${sustainWave(12, 18, 44)}" fill="none" stroke="${LG_BLUE}" stroke-width="2.5" opacity=".8"/>${legendNote(12, 18, 5, LG_BLUE)}`, T('Cauda ondulada: vibrato')),
    legendItem(`<path d="M20,7 Q36,-6 52,7" fill="none" stroke="${LG_BLUE}" stroke-width="2"/>${legendNote(12, 22, 5, LG_BLUE)}`, T('Arco: ligada à nota seguinte, sem nova palhetada')),
    legendItem(`${legendNote(24, 26, 7, c[3])}${bendArrow(24, 26, 13, '½')}`, T('Seta: bend, com quanto sobe (½ = meio tom, full = um tom)')),
    legendItem(`<polyline points="6,26 18,26 28,12 42,12 54,26" fill="none" stroke="#3ddcc4" stroke-width="2.5" stroke-linejoin="round"/>`, T('Linha verde-azulada sobre a cauda: a forma do bend — quando sobe, quanto tempo fica no alto, quando volta')),
    legendItem(`${legendNote(30, 18, 5, LG_BLUE)}<circle cx="30" cy="18" r="16" fill="none" stroke="#3ddcc4" stroke-width="1.5" stroke-dasharray="2,2"/>`, T('Anel tracejado verde-água: nota editada, ainda por aplicar ("Aplicar e reconstruir")')),
    legendItem(`${legendNote(30, 18, 9, LG_BLUE)}<circle cx="30" cy="18" r="17" fill="none" stroke="#e6483c" stroke-width="2"/>`, T('Anel vermelho: fora da posição da mão que escolheste')),
    legendItem(`${legendNote(20, 18, 5, LG_BLUE)}<rect x="32" y="11" width="6" height="14" rx="2" fill="${LG_BLUE}" stroke="#fff" stroke-width="1.2"/>`, T('Pega (só em "Editar notas"): arrasta-a para mudar a duração da nota')),
    legendItem(`<path d="M4,30 L4,22 L56,22 L56,30" fill="none" stroke="#ffd479" stroke-width="1.5"/><text x="8" y="16" fill="#ffd479" font-size="11" font-style="italic">arp C</text>`, T('Arpejo: um acorde tocado nota a nota')),
    legendItem(`<path d="M4,30 L4,22 L56,22 L56,30" fill="none" stroke="#ffd479" stroke-width="1.5" stroke-dasharray="5 4" opacity=".5"/><text x="8" y="16" fill="#ffd479" font-size="11" font-style="italic" opacity=".7">C</text>`, T('Notas soltas que formam um acorde (detetado; não vai para o jogo)')),
  ];
  const staff = [
    legendItem(`<line x1="8" y1="2" x2="8" y2="36" stroke="#5a6a8a" stroke-width="1.5"/><text x="11" y="14" font-size="11" font-weight="700"><tspan fill="#7d8aa5">12</tspan><tspan fill="#b58cff" font-size="10"> &#9833;120</tspan></text>`,
      T('Compasso: número e andamento (♩ = batidas por minuto)')),
    legendItem(`<line x1="8" y1="2" x2="8" y2="36" stroke="#5a6a8a" stroke-width="1.5"/><text x="11" y="14" font-size="11" font-weight="700"><tspan fill="#7d8aa5">12</tspan><tspan fill="#f2b84b" font-size="10"> &#9833;112</tspan></text>`,
      T('Andamento a âmbar: mudado por uma correção ainda por aplicar')),
    legendItem(`<line x1="30" y1="2" x2="30" y2="36" stroke="#b58cff" stroke-width="2" stroke-dasharray="3,3"/>`, T('Linha roxa tracejada: o andamento muda aqui no ficheiro Guitar Pro')),
    legendItem(`<line x1="8" y1="2" x2="8" y2="36" stroke="#3ddcc4" stroke-width="2" stroke-dasharray="5,3"/><use href="#i-tag" x="12" y="3" width="12" height="12" style="color:#3ddcc4"/><text x="26" y="13" fill="#3ddcc4" font-size="11" font-weight="700">Riff</text>`,
      T('Secção da música (intro, verso, refrão…)')),
    legendItem(`<line x1="8" y1="0" x2="8" y2="36" stroke="#e0a54a" stroke-width="2" stroke-dasharray="4,2"/><use href="#i-wave" x="12" y="20" width="12" height="12" style="color:#e0a54a"/><text x="26" y="30" fill="#e0a54a" font-size="11" font-weight="700">Clean</text>`,
      T('Mudança de tom (o tom que passa a tocar); arrasta-a para mudar quando entra')),
    legendItem(`<text x="16" y="12" fill="#9aa0ad" font-size="13" text-anchor="middle">love</text><line x1="16" y1="16" x2="16" y2="36" stroke="#454852" stroke-dasharray="2,4"/><text x="44" y="12" fill="#9aa0ad" font-size="13" text-anchor="middle">you</text><line x1="44" y1="16" x2="44" y2="36" stroke="#ffb020" stroke-width="2" opacity=".7"/><text x="50" y="30" fill="#ffb020" font-size="12" font-weight="700">¶</text>`,
      T('Palavra da letra; a linha âmbar com ¶ termina uma linha da letra no jogo')),
    legendItem(`<line x1="12" y1="24" x2="12" y2="36" stroke="#5b6572" stroke-width="1.5"/><line x1="24" y1="24" x2="24" y2="36" stroke="#5b6572" stroke-width="1.5"/><line x1="36" y1="24" x2="36" y2="36" stroke="#5b6572" stroke-width="1.5"/><line x1="48" y1="24" x2="48" y2="36" stroke="#5b6572" stroke-width="1.5"/>`,
      T('Marcas curtas em baixo: a grelha onde as notas encaixam ao arrastar')),
    legendItem(`<line x1="30" y1="0" x2="30" y2="36" stroke="#ff7a45" stroke-width="3"/>`, T('Linha laranja: o cursor de reprodução')),
    legendItem(`<rect x="10" y="0" width="40" height="36" fill="#7c5cff" opacity=".2"/><line x1="10" y1="0" x2="10" y2="36" stroke="#a98bff" stroke-width="1.5" stroke-dasharray="4,3"/><line x1="50" y1="0" x2="50" y2="36" stroke="#a98bff" stroke-width="1.5" stroke-dasharray="4,3"/><text x="13" y="13" fill="#c9b3ff" font-size="12" font-weight="700">A</text><text x="53" y="13" fill="#c9b3ff" font-size="12" font-weight="700">B</text>`,
      T('Faixa roxa A–B: o excerto que se repete')),
  ];
  const sync = [
    legendItem(`<line x1="10" y1="0" x2="10" y2="24" stroke="#22c1c3" stroke-width="1.5" stroke-dasharray="2,4" opacity=".6"/><line x1="44" y1="0" x2="44" y2="24" stroke="#22c1c3" stroke-width="2"/><line x1="10" y1="20" x2="38" y2="20" stroke="#22c1c3" stroke-width="2"/><path d="M36,16 L44,20 L36,24 z" fill="#22c1c3"/><circle cx="44" cy="28" r="8" fill="#22c1c3"/><text x="44" y="32" fill="#08343a" font-size="11" font-weight="700" text-anchor="middle">1</text>`,
      T('Correção de sincronização por aplicar: o número é o da lista; a seta vai de onde a nota estava para onde passa a tocar')),
  ];
  const hand = [
    legendItem(`<rect x="4" y="10" width="52" height="16" rx="3" fill="#1d2129" stroke="#7d8aa5"/><line x1="4" y1="7" x2="4" y2="26" stroke="#7d8aa5" stroke-width="2"/><text x="9" y="22" fill="#7d8aa5" font-size="11" font-weight="700">5–8</text>`,
      T('Posição da mão (cinzento: automática) — a mão fica nos trastes 5 a 8 até à seguinte')),
    legendItem(`<rect x="4" y="10" width="52" height="16" rx="3" fill="#1d2129" stroke="#3ddcc4" stroke-dasharray="3,2"/><line x1="4" y1="7" x2="4" y2="26" stroke="#3ddcc4" stroke-width="2"/><text x="9" y="22" fill="#3ddcc4" font-size="11" font-weight="700">7–10</text>`,
      T('Posição da mão escolhida por ti (verde-água; tracejada enquanto não for aplicada)')),
  ];
  const levels = [
    legendItem(`<rect x="0" y="4" width="60" height="30" fill="#16181e"/><path d="M6 32h3v-6h-3zM12 32h3v-20h-3zM18 32h3v-12h-3zM24 32h3v-8h-3zM36 32h3v-24h-3zM42 32h3v-14h-3zM48 32h3v-9h-3z" fill="${LEVELS_AUDIO_COLOR['']}"/>`,
      T('Barras azuis (verdes para um instrumento separado): os ataques da gravação, cada batida um pico estreito (ou, em "Volume", o nível)')),
    legendItem(`<rect x="0" y="4" width="60" height="30" fill="#16181e"/><path d="M12 32h3v-22h-3zM18 32h3v-15h-3zM24 32h3v-10h-3zM36 32h3v-22h-3zM42 32h3v-15h-3zM48 32h3v-10h-3z" fill="${LEVELS_NOTES_COLOR}"/>`,
      T('Barras âmbar: o som das notas da pista, onde estão desenhadas. Os picos das duas faixas devem cair juntos')),
    legendItem(`<rect x="0" y="8" width="60" height="22" fill="#16181e"/><path d="M8 28h3v-18h-3z" fill="${METRO_COLOR.hit}"/><path d="M22 28h2v-10h-2zM36 28h2v-10h-2z" fill="${METRO_COLOR.hit}"/><path d="M50 28h2v-10h-2z" fill="${METRO_COLOR.off}"/>`,
      T('Faixa do metrónomo (com o metrónomo ligado): um traço por tempo, mais alto no 1.º de cada compasso; verde = há um ataque da faixa de cima nesse tempo, laranja = o ataque mais perto está fora, cinzento = nenhum ataque perto')),
  ];
  const tabs = [
    legendItem(`<rect x="2" y="7" width="56" height="22" rx="5" fill="#2f9e62"/><text x="30" y="22" fill="#07170d" font-size="11" font-weight="700" text-anchor="middle">✓ LEAD</text>`,
      T('Separador verde com ✓: pista que marcaste como sincronizada. O nome é o do jogo (LEAD 2 = o segundo arranjo Lead)')),
  ];
  return `<div class="score-legend-grid">`
    + legendGroup(T('Notas'), notes)
    + legendGroup(T('Pauta'), staff)
    + legendGroup(T('Sincronização'), sync)
    + legendGroup(T('Ataques da gravação (com "Mostrar na partitura")'), attacksLegendItems())
    + legendGroup(T('Ataques marcados por ti ("Marcar a ouvir" → cada ataque)'), markedLegendItems())
    + legendGroup(T('Tocar com a guitarra ("Tocar")'), practiceLegendItems())
    + legendGroup(T('Posição da mão (faixa por baixo da pauta)'), hand)
    + legendGroup(T('Barras de áudio (por cima da pauta)'), levels)
    + legendGroup(T('Pistas'), tabs)
    + `</div>`;
}
// "Barras de áudio" (see renderLevels)
const LEVELS_LANE_H = 46, LEVELS_PAD = 5, LEVELS_DB = 36;  // dB shown below the loudest peak
const LEVELS_AUDIO_COLOR = { '': '#4c9ed9', stem: '#3fb27f' }, LEVELS_NOTES_COLOR = '#e0a54a';
// The metronome lane, under the audio lane while the metronome is on: one mark per beat of the
// chart as drawn, coloured by whether a clear attack of the audio lane falls on it.
const METRO_LANE_H = 30;
const METRO_COLOR = { hit: '#5fd38d', off: '#ffb454', none: '#6b7080' };
let levelsOn = false;
try { levelsOn = localStorage.getItem('rf-levels') === '1'; } catch { /* no storage */ }
let levelsSource = '';      // '' = what is playing, 'mix', or 'stem:<name>'
let levelsKind = 'onset';   // 'onset' = the attacks' strength, 'volume' = the level's peaks
try { if (localStorage.getItem('rf-levels-kind') === 'volume') levelsKind = 'volume'; } catch { /* no storage */ }
let levelsAudio = null;     // a source decoded only for the bars: {key, peaks}
let levelsLoading = '';
let levelStems = [];        // the separated instruments the attack bars can show (the drums too)
let levelStemsFor = null;   // the project levelStems was read for (null while it loads)
// "Duas pistas" (see renderPair)
let pairOn = false;
try { pairOn = localStorage.getItem('rf-pair') === '1'; } catch { /* no storage */ }
let pairKind = null;        // the chart drawn under the score
let pairSel = new Set();    // its selected notes, as pairKey(time, string)
let pairAnchor = null;      // the Shift+click pivot (chart time)
let levelsStemsAsked = new Set();  // projects already asked whether to separate for the bars
let levelsWantStems = null; // the project whose separation the bars asked for
let levelsOnset = null;     // the attack strength of one source: {key, values, hop}
let levelsOnsetLoading = '';
let levelsOnsetFailed = {}; // key → true: measured once and failed, the bars show the volume
let levelsOnsetMissing = false;  // no audio analysis installed: every source falls back to the volume
let levelsCache = { audio: null, notes: null };  // the lanes' paths, by what they were drawn from
let legendOn = false;
try { legendOn = localStorage.getItem('rf-legend') === '1'; } catch { /* no storage */ }
function setLegend(on) {
  legendOn = on;
  try { localStorage.setItem('rf-legend', on ? '1' : '0'); } catch { /* no storage */ }
  const box = document.getElementById('scoreLegend');
  if (!box) return;
  if (on && !box.innerHTML) box.innerHTML = scoreLegendHtml();
  box.hidden = !on;
  const chk = document.getElementById('showLegend');
  if (chk) chk.checked = on;
}

// Per-measure tempo of an arrangement: the AUTHORED value from the GP file and
// the EFFECTIVE one after the pending offset/tempo/anchor edits. Pulled out of
// showArr so the score's amber "this bar was re-tempoed" labels and the
// "Exportar GP corrigido" button read the SAME numbers — two implementations
// would silently drift and the exported file would not match what was shown.
function barTempoTable(a, warp) {
  const tbeats = a.beats || [];
  const barList = a.bars || [];
  // Beats per bar in ONE merge walk over the two sorted lists. Counting them
  // inside barBpm rescanned every beat for every bar — O(bars × beats), ~85k
  // iterations on a 146-bar song, paid on every single redraw.
  const beatsInBar = new Array(barList.length).fill(0);
  for (let bi = 0, k = 0; bi < barList.length; bi++) {
    const t0 = barList[bi].time;
    const t1 = bi + 1 < barList.length ? barList[bi + 1].time : Infinity;
    while (k < tbeats.length && tbeats[k] < t0 - 1e-6) k++;
    let n = 0;
    while (k + n < tbeats.length && tbeats[k + n] < t1 - 1e-6) n++;
    beatsInBar[bi] = n;
    k += n;
  }
  const barBpm = (bi) => {
    const t0 = barList[bi].time;
    const t1 = bi + 1 < barList.length ? barList[bi + 1].time : null;
    if (t1 == null || t1 <= t0) return bi > 0 ? barBpm(bi - 1) : { eff: 0, auth: 0 };
    const n = beatsInBar[bi];
    if (!n) return { eff: 0, auth: 0 };
    const auth = Math.round(n * 60 / (t1 - t0));
    const dur = warp(previewScale(t1)) - warp(previewScale(t0));
    const eff = dur > 0.01 ? Math.round(n * 60 / dur) : auth;
    return { eff, auth };
  };
  return { beatsInBar, barBpm };
}

// The bars whose tempo the pending sync actually changed — exactly the ones the
// score draws in amber. `changed` uses the same >= 2 BPM threshold as the label,
// so what you see marked is what gets written.
const GP_EXPORT_MIN_BPM = 10.5, GP_EXPORT_MAX_BPM = 399.5;  // the endpoint's own bounds

function retempoedBars(a) {
  const { barBpm } = barTempoTable(a, buildTimeWarp(syncAnchors));
  const out = [];
  for (let bi = 0; bi < (a.bars || []).length; bi++) {
    const { eff, auth } = barBpm(bi);
    if (eff > 0 && Math.abs(eff - auth) >= 2) {
      out.push({ measure: a.bars[bi].measure, bpm: eff, auth });
    }
  }
  return out;
}

// A full redraw of the score (every element rebuilt) takes tens to hundreds of ms on
// a big song, and would freeze the playing score. While the music plays, a redraw
// the user did not just ask for (a render finishing, a project reloaded, a poll) waits
// and runs when it stops; one right after a click, key, slider or drag runs at once.
for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'input', 'change', 'click']) {
  document.addEventListener(ev, e => { if (ev !== 'pointermove' || e.buttons) _userInputAt = performance.now(); },
    { capture: true, passive: true });
}
function showArr(i) {
  if (audioIsPlaying() && performance.now() - _userInputAt > 1000) { _showArrDeferred = i; return; }
  _showArrDeferred = null;
  return perfTask('showArr', () => showArrNow(i));
}
function runDeferredShowArr() {
  if (_showArrDeferred == null || audioIsPlaying()) return;
  const i = _showArrDeferred;
  _showArrDeferred = null;
  if (arrangements.length) showArr(Math.min(i, arrangements.length - 1));
}
function showArrNow(i) {
  fretLitCache = null;  // the notes or the pending sync may have changed
  if (tapState && i !== currentArr) stopTapSync();  // the taps belong to the chart they were made on
  notePendingChange();
  if (i !== currentArr) {  // tab change: swap in that chart's own sync state
    loadArrSync(i); stopArrangementPreview();
    // a selection, and the note ↑/↓ steps, belong to the chart they were made on:
    // kept, Delete/Ctrl+C/a drag acted on the other chart's notes at those times
    if (selectedTimes.size) { selectedTimes.clear(); selectionAnchor = null; updateSelectionInfo(); }
    neLast = null;
  }
  currentArr = i;
  if (switchToneSet()) renderToneSetUi();  // per-track tones follow the tab too
  mainSyncFollow();  // the other charts take what changed on the main one
  renderSyncState(selectedJob);  // the card speaks for the chart on screen
  lyricsFollowSync();  // lyrics timed on the score move with its pending sync
  for (const [idx, btn] of document.querySelectorAll('#arrTabs button').entries())
    btn.classList.toggle('active', idx === i);
  const a = arrangements[i];
  const applyKindEl = document.getElementById('applyKind');
  if (applyKindEl) applyKindEl.textContent = arrLabel(a.kind);
  const svg = document.getElementById('tabsvg');
  viewOrigin = isGpJob() ? Math.max(0, MIN_LEAD - offsetLive) : 0;  // bundle time at the left edge (0s)
  // Size the chart to the FULL song, not just the last NOTE: a track that rests
  // through the outro (e.g. a lead that stops at bar 120 of 146) still has all
  // its bars/beats in the grid, and the recording keeps playing — so extend the
  // width to the last bar/beat and the recording length too, or those trailing
  // (empty) bars + waveform tail get clipped off the right edge.
  const lastNote = a.notes.length ? Math.max(...a.notes.map(n => n.time + n.sustain)) : 0;
  const lastBar = (a.bars && a.bars.length) ? a.bars[a.bars.length - 1].time : 0;
  const lastBeat = (a.beats && a.beats.length) ? a.beats[a.beats.length - 1] : 0;
  const audioEnd = (waveDuration || 0) + viewOrigin;  // recording end, in bundle time
  const dur = Math.max(lastNote, lastBar, lastBeat, audioEnd, 10);
  // SB = staff bottom (string-0 line). The band between SB and H holds the
  // chord-name row, kept wide enough that names never touch the lowest notes.
  const px = BASE_PX * zoomLevel, ROW = staffRow(a), R = NOTE_R, W = Math.max(900, dur * px + 60);
  const H = STAFF_H, SB = STAFF_SB;
  tabPx = px; tabH = H;
  svg.setAttribute('width', W);
  svg.setAttribute('height', H);  // includes the chord-name band below the staff
  let s = '';
  s += waveformSvg(W, H, px);  // audio reference, drawn behind staff + notes
  for (let str = 0; str < stringCount(a); str++) {
    const y = SB - str * ROW;
    s += `<line x1="30" y1="${y}" x2="${W-10}" y2="${y}" stroke="#3a3c45"/>`;
    s += `<text x="6" y="${y+5}" fill="${STRING_COLORS[str]}" font-size="15" font-weight="700">${stringLabel(str, a.tuning_offsets)}</text>`;
  }
  if (a.capo) {
    const topY = SB - (stringCount(a) - 1) * ROW;
    s += `<text x="4" y="${topY - 12}" fill="#e8b04a" font-size="11" font-weight="700">${esc(T('Capo {n}', { n: a.capo }))}</text>`;
  }
  // Timeline grid: quarter-second ticks for fine drag alignment, whole-second
  // ticks (small label) and 5s major ticks (larger label).
  for (let q = 0; q <= dur * 4; q++) {
    const t = q / 4;
    const x = 30 + t * px;
    const isMajor = q % 20 === 0; // every 5s
    const isSecond = q % 4 === 0; // every 1s
    const stroke = isMajor ? '#6a6f7d' : isSecond ? '#4a4e59' : '#33363f';
    s += `<line x1="${x}" y1="14" x2="${x}" y2="${SB}" stroke="${stroke}" stroke-width="${isMajor ? 1 : 0.5}"/>`;
    if (isMajor) s += `<text x="${x}" y="12" fill="#666" font-size="12">${t}s</text>`;
    else if (isSecond) s += `<text x="${x}" y="12" fill="#454852" font-size="9">${t}</text>`;
  }
  const barWarp = buildTimeWarp(syncAnchors);
  // Snap grid (the note-drag targets) — faint short ticks at each grid position,
  // shown while snapping is on so the "jumps" land on something visible.
  if (snapToBeats) {
    for (const bt of snapGridTimes()) {
      const x = timeToX(barWarp(previewScale(bt)));
      if (x < 24 || x > W - 4) continue;
      s += `<line x1="${x}" y1="${SB-12}" x2="${x}" y2="${SB}" stroke="#5b6572" stroke-width="1" opacity=".45"/>`;
    }
  }
  // Bar (measure) lines + numbers — drawn through the same previewScale+warp
  // as the notes so they track pending sync edits. Helps spot exactly which
  // measure drifts from the recording.
  const tbeats = a.beats || [];
  const barList = a.bars || [];
  // EFFECTIVE BPM of each measure — beats in [downbeat, next downbeat) × 60 /
  // the measure's WARPED duration, i.e. the tempo the bar will actually play
  // at after the pending offset/tempo/anchor edits (a dynamic-sync anchor that
  // locally re-tempos a passage shows its new BPM right on the bars it spans).
  // Amber = the pending sync changed this bar's tempo vs the authored GP value.
  // Beats per bar, precomputed in ONE merge walk over the two sorted lists.
  // Counting them inside barBpm rescanned every beat for every bar — O(bars ×
  // beats), ~85k iterations on a 146-bar song and ~360k on a long one, paid on
  // every single redraw.
  const { barBpm } = barTempoTable(a, barWarp);
  // Label spacing. Bar lines are always drawn, but the TEXT beside them is
  // dropped when it would collide with the previous label: on a dense chart
  // (or when zoomed out) numbers and BPMs otherwise pile into an unreadable
  // wall. The full BPM label needs more room than a bare bar number.
  let lastBpmX = -999, lastNumX = -999;
  for (let bi = 0; bi < barList.length; bi++) {
    const b = barList[bi];
    const x = timeToX(barWarp(previewScale(b.time)));
    if (x < 24 || x > W - 4) continue;
    s += `<line x1="${x}" y1="30" x2="${x}" y2="${SB}" stroke="#5a6a8a" stroke-width="1" opacity=".55"/>`;
    // The bar line and its number are a click target of their own, so a bar
    // can be aligned by its START in the "Alinhar compasso" mode even when no
    // note sits there (a rest, a held note from the bar before). Drawn before
    // the notes, so a note on the line still wins the click.
    const barTip = syncMode === 'drag' ? `<title>${esc(BAR_DRAG_TIP)}</title>` : '';
    s += `<rect class="bar-hit" data-t="${b.time}" x="${x - 6}" y="28" width="12" height="${SB - 28}" fill="transparent">${barTip}</rect>`
      + `<rect class="bar-hit" data-t="${b.time}" x="${x}" y="30" width="30" height="16" fill="transparent">${barTip}</rect>`;
    const bb = barBpm(bi);
    if (bb.eff > 0 && x - lastBpmX > 64) {
      const changed = Math.abs(bb.eff - bb.auth) >= 2;  // pending sync re-tempos this bar
      s += `<text x="${x+3}" y="42" font-size="11" font-weight="700">`
        + `<tspan fill="#7d8aa5">${b.measure}</tspan>`
        + `<tspan fill="${changed ? '#f2b84b' : '#b58cff'}" font-size="10"> &#9833;${bb.eff}</tspan></text>`;
      lastBpmX = lastNumX = x;
    } else if (x - lastNumX > 26) {
      s += `<text x="${x+3}" y="42" fill="#7d8aa5" font-size="11" font-weight="700">${b.measure}</text>`;
      lastNumX = x;
    }
  }
  // Tempo-change markers (♩=NNN): where the beat spacing changes, the GP's
  // authored BPM changed. Derived from the beat grid so mid-song tempo changes
  // are visible on the tab (matching how Guitar Pro shows them). Rare in GP
  // (usually step changes), so a ≥3 BPM jump avoids float-jitter markers.
  // Highlight where the authored tempo changes with a dashed line (the BPM
  // value itself is now on every measure number above).
  let lastBpm = 0;
  for (let i = 0; i + 1 < tbeats.length; i++) {
    const iv = tbeats[i + 1] - tbeats[i];
    if (iv <= 0.02) continue;
    const bpm = Math.round(60 / iv);
    if (Math.abs(bpm - lastBpm) < 3) continue;
    lastBpm = bpm;
    const x = timeToX(barWarp(previewScale(tbeats[i])));
    if (x < 24 || x > W - 4) continue;
    s += `<line x1="${x}" y1="44" x2="${x}" y2="${SB}" stroke="#b58cff" stroke-width="1.5" stroke-dasharray="3,3" opacity=".6"/>`;
  }
  // Tone-change markers: where the tone switches on the score (amber), labelled
  // with the tone name — so you can see which tone plays where. The base tone is
  // labelled at the start.
  if (jobTones.length && (toneBase || toneChanges.length)) {
    const tName = k => (jobTones.find(t => t.key === k) || {}).name || k;
    const marks = toneChanges  // already time-sorted (see loadTones)
      .map((c, i) => ({ x: timeToX(barWarp(previewScale(c.time))), name: tName(c.name), i }));
    if (toneBase) marks.unshift({ x: 32, name: tName(toneBase), i: -1 });
    for (const m of marks) {
      if (m.x < 24 || m.x > W - 4) continue;
      // A change (not the base, which is the start) is dragged along the score
      // to move where it starts; the wide transparent line is its grip.
      if (m.i >= 0) s += `<g class="tone-mark" data-ti="${m.i}"><title>${esc(T('Arrasta para mudar o tempo em que o tom entra'))}</title><line x1="${m.x}" y1="44" x2="${m.x}" y2="${SB + 20}" stroke="transparent" stroke-width="10"/>`;
      if (m.x > 34) s += `<line x1="${m.x}" y1="44" x2="${m.x}" y2="${SB}" stroke="#e0a54a" stroke-width="1.5" stroke-dasharray="4,2" opacity=".7"/>`;
      const lw = m.name.length * 6.4 + 20;
      s += `<rect x="${m.x + 1}" y="${SB + 20}" width="${lw.toFixed(0)}" height="16" rx="4" fill="#14151a" opacity=".8"/>`;
      s += `<use href="#i-wave" x="${m.x + 4}" y="${SB + 22}" width="12" height="12" style="color:#e0a54a"/>`;
      s += `<text x="${m.x + 19}" y="${SB + 32}" fill="#e0a54a" font-size="11" font-weight="700">${esc(m.name)}</text>`;
      if (m.i >= 0) s += '</g>';
    }
  }
  // Section markers (song structure — intro/verso/refrão…): a labeled marker
  // spanning the FULL staff height (distinct from the tone-change band below
  // the staff), teal, so the structure is visible at a glance while scrolling.
  for (const sec of songSections) {
    const x = timeToX(barWarp(previewScale(sec.time)));
    if (x < 24 || x > W - 4) continue;
    s += `<line x1="${x}" y1="14" x2="${x}" y2="${SB}" stroke="#3ddcc4" stroke-width="1.5" stroke-dasharray="5,3" opacity=".65"/>`;
    const lw = sec.name.length * 6.2 + 16;
    s += `<rect x="${x + 1}" y="4" width="${lw.toFixed(0)}" height="15" rx="4" fill="#14151a" opacity=".85"/>`;
    s += `<use href="#i-tag" x="${x + 3}" y="5" width="12" height="12" style="color:#3ddcc4"/>`;
    s += `<text x="${x + 18}" y="15" fill="#3ddcc4" font-size="11" font-weight="700">${esc(sec.name)}</text>`;
  }
  // Lyrics editor times are in recording-time (un-padded); shift to the display
  // timeline the same way the notes do — by viewOrigin AND the intro silence
  // (leadInBuilt) — so words line up with their notes after a lead-in rebuild.
  for (let li = 0; li < lyricsEvents.length; li++) {
    const e = lyricsEvents[li];
    const word = e.lyric.trim();
    if (!word) continue;
    const x = timeToX(e.time + viewOrigin + leadInBuilt);
    const active = currentPlayheadT >= e.time + leadInBuilt
      && currentPlayheadT <= e.time + e.length + leadInBuilt;
    const brk = e.lineBreak;  // the in-game "+" — this word ends a lyric line
    s += `<g class="lyric-word${e === lyricSelected ? ' sel' : ''}" data-li="${li}" style="cursor:grab">`;
    s += `<text x="${x}" y="26" fill="${active ? '#ff7a45' : '#9aa0ad'}" font-size="13" font-weight="${active ? '700' : '400'}" text-anchor="middle">${esc(word)}</text>`;
    // A line-break word gets a STRONGER connector (solid amber, thicker) so the
    // in-game line wrap is visible on the score; a mid-line word keeps the faint
    // dashed tick.
    s += `<line x1="${x}" y1="30" x2="${x}" y2="${SB}" stroke="${brk ? '#ffb020' : (active ? '#ff7a45' : '#454852')}" stroke-width="${brk ? 2 : 1}" ${brk ? '' : 'stroke-dasharray="2,4"'} opacity="${brk ? '.6' : '.35'}"/>`;
    if (brk) s += `<text x="${x + 7}" y="18" fill="#ffb020" font-size="12" font-weight="700">¶</text>`;
    s += `</g>`;
  }
  // Merge in pending note-editor edits (add/edit/delete) for THIS arrangement.
  // What is drawn is also what sounds: the tick and the synthesized source
  // play these notes (soundingNotes), so a deleted note is silent at once.
  // Sizing and the sync drags still read a.notes until a rebuild.
  const pendingNoteOv = noteOverridesByKind[a.kind] || [];
  const notes = pendingNoteOv.length ? mergeNoteOverrides(a.notes, pendingNoteOv) : a.notes;
  noteSoundChanged(a, notes, pendingNoteOv);
  practiceInvalidate();  // the practice targets are these notes, where they are drawn
  hw3dRefresh(a, notes);  // the 3D highway shows the same notes, on the same clock
  const pendingKeys = new Set(pendingNoteOv.map(o => `${o.time.toFixed(6)}:${o.string}`));
  // group simultaneous notes (chords) so they get a connecting bracket
  const groups = [];
  for (const n of notes) {
    const last = groups[groups.length - 1];
    if (last && n.chord && Math.abs(n.time - last.time) < 0.03) last.notes.push(n);
    else groups.push({ time: n.time, notes: [n] });
  }
  // The next note on each note's string — where a tail's handle has to stop.
  const nextOnString = new Map(), lastOnString = {};
  for (let i = notes.length - 1; i >= 0; i--) {
    nextOnString.set(notes[i], lastOnString[notes[i].string]);
    lastOnString[notes[i].string] = notes[i];
  }
  // Preview the cumulative effect of the sync anchors set so far: notes are
  // drawn at their warped (corrected) time, while data-t keeps the original
  // chart time so new anchors stay in the backend's coordinate system.
  // Notes are placed at parse+offset+tempo position (previewScale), then the
  // pending sync anchors warp that *display* position — the same space the
  // backend uses, so anchors round-trip exactly through a rebuild even with a
  // tempo/offset change still pending.
  const warp = buildTimeWarp(syncAnchors);
  let lastChordX = -999;
  const lastTechX = [-999, -999, -999, -999, -999, -999];
  // The user's FHPs are checked against the notes: a note its hand position
  // does not frame gets a red ring (playable, but worth a look).
  const fhps = fhpList(a);
  const checkFhp = fhpEdited(a) && fhps.length > 0;
  // A pair inside a chord played apart leaves the row to that chord's name.
  const arps = arpeggiosOf(a, notes);
  let fk = 0;
  for (const g of groups) {
    const sel = selectedTimes.has(g.time) ? ' selected' : '';
    const dispT = warp(previewScale(g.time));
    while (checkFhp && fk + 1 < fhps.length && fhps[fk + 1].time <= g.time + FHP_MATCH_S) fk++;
    s += `<g class="note-grp${sel}" data-t="${g.time}">`;
    if (g.notes.length > 1) {
      const x = timeToX(dispT);
      const ys = g.notes.map(n => SB - n.string * ROW);
      s += `<line x1="${x}" y1="${Math.min(...ys)}" x2="${x}" y2="${Math.max(...ys)}" stroke="#9aa0ad" stroke-width="2"/>`;
      // Derived chord name (best-effort, from the notes' pitches). Drawn in the
      // dark band below the staff (a fixed chord row, well clear of the lowest
      // string's notes) so names never overlap the notes and all line up.
      const cn = arps.some(ap => ap.name && g.time >= ap.start - 0.001 && g.time < ap.end) ? null : g.notes.find(n => n.chord_name);
      // Skip a name that would overlap the previous one. Chord names are wide
      // and centred, so on a dense chart every group printing its own turned the
      // row into an unreadable smear; the omitted ones are still identifiable
      // from the fret numbers.
      if (cn && x - lastChordX > Math.max(30, cn.chord_name.length * 7)) {
        s += `<text x="${x}" y="${H - 16}" fill="#ffd479" font-size="13" font-weight="700" text-anchor="middle">${esc(cn.chord_name)}</text>`;
        lastChordX = x;
      }
    }
    for (const n of g.notes) {
      const x = timeToX(dispT), y = SB - n.string * ROW;
      const color = STRING_COLORS[n.string];
      const tech = n.techniques.length > 0;
      const vibrato = n.techniques.includes('vibrato');
      const bend = n.techniques.includes('bend') || n.bend_semitones > 0;
      const susW = n.sustain > 0.05 ? n.sustain*px*(tempoScaleLive/builtScale) : 0;
      // A note with a pending (unbuilt) note-editor edit gets a dashed cyan
      // ring so it reads as "not yet rebuilt", same spirit as the amber
      // "changed by pending sync" bar-BPM marker above.
      const pending = pendingKeys.has(`${n.time.toFixed(6)}:${n.string}`);
      s += `<g class="note-single" data-string="${n.string}">`;
      if (vibrato)  // held time drawn as an oscillating line (min width so it reads as a wave)
        s += `<path d="${sustainWave(x, y, Math.max(susW, 24))}" fill="none" stroke="${color}" stroke-width="2.5" opacity=".8"/>`;
      else if (susW > 0)
        s += `<rect x="${x}" y="${y-3}" width="${susW}" height="6" fill="${color}" opacity=".4" rx="3"/>`;
      if (n.slide_to != null && n.slide_to >= 0 && n.slide_to !== n.fret) {
        // A slide: a line along the tail to the fret it lands on — rising for a
        // higher fret — with that fret at the end; dashed when unpitched (a
        // slide out with no landing note). GitHub issue #12.
        const xe = x + Math.max(susW, 26), up = n.slide_to > n.fret ? -1 : 1;
        s += `<line x1="${x + R}" y1="${y + up * 3}" x2="${xe}" y2="${y - up * 7}" stroke="${color}" stroke-width="2.2"${n.slide_unpitched ? ' stroke-dasharray="4,3"' : ''}><title>${esc(n.slide_unpitched ? T('Slide sem altura') : T('Slide para o traste {f}', { f: n.slide_to }))}</title></line>`;
        if (!n.slide_unpitched)
          s += `<text x="${xe + 2}" y="${y - up * 7 + 4}" fill="${color}" font-size="11" font-weight="700">${n.slide_to}</text>`;
      }
      if (n.link_next) {  // runs on into the next note on the string: a tie-like arc over the held time
        const xe = x + Math.max(susW, 18);
        s += `<path d="M${x + R * 0.6},${y - R + 2} Q${(x + xe) / 2},${y - R - 12} ${xe},${y - R + 2}" fill="none" stroke="${color}" stroke-width="2"><title>${esc(T('Ligada à nota seguinte (sem nova palhetada)'))}</title></path>`;
      }
      const shape = n.chord
        ? `<rect class="note-shape" x="${x-R}" y="${y-R}" width="${R*2}" height="${R*2}" rx="4" fill="${color}"${tech ? ' stroke="#fff" stroke-width="2.5" stroke-dasharray="3,3"' : ''}/>`
        : `<circle class="note-shape" cx="${x}" cy="${y}" r="${R}" fill="${color}"${tech ? ' stroke="#fff" stroke-width="2.5" stroke-dasharray="3,3"' : ''}/>`;
      s += shape;
      if (pending) s += `<circle cx="${x}" cy="${y}" r="${R+3}" fill="none" stroke="#3ddcc4" stroke-width="1.5" stroke-dasharray="2,2"/>`;
      if (checkFhp && !fhpCovers(fhps[fk], n.fret)) {
        const h = fhps[fk];
        s += `<circle cx="${x}" cy="${y}" r="${R+4}" fill="none" stroke="#e6483c" stroke-width="2"><title>${esc(T('Fora da posição da mão (trastes {a}–{b})', { a: h.fret, b: h.fret + h.width - 1 }))}</title></circle>`;
      }
      // A dead note (fret-hand mute) is drawn as the X of tab, as Guitar Pro
      // does: drawn as its fret it read as a note to be played, while the game
      // plays that string muted. Its fret is kept, in the tooltip.
      const dead = n.techniques.includes('mute');
      s += `<text x="${x}" y="${y+5}" fill="#14151a" font-size="14" font-weight="700" text-anchor="middle">${dead ? 'X' : n.fret}</text>`;
      if (dead) s += `<title>${esc(T('Nota abafada (X, dead note) no traste {f}: no jogo esta corda toca-se abafada', { f: n.fret }))}</title>`;
      // "Editar notas": the end of the tail is a handle that sets the sustain —
      // kept clear of the next note on the string, and left out where there is
      // no room for it (the popup still sets the sustain there).
      const nextN = nextOnString.get(n);
      const handleX = Math.min(x + Math.max(susW, R + 2), nextN ? timeToX(warp(previewScale(nextN.time))) - R - 4 : Infinity);
      if (handleX >= x + R) s += `<rect class="sus-handle" x="${handleX - 3}" y="${y - 7}" width="6" height="14" rx="2" fill="${color}" stroke="#fff" stroke-width="1.2"><title>${esc(T('Arrasta para mudar a duração (sustain)'))}</title></rect>`;
      if (bend) s += bendArrow(x, y, R, bendLabel(n.bend_semitones));  // rising arrow + amount
      if (bend && susW > 14) s += bendCurveSvg(x, y, susW, n);
      if (tech) {
        // bend/vibrato are drawn at the note itself, not as glyphs above it
        const gt = n.techniques.filter(t => t !== 'vibrato' && t !== 'bend' && t !== 'mute');
        // Per STRING spacing: a run of palm mutes printed "P.M." over every
        // single note, which is both unreadable and redundant — the dashed ring
        // on the note itself already marks it, and the tooltip lists them all.
        if (gt.length && x - (lastTechX[n.string] ?? -999) > 30) {
          s += techGlyphs(gt, x, y - R - 4);
          if (n.string >= 0 && n.string < 6) lastTechX[n.string] = x;
        }
        s += `<title>${n.techniques.join(', ')}</title>`;
      }
      s += `</g>`;
    }
    s += `</g>`;
  }
  // Arpeggios: a chord played apart, a note or two at a time — a bracket in the chord-name
  // row, with the chord it spells. Dashed and faint: found by RockForge, not marked in the built chart.
  for (const ap of arps) {
    const x1 = timeToX(warp(previewScale(ap.start))), x2 = timeToX(warp(previewScale(ap.end)));
    if (x2 < 24 || x1 > W - 4) continue;
    s += `<path d="M${x1},${H - 20} L${x1},${H - 25} L${x2},${H - 25} L${x2},${H - 20}" fill="none" stroke="#ffd479" stroke-width="1.5" ${ap.in_game ? 'opacity=".8"' : 'opacity=".4" stroke-dasharray="5 4"'}/>`;
    if (!ap.in_game && !ap.name) continue;
    s += `<text x="${x1 + 3}" y="${H - 12}" fill="#ffd479" font-size="12" font-style="italic"${ap.in_game ? '' : ' opacity=".55"'}>${esc(!ap.in_game ? ap.name : ap.name ? T('arpejo {nome}', { nome: ap.name }) : T('arpejo'))}<title>${esc(ap.in_game
      ? T('Arpejo: notas que formam um acorde, tocadas uma a uma ou duas a duas — o jogo mostra a forma por cima delas.')
      : T('Notas que formam um acorde, detetadas pelo RockForge. Ainda não vão para o jogo: liga "Arpejos no jogo" em Exportar → Opções da construção e reconstrói.'))}</title></text>`;
  }
  if (attacksVisible()) s += attacksSvg(groups, warp, W, SB);
  if (markedVisible()) s += markedSvg(groups, warp, W, SB);
  s += fhpLaneSvg(a, fhps, warp, W, SB + 40);
  // Sync anchors (drift corrections). Drawn in a distinct teal — NOT the
  // playhead's orange — with a numbered pin below the staff, so they read as
  // "correction points" and never blur into the playhead. A faint ghost tick
  // marks where the point was; a short connector near the bottom (out of the
  // note area) shows the shift to where it now sits.
  const ANCHOR = '#22c1c3';
  let anchorNo = 0;
  for (const [origT, newT] of syncAnchors) {  // already in display coordinates
    anchorNo++;
    const x1 = timeToX(origT), x2 = timeToX(newT);
    const moved = Math.abs(x2 - x1) > 0.5;
    if (moved)
      s += `<line x1="${x1}" y1="30" x2="${x1}" y2="${SB}" stroke="${ANCHOR}" stroke-width="1" stroke-dasharray="2,4" opacity=".4"/>`;
    s += `<line x1="${x2}" y1="30" x2="${x2}" y2="${SB}" stroke="${ANCHOR}" stroke-width="1.5" opacity=".85"/>`;
    if (moved)
      s += `<line x1="${x1}" y1="${SB-5}" x2="${x2}" y2="${SB-5}" stroke="${ANCHOR}" stroke-width="2" marker-end="url(#anchorArrow)"/>`;
    s += `<circle cx="${x2}" cy="${SB+13}" r="8.5" fill="${ANCHOR}"/>`;
    s += `<text x="${x2}" y="${SB+17}" fill="#08343a" font-size="11" font-weight="700" text-anchor="middle">${anchorNo}</text>`;
  }
  s += `<defs><marker id="anchorArrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
          <path d="M0,0 L6,3 L0,6 z" fill="${ANCHOR}"/></marker></defs>`;
  s += loopBandSvg(H);
  s += practiceSvg(ROW);  // practice mode: each single note played right, wrong or missed
  // "Detect first note" marker: the recording point where the 1st note sounds.
  if (firstNoteFlow === 'note') {
    const mx = 30 + firstNoteAudioT * tabPx;
    s += `<line x1="${mx}" y1="0" x2="${mx}" y2="${H}" stroke="#3fdc8a" stroke-width="2" stroke-dasharray="5,3"/>`;
    s += `<text x="${mx+4}" y="52" fill="#3fdc8a" font-size="11" font-weight="700">${T('1ª nota')}</text>`;
  }
  svg.innerHTML = s;
  renderLevels(a, W, px, barWarp);
  renderPair(W);
  layoutPlayheads();
  invalidateLyricWords();  // the nodes the playhead frame highlights were just replaced
  syncResetPointer();
  renderAnchorsList();
  updateSyncOffsetDisplay();
  refreshOneBpm();
  updateBarSyncPanel();
  updateBarEditCard();
  fillTapBars();
  fillAutoSyncBars();
  renderAttacksCard();
  renderMarkedBox();
  renderEstimatedBars();
  updateNoteEditsInfo();
  updateDeleteNotesUi();
  updateFhpUi();
  drawFretboard();  // redraw the neck (tuning labels) + refresh the active notes
  updateFretboard(playheadDisplay(heardTime()));
  updateLiveBpm(playheadDisplay(heardTime()));
  scheduleWarmup();
}
window.showArr = showArr;

// ---- Manual drift correction (drag a note, or a selected excerpt, to where
// it should play) ----
// syncAnchors: [(chartTime, correctedTime), ...] in the chart's currently
// displayed timeline; sent to /rebuild as sync_anchors. Each arrangement
// (tab) has its OWN pending set — corrections to Lead never touch Rhythm — so
// syncAnchors is a reference into syncAnchorsByKind for the current tab.
let syncAnchors = [];
let syncAnchorsByKind = {};  // kind -> pending [(chartTime, correctedTime), ...]
// kind -> origins of the pending corrections "Sincronizar automaticamente" put
// there. Any other pending correction is the user's, and the automatic sync
// keeps it where it is; one of its own may move the next time it runs.
let autoPlacedByKind = {};
const AUTO_PLACED_EPS = 0.05;  // setAnchor's own "same place"
function isAutoPlaced(kind, origin) {
  return (autoPlacedByKind[kind] || []).some(o => Math.abs(o - origin) < AUTO_PLACED_EPS);
}
// The user put these corrections of the chart on screen somewhere.
function placedByHand(...origins) {
  const list = autoPlacedByKind[currentKind()];
  if (!list) return;
  autoPlacedByKind[currentKind()] =
    list.filter(o => !origins.some(h => Math.abs(o - h) < AUTO_PLACED_EPS));
}
let tempoScaleByKind = {};   // kind -> pending tempoScaleLive (null = use builtScale)
// selectedTimes: chart times (g.time) of note-groups currently selected for
// a multi-note excerpt drag.
let selectedTimes = new Set();

// Note editor (add/edit/delete notes + techniques directly on the score).
// Unlike sync anchors/tone changes/sections, note edits are genuinely
// per-arrangement (Lead and Rhythm have different note content), so this is
// keyed by kind with no shared/job-level list. Bundle-clock times, placed
// directly on the already-warped display (same convention as tone_changes/
// sections) — no prior GP-authored default to lose, so (like tone_changes)
// the whole dict is just sent as-is on every rebuild; an untouched job sends
// {} and nothing changes.
let noteOverridesByKind = {};  // kind -> pending [{time,string,fret,sustain,techniques,bend_semitones,slide_to_fret,deleted}, ...]

// Merge pending note-editor overrides on top of the built notes for display
// (mirrors _apply_note_overrides in gp_pipeline.py — keyed by (time,string),
// deleted=true removes, otherwise upserts). Purely a rendering-time view:
// does not mutate a.notes.
function mergeNoteOverrides(baseNotes, overrides) {
  const byKey = new Map(baseNotes.map(n => [`${n.time.toFixed(6)}:${n.string}`, { ...n }]));
  for (const ov of overrides) {
    const key = `${ov.time.toFixed(6)}:${ov.string}`;
    if (ov.deleted) { byKey.delete(key); continue; }
    const was = byKey.get(key);
    const unpitchTo = ov.slide_unpitch_to ?? (was && was.slide_unpitched ? was.slide_to : -1);
    byKey.set(key, {
      time: ov.time, string: ov.string, fret: ov.fret, sustain: ov.sustain,
      chord: false, chord_name: null,
      techniques: ov.techniques.slice(), bend_semitones: ov.bend_semitones || 0,
      bend_curve: overrideBendCurve(ov, was),
      slide_to: ov.slide_to_fret ?? (unpitchTo >= 0 ? unpitchTo : -1),
      slide_unpitched: ov.slide_to_fret == null && unpitchTo >= 0,
      link_next: ov.link_next ?? (!!was && !!was.link_next && was.fret === ov.fret),
    });
  }
  const merged = [...byKey.values()].sort((a, b) => a.time - b.time || a.string - b.string);
  // Chord flag = "another note sounds at the same instant". merged is sorted by
  // time, so a simultaneous partner is always an immediate NEIGHBOUR — a linear
  // sweep suffices. (This used to be `merged.some(...)` per note, i.e. O(n^2):
  // on a 3000-note chart ~4.5M comparisons on EVERY redraw, and it switched on
  // permanently after the first note edit, which is what made the score crawl
  // and the audio stutter the longer you edited.)
  for (let i = 0; i < merged.length; i++) {
    const prev = merged[i - 1], next = merged[i + 1];
    merged[i].chord = (!!prev && Math.abs(prev.time - merged[i].time) < 0.03)
                   || (!!next && Math.abs(next.time - merged[i].time) < 0.03);
  }
  return merged;
}

// Nearest sync-grid chart time to a click's DISPLAY x — used to place a new
// note exactly on a real beat/subdivision, reusing the same grid note-drag
// snapping already uses. Returns the grid point's ORIGINAL (unwarped) chart
// time, matching note.time's coordinate space — found by forward-projecting
// each grid candidate to display space rather than inverting the click (the
// warp+tempo chain isn't cheaply invertible), which needs no new machinery.
function nearestGridChartTime(displayX) {
  return nearestChartTimeOn(snapGridTimes(), displayX);
}
function nearestChartTimeOn(grid, displayX) {
  if (!grid.length) return xToTime(displayX);
  const warp = buildTimeWarp(syncAnchors);
  let best = grid[0], bestDist = Infinity;
  for (const t of grid) {
    const d = Math.abs(timeToX(warp(previewScale(t))) - displayX);
    if (d < bestDist) { bestDist = d; best = t; }
  }
  return best;
}
// Where a note inserted or dragged in "Editar notas" lands: the snap grid, but
// never coarser than a sixteenth. On the default whole-beat grid, a note added
// in a solo went to the beat the previous note already held and became a
// chord with it ("it keeps snapping to the previous note"). Snap off or Alt
// held: a grid fine enough to be free placement.
const NOTE_EDIT_MIN_DIV = 4, NOTE_EDIT_FREE_DIV = 48;
function noteEditGrid(bypass) {
  const a = arrangements[currentArr];
  if (!a) return [];
  if (!bypass && snapToBeats && snapDiv === 'marked') {
    const marks = markedChartTimes();
    if (marks.length) return marks;  // the rhythm heard; with none marked, the sixteenths below
  }
  const free = bypass || !snapToBeats || snapDiv === 'cursor';
  const div = free ? NOTE_EDIT_FREE_DIV
    : Math.max(NOTE_EDIT_MIN_DIV, snapDiv === 'bars' ? 1 : (Number(snapDiv) || 1));
  return beatGridTimes(a, div);
}

// ---- Copy/paste notes: duplicate a selected excerpt elsewhere in the score
// (the same arrangement, or a different tab — e.g. copy a riff from Lead
// into Rhythm) without re-entering it note by note. The clipboard is plain
// in-memory JS state (not the OS clipboard) — session-only, like every other
// pending-edit state in this viewer.
let noteClipboard = [];  // [{dTime, string, fret, sustain, techniques, bend_semitones, slide_to}, ...]
let noteOverridesBuilt = '{}';  // JSON of the note edits already baked into the build

// Fret-hand positions (FHPs, the game's "anchors"): where the hand sits, from
// one FHP to the next. A chart the user never touched gets the automatic ones
// (a.hand_positions, as built); once edited, fhpByKind[kind] holds ALL of that
// chart's FHPs, in the BUILT clock like the notes, carried through the pending
// sync only when sent (fhpForRebuild) — so they follow a correction the same
// rebuild applies. Always sent whole, seeded from the committed ones on load.
let fhpByKind = {};
let fhpBuilt = '{}';
let fhpContext = null;  // the open popup's {time, k}
const FHP_MATCH_S = 0.005;
function fhpList(a) { return (a && (fhpByKind[a.kind] || a.hand_positions)) || []; }
function fhpEdited(a) { return !!(a && fhpByKind[a.kind]); }
function fhpCovers(h, fret) { return fret <= 0 || (fret >= h.fret && fret < h.fret + h.width); }
// Chart `idx`'s time as it shows now (and as the next build places it).
function shownChartTime(idx, t) {
  return idx === currentArr ? buildTimeWarp(syncAnchors)(previewScale(t)) : arrangementDisplayTime(idx, t);
}
// While a rebuild that inserts/removes bars is being sent: each chart's map of
// where its times go after them ({idx: BarEdits.timeMap}), null otherwise.
let rebuildBarMaps = null;
function chartDisplayTime(idx, t, end = false) {
  const shown = shownChartTime(idx, t);
  const m = rebuildBarMaps && rebuildBarMaps[idx];
  return m ? (end ? m.end(shown) : m.at(shown)) : shown;
}
// Whether what is at `t` goes with a bar/beat being removed in that rebuild.
function droppedByBarEdit(idx, t) {
  const m = rebuildBarMaps && rebuildBarMaps[idx];
  return !!m && m.drops(shownChartTime(idx, t));
}
function fhpForRebuild() {
  const out = {};
  arrangements.forEach((a, idx) => {
    const list = fhpByKind[a.kind];
    if (!list || !list.length) return;
    out[a.kind] = list
      .filter(h => !droppedByBarEdit(idx, h.time))
      .map(h => ({ time: Math.max(0, Math.round(chartDisplayTime(idx, h.time) * 1000) / 1000), fret: h.fret, width: h.width }))
      .sort((x, y) => x.time - y.time);
  });
  return out;
}
// Each chart's note edits where the score shows them now, as the next build
// places them (BUG-0414): they are kept in the BUILT clock, like the notes, but
// the build applies them after the sync, so a correction made in the same
// rebuild left them behind — the old note's delete no longer found it and the
// moved note landed at its old time beside it. The sustain's end goes through
// the same map. With "Aplicar sync a todos" every chart takes the one on screen.
function noteOverridesForRebuild(applyToAll = false) {
  const ms = v => Math.round(v * 1000) / 1000;
  const out = {};
  arrangements.forEach((a, idx) => {
    const list = noteOverridesByKind[a.kind];
    if (!list || !list.length) return;
    const by = applyToAll ? currentArr : idx;
    const at = (t, end = false) => chartDisplayTime(by, t, end);
    out[a.kind] = list.filter(o => !droppedByBarEdit(by, o.time)).map(o => {
      const time = Math.max(0, ms(at(o.time)));
      const sustain = o.sustain > 0 ? Math.max(0, ms(at(o.time + o.sustain, true) - at(o.time))) : o.sustain;
      return { ...o, time, sustain };
    });
  });
  return out;
}
function fhpLaneSvg(a, fhps, warp, W, y) {
  if (!fhps.length) return '';
  const edited = fhpEdited(a);
  const built = JSON.parse(fhpBuilt)[a.kind] || null;
  const pending = JSON.stringify(fhpByKind[a.kind] || null) !== JSON.stringify(built);
  const col = edited ? '#3ddcc4' : '#7d8aa5';
  const tip = edited ? T('Posições da mão (FHP) tuas') : T('Posições da mão (FHP) automáticas');
  let s = `<text x="2" y="${y + 12}" fill="${col}" font-size="10" font-weight="700">FHP<title>${esc(tip)}</title></text>`;
  const xs = fhps.map((h, k) => (k === 0 ? 30 : timeToX(warp(previewScale(h.time)))));
  fhps.forEach((h, k) => {
    const x1 = Math.max(30, xs[k]);
    const x2 = k + 1 < fhps.length ? xs[k + 1] : W - 10;
    if (x2 < 24 || x1 > W - 4) return;
    const last = h.fret + h.width - 1;
    const label = x2 - x1 > 38 ? `${h.fret}–${last}` : (x2 - x1 > 14 ? `${h.fret}` : '');
    s += `<g class="fhp-bar" data-k="${k}"><rect x="${x1 + 1}" y="${y}" width="${Math.max(3, x2 - x1 - 2)}" height="16" rx="3" fill="#1d2129" stroke="${col}" stroke-width="1"${pending ? ' stroke-dasharray="3,2"' : ''} opacity=".95"/>`
      + `<line x1="${x1 + 1}" y1="${y - 3}" x2="${x1 + 1}" y2="${y + 16}" stroke="${col}" stroke-width="2"/>`
      + (label ? `<text x="${x1 + 5}" y="${y + 12}" fill="${col}" font-size="11" font-weight="700">${label}</text>` : '')
      + `<title>${esc(T('Mão nos trastes {a}–{b}', { a: h.fret, b: last }))}</title></g>`;
  });
  return s;
}
// The chart's FHPs as an editable list (a copy of the automatic ones the first time).
function fhpEditable(a) {
  if (!fhpByKind[a.kind]) fhpByKind[a.kind] = (a.hand_positions || []).map(h => ({ time: h.time, fret: h.fret, width: h.width }));
  return fhpByKind[a.kind];
}
function updateFhpUi() {
  const a = arrangements[currentArr];
  const btn = document.getElementById('resetFhp');
  if (btn) btn.disabled = !fhpEdited(a);
}
function openFhpPopup(t, clientX, clientY, k = null) {
  const a = arrangements[currentArr];
  if (!a) return;
  const list = fhpList(a);
  if (k == null) {
    const at = list.findIndex(h => Math.abs(h.time - t) <= FHP_MATCH_S);
    if (at >= 0) k = at;
  }
  let fret, width;
  if (k != null && list[k]) {
    ({ fret, width } = list[k]);
    t = list[k].time;
  } else {
    // A new FHP from this note: the hand where its lowest fretted note is.
    const frets = a.notes.filter(n => Math.abs(n.time - t) < 0.03 && n.fret > 0).map(n => n.fret);
    const owner = list.filter(h => h.time <= t + FHP_MATCH_S).pop() || list[0];
    width = owner ? owner.width : 4;
    fret = frets.length ? Math.min(Math.min(...frets), 25 - width) : (owner ? owner.fret : 1);
  }
  fhpContext = { time: t, k };
  document.getElementById('fhpPopupTitle').textContent = k != null
    ? T('Posição da mão a partir de {t}s', { t: (chartDisplayTime(currentArr, t) - viewOrigin).toFixed(2) })
    : T('Nova posição da mão a partir desta nota');
  document.getElementById('fhpFret').value = fret;
  document.getElementById('fhpWidth').value = width;
  document.getElementById('fhpDelete').style.display = k != null ? '' : 'none';
  fhpRangeText();
  const pop = document.getElementById('fhpPopup');
  pop.hidden = false;
  placePopup(pop, clientX, clientY);
  document.getElementById('fhpFret').focus();
}
function fhpRangeText() {
  const fret = parseInt(document.getElementById('fhpFret').value, 10);
  const width = parseInt(document.getElementById('fhpWidth').value, 10);
  const ok = fret >= 1 && width >= 2 && width <= 12 && fret + width - 1 <= 24;
  document.getElementById('fhpRange').textContent = ok
    ? T('A mão cobre os trastes {a} a {b}.', { a: fret, b: fret + width - 1 })
    : T('Traste de 1 a 24, largura de 2 a 12, sem passar do traste 24.');
}
function closeFhpPopup() { document.getElementById('fhpPopup').hidden = true; fhpContext = null; }
(function wireFhpPopup() {
  const pop = document.getElementById('fhpPopup');
  if (!pop) return;
  document.getElementById('fhpFret').addEventListener('input', fhpRangeText);
  document.getElementById('fhpWidth').addEventListener('input', fhpRangeText);
  document.getElementById('fhpCancel').addEventListener('click', closeFhpPopup);
  document.getElementById('fhpSave').addEventListener('click', () => {
    const a = arrangements[currentArr];
    if (!fhpContext || !a) return;
    const fret = parseInt(document.getElementById('fhpFret').value, 10);
    const width = parseInt(document.getElementById('fhpWidth').value, 10);
    if (!(fret >= 1 && width >= 2 && width <= 12 && fret + width - 1 <= 24)) {
      toast(T('Traste de 1 a 24, largura de 2 a 12, sem passar do traste 24.'), 'err');
      return;
    }
    const list = fhpEditable(a);
    const at = fhpContext.k != null ? fhpContext.k : list.findIndex(h => Math.abs(h.time - fhpContext.time) <= FHP_MATCH_S);
    const h = { time: fhpContext.time, fret, width };
    if (at >= 0 && list[at]) list[at] = h; else list.push(h);
    list.sort((x, y) => x.time - y.time);
    closeFhpPopup();
    showArr(currentArr);
    updatePendingChangesInfo();
    toast(T('Posição da mão guardada — pendente até "Aplicar e reconstruir".'), 'ok');
  });
  document.getElementById('fhpDelete').addEventListener('click', () => {
    const a = arrangements[currentArr];
    if (!fhpContext || fhpContext.k == null || !a) return;
    const list = fhpEditable(a);
    list.splice(fhpContext.k, 1);
    // With none left the chart goes back to the automatic ones.
    if (!list.length) delete fhpByKind[a.kind];
    closeFhpPopup();
    showArr(currentArr);
    updatePendingChangesInfo();
    toast(list.length ? T('Posição da mão apagada — pendente até "Aplicar e reconstruir".')
      : T('Sem posições da mão tuas: a pista volta às automáticas.'), 'ok');
  });
  pop.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); document.getElementById('fhpSave').click(); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeFhpPopup(); });
  document.addEventListener('pointerdown', e => {
    if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('#tabsvg')) closeFhpPopup();
  });
  document.getElementById('resetFhp')?.addEventListener('click', () => {
    const a = arrangements[currentArr];
    if (!a || !fhpByKind[a.kind]) return;
    delete fhpByKind[a.kind];
    showArr(currentArr);
    updatePendingChangesInfo();
    toast(T('Posições da mão desta pista de volta às automáticas — pendente até "Aplicar e reconstruir".'), 'ok');
  });
})();

function updateClipboardInfo() {
  const el = document.getElementById('clipboardInfo');
  const btn = document.getElementById('pasteNotes');
  if (!el || !btn) return;
  el.textContent = noteClipboard.length ? T('{n} nota(s) copiada(s)', { n: noteClipboard.length }) : '';
  btn.disabled = !noteClipboard.length;
}

// Copies the CURRENTLY SELECTED notes (selectedTimes, from Shift+click/
// Ctrl+click/Excerto — the same selection "Excerto" drag already uses) from
// this arrangement's live (pending-edits-merged) note list, normalized to
// relative offsets from the earliest copied note so paste can re-anchor them
// anywhere.
function copySelectedNotes() {
  if (!selectedTimes.size) { toast(T('seleciona notas primeiro (Shift+clique ou modo Excerto)'), 'err'); return; }
  const a = arrangements[currentArr];
  if (!a) return;
  const pendingOv = noteOverridesByKind[a.kind] || [];
  const merged = pendingOv.length ? mergeNoteOverrides(a.notes, pendingOv) : a.notes;
  const times = [...selectedTimes];
  const picked = merged.filter(n => times.some(t => Math.abs(t - n.time) < 0.03));
  if (!picked.length) { toast(T('nada selecionado para copiar'), 'err'); return; }
  const minTime = Math.min(...picked.map(n => n.time));
  noteClipboard = picked.map(n => ({
    dTime: n.time - minTime, string: n.string, fret: n.fret, sustain: n.sustain,
    techniques: (n.techniques || []).slice(), bend_semitones: n.bend_semitones || 0,
    bend_points: noteBendPoints(n),
    slide_to: n.slide_to >= 0 ? n.slide_to : null,
  }));
  updateClipboardInfo();
  toast(T('{n} nota(s) copiada(s).', { n: noteClipboard.length }), 'ok');
}

// Pastes the clipboard at the current playhead, snapped to the sync grid
// (nearestGridChartTime) — only the anchor note snaps; the rest keep their
// original relative spacing, so a copied riff's own rhythm is preserved.
function pasteNotesAtCursor() {
  if (!noteClipboard.length) { toast(T('nada copiado ainda'), 'err'); return; }
  if (!arrangements[currentArr]) return;
  const anchor = nearestGridChartTime(timeToX(currentPlayheadT + viewOrigin));
  for (const c of noteClipboard) {
    upsertNoteOverride({
      time: anchor + c.dTime, string: c.string, fret: c.fret, sustain: c.sustain,
      techniques: c.techniques.slice(), bend_semitones: c.bend_semitones,
      bend_points: c.bend_points ?? null,
      slide_to_fret: c.slide_to ?? null, deleted: false,
    });
  }
  showArr(currentArr);
  toast(T('{n} nota(s) colada(s) — pendente até "Aplicar e reconstruir".', { n: noteClipboard.length }), 'ok');
}

// ---- Deleting notes: every selected note (Ctrl/Shift+click, Excerto) of this
// arrangement at once, from any mode — the single-note "Remover nota" needs
// the "Editar notas" popup one note at a time. Same primitive as that button
// (a deleted override), so it previews, rides "Aplicar e reconstruir" and
// round-trips like any note edit. The last delete can be undone: once a
// built note is gone from the score there is nothing left to click to bring
// it back, short of discarding EVERY edit of the track.
// {kind, prior: [{time, string, ov}]} — the override each deleted note had
// before (null = none). Undo restores exactly those slots, so an edit made
// AFTER the delete (elsewhere in the track) survives the undo.
let noteDeleteUndo = null;

// Removes one note of the CURRENT arrangement: a built note gets a deleted
// override (keyed on its own exact time, as the backend matches); a note that
// exists only as a pending insertion simply loses that insertion.
function deleteNoteAt(time, string) { deleteNoteOf(currentArr, time, string); }
function deleteNoteOf(idx, time, string) {
  const k = arrangements[idx] && arrangements[idx].kind;
  const built = findBuiltNoteAt(time, string, idx);
  if (built) {
    upsertNoteOverrideOf(k, {
      time: built.time, string, fret: 0, sustain: 0,
      techniques: [], bend_semitones: 0, slide_to_fret: null, deleted: true,
    });
    return;
  }
  const list = noteOverridesByKind[k] || [];
  const i = list.findIndex(o => o.string === string && Math.abs(o.time - time) < 0.03);
  if (i >= 0) list.splice(i, 1);
  // An empty list would still read as "Pendente: edições de notas".
  if (!list.length) delete noteOverridesByKind[k];
}

function updateDeleteNotesUi() {
  const n = selectedTimes.size;
  const del = document.getElementById('deleteNotes');
  if (del) del.disabled = n === 0;
  const btn = document.getElementById('deleteSelection');
  if (btn) btn.hidden = n === 0;
  const undo = document.getElementById('undoDeleteNotes');
  if (undo) undo.disabled = !noteDeleteUndo || noteDeleteUndo.kind !== currentKind();
}

function deleteSelectedNotes() {
  if (!selectedTimes.size) { toast(T('seleciona notas primeiro (Ctrl+clique, Shift+clique ou modo Excerto)'), 'err'); return; }
  const a = arrangements[currentArr];
  if (!a) return;
  const pendingOv = noteOverridesByKind[a.kind] || [];
  const merged = pendingOv.length ? mergeNoteOverrides(a.notes, pendingOv) : a.notes;
  const times = [...selectedTimes];
  const picked = merged.filter(n => times.some(t => Math.abs(t - n.time) < 0.03));
  if (!picked.length) { toast(T('nada selecionado para apagar'), 'err'); return; }
  const slot = n => pendingOv.find(o => o.string === n.string && Math.abs(o.time - n.time) < 0.03);
  noteDeleteUndo = {
    kind: a.kind,
    prior: picked.map(n => ({ time: n.time, string: n.string, ov: slot(n) ? JSON.parse(JSON.stringify(slot(n))) : null })),
  };
  for (const n of picked) deleteNoteAt(n.time, n.string);
  selectedTimes.clear();
  updateSelectionInfo();
  updatePendingChangesInfo();
  showArr(currentArr);
  toast(T('{n} nota(s) apagada(s) — Ctrl+Z desfaz; pendente até "Aplicar e reconstruir".', { n: picked.length }), 'ok');
}

function undoNoteDelete() {
  const u = noteDeleteUndo;
  if (!u) { toast(T('nada apagado para desfazer'), 'err'); return; }
  if (u.kind !== currentKind()) { toast(T('o último apagar foi na pista {kind} — muda para ela para desfazer', { kind: arrLabel(u.kind) }), 'err'); return; }
  const list = noteOverridesByKind[u.kind] || [];
  for (const p of u.prior) {
    const i = list.findIndex(o => o.string === p.string && Math.abs(o.time - p.time) < 0.03);
    if (i >= 0) list.splice(i, 1);
    if (p.ov) list.push(p.ov);
  }
  if (list.length) noteOverridesByKind[u.kind] = list;
  else delete noteOverridesByKind[u.kind];
  noteDeleteUndo = null;
  updatePendingChangesInfo();
  showArr(currentArr);
  toast(T('Notas repostas.'), 'ok');
}

document.getElementById('deleteNotes')?.addEventListener('click', deleteSelectedNotes);
document.getElementById('deleteSelection')?.addEventListener('click', deleteSelectedNotes);
document.getElementById('undoDeleteNotes')?.addEventListener('click', undoNoteDelete);
document.getElementById('copyNotes')?.addEventListener('click', copySelectedNotes);
document.getElementById('pasteNotes')?.addEventListener('click', pasteNotesAtCursor);

function currentKind() {
  return arrangements[currentArr] ? arrangements[currentArr].kind : null;
}

// Chart time of the current arrangement's very first note — the anchor point
// "Início da música" (Step 1) pins independently per track.
function currentArrFirstNoteTime() {
  const notes = arrangements[currentArr] ? arrangements[currentArr].notes : [];
  return notes.length ? Math.min(...notes.map(n => n.time)) : null;
}

// Refresh Step 1's "Início da música" field/slider for the CURRENT
// arrangement: shows this track's first note's effective landing time (raw
// recording seconds), reflecting any pending per-track anchor — NOT the
// job-level offsetLive directly (though with no anchor yet, on the common
// track whose first note starts at its own timeline's beginning, the two
// coincide). Does not touch offsetLive itself.
function updateSyncOffsetDisplay() {
  const kindEl = document.getElementById('syncOffsetKind');
  if (!kindEl || !isGpJob() || !arrangements.length) return;
  kindEl.textContent = `(${arrLabel(currentKind()) || ''})`;
  const chartT = currentArrFirstNoteTime();
  const v = chartT == null ? 0 : buildTimeWarp(syncAnchors)(previewScale(chartT)) - viewOrigin;
  writeOffsetField(v);
  document.getElementById('syncOffsetRange').value = Math.max(0, v);
}

// The "Início" field is typed into: never rewrite it under the user's cursor
// (it used to apply and re-format on every key, so a number could not be typed).
function writeOffsetField(v, force = false) {
  const el = document.getElementById('syncOffset');
  if (!el || (!force && document.activeElement === el)) return;
  el.value = v.toFixed(3);
}

// Seconds as a person types them: "1.25", "1,25", "-0,5", "1:02.5" (m:ss).
function parseSeconds(text) {
  const s = String(text || '').trim().replace(/\s+/g, '').replace(/,/g, '.');
  if (!s) return NaN;
  const m = /^(-?)(\d+):(\d{1,2}(?:\.\d*)?)$/.exec(s);
  if (m) return (m[1] ? -1 : 1) * (parseInt(m[2], 10) * 60 + parseFloat(m[3]));
  return /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? parseFloat(s) : NaN;
}

// ---- Sync by bar number (for a track whose real content only starts several
// measures in — e.g. Rhythm rests until bar 7). Generalizes the per-track
// "Início" tools (which only pin the very first note) to ANY chosen bar, and
// additionally lets that bar be aligned directly to the SAME bar number of
// another, already-synced arrangement — sound, because bar numbers come from
// one shared song-level measure header in the GP file (parser.py), so bar N is
// the same musical instant across every track before any per-track correction.

// previewScale()/buildTimeWarp(syncAnchors) operate on the CURRENTLY loaded
// arrangement's live globals; these variants read arrangement `idx`'s own
// tempo (live pending, else built) and pending anchors, regardless of which
// tab is on screen — needed to compute "where does the reference track's bar
// N currently sit" without switching tabs.
// ── Pista principal (the main chart for sync) ────────────────────────────────
// What the user changes on the main chart's sync (its "Início", tempo, any
// correction) reaches every other chart as the SAME change of time: main at
// 0 s → 1 s moves a chart whose first note is at 30 s to 31 s. The change is
// the map D (built time → where the main chart shows it now) before and after
// the edit; each other chart's display map G becomes (D_new ∘ D_old⁻¹) ∘ G,
// written back as that chart's own PENDING anchors — so it previews on its
// tab, can still be corrected there, and is committed by the rebuild
// (other_sync). Undoing on the main chart takes the others back.
let syncMain = null;          // kind of the main chart, or null
let mainFollowState = null;   // the main chart's pending sync as last carried
function mainSyncState() {
  const a = syncMain && arrangements.find(x => x.kind === syncMain);
  if (!a || !isGpJob()) return null;
  const ratio = tempoRatioOf(a);
  const anchors = (syncAnchorsByKind[a.kind] || []).map(p => p.slice());
  return { ratio, anchors, sig: JSON.stringify([ratio, anchors]) };
}
function mainSyncFn(st) {
  const warp = buildTimeWarp(st.anchors);
  const pad = livePad();
  return x => warp((x - scoreShift) * st.ratio + pad);
}
// Built times where D bends (its anchors, taken back through the tempo preview).
function mainSyncKinks(st) {
  const pad = livePad();
  return st.anchors.map(([o]) => (o - pad) / st.ratio + scoreShift);
}
function resetMainFollow() { mainFollowState = mainSyncState(); }
// The span of chart `idx` in its own preview coordinates (what anchors use).
function chartSpan(idx) {
  const a = arrangements[idx];
  const times = [...(a.beats || []), ...(a.bars || []).map(b => b.time), ...a.notes.map(n => n.time + (n.sustain || 0))];
  if (!times.length) return null;
  return [arrangementPreviewScale(idx, Math.min(...times)), arrangementPreviewScale(idx, Math.max(...times)) + 1];
}
// The anchors that make chart `idx`'s display map `delta ∘ G`. A uniform shift
// on a chart with at most one anchor stays ONE anchor on its first note (what
// its "Início" field edits); anything else pins both ends of the chart so the
// multi-anchor warp (identity outside its range) covers every note, plus every
// point where G or delta bends.
function followAnchors(idx, list, delta, kinks, shift) {
  const a = arrangements[idx];
  if (shift != null && list.length <= 1) {
    if (list.length === 1) {
      const [o, t] = list[0];
      return Math.abs(t + shift - o) < 1e-9 ? [] : [[o, t + shift]];
    }
    if (!a.notes.length || Math.abs(shift) < 1e-9) return [];
    const p = arrangementPreviewScale(idx, Math.min(...a.notes.map(n => n.time)));
    return [[p, p + shift]];
  }
  const span = chartSpan(idx);
  if (!span) return list;
  const G = buildTimeWarp(list);
  const pts = new Set(span);
  for (const [o] of list) if (o > span[0] && o < span[1]) pts.add(o);
  for (const y of kinks) {
    const p = invertIncreasing(G, y);
    if (p > span[0] && p < span[1]) pts.add(p);
  }
  const out = [...pts].sort((x, y) => x - y).map(p => [p, delta(G(p))]);
  return out.every(([o, t]) => Math.abs(t - o) < 1e-6) ? [] : out;
}
function mainSyncFollow() {
  if (!syncMain) { mainFollowState = null; return; }
  const now = mainSyncState();
  if (!now) return;
  const prev = mainFollowState;
  mainFollowState = now;
  if (!prev || prev.sig === now.sig) return;
  const dOld = mainSyncFn(prev), dNew = mainSyncFn(now);
  const uniform = prev.anchors.length <= 1 && now.anchors.length <= 1 && Math.abs(prev.ratio - now.ratio) < 1e-12;
  const shift = uniform ? dNew(scoreShift) - dOld(scoreShift) : null;
  const delta = uniform ? (y => y + shift) : (y => dNew(invertIncreasing(dOld, y)));
  const kinks = uniform ? [] : [...mainSyncKinks(prev), ...mainSyncKinks(now)].map(dOld);
  for (let i = 0; i < arrangements.length; i++) {
    const kind = arrangements[i].kind;
    if (kind === syncMain) continue;
    const list = syncAnchorsByKind[kind] || (syncAnchorsByKind[kind] = []);
    const next = followAnchors(i, list, delta, kinks, shift);
    // What reaches this chart from the main one's automatic sync is automatic
    // here too; what reaches it from a hand correction there is the user's.
    if ((autoPlacedByKind[syncMain] || []).length) {
      const byHand = now.anchors.filter(([o]) => !isAutoPlaced(syncMain, o));
      const added = next.filter(([o, t]) => !list.some(([x]) => Math.abs(x - o) < AUTO_PLACED_EPS)
        && !byHand.some(([, x]) => Math.abs(x - t) < 1e-3));
      autoPlacedByKind[kind] = [...(autoPlacedByKind[kind] || []), ...added.map(([o]) => o)];
    }
    list.splice(0, list.length, ...next);  // in place: syncAnchors may BE this array
  }
  renderAnchorsList();
  updatePendingChangesInfo();
}
// Every chart but the one on screen that has pending sync, for other_sync.
function otherPendingSync() {
  const out = {};
  for (const a of arrangements) {
    if (a.kind === currentKind()) continue;
    const anchors = syncAnchorsByKind[a.kind] || [];
    const scale = tempoScaleByKind[a.kind];
    const tempoChanged = scale != null && Math.abs(scale - (a.tempo_scale || 1)) > 1e-4;
    if (anchors.length || tempoChanged)
      out[a.kind] = { tempo_scale: tempoChanged ? scale : null, sync_anchors: anchors.map(p => p.slice()) };
  }
  return out;
}
function renderSyncMain(j) {
  const card = document.getElementById('syncMainCard');
  if (!card) return;
  const show = !!j && j.source_type === 'gp' && j.status === 'completed' && arrangements.length > 1;
  card.hidden = !show;
  if (!show) return;
  const sel = document.getElementById('syncMainSel');
  sel.innerHTML = '<option value="">' + T('— nenhuma (cada pista à parte) —') + '</option>' +
    arrangements.map(a => `<option value="${esc(a.kind)}">${esc(arrLabel(a.kind))}</option>`).join('');
  sel.value = syncMain || '';
  const kind = currentKind();
  document.getElementById('syncMainNote').textContent = !syncMain ? ''
    : kind === syncMain ? T('Esta é a pista principal: o que mudares aqui passa para as outras.')
      : T('Esta pista segue a {main}: o que mudares lá chega aqui. Podes também acertá-la à parte.', { main: arrLabel(syncMain) });
}
document.getElementById('syncMainSel').addEventListener('change', async e => {
  if (!selectedJob) return;
  const pick = e.target.value || null;
  try {
    const out = await getJSON(`/jobs/${selectedJob.id}/sync-main`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ arrangement: pick }),
    });
    selectedJob.sync_main = out.sync_main;
    syncMain = out.sync_main || null;
    resetMainFollow();  // only what changes from now on is carried
    renderSyncMain(selectedJob);
    toast(syncMain ? T('Pista principal: {main}.', { main: arrLabel(syncMain) }) : T('Sem pista principal.'), 'ok');
  } catch (err) {
    e.target.value = syncMain || '';
    toast(T('não foi possível guardar: {msg}', { msg: err.message }));
  }
});

function arrangementPreviewScale(idx, t) {
  if (!isGpJob()) return t;
  const a = arrangements[idx];
  if (!a) return t;
  return (t - scoreShift) * tempoRatioOf(a) + livePad();
}
function arrangementDisplayTime(idx, t) {
  const a = arrangements[idx];
  if (!a) return t;
  return buildTimeWarp(syncAnchorsByKind[a.kind] || [])(arrangementPreviewScale(idx, t));
}
// Raw (server) chart time of a bar's downbeat in arrangement `idx`, or null.
function barChartTime(idx, measure) {
  const a = arrangements[idx];
  const b = a && (a.bars || []).find(x => x.measure === measure);
  return b ? b.time : null;
}

// [3, 4, 5, 9] → [[3, 5], [9, 9]]
function barRanges(numbers) {
  const ranges = [];
  for (const n of numbers) {
    const last = ranges[ranges.length - 1];
    if (last && n === last[1] + 1) last[1] = n;
    else ranges.push([n, n]);
  }
  return ranges;
}

// Put the cursor on bar `measure` of the current arrangement (where it sits
// now, with the live sync) and bring it into view; the bar-sync selector
// follows, so "= cursor" works on it straight away.
function goToBar(measure) {
  const chartT = barChartTime(currentArr, measure);
  if (chartT == null) return;
  const displayT = arrangementDisplayTime(currentArr, chartT);
  audioSeek(Math.max(0, displayT - viewOrigin));
  centreScoreOn(displayT);
  const barSel = document.getElementById('barSyncBar');
  if ([...barSel.options].some(o => o.value === String(measure))) {
    barSel.value = String(measure);
    barSel.dispatchEvent(new Event('change'));  // the bar-tempo controls follow it
  }
}

// The bars whose rhythm PDF-to-GP5 estimated from the note spacing when it
// converted this track (a part that prints rhythm elsewhere): one button per
// run of bars, each putting the cursor on its first bar — the ones to check
// before trusting the chart. Each pass of a repeated bar is a bar of its own.
function renderEstimatedBars() {
  const row = document.getElementById('barEstimatedRow');
  const list = document.getElementById('barEstimatedList');
  const bars = (arrangements[currentArr] && arrangements[currentArr].estimated_bars) || [];
  row.style.display = bars.length ? '' : 'none';
  const MAX_SHOWN = 40;
  const ranges = barRanges(bars);
  list.replaceChildren(...ranges.slice(0, MAX_SHOWN).map(([first, last]) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'secondary';
    btn.textContent = first === last ? String(first) : `${first}–${last}`;
    btn.title = T('Pôr o cursor no compasso {n}', { n: first });
    btn.addEventListener('click', () => goToBar(first));
    return btn;
  }));
  if (ranges.length > MAX_SHOWN) list.append('…');
}

// Refresh the bar-sync panel's selectors for the current tab: every bar of
// THIS arrangement, and every OTHER arrangement as a sync-reference option.
function updateBarSyncPanel() {
  const panel = document.getElementById('barSyncPanel');
  if (!panel) return;
  if (!isGpJob() || !arrangements.length) { panel.style.display = 'none'; return; }
  panel.style.display = '';
  const bars = arrangements[currentArr].bars || [];
  const barSel = document.getElementById('barSyncBar');
  const prevBar = barSel.value;
  barSel.innerHTML = bars.map(b => `<option value="${b.measure}">${T('Compasso {n}', { n: b.measure })}</option>`).join('');
  if (bars.some(b => String(b.measure) === prevBar)) barSel.value = prevBar;
  const bpmInput = document.getElementById('barBpm');
  // Leave a value the user is typing alone; a redraw happens on every edit.
  if (bpmInput && document.activeElement !== bpmInput && barSel.value) {
    fillBarTempoControls(parseInt(barSel.value, 10), document.getElementById('barBpmTo'), bpmInput);
  }

  const others = arrangements.map((a, i) => ({ a, i })).filter(o => o.i !== currentArr);
  document.getElementById('barSyncRefRow').style.display = others.length ? '' : 'none';
  const refSel = document.getElementById('barSyncRefArr');
  const prevRef = refSel.value;
  refSel.innerHTML = others.map(o => `<option value="${o.i}">${esc(arrLabel(o.a.kind))}</option>`).join('');
  if (others.some(o => String(o.i) === prevRef)) refSel.value = prevRef;
}

// ---- "Compassos a mais ou a menos": a bar or a beat inserted or removed ----
// The edit is musical ("after bar 12"), stored as a stage of the chart's sync
// and resolved by the build on its grid after this rebuild's sync — the grid
// the score shows now. The viewer plans the same edit on that grid
// (BarEdits.editGrid, a copy of domain/bar_edits.py) to send everything else it
// keeps in the built clock where it lands, then rebuilds at once.
function chartShownGrid(idx) {
  const a = arrangements[idx];
  if (!a || !a.beats || !a.beat_measures || a.beats.length !== a.beat_measures.length) return null;
  return a.beats.map((t, i) => ({ time: chartDisplayTime(idx, t), measure: a.beat_measures[i] }));
}
function barEditBeats(idx, measure) {
  const grid = chartShownGrid(idx);
  if (!grid) return 0;
  const i0 = grid.findIndex(b => b.measure === measure);
  if (i0 < 0) return 0;
  let n = 1;
  while (i0 + n < grid.length && grid[i0 + n].measure <= 0) n++;
  return i0 + n < grid.length ? n : 0;  // the closing bar line is no bar
}
function updateBarEditCard() {
  const card = document.getElementById('barEditCard');
  if (!card) return;
  if (!isGpJob() || !arrangements.length) { card.style.display = 'none'; return; }
  card.style.display = '';
  const bars = arrangements[currentArr].bars || [];
  const barSel = document.getElementById('barEditBar');
  const prev = barSel.value;
  barSel.innerHTML = bars.map(b => `<option value="${b.measure}">${T('Compasso {n}', { n: b.measure })}</option>`).join('');
  if (bars.some(b => String(b.measure) === prev)) barSel.value = prev;
  fillBarEditBeats();
  document.getElementById('barEditAllRow').style.display = arrangements.length > 1 ? '' : 'none';
}
function fillBarEditBeats() {
  const sel = document.getElementById('barEditBeat');
  const prev = sel.value;
  const n = barEditBeats(currentArr, parseInt(document.getElementById('barEditBar').value, 10));
  sel.innerHTML = Array.from({ length: n }, (_, k) => `<option value="${k + 1}">${k + 1}</option>`).join('');
  if (prev && parseInt(prev, 10) <= n) sel.value = prev;
}
// {edits: {kind: [edit]}, maps: {idx: map}} for the charts it goes to, or {error}.
function planBarEdit(edit, everyChart) {
  const idxs = everyChart ? arrangements.map((_, i) => i) : [currentArr];
  const edits = {}, maps = {};
  for (const idx of idxs) {
    const grid = chartShownGrid(idx);
    if (!grid) return { error: T('esta versão não diz onde estão os tempos — reconstrói primeiro') };
    let r;
    try {
      r = BarEdits.editGrid(grid, edit);
    } catch {
      return { error: T('{chart}: não dá — esse compasso ou tempo não existe ali, ou é o único', { chart: arrLabel(arrangements[idx].kind) }) };
    }
    edits[arrangements[idx].kind] = [edit];
    maps[idx] = BarEdits.timeMap(r.steps);
  }
  return { edits, maps };
}
// The lyric rows (shown clock) after the bars/beats of the rebuild being sent,
// when they follow the chart that gets them.
function lyricsAfterBarEdits(rows) {
  const m = rebuildBarMaps && rebuildBarMaps[lyricRefArr()];
  if (!m || !lyricsFollowChart) return rows;
  const origin = Math.max(0, MIN_LEAD - offsetLive) + leadInBuilt;
  const r3 = v => Math.round(v * 1000) / 1000;
  return rows.map(e => {
    const start = m.at(e.time + origin);
    return { ...e, time: Math.max(0, r3(start - origin)), length: Math.max(0, r3(m.end(e.time + e.length + origin) - start)) };
  });
}
async function runBarEdit(op) {
  if (!isGpJob() || !arrangements.length) return;
  const bar = parseInt(document.getElementById('barEditBar').value, 10);
  const beat = parseInt(document.getElementById('barEditBeat').value, 10) || 1;
  const count = Math.max(1, Math.min(16, parseInt(document.getElementById('barEditCount').value, 10) || 1));
  if (!Number.isFinite(bar)) { toast(T('escolhe um compasso'), 'err'); return; }
  const everyChart = arrangements.length > 1 && document.getElementById('barEditAll').checked;
  const edit = op === 'insert_before'
    ? { op: 'insert_bar', bar: bar - 1, beat: 1, count }
    : { op: op === 'insert_after' ? 'insert_bar' : op, bar, beat, count };
  const plan = planBarEdit(edit, everyChart);
  if (plan.error) { toast(plan.error, 'err'); return; }
  // The notes a removal takes with it, on the chart on screen.
  let lost = 0;
  const m = plan.maps[currentArr];
  if (m && edit.op.startsWith('remove')) {
    lost = soundingNotes(arrangements[currentArr]).filter(n => m.drops(chartDisplayTime(currentArr, n.time))).length;
  }
  const where = everyChart ? T('em todas as pistas') : T('nesta pista');
  const what = {
    insert_bar: bar === 0 || op === 'insert_before'
      ? T('Inserir {n} compasso(s) vazio(s) antes do compasso {bar}', { n: count, bar })
      : T('Inserir {n} compasso(s) vazio(s) depois do compasso {bar}', { n: count, bar }),
    remove_bar: T('Remover {n} compasso(s) a partir do compasso {bar}', { n: count, bar }),
    insert_beat: T('Inserir {n} tempo(s) depois do tempo {beat} do compasso {bar}', { n: count, beat, bar }),
    remove_beat: T('Remover {n} tempo(s) a partir do tempo {beat} do compasso {bar}', { n: count, beat, bar }),
  }[edit.op];
  const notes = lost ? ' ' + T('As {n} nota(s) que lá estão saem.', { n: lost }) : '';
  const ok = await confirmModal(T('{what}, {where}? O projeto é reconstruído já, com as outras alterações pendentes.', { what, where }) + notes,
    T('Reconstruir'));
  if (!ok) return;
  await applyAll({ barEdits: plan.edits, barMaps: plan.maps });
}
(function wireBarEditCard() {
  const card = document.getElementById('barEditCard');
  if (!card) return;
  document.getElementById('barEditBar').addEventListener('change', fillBarEditBeats);
  document.getElementById('barEditFromCursor').addEventListener('click', () => {
    const a = arrangements[currentArr];
    if (!a) return;
    const at = currentPlayheadT + viewOrigin;
    const bar = (a.bars || []).filter(b => chartDisplayTime(currentArr, b.time) <= at + 1e-6).pop();
    if (!bar) { toast(T('o cursor está antes do 1.º compasso'), 'err'); return; }
    document.getElementById('barEditBar').value = String(bar.measure);
    fillBarEditBeats();
  });
  document.getElementById('barInsertBefore').addEventListener('click', () => runBarEdit('insert_before'));
  document.getElementById('barInsertAfter').addEventListener('click', () => runBarEdit('insert_after'));
  document.getElementById('barRemove').addEventListener('click', () => runBarEdit('remove_bar'));
  document.getElementById('beatInsertAfter').addEventListener('click', () => runBarEdit('insert_beat'));
  document.getElementById('beatRemove').addEventListener('click', () => runBarEdit('remove_beat'));
})();

// Pin a bar's downbeat of the current arrangement to `target` (a bundle-time
// display position) via a single anchor — the shared primitive behind BOTH the
// "Sincronizar por compasso" panel AND the click-a-note bar-align popup. The
// anchor origin is the UNwarped previewScale time (the warp's domain, same as
// 'drag'/setTrackStart). Multiple such pins compose into a piecewise drift
// correction. Returns false if the bar doesn't exist.
function alignBarTo(measure, target) {
  const chartT = barChartTime(currentArr, measure);
  if (chartT == null) return false;
  setAnchor(previewScale(chartT), target);
  renderAnchorsList();
  updatePendingChangesInfo();
  showArr(currentArr);
  return true;
}
// Target display time = another arrangement's SAME bar, at its own live sync.
function refBarTarget(refIdx, measure) {
  const refChartT = barChartTime(refIdx, measure);
  return refChartT == null ? null : arrangementDisplayTime(refIdx, refChartT);
}

// ---- Per-bar tempo: "mudar o BPM do compasso" ----
// Sets bars [from..to] to one BPM and moves EVERYTHING after them by the
// difference, so each later bar keeps its own tempo (a passage does not get
// re-timed just because an earlier bar was). Expressed as ordinary pending
// anchors — the same currency as every other sync tool — so it previews live,
// rides "Aplicar e reconstruir", is drawn in amber by barTempoTable and is what
// "Guitar Pro com os andamentos corrigidos" writes.

// Chart-time span of bars [fromM..toM]: from the first bar's downbeat to the
// next bar's; for the song's LAST bar (which has no next downbeat) to its own
// last beat, one beat short. Null when there is nothing to re-time.
function barSpan(a, fromM, toM) {
  const bars = a.bars || [], beats = a.beats || [];
  const i0 = bars.findIndex(b => b.measure === fromM);
  const i1 = bars.findIndex(b => b.measure === toM);
  if (i0 < 0 || i1 < i0) return null;
  const startT = bars[i0].time;
  let endT = i1 + 1 < bars.length ? bars[i1 + 1].time : null;
  if (endT == null) {
    const inLast = beats.filter(t => t >= bars[i1].time - 1e-6);
    if (inLast.length < 2) return null;
    endT = inLast[inLast.length - 1];
  }
  const n = beats.filter(t => t >= startT - 1e-6 && t < endT - 1e-6).length;
  return n > 0 && endT > startT ? { startT, endT, beats: n } : null;
}

// Where the chart ends, in chart time: the last beat, bar or note end.
function songEndChartTime(a) {
  let end = 0;
  for (const t of a.beats || []) end = Math.max(end, t);
  for (const b of a.bars || []) end = Math.max(end, b.time);
  for (const n of a.notes || []) end = Math.max(end, n.time + (n.sustain || 0));
  return end;
}

// The anchor list (pure) that gives the span [startO, endO] (warp-domain
// times, i.e. previewScale'd) `beats` beats at `bpm`, keeping everything before
// it where it is on screen and shifting everything after it by the difference.
// Pending anchors inside the span are superseded; the ones after it move with
// the tail. A LONE anchor is a uniform shift of the whole song, which stops
// being one as soon as a second anchor exists — so the song start is pinned
// with that same shift first, or the bars before this one would lose it.
function planBarRetempo(anchors, warp, p) {
  const EPS = 0.05;
  const startD = warp(p.startO), endD = warp(p.endO);
  const newEndD = startD + p.beats * 60 / p.bpm;
  const delta = newEndD - endD;
  const out = [];
  if (anchors.length === 1 && p.songStartO < p.startO - EPS
      && p.songStartO < anchors[0][0] - EPS) {
    out.push([p.songStartO, warp(p.songStartO)]);
  }
  for (const [o, t] of anchors) {
    if (o < p.startO - EPS) out.push([o, t]);
    else if (o > p.endO + EPS) out.push([o, t + delta]);
  }
  out.push([p.startO, startD], [p.endO, newEndD]);
  if (p.tailO > p.endO + EPS && !out.some(([o]) => Math.abs(o - p.tailO) < EPS)) {
    out.push([p.tailO, warp(p.tailO) + delta]);
  }
  out.sort((x, y) => x[0] - y[0]);
  return { anchors: out, delta };
}

// The bar's tempo as the score shows it now (pending edits included).
function barDisplayBpm(measure) {
  const a = arrangements[currentArr];
  const span = a && barSpan(a, measure, measure);
  if (!span) return null;
  const warp = buildTimeWarp(syncAnchors);
  const dur = warp(previewScale(span.endT)) - warp(previewScale(span.startT));
  return dur > 0.01 ? span.beats * 60 / dur : null;
}

const BAR_BPM_MIN = 10, BAR_BPM_MAX = 400;  // the Guitar Pro export's own bounds

function setBarsTempo(fromM, toM, bpm) {
  const a = arrangements[currentArr];
  if (!a || !isGpJob()) return { ok: false, why: T('sem partitura') };
  if (!(bpm >= BAR_BPM_MIN && bpm <= BAR_BPM_MAX)) {
    return { ok: false, why: T('o BPM tem de estar entre {min} e {max}', { min: BAR_BPM_MIN, max: BAR_BPM_MAX }) };
  }
  const span = barSpan(a, fromM, toM);
  if (!span) return { ok: false, why: T('esses compassos não têm tempos que se possam mudar') };
  const firstBar = (a.bars || [])[0];
  const plan = planBarRetempo(syncAnchors, buildTimeWarp(syncAnchors), {
    startO: previewScale(span.startT), endO: previewScale(span.endT), beats: span.beats, bpm,
    tailO: previewScale(songEndChartTime(a)),
    songStartO: previewScale(firstBar ? firstBar.time : span.startT),
  });
  // In place: syncAnchors IS this arrangement's entry in syncAnchorsByKind.
  syncAnchors.splice(0, syncAnchors.length, ...plan.anchors);
  placedByHand(previewScale(span.startT), previewScale(span.endT));
  renderAnchorsList();
  updatePendingChangesInfo();
  showArr(currentArr);
  return { ok: true, delta: plan.delta };
}

// ── "Marcar a ouvir": tap the bars (or beats) while the recording plays ──────
// For a tab that was never synced (one tempo for the whole song, written by
// ear): the human marks WHEN each bar starts, the way Songsterr's per-measure
// video times are marked — the thing that makes those tabs line up. Each tap
// becomes an ordinary pending anchor (that grid point's chart time → the
// instant tapped), so it previews live, rides "Aplicar e reconstruir", undo/
// redo and the main-chart propagation, with no backend change.
const TAP_SMOOTH_K = 2;  // neighbours on each side the jitter of a tap is averaged over

// Each tap moved onto the straight line through its neighbours (a local
// least-squares fit of time against tap number), so a hand's ±30 ms jitter
// does not shake every bar while a real tempo change, spread over several
// bars, still comes through.
function smoothTaps(times, k = TAP_SMOOTH_K) {
  if (times.length < 3) return times.slice();
  return times.map((_, i) => {
    const lo = Math.max(0, i - k), hi = Math.min(times.length - 1, i + k);
    let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let j = lo; j <= hi; j++) { n++; sx += j; sy += times[j]; sxx += j * j; sxy += j * times[j]; }
    const den = n * sxx - sx * sx;
    if (!den) return times[i];
    const b = (n * sxy - sx * sy) / den;
    return (sy - b * sx) / n + b * i;
  });
}

// The anchor list (pure) that puts each tapped grid point `p.points[i] =
// [origin, tapped]` (warp domain → display) where it was tapped: what comes
// before the first tap stays where it shows now (the song's start pinned
// there, as a lone "Início" anchor stops being a uniform shift once others
// exist), pending anchors inside the tapped span are superseded, and what
// comes after the last tap keeps its own timing, shifted by that tap's
// difference (the song's end pinned with it).
function planTaps(anchors, warp, p) {
  const EPS = 0.05;
  const pts = p.points;
  if (!pts.length) return anchors.map(a => a.slice());
  const firstO = pts[0][0], lastO = pts[pts.length - 1][0];
  const delta = pts[pts.length - 1][1] - warp(lastO);
  const out = [];
  // The song's start where it shows now — also when the only anchor before the
  // taps is a lone "Início", a uniform shift that stops being one beside them.
  const before = anchors.filter(([o]) => o < firstO - EPS);
  if (p.songStartO < firstO - EPS && (!before.length || anchors.length === 1)
      && !anchors.some(([o]) => Math.abs(o - p.songStartO) < EPS)) {
    out.push([p.songStartO, warp(p.songStartO)]);
  }
  for (const [o, d] of anchors) {
    if (o < firstO - EPS) out.push([o, d]);
    else if (o > lastO + EPS) out.push([o, d + delta]);
  }
  for (const pt of pts) out.push(pt.slice());
  if (p.tailO > lastO + EPS && !out.some(([o]) => Math.abs(o - p.tailO) < EPS)) {
    out.push([p.tailO, warp(p.tailO) + delta]);
  }
  out.sort((x, y) => x[0] - y[0]);
  return out;
}

let tapState = null;  // {grid: [chart times], taps: [display times], base: [anchors], kind}

// The chart times the taps land on: each bar's downbeat from `fromM`, or
// every beat from that bar's downbeat.
function tapGrid(a, fromM, mode) {
  const bars = (a.bars || []).filter(b => b.measure >= fromM);
  if (!bars.length) return [];
  if (mode === 'bars') return bars.map(b => b.time);
  return (a.beats || []).filter(t => t >= bars[0].time - 1e-6);
}

// What the output latency hides: the sound at audioTime() reaches the ears
// that much later, so a tap in time with it lands that much late (and the
// cursor drawn on audioTime() would run that much ahead — see heardTime).
function tapLatency() {
  if (!playBuffer || !audioCtx) return 0;
  return ((audioCtx.outputLatency || 0) + (audioCtx.baseLatency || 0)) * playbackRate;
}

function applyTaps() {
  if (!tapState) return;
  const a = arrangements[currentArr];
  const smooth = document.getElementById('tapSmooth')?.checked !== false;
  const times = smooth ? smoothTaps(tapState.taps) : tapState.taps.slice();
  const warp = buildTimeWarp(tapState.base);
  const plan = planTaps(tapState.base, warp, {
    points: times.map((d, i) => [previewScale(tapState.grid[i]), d]),
    songStartO: previewScale((a.beats || [])[0] ?? tapState.grid[0]),
    tailO: previewScale(songEndChartTime(a)),
  });
  syncAnchors.splice(0, syncAnchors.length, ...plan);
  placedByHand(...times.map((_, i) => previewScale(tapState.grid[i])));
  renderAnchorsList();
  updatePendingChangesInfo();
  showArr(currentArr);
  renderTapUi();
}

function startTapSync() {
  const a = arrangements[currentArr];
  if (!a || !isGpJob()) return;
  if (!playBuffer && !document.getElementById('syncAudio')?.src) {
    toast(T('A gravação ainda não carregou.'), 'err');
    return;
  }
  if (refusePlayForWwise()) return;
  const pick = document.getElementById('tapMode').value;
  if (pick === 'attacks') { startMarkedRun(a); return; }
  const fromM = parseInt(document.getElementById('tapFromBar').value, 10) || 1;
  const mode = pick === 'beats' ? 'beats' : 'bars';
  const grid = tapGrid(a, fromM, mode);
  if (!grid.length) { toast(T('Esta pista não tem compassos para marcar.'), 'err'); return; }
  tapState = { grid, taps: [], base: syncAnchors.map(x => x.slice()), kind: a.kind, mode, fromM };
  const first = (a.bars || [])[0];
  if (first && fromM <= first.measure) audioSeek(0);  // the song's first bar: from the very start
  if (!audioIsPlaying()) audioPlay();
  renderTapUi();
}

function tapNow() {
  if (!tapState) return;
  if (!audioIsPlaying()) { toast(T('Dá play para marcar a ouvir.'), 'err'); return; }
  if (tapState.mode === 'attacks') { markedTap(); return; }
  const d = playheadDisplay(Math.max(0, audioTime() - tapLatency()));
  const prev = tapState.taps[tapState.taps.length - 1];
  if (prev != null && d <= prev + 0.05) return;  // a double press
  tapState.taps.push(d);
  applyTaps();
  if (tapState.taps.length >= tapState.grid.length) stopTapSync();
}

function undoTap() {
  if (!tapState || !tapState.taps.length) return;
  tapState.taps.pop();
  if (tapState.mode === 'attacks') applyMarkedRun(); else applyTaps();
}

function stopTapSync() {
  if (!tapState) return;
  if (tapState.mode === 'attacks') { finishMarkedRun(); return; }
  const n = tapState.taps.length;
  tapState = null;
  renderTapUi();
  notePendingChange();  // the whole run is one step of undo
  if (n) toast(T('{n} toque(s) aplicados — pendentes até "Aplicar e reconstruir".', { n }), 'ok');
}

function renderTapUi() {
  const card = document.getElementById('tapSyncCard');
  if (!card) return;
  const on = !!tapState;
  card.classList.toggle('tap-armed', on);
  document.getElementById('tapStart').hidden = on;
  document.getElementById('tapArmed').hidden = !on;
  for (const id of ['tapFromBar', 'tapMode']) document.getElementById(id).disabled = on;
  const attacks = on ? tapState.mode === 'attacks' : document.getElementById('tapMode').value === 'attacks';
  document.getElementById('tapFromRow').hidden = attacks;
  document.getElementById('tapSmoothLbl').hidden = attacks;
  document.getElementById('tapAttacksHint').hidden = !attacks;
  const st = document.getElementById('tapStatus');
  if (!on) { st.textContent = ''; return; }
  if (attacks) {
    st.textContent = T('{n} ataque(s) marcados nesta passagem. B marca, Backspace tira o último, Esc termina.', { n: tapState.taps.length });
    return;
  }
  const a = arrangements[currentArr];
  const i = tapState.taps.length;
  const bar = (t) => {
    const b = (a.bars || []).filter(x => x.time <= t + 1e-6).pop();
    return b ? b.measure : '?';
  };
  const k = i + 1, n = tapState.grid.length;
  let txt = i >= n ? ''
    : tapState.mode === 'bars'
      ? T('Próximo toque: compasso {bar} ({k} de {n}).', { bar: bar(tapState.grid[i]), k, n })
      : T('Próximo toque: tempo {k} de {n}, no compasso {bar}.', { bar: bar(tapState.grid[i]), k, n });
  if (i >= 2) {
    const beats = (a.beats || []).filter(t => t >= tapState.grid[i - 2] - 1e-6 && t < tapState.grid[i - 1] - 1e-6).length || 1;
    const dt = tapState.taps[i - 1] - tapState.taps[i - 2];
    if (dt > 0) txt += ' ' + T('Último: ♩ = {bpm}.', { bpm: (beats * 60 / dt).toFixed(1) });
  }
  st.textContent = txt;
}

function fillTapBars() {
  const sel = document.getElementById('tapFromBar');
  if (!sel || tapState) return;
  const bars = (arrangements[currentArr] || {}).bars || [];
  const prev = parseInt(sel.value, 10);
  sel.innerHTML = bars.map(b => `<option value="${b.measure}">${b.measure}</option>`).join('');
  if (bars.some(b => b.measure === prev)) sel.value = String(prev);
}

(function wireTapSync() {
  document.getElementById('tapStart')?.addEventListener('click', startTapSync);
  // pointerdown, not click: a click fires on release, tens of ms after the press.
  document.getElementById('tapHit')?.addEventListener('pointerdown', e => { e.preventDefault(); tapNow(); });
  document.getElementById('tapUndo')?.addEventListener('click', undoTap);
  document.getElementById('tapStop')?.addEventListener('click', stopTapSync);
  document.getElementById('tapSmooth')?.addEventListener('change', () => { if (tapState && tapState.mode !== 'attacks') applyTaps(); });
  document.getElementById('tapMode')?.addEventListener('change', renderTapUi);
  // Capture phase, ahead of the page's own keys: while marking, Backspace
  // takes the last tap back (not "delete the selected notes") and Esc ends.
  document.addEventListener('keydown', e => {
    if (!tapState || e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target;
    if (el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'range'].includes(el.type)))) return;
    if (e.key === 'b' || e.key === 'B') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) tapNow(); }
    else if (e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); undoTap(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stopTapSync(); }
  }, true);
})();

// ── "Sincronizar automaticamente" (EXPERIMENTAL) ─────────────────────────────
// The server moves each of the chart's beats to where the recording plays them,
// the tempo allowed to wander slowly (/detect-beat-sync). What comes back is
// treated exactly like taps: each bar's downbeat → its aligned instant, through
// planTaps, so it previews, rides "Aplicar e reconstruir" and is ONE undo step.
// Bars whose notes did not land on attacks are left out (the warp interpolates
// across them) and listed, with the first bars after a rest, to check by ear.
// The corrections the user already made (handHeld) do not move: the server
// aligns the bars between them, and they go into the plan as they are.
const AUTO_SYNC_MIN_SUPPORT = 0.5;  // mean attack strength under a bar's notes to trust it
let autoSyncBusy = false;

// The pending corrections of the chart the automatic sync must keep: the
// user's own (never its previous run's), from `fromO` on. A lone one is the
// "Início", only asked to be about right, so it stays the start of the search;
// one at or past the last note only carries the tail along.
function handHeld(a, base, fromO) {
  if (base.length < 2 || document.getElementById('autoSyncKeep')?.checked === false) return [];
  const lastO = previewScale(Math.max(...(a.notes || []).map(n => n.time)));
  return base.filter(([o]) => o > fromO - AUTO_PLACED_EPS && o < lastO - AUTO_PLACED_EPS
    && !isAutoPlaced(a.kind, o));
}

async function runAutoSync() {
  const a = arrangements[currentArr];
  if (!a || !isGpJob() || autoSyncBusy || tapState) return;
  const fromM = parseInt(document.getElementById('autoSyncFromBar').value, 10) || 1;
  const grid = tapGrid(a, fromM, 'beats');
  if (grid.length < 2) { toast(T('Esta pista não tem compassos para alinhar.'), 'err'); return; }
  const status = document.getElementById('autoSyncStatus');
  const btn = document.getElementById('autoSyncRun');
  const kind = a.kind;
  const base = syncAnchors.map(x => x.slice());
  const warp = buildTimeWarp(base);
  const off = recordingDisplay(0);  // display → seconds of the recording
  const rec = t => warp(previewScale(t)) - off;
  const noteTimes = [...new Set((a.notes || []).map(n => n.time))]
    .filter(t => t >= grid[0] - 1e-6).sort((x, y) => x - y);
  const hand = handHeld(a, base, previewScale(grid[0]));
  autoSyncBusy = true;
  btn.disabled = true;
  status.textContent = T('A analisar a gravação… (pode demorar um minuto)');
  renderAutoSyncCheck([]);
  let res;
  try {
    res = await getJSON(`/jobs/${selectedJob.id}/detect-beat-sync`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        beats: grid.map(rec), notes: noteTimes.map(rec), held: hand.map(([, d]) => d - off),
      }),
    });
  } catch (e) {
    status.textContent = T('Não foi possível analisar: {msg}', { msg: e.message });
    return;
  } finally {
    autoSyncBusy = false;
    btn.disabled = false;
  }
  if (arrangements[currentArr]?.kind !== kind) { status.textContent = ''; return; }  // tab switched meanwhile
  const barAt = new Map((a.bars || []).map(b => [b.time.toFixed(6), b.measure]));
  const points = [], check = new Set(), bpms = [];
  // The bar holding each beat that follows a rest, and the bar after it.
  const downbeats = grid.map((t, i) => [i, barAt.get(t.toFixed(6))]).filter(([, m]) => m != null);
  for (const g of res.after_gap) {
    const k = downbeats.findLastIndex(([i]) => i <= g);
    for (const [, m] of downbeats.slice(Math.max(0, k), k + 2)) check.add(m);
  }
  let prev = null;
  grid.forEach((t, i) => {
    const m = barAt.get(t.toFixed(6));
    if (m == null) return;
    const s = res.support[i];
    if (res.times[i] >= res.duration) return;
    if (s == null) return;  // no note on it: the warp carries it
    if (s < AUTO_SYNC_MIN_SUPPORT) { check.add(m); return; }
    points.push([previewScale(t), res.times[i] + off]);
    if (prev) {
      const beats = grid.slice(prev.i, i).length;
      const dt = res.times[i] - res.times[prev.i];
      if (dt > 0) bpms.push(beats * 60 / dt);
    }
    prev = { i };
  });
  const moved = points.filter(([o]) => !hand.some(([h]) => Math.abs(h - o) < AUTO_PLACED_EPS));
  if (!moved.length || res.evidence_after <= res.evidence_before * 1.02) {
    status.textContent = T('Não encontrei um alinhamento melhor do que o atual — nada foi mudado.');
    return;
  }
  const plan = planTaps(base, warp, {
    points: [...moved, ...hand].sort((x, y) => x[0] - y[0]),
    songStartO: previewScale((a.beats || [])[0] ?? grid[0]),
    tailO: previewScale(songEndChartTime(a)),
  });
  // Whatever is not a correction of the user's left as it was is this run's.
  autoPlacedByKind[kind] = plan.filter(([o, d]) => !base.some(([bo, bd]) =>
    bo === o && Math.abs(bd - d) < 1e-6 && !isAutoPlaced(kind, bo))).map(([o]) => o);
  syncAnchors.splice(0, syncAnchors.length, ...plan);
  renderAnchorsList();
  updatePendingChangesInfo();
  showArr(currentArr);
  notePendingChange();
  const lo = Math.min(...bpms), hi = Math.max(...bpms);
  status.textContent = T('{n} compassos alinhados (♩ entre {lo} e {hi}). Ouve o resultado — um Ctrl+Z desfaz tudo; fica pendente até "Aplicar e reconstruir".', {
    n: moved.length, lo: bpms.length ? lo.toFixed(1) : '—', hi: bpms.length ? hi.toFixed(1) : '—',
  });
  if (hand.length === 1) status.textContent += ' ' + T('A correção que já tinhas feito à mão ficou onde estava.');
  else if (hand.length) status.textContent += ' ' + T('As {n} correções que já tinhas feito à mão ficaram onde estavam.', { n: hand.length });
  renderAutoSyncCheck([...check].sort((x, y) => x - y));
}

function renderAutoSyncCheck(bars) {
  const row = document.getElementById('autoSyncCheckRow');
  const list = document.getElementById('autoSyncCheckList');
  if (!row) return;
  row.hidden = !bars.length;
  list.replaceChildren(...barRanges(bars).slice(0, 40).map(([first, last]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'secondary';
    b.textContent = first === last ? String(first) : `${first}–${last}`;
    b.title = T('Pôr o cursor no compasso {n}', { n: first });
    b.addEventListener('click', () => goToBar(first));
    return b;
  }));
}

function fillAutoSyncBars() {
  const sel = document.getElementById('autoSyncFromBar');
  if (!sel) return;
  const bars = (arrangements[currentArr] || {}).bars || [];
  const prev = parseInt(sel.value, 10);
  sel.innerHTML = bars.map(b => `<option value="${b.measure}">${b.measure}</option>`).join('');
  if (bars.some(b => b.measure === prev)) sel.value = String(prev);
}

document.getElementById('autoSyncRun')?.addEventListener('click', runAutoSync);

// ── The recording's attacks over the score ("Ataques da gravação") ───────────
// /detect-attacks says where the recording has attacks (seconds of the
// recording; measured on the separated guitar stem when there is one, else on
// the mix). They are drawn in the band above the staff and compared with the
// notes AS SHOWN NOW (pending edits and sync included), so a tab whose rhythm
// is wrong shows where: a note with no attack near it, or a strong attack with
// no note. A picture to check by ear — nothing in the chart changes.
const ATTACK_MATCH_S = 0.06;   // a note and an attack this close are one strike
const ATTACK_STRONG = 0.35;    // a weaker attack with no note is drawn but not counted (bleed, ghost strums)
let recAttacks = null;         // {job, source, attacks: [[seconds, strength], …], duration}
let attacksBusy = false;
let attackStats = null;        // {notes, matched, lonely, extra}
let attackDiffs = [];          // display times of the differences, for ◀ ▶
let attackSources = [];        // the separated instruments the attacks can be measured on
let attackSourceTouched = false;  // the user picked one: no default per chart any more

function resetAttacks() {
  recAttacks = null;
  attackStats = null;
  attackDiffs = [];
  attackSourceTouched = false;
  document.getElementById('attacksShow').checked = true;
  loadAttackSources();
  renderAttacksCard();
}

async function loadAttackSources() {
  const job = selectedJob && selectedJob.id;
  attackSources = [];
  levelStems = [];
  levelStemsFor = null;
  levelsOnsetFailed = {};
  fillAttackSources();
  if (!job) return;
  try {
    const d = await getJSON(`/jobs/${job}/attack-sources`);
    if (selectedJob && selectedJob.id === job) {
      attackSources = d.stems || [];
      levelStems = d.level_stems || [];
      levelStemsFor = job;
      fillAttackSources();
      populateLevelsSources();
    }
  } catch { /* the card can still measure the mix */ }
}

// The instrument a chart is compared with unless the user picked one: the
// separated bass for the Bass chart, the guitar for the others, else the mix.
function defaultAttackSource() {
  const a = arrangements[currentArr];
  const want = a && a.kind === 'Bass' ? 'bass' : 'guitar';
  return attackSources.includes(want) ? want : 'mix';
}

function fillAttackSources() {
  const sel = document.getElementById('attacksSource');
  if (!sel) return;
  const keep = attackSourceTouched ? sel.value : defaultAttackSource();
  const values = ['mix', ...attackSources];
  sel.innerHTML = values.map(v => `<option value="${esc(v)}">${esc(v === 'mix' ? T('Mistura completa') : (STEM_LABELS[v] || v))}</option>`).join('');
  sel.value = values.includes(keep) ? keep : 'mix';
}

function attacksVisible() {
  return !!(recAttacks && selectedJob && recAttacks.job === selectedJob.id
    && document.getElementById('attacksShow').checked);
}

// The comparison and its drawing, for the note groups showArr is drawing.
function attacksSvg(groups, warp, W, SB) {
  const off = recordingDisplay(0);  // seconds of the recording → display time
  const att = recAttacks.attacks;
  const used = new Array(att.length).fill(false);
  const lonely = [];
  let notes = 0, matched = 0, j = 0;
  const times = groups.map(g => warp(previewScale(g.time))).sort((x, y) => x - y);
  for (const t of times) {
    const rec = t - off;
    if (rec < 0 || rec > recAttacks.duration) continue;
    notes++;
    while (j < att.length && att[j][0] < rec - ATTACK_MATCH_S) j++;
    let hit = false;
    for (let k = j; k < att.length && att[k][0] <= rec + ATTACK_MATCH_S; k++) { used[k] = true; hit = true; }
    if (hit) matched++; else lonely.push(t);
  }
  const extra = [];
  let svg = '';
  const tick = T('Ataque na gravação'), lone = T('Ataque forte na gravação sem nota na partitura');
  att.forEach(([rec, str], k) => {
    const t = rec + off, x = timeToX(t);
    const strong = !used[k] && str >= ATTACK_STRONG;
    if (strong) extra.push(t);
    if (x < 24 || x > W - 4) return;
    const h = 4 + 9 * str;
    if (strong)
      svg += `<line x1="${x}" y1="29" x2="${x}" y2="${SB}" stroke="#ff9f43" stroke-width="1" stroke-dasharray="3,4" opacity=".45"/>`
        + `<line x1="${x}" y1="${29 - h}" x2="${x}" y2="29" stroke="#ff9f43" stroke-width="2.5"><title>${esc(lone)}</title></line>`;
    else
      svg += `<line x1="${x}" y1="${29 - h}" x2="${x}" y2="29" stroke="#5ec8f2" stroke-width="2" opacity="${used[k] ? 0.6 + 0.4 * str : 0.35}"><title>${esc(tick)}</title></line>`;
  });
  const noAttack = T('Nota sem ataque perto na gravação');
  for (const t of lonely) {
    const x = timeToX(t);
    if (x < 24 || x > W - 4) continue;
    svg += `<line x1="${x}" y1="29" x2="${x}" y2="${SB}" stroke="#ff9f43" stroke-width="1" stroke-dasharray="1,4" opacity=".55"/>`
      + `<circle cx="${x}" cy="22" r="4.5" fill="none" stroke="#ff9f43" stroke-width="2"><title>${esc(noAttack)}</title></circle>`;
  }
  attackStats = { notes, matched, lonely: lonely.length, extra: extra.length };
  attackDiffs = [...lonely, ...extra].sort((x, y) => x - y);
  return svg;
}

function renderAttacksCard() {
  const status = document.getElementById('attacksStatus');
  if (!status) return;
  const mine = recAttacks && selectedJob && recAttacks.job === selectedJob.id;
  document.getElementById('attacksRunLabel').textContent = mine ? T('Detetar outra vez') : T('Detetar ataques');
  document.getElementById('attacksShowLbl').hidden = !mine;
  const shown = attacksVisible();
  document.getElementById('attacksNav').hidden = !(shown && attackDiffs.length);
  const lg = document.getElementById('attacksLegend');
  if (lg) {
    if (shown && !lg.innerHTML) lg.innerHTML = attacksLegendItems().join('');
    lg.hidden = !shown;
  }
  const sel = document.getElementById('attacksSource');
  if (!attackSourceTouched && sel && sel.value !== defaultAttackSource()) sel.value = defaultAttackSource();
  if (attacksBusy) { status.textContent = T('A analisar a gravação… (pode demorar um minuto)'); return; }
  if (!mine) { status.textContent = ''; return; }
  const src = recAttacks.source;
  const where = src === 'mix'
    ? T('Medido na mistura completa — a bateria e a voz também contam. Para medir um só instrumento, separa os instrumentos (Áudio ▾ → Separar instrumentos) e deteta outra vez.')
    : src === 'guitar'
      ? T('Medido no stem de guitarra (todas as guitarras juntas).')
      : T('Medido no instrumento separado: {name}.', { name: STEM_LABELS[src] || src });
  const st = shown && attackStats ? attackStats : null;
  status.textContent = where + ' ' + (st
    ? T('Ataques: {n} · notas com um ataque perto: {ok} de {total} · notas sem ataque: {lonely} · ataques fortes sem nota: {extra}.', {
      n: recAttacks.attacks.length, ok: st.matched, total: st.notes, lonely: st.lonely, extra: st.extra,
    })
    : T('Ataques: {n}.', { n: recAttacks.attacks.length }));
}

async function runAttacks() {
  if (!selectedJob || !isGpJob() || attacksBusy) return;
  const job = selectedJob.id;
  const source = document.getElementById('attacksSource').value || 'mix';
  // Nothing separated yet: the mix is all there is, and its drums and voice
  // bury the differences — the user decides whether that is worth it.
  if (source === 'mix' && !attackSources.length && !await confirmModal(T(
    'Ainda não há instrumentos separados, por isso os ataques vão ser medidos na mistura completa: a bateria e a voz também contam, e as diferenças com a tab ficam pouco claras. Para medir um só instrumento, separa-os primeiro (Áudio ▾ → Separar instrumentos — demora alguns minutos). Medir na mistura mesmo assim?'), T('Medir na mistura'))) return;
  if (!selectedJob || selectedJob.id !== job || attacksBusy) return;
  attacksBusy = true;
  document.getElementById('attacksRun').disabled = true;
  renderAttacksCard();
  let res;
  try {
    res = await getJSON(`/jobs/${job}/detect-attacks?source=${encodeURIComponent(source)}`, { method: 'POST' });
  } catch (e) {
    attacksBusy = false;
    document.getElementById('attacksRun').disabled = false;
    renderAttacksCard();
    document.getElementById('attacksStatus').textContent = T('Não foi possível analisar: {msg}', { msg: e.message });
    return;
  }
  attacksBusy = false;
  document.getElementById('attacksRun').disabled = false;
  if (!selectedJob || selectedJob.id !== job) return;  // another project opened meanwhile
  recAttacks = { job, ...res };
  document.getElementById('attacksShow').checked = true;
  showArr(currentArr);
}

// The previous/next difference from the cursor: the cursor goes there and the
// view centres on it.
function goToAttackDiff(dir) {
  const now = playheadDisplay(audioTime());
  const t = dir > 0 ? attackDiffs.find(d => d > now + 0.02)
    : attackDiffs.findLast(d => d < now - 0.02);
  if (t == null) { toast(T('Sem diferenças nesse sentido.')); return; }
  audioSeek(Math.max(0, t - viewOrigin));
  centreScoreOn(t);
}

// ── "Acertar pelos ataques": the start set from the recording's attacks ─────
// A chart whose bars come from someone else's timestamps (Songsterr's marks for
// a video) can sit a constant few tens of ms off the audio. Every note is
// compared with the attacks around it and the chart is moved, as a whole, by
// the shift that puts the most notes on an attack — a cross-correlation, not
// nearest-neighbour pairing: with eighths 158 ms apart and the chart 100 ms
// early, each note's NEAREST attack is the next note's. A rhythm so regular
// that two shifts fit as well is refused rather than guessed.
const ATTACK_LAG_S = 0.015;      // the picked attack sits ~15 ms after the strike (measured, see CLAUDE.md)
const ATTACK_OFFSET_MAX_S = 0.3; // farthest shift looked for
const ATTACK_OFFSET_TOL_S = 0.025;
// notes: recording seconds of the note groups (sorted); attacks: [[s, strength]] (sorted).
// → {offset, matched, notes, drift} | {error: 'few'|'ambiguous', …}
function attackOffset(notes, attacks) {
  const MAX = ATTACK_OFFSET_MAX_S, TOL = ATTACK_OFFSET_TOL_S;
  const at = attacks.map(a => a[0]);
  const near = notes.map(t => {
    let lo = 0, hi = at.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (at[m] < t - MAX - TOL) lo = m + 1; else hi = m; }
    const d = [];
    for (let k = lo; k < at.length && at[k] <= t + MAX + TOL; k++) d.push(at[k] - t);
    return d;
  });
  const score = c => near.reduce((n, d) => n + (d.some(x => Math.abs(x - c) <= TOL) ? 1 : 0), 0);
  const cands = [];
  for (let c = -MAX; c <= MAX + 1e-9; c += 0.002) cands.push([c, score(c)]);
  let best = cands[0];
  for (const x of cands) if (x[1] > best[1] || (x[1] === best[1] && Math.abs(x[0]) < Math.abs(best[0]))) best = x;
  const matchedAt = c => notes.map((t, i) => {
    let b = null;
    for (const x of near[i]) if (Math.abs(x - c) <= TOL && (b == null || Math.abs(x - c) < Math.abs(b - c))) b = x;
    return b;
  });
  const pairs = matchedAt(best[0]);
  const ds = pairs.filter(x => x != null);
  if (ds.length < 12 || ds.length < 0.3 * notes.length) return { error: 'few', matched: ds.length, notes: notes.length };
  const rival = cands.filter(x => Math.abs(x[0] - best[0]) > 2 * TOL).reduce((m, x) => Math.max(m, x[1]), 0);
  if (rival >= 0.92 * best[1]) return { error: 'ambiguous', matched: ds.length, notes: notes.length };
  const median = v => { const s = [...v].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const third = Math.floor(ds.length / 3);
  const drift = third >= 6 ? median(ds.slice(-third)) - median(ds.slice(0, third)) : 0;
  return { offset: median(ds) - ATTACK_LAG_S, matched: ds.length, notes: notes.length, drift };
}

async function alignStartToAttacks() {
  const a = arrangements[currentArr];
  const info = document.getElementById('attackAlignInfo');
  if (!a || !isGpJob() || attacksBusy) return;
  const job = selectedJob.id;
  if (!(recAttacks && recAttacks.job === job)) {
    // Measured where "Ataques da gravação" would; the mix is fine here — its
    // drum hits sit on the beats as well.
    const source = defaultAttackSource();
    attacksBusy = true;
    renderAttacksCard();
    info.textContent = T('A analisar a gravação… (pode demorar um minuto)');
    try {
      const res = await getJSON(`/jobs/${job}/detect-attacks?source=${encodeURIComponent(source)}`, { method: 'POST' });
      if (!selectedJob || selectedJob.id !== job) return;
      recAttacks = { job, ...res };
      document.getElementById('attacksShow').checked = true;
    } catch (e) {
      info.textContent = T('Não foi possível analisar: {msg}', { msg: e.message });
      return;
    } finally {
      attacksBusy = false;
      renderAttacksCard();
    }
  }
  const chartT = currentArrFirstNoteTime();
  if (chartT == null || arrangements[currentArr] !== a) return;
  const warp = buildTimeWarp(syncAnchors);
  const off = recordingDisplay(0);
  const groups = [];
  for (const n of [...soundingNotes(a)].sort((x, y) => x.time - y.time))
    if (!groups.length || n.time - groups[groups.length - 1] > 0.03) groups.push(n.time);
  const notes = groups.map(t => warp(previewScale(t)) - off)
    .filter(t => t >= 0 && t <= recAttacks.duration).sort((x, y) => x - y);
  const r = attackOffset(notes, recAttacks.attacks);
  if (r.error === 'few') {
    info.textContent = T('Só {m} de {n} notas têm um ataque perto, a qualquer distância até 0,3 s — não chega para acertar. Acerta primeiro o início de ouvido (ou "Detetar 1ª nota") e tenta outra vez.', { m: r.matched, n: r.notes });
    showArr(currentArr);
    return;
  }
  if (r.error === 'ambiguous') {
    info.textContent = T('O ritmo é tão regular que há mais do que um encaixe possível com os ataques — não arrisquei. Acerta o início de ouvido até ficar perto e tenta outra vez.');
    showArr(currentArr);
    return;
  }
  const ms = Math.round(r.offset * 1000);
  let msg;
  if (Math.abs(r.offset) < 0.005) {
    msg = T('Já está acertado: as notas batem com os ataques ({m} de {n} notas).', { m: r.matched, n: r.notes });
  } else {
    const origT = previewScale(chartT);
    shiftTrackStart(origT, warp(origT) + r.offset);
    renderAnchorsList();
    updatePendingChangesInfo();
    msg = (r.offset > 0
      ? T('A pista avançou {ms} ms: as notas estavam antes dos ataques.', { ms: Math.abs(ms) })
      : T('A pista recuou {ms} ms: as notas estavam depois dos ataques.', { ms: Math.abs(ms) }))
      + ' ' + T('{m} de {n} notas batem com um ataque. Fica pendente até "Aplicar e reconstruir" (Ctrl+Z desfaz).', { m: r.matched, n: r.notes });
    if (arrangements.length > 1 && syncMain !== a.kind)
      msg += ' ' + T('As outras pistas não mudaram: escolhe esta como "Pista principal" para elas acompanharem, ou repete em cada uma.');
  }
  if (Math.abs(r.drift) > 0.03)
    msg += ' ' + T('Atenção: no fim da música as notas estão {ms} ms mais {dir} do que no princípio — o andamento também precisa de acerto (Andamento, ou "Marcar a ouvir").', {
      ms: Math.round(Math.abs(r.drift) * 1000), dir: r.drift > 0 ? T('adiantadas') : T('atrasadas'),
    });
  info.textContent = msg;
  showArr(currentArr);
}
document.getElementById('attackAlign')?.addEventListener('click', alignStartToAttacks);

document.getElementById('attacksRun')?.addEventListener('click', runAttacks);
document.getElementById('attacksShow')?.addEventListener('change', () => showArr(currentArr));
document.getElementById('attacksSource')?.addEventListener('change', () => { attackSourceTouched = true; });
document.getElementById('attacksPrev')?.addEventListener('click', () => goToAttackDiff(-1));
document.getElementById('attacksNext')?.addEventListener('click', () => goToAttackDiff(1));

// ── Attacks marked by ear ("Marcar a ouvir" → "Toco em cada ataque") ────────
// Liam's request: tap every strum while listening, and the chart's notes can
// then be compared with — and snapped to — the rhythm actually heard, without
// the timeline moving. The taps are seconds of the RECORDING (what the playhead
// plays, minus the output latency and the build's "Silêncio inicial"), so no
// sync correction can move them; they are stored per chart on the server
// (PUT /jobs/{id}/marked-attacks), not as a pending edit — the build never
// uses them. A new run replaces the taps between where it started and its last
// tap, so a passage is re-marked without touching the rest.
const MARKED_MATCH_S = 0.08;   // a note and a tap this close are one strike (a hand is less exact than a detector)
const MARKED_SNAP_S = 0.25;    // "Encaixar": the farthest a note group goes to reach a tap
const MARKED_UNDO_MAX = 20;
let markedByKind = {};         // chart kind → [seconds of the recording], sorted
let markedSaved = {};          // chart kind → JSON of what the server holds
let markedUndo = [];           // [{kind, times}] — what each change replaced
let markedStats = null;        // {taps, notes, matched, lonely, extra, meanMs}
let markedDiffs = [];          // display times of the differences, for ◀ ▶

function markedFor(kind) { return markedByKind[kind] || []; }

function markedVisible() {
  const a = arrangements[currentArr];
  return !!(a && markedFor(a.kind).length && document.getElementById('markedShow')?.checked !== false);
}

function pushMarkedUndo(kind) {
  markedUndo.push({ kind, times: markedFor(kind).slice() });
  if (markedUndo.length > MARKED_UNDO_MAX) markedUndo.shift();
}

function setMarked(kind, times) {
  if (times.length) markedByKind[kind] = times; else delete markedByKind[kind];
}

async function saveMarked(job, kind) {
  const times = markedFor(kind);
  const key = JSON.stringify(times);
  if ((markedSaved[kind] || '[]') === key) return;
  try {
    const res = await getJSON(`/jobs/${job}/marked-attacks`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ arrangement: kind, times }),
    });
    if (staleFor(job)) return;
    markedSaved[kind] = JSON.stringify(res.times);
  } catch (e) {
    toast(T('Não foi possível guardar os ataques marcados: {msg}', { msg: e.message }), 'err');
  }
}

function startMarkedRun(a) {
  if (!selectedJob) return;
  const from = Math.max(0, audioTime() - leadInBuilt);
  pushMarkedUndo(a.kind);
  tapState = { mode: 'attacks', kind: a.kind, job: selectedJob.id, taps: [], from, base: markedFor(a.kind).slice(), grid: [] };
  if (!audioIsPlaying()) audioPlay();
  renderTapUi();
  renderMarkedBox();
}

function markedTap() {
  const rec = Math.max(0, audioTime() - tapLatency() - leadInBuilt);
  const prev = tapState.taps[tapState.taps.length - 1];
  if (prev != null && rec <= prev + 0.04) return;  // a double press
  tapState.taps.push(rec);
  applyMarkedRun();
}

// The chart's list with this run in it: the run's span re-marked, the rest kept.
function applyMarkedRun() {
  const st = tapState;
  const taps = st.taps;
  const end = taps.length ? taps[taps.length - 1] : -1;
  const kept = st.base.filter(t => t < st.from - 0.01 || t > end + 0.03);
  setMarked(st.kind, [...kept, ...taps].sort((x, y) => x - y));
  if (arrangements[currentArr] && arrangements[currentArr].kind === st.kind) showArr(currentArr);
  renderTapUi();
}

function finishMarkedRun() {
  const st = tapState;
  tapState = null;
  renderTapUi();
  if (!st.taps.length) markedUndo.pop();  // nothing changed
  else {
    saveMarked(st.job, st.kind);
    toast(T('{n} ataque(s) marcados — guardados com o projeto.', { n: st.taps.length }), 'ok');
  }
  if (arrangements[currentArr]) showArr(currentArr);
  renderMarkedBox();
}

function undoMarked() {
  const last = markedUndo.pop();
  if (!last || !selectedJob || tapState) return;
  setMarked(last.kind, last.times);
  saveMarked(selectedJob.id, last.kind);
  showArr(currentArr);
  renderMarkedBox();
}

async function clearMarked() {
  const a = arrangements[currentArr];
  if (!a || !selectedJob || tapState || !markedFor(a.kind).length) return;
  if (!await confirmModal(T('Apagar os {n} ataques marcados desta pista? Podes desfazer logo a seguir.', { n: markedFor(a.kind).length }))) return;
  pushMarkedUndo(a.kind);
  setMarked(a.kind, []);
  saveMarked(selectedJob.id, a.kind);
  showArr(currentArr);
  renderMarkedBox();
}

// The comparison and its drawing, in the lane just above the staff (the
// detected attacks keep the band above it): green ticks, a tall one with a
// dashed line where nothing was played, a hollow square on a note the hand
// did not mark. Only notes inside the span the taps cover are compared.
function markedSvg(groups, warp, W, SB) {
  const a = arrangements[currentArr];
  const taps = markedFor(a.kind).map(recordingDisplay);
  const times = groups.map(g => warp(previewScale(g.time))).sort((x, y) => x - y);
  const lo = taps[0] - MARKED_MATCH_S, hi = taps[taps.length - 1] + MARKED_MATCH_S;
  const used = new Array(taps.length).fill(false);
  const lonely = [];
  let notes = 0, matched = 0, sum = 0, j = 0;
  for (const t of times) {
    if (t < lo || t > hi) continue;
    notes++;
    while (j < taps.length && taps[j] < t - MARKED_MATCH_S) j++;
    let best = -1;
    for (let k = j; k < taps.length && taps[k] <= t + MARKED_MATCH_S; k++) {
      if (!used[k] && (best < 0 || Math.abs(taps[k] - t) < Math.abs(taps[best] - t))) best = k;
    }
    if (best >= 0) { used[best] = true; matched++; sum += t - taps[best]; } else lonely.push(t);
  }
  const extra = [];
  let svg = '';
  const okTxt = T('Ataque que marcaste'), loneTxt = T('Ataque que marcaste sem nota na partitura');
  taps.forEach((t, k) => {
    if (!used[k]) extra.push(t);
    const x = timeToX(t);
    if (x < 24 || x > W - 4) return;
    if (used[k])
      svg += `<line class="marked-tick" x1="${x}" y1="30" x2="${x}" y2="37" stroke="#4cd97b" stroke-width="2"><title>${esc(okTxt)}</title></line>`;
    else
      svg += `<line x1="${x}" y1="37" x2="${x}" y2="${SB}" stroke="#4cd97b" stroke-width="1" stroke-dasharray="3,4" opacity=".5"/>`
        + `<line class="marked-tick" x1="${x}" y1="26" x2="${x}" y2="37" stroke="#4cd97b" stroke-width="3"><title>${esc(loneTxt)}</title></line>`;
  });
  const noTap = T('Nota sem ataque marcado perto');
  for (const t of lonely) {
    const x = timeToX(t);
    if (x < 24 || x > W - 4) continue;
    svg += `<line x1="${x}" y1="37" x2="${x}" y2="${SB}" stroke="#4cd97b" stroke-width="1" stroke-dasharray="1,4" opacity=".6"/>`
      + `<rect x="${x - 4}" y="${29}" width="8" height="8" fill="none" stroke="#4cd97b" stroke-width="2"><title>${esc(noTap)}</title></rect>`;
  }
  markedStats = { taps: taps.length, notes, matched, lonely: lonely.length, extra: extra.length, meanMs: matched ? 1000 * sum / matched : 0 };
  markedDiffs = [...lonely, ...extra].sort((x, y) => x - y);
  return svg;
}

function markedLegendItems() {
  const note = legendNote(30, 27, 5, LG_BLUE);
  return [
    legendItem(`<line x1="30" y1="6" x2="30" y2="13" stroke="#4cd97b" stroke-width="3"/>${note}`,
      T('Ataque que marcaste e que bate com uma nota')),
    legendItem(`<line x1="30" y1="13" x2="30" y2="36" stroke="#4cd97b" stroke-width="1.5" stroke-dasharray="3,4" opacity=".6"/><line x1="30" y1="0" x2="30" y2="13" stroke="#4cd97b" stroke-width="3.5"/>`,
      T('Ataque que marcaste sem nota na partitura: falta uma nota, ou está noutro sítio?')),
    legendItem(`<line x1="30" y1="13" x2="30" y2="36" stroke="#4cd97b" stroke-width="1.5" stroke-dasharray="1,4" opacity=".7"/><rect x="25" y="3" width="10" height="10" fill="none" stroke="#4cd97b" stroke-width="2.5"/>${note}`,
      T('Quadrado verde: nota sem ataque marcado perto — nota a mais, ou fora de tempo?')),
  ];
}

function renderMarkedBox() {
  const box = document.getElementById('markedBox');
  if (!box) return;
  const a = arrangements[currentArr];
  const n = a ? markedFor(a.kind).length : 0;
  box.hidden = !n;
  document.getElementById('markedUndo').disabled = !markedUndo.length || !!tapState;
  if (!n) return;
  const shown = markedVisible();
  document.getElementById('markedNav').hidden = !(shown && markedDiffs.length);
  const lg = document.getElementById('markedLegend');
  if (shown && !lg.innerHTML) lg.innerHTML = markedLegendItems().join('');
  lg.hidden = !shown;
  for (const id of ['markedClear', 'markedSnapSel']) document.getElementById(id).disabled = !!tapState;
  const st = shown && markedStats ? markedStats : null;
  let txt = T('{n} ataques marcados nesta pista.', { n });
  if (st) {
    txt += ' ' + T('Notas com um toque perto: {ok} de {total} · notas sem toque: {lonely} · toques sem nota: {extra}.', {
      ok: st.matched, total: st.notes, lonely: st.lonely, extra: st.extra,
    });
    if (st.matched >= 4 && Math.abs(st.meanMs) >= 5)
      txt += ' ' + (st.meanMs > 0
        ? T('Em média as notas estão {ms} ms depois dos toques.', { ms: Math.round(st.meanMs) })
        : T('Em média as notas estão {ms} ms antes dos toques.', { ms: Math.round(-st.meanMs) }));
  }
  document.getElementById('markedStatus').textContent = txt;
}

function goToMarkedDiff(dir) {
  const now = playheadDisplay(audioTime());
  const t = dir > 0 ? markedDiffs.find(d => d > now + 0.02) : markedDiffs.findLast(d => d < now - 0.02);
  if (t == null) { toast(T('Sem diferenças nesse sentido.')); return; }
  audioSeek(Math.max(0, t - viewOrigin));
  centreScoreOn(t);
}

// The taps as chart times (the clock the notes and the snap grid are in),
// through the chart's pending tempo/anchors — where they show on the score.
function markedChartTimes() {
  const a = arrangements[currentArr];
  if (!a) return [];
  return markedFor(a.kind).map(s => toneChangeChartTime(recordingDisplay(s)));
}

// "Encaixar as notas selecionadas nos toques": each selected note group (a
// note, a chord) goes to the nearest tap not yet taken, within MARKED_SNAP_S;
// the same note edits as moving it in "Editar notas" (the timeline does not
// move). A clash with a note left behind refuses it all.
function snapSelectedToMarked() {
  const a = arrangements[currentArr];
  if (!a || tapState) return;
  const taps = markedFor(a.kind).map(recordingDisplay);
  if (!taps.length) return;
  const sel = selectedChordNotes().sort((x, y) => x.time - y.time);
  if (!sel.length) { toast(T('Seleciona primeiro as notas a encaixar (clique, Ctrl/Shift+clique ou "Do cursor até ao fim").'), 'err'); return; }
  const groups = [];
  for (const n of sel) {
    const g = groups[groups.length - 1];
    if (g && Math.abs(n.time - g.time) < 0.03) g.notes.push(n); else groups.push({ time: n.time, notes: [n] });
  }
  const warp = buildTimeWarp(syncAnchors);
  const used = new Set();
  const moves = [];
  let far = 0, already = 0;
  for (const g of groups) {
    const d = warp(previewScale(g.time));
    let best = -1;
    taps.forEach((t, k) => {
      if (!used.has(k) && Math.abs(t - d) <= MARKED_SNAP_S && (best < 0 || Math.abs(t - d) < Math.abs(taps[best] - d))) best = k;
    });
    if (best < 0) { far++; continue; }
    used.add(best);
    const target = toneChangeChartTime(taps[best]);
    if (Math.abs(target - g.time) < 0.002) { already++; continue; }
    moves.push({ g, dt: target - g.time });
  }
  if (!moves.length) {
    toast(already ? T('As notas selecionadas já estão nos toques.') : T('Nenhuma nota selecionada tem um toque a menos de {ms} ms.', { ms: MARKED_SNAP_S * 1000 }), already ? 'ok' : 'err');
    return;
  }
  const merged = mergeNoteOverrides(a.notes, noteOverridesByKind[currentKind()] || []);
  const isMoving = m => moves.some(({ g }) => g.notes.some(n => n.string === m.string && Math.abs(n.time - m.time) < 0.001));
  const placed = moves.flatMap(({ g, dt }) => g.notes.map(n => ({ n, time: n.time + dt })));
  const beats = a.beats || [];
  if (placed.some(c => c.time < 0 || (beats.length && c.time > beats[beats.length - 1]))) {
    toast(T('As notas sairiam da música — a partitura só vai até ao último compasso.'), 'err');
    return;
  }
  if (merged.some(m => !isMoving(m) && placed.some(c => c.n.string === m.string && Math.abs(c.time - m.time) < 0.03))) {
    toast(T('Já há uma nota nessa corda nesse tempo.'), 'err');
    return;
  }
  // Every note out first, then every one in: a group may land where another
  // selected group sat.
  placed.forEach(c => deleteNoteAt(c.n.time, c.n.string));
  placed.forEach(c => upsertNoteOverride(noteAsOverride(c.n, c.time, c.n.string, c.n.fret)));
  const shift = new Map(moves.map(({ g, dt }) => [g.time, dt]));
  const times = [...selectedTimes].map(t => {
    for (const [gt, dt] of shift) if (Math.abs(t - gt) < 0.03) return t + dt;
    return t;
  });
  selectedTimes.clear();
  times.forEach(t => selectedTimes.add(t));
  neLast = null;
  updateSelectionInfo();
  showArr(currentArr);
  updatePendingChangesInfo();
  let msg = T('{n} nota(s)/acorde(s) encaixados nos toques — pendentes até "Aplicar e reconstruir".', { n: moves.length });
  if (far) msg += ' ' + T('{n} sem toque a menos de {ms} ms ficaram onde estavam.', { n: far, ms: MARKED_SNAP_S * 1000 });
  toast(msg, 'ok');
}

document.getElementById('markedShow')?.addEventListener('change', () => showArr(currentArr));
document.getElementById('markedPrev')?.addEventListener('click', () => goToMarkedDiff(-1));
document.getElementById('markedNext')?.addEventListener('click', () => goToMarkedDiff(1));
document.getElementById('markedUndo')?.addEventListener('click', undoMarked);
document.getElementById('markedClear')?.addEventListener('click', clearMarked);
document.getElementById('markedSnapSel')?.addEventListener('click', snapSelectedToMarked);

function barTempoMessage(fromM, toM, bpm, delta) {
  const which = fromM === toM ? T('Compasso {n}', { n: fromM }) : T('Compassos {from}–{to}', { from: fromM, to: toM });
  const shift = Math.abs(delta) < 0.0005 ? T('o resto não se mexe')
    : delta > 0 ? T('o resto da música atrasa {s} s', { s: Math.abs(delta).toFixed(3) })
      : T('o resto da música adianta {s} s', { s: Math.abs(delta).toFixed(3) });
  return `${which}: ♩ = ${Number(bpm.toFixed(1))} BPM (${shift}).`;
}

// Fill a "até ao compasso" select with the bars from `fromM` on, and the BPM
// field with that bar's current tempo.
function fillBarTempoControls(fromM, toSel, bpmInput) {
  const bars = (arrangements[currentArr] || {}).bars || [];
  const prev = parseInt(toSel.value, 10);
  toSel.innerHTML = bars.filter(b => b.measure >= fromM)
    .map(b => `<option value="${b.measure}">${b.measure}</option>`).join('');
  toSel.value = String(prev >= fromM && bars.some(b => b.measure === prev) ? prev : fromM);
  const bpm = barDisplayBpm(fromM);
  bpmInput.value = bpm ? bpm.toFixed(1) : '';
}

(function wireBarSync() {
  const barSel = document.getElementById('barSyncBar');
  const fromCursor = document.getElementById('barSyncFromCursor');
  const refSel = document.getElementById('barSyncRefArr');
  const fromRef = document.getElementById('barSyncFromRef');
  const info = document.getElementById('barSyncInfo');
  if (!fromCursor) return;

  fromCursor.addEventListener('click', () => {
    if (!isGpJob()) return;
    const measure = parseInt(barSel.value, 10);
    if (!alignBarTo(measure, currentPlayheadT + viewOrigin)) { toast(T('compasso não encontrado'), 'err'); return; }
    info.textContent = T('Compasso {n} alinhado com o cursor ({s}s).', { n: measure, s: currentPlayheadT.toFixed(2) });
    toast(T('Compasso {n} alinhado com o cursor', { n: measure }), 'ok');
  });

  fromRef.addEventListener('click', () => {
    if (!isGpJob()) return;
    const measure = parseInt(barSel.value, 10);
    const refIdx = parseInt(refSel.value, 10);
    if (isNaN(refIdx) || !arrangements[refIdx]) { toast(T('escolhe uma pista de referência'), 'err'); return; }
    const target = refBarTarget(refIdx, measure);
    if (target == null || !alignBarTo(measure, target)) {
      toast(T('compasso {n} não existe nas duas pistas', { n: measure }), 'err'); return;
    }
    const refKind = arrangements[refIdx].kind;
    info.textContent = T('Compasso {n} alinhado com o compasso {n} de {ref} ({s}s).', { n: measure, ref: arrLabel(refKind), s: (target - viewOrigin).toFixed(2) });
    toast(T('Compasso {n} sincronizado com {ref}', { n: measure, ref: arrLabel(refKind) }), 'ok');
  });

  const bpmInput = document.getElementById('barBpm');
  const toSel = document.getElementById('barBpmTo');
  const refreshTempo = () => fillBarTempoControls(parseInt(barSel.value, 10), toSel, bpmInput);
  barSel.addEventListener('change', refreshTempo);
  document.getElementById('barBpmApply').addEventListener('click', () => {
    const fromM = parseInt(barSel.value, 10), toM = parseInt(toSel.value, 10);
    const bpm = parseFloat(bpmInput.value);
    const r = setBarsTempo(fromM, toM, bpm);
    if (!r.ok) { toast(r.why, 'err'); return; }
    info.textContent = barTempoMessage(fromM, toM, bpm, r.delta);
    toast(info.textContent, 'ok');
  });
})();

// ---- Click-a-note bar-align popup ('baralign' mode) ----
// A faster entry to alignBarTo for doing MANY corrections: click a note, a
// small floating popup opens with the bar numbers (the note's own bar
// pre-selected); confirm "= cursor" (or "= pista") and that bar snaps to the
// cursor / the reference track, dragging the following notes into place.
function openBarAlignPopup(chartT, clientX, clientY) {
  const a = arrangements[currentArr];
  if (!a || !(a.bars && a.bars.length)) { toast(T('sem compassos nesta pista'), 'err'); return; }
  const pop = document.getElementById('barAlignPopup');
  const barSel = document.getElementById('baBar');
  barSel.innerHTML = a.bars.map(b => `<option value="${b.measure}">${T('Compasso {n}', { n: b.measure })}</option>`).join('');
  const containing = [...a.bars].filter(b => b.time <= chartT + 1e-6).pop();
  if (containing) barSel.value = String(containing.measure);
  fillBarTempoControls(parseInt(barSel.value, 10), document.getElementById('baBarTo'),
    document.getElementById('baBpm'));
  document.getElementById('baBpmInfo').textContent = '';
  const others = arrangements.map((x, i) => ({ x, i })).filter(o => o.i !== currentArr);
  document.getElementById('baRefWrap').style.display = others.length ? '' : 'none';
  document.getElementById('baRefArr').innerHTML =
    others.map(o => `<option value="${o.i}">${esc(o.x.kind)}</option>`).join('');
  pop.hidden = false;
  placePopup(pop, clientX, clientY);
}
function closeBarAlignPopup() { document.getElementById('barAlignPopup').hidden = true; }

(function wireBarAlignPopup() {
  const pop = document.getElementById('barAlignPopup');
  if (!pop) return;
  document.getElementById('baCancel').addEventListener('click', closeBarAlignPopup);
  const baBar = document.getElementById('baBar');
  baBar.addEventListener('change', () => fillBarTempoControls(parseInt(baBar.value, 10),
    document.getElementById('baBarTo'), document.getElementById('baBpm')));
  document.getElementById('baSetBpm').addEventListener('click', () => {
    const fromM = parseInt(baBar.value, 10);
    const toM = parseInt(document.getElementById('baBarTo').value, 10);
    const bpm = parseFloat(document.getElementById('baBpm').value);
    const r = setBarsTempo(fromM, toM, bpm);
    if (!r.ok) { toast(r.why, 'err'); return; }
    const msg = barTempoMessage(fromM, toM, bpm, r.delta);
    document.getElementById('baBpmInfo').textContent = msg;
    toast(msg, 'ok');
  });
  document.getElementById('baToCursor').addEventListener('click', () => {
    const m = parseInt(document.getElementById('baBar').value, 10);
    if (alignBarTo(m, currentPlayheadT + viewOrigin)) {
      toast(T('Compasso {n} alinhado ao cursor', { n: m }), 'ok');
      closeBarAlignPopup();
    }
  });
  document.getElementById('baToRef').addEventListener('click', () => {
    const m = parseInt(document.getElementById('baBar').value, 10);
    const refIdx = parseInt(document.getElementById('baRefArr').value, 10);
    const target = refBarTarget(refIdx, m);
    if (target == null) { toast(T('compasso {n} não existe nessa pista', { n: m }), 'err'); return; }
    if (alignBarTo(m, target)) {
      toast(T('Compasso {n} alinhado a {ref}', { n: m, ref: arrLabel(arrangements[refIdx].kind) }), 'ok');
      closeBarAlignPopup();
    }
  });
  // Dismiss on Escape or a click that's neither the popup nor a note (a note
  // click reopens/repositions it via the SVG handler).
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeBarAlignPopup(); });
  document.addEventListener('pointerdown', e => {
    if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('.note-grp, .bar-hit')) closeBarAlignPopup();
  });
})();

// ---- Note editor ('editnotes' mode): add/edit/delete a note + its
// techniques directly on the score, without going back to Guitar Pro. ----
// TECH_CHECK_IDS maps each checkbox to its Technique value string (the same
// strings ArrangementNoteOut already uses for n.techniques).
// ---- The bend's shape in the note editor (GitHub issue #21) ----
// The build keeps a bend as points along the note — [position 0-1 of its
// length, half-steps] — and /arrangements answers them as [seconds after the
// attack, half-steps] (bend_curve). The popup speaks in seconds after the
// attack: when the bend starts to rise, when it is up, when it comes back.
// "rise" is the plain bend (up across the whole note, Rocksmith's usual one).
function bendDur(sustain) { return sustain > 0.03 ? sustain : 0.1; }  // the writer's own floor
function bendFractions(curve, sustain) {
  const d = bendDur(sustain);
  return (curve || []).map(([t, st]) => [Math.min(1, Math.max(0, t / d)), st]);
}
// The shape of a curve (fractions) and its four instants as fractions: rise
// from p[0] to p[1], come back from p[2] to p[3]. A curve the popup cannot
// say (a step to another amount, several rises) is 'file' — kept as it is.
function bendShapeOf(pts, peak) {
  const plain = { shape: 'rise', p: [0, 1, 1, 1] };
  if (!pts || pts.length < 2) return plain;
  const near = (x, y) => Math.abs(x - y) < 0.01;
  if (pts.some(([, st]) => !near(st, 0) && !near(st, peak))) return { shape: 'file', p: plain.p };
  const up = pts.map(([, st]) => !near(st, 0));
  const runs = up.filter((u, i) => i === 0 || u !== up[i - 1]).length;
  const firstUp = up.indexOf(true), lastUp = up.lastIndexOf(true);
  if (firstUp < 0) return { shape: 'file', p: plain.p };
  if (up[0]) {
    if (runs === 1) return { shape: 'pre', p: plain.p };
    if (runs === 2) return { shape: 'prerelease', p: [0, 0, pts[lastUp][0], pts[lastUp + 1][0]] };
    return { shape: 'file', p: plain.p };
  }
  const p1 = pts[firstUp - 1][0], p2 = pts[firstUp][0];
  if (runs === 2) return near(p1, 0) && near(p2, 1) ? plain : { shape: 'hold', p: [p1, p2, 1, 1] };
  if (runs === 3) return { shape: 'release', p: [p1, p2, pts[lastUp][0], pts[lastUp + 1][0]] };
  return { shape: 'file', p: plain.p };
}
// The points of a shape (fractions), or null for 'file' (keep the note's own).
function bendPointsFor(shape, peak, [p1, p2, p3, p4]) {
  const raw = {
    rise: [],
    hold: [[0, 0], [p1, 0], [p2, peak], [1, peak]],
    release: [[0, 0], [p1, 0], [p2, peak], [p3, peak], [p4, 0], [1, 0]],
    pre: [[0, peak], [1, peak]],
    prerelease: [[0, peak], [p3, peak], [p4, 0], [1, 0]],
  }[shape];
  if (!raw) return null;
  const out = [];
  for (const [x, st] of raw) {
    const pt = [+x.toFixed(4), st];
    const last = out[out.length - 1];
    if (!last || last[0] !== pt[0] || last[1] !== pt[1]) out.push(pt);
  }
  return out;
}
// A note's curve as fractions, for an edit that copies or moves it: its own
// pending points, else the built curve; [] = a plain bend, null = none to keep.
function noteBendPoints(n) {
  if (!(n.bend_semitones > 0)) return [];
  if (Array.isArray(n.bend_points)) return n.bend_points.map(p => p.slice());
  if (Array.isArray(n.bend_curve) && n.bend_curve.length > 1) return bendFractions(n.bend_curve, n.sustain);
  return [];
}
// The curve a pending edit's note shows and sounds, in the /arrangements
// shape (seconds after the attack): its points, else the built note's own
// while the amount is unchanged, else a plain bend peaking at the end.
function overrideBendCurve(ov, was) {
  const peak = ov.bend_semitones || 0;
  if (!(peak > 0)) return [];
  const d = bendDur(ov.sustain);
  if (Array.isArray(ov.bend_points) && ov.bend_points.length)
    return ov.bend_points.map(([x, st]) => [+(x * d).toFixed(4), st]);
  if (ov.bend_points == null && was && was.bend_semitones === peak && Array.isArray(was.bend_curve)
      && was.bend_curve.length) return was.bend_curve;
  return [[+d.toFixed(4), peak]];
}
// The popup's bend row: the shape picker shows with a bend, and each shape
// its own instants.
function refreshBendShapeRow() {
  const bend = parseFloat(document.getElementById('neBend').value) || 0;
  const row = document.getElementById('neBendShapeRow');
  row.hidden = !(bend > 0);
  const shape = document.getElementById('neBendShape').value;
  document.getElementById('neBendRiseTimes').hidden = !['hold', 'release'].includes(shape);
  document.getElementById('neBendReleaseTimes').hidden = !['release', 'prerelease'].includes(shape);
  document.querySelector('#neBendShape option[value="file"]').hidden = !(neContext && neContext.fileCurve);
}
// Fill the four instants (seconds after the attack) from fractions of the note.
function setBendTimes(p, sustain) {
  const d = bendDur(sustain);
  ['neBendT1', 'neBendT2', 'neBendT3', 'neBendT4'].forEach((id, i) => {
    document.getElementById(id).value = +(p[i] * d).toFixed(3);
  });
}

const TECH_CHECK_IDS = [
  ['neHammerOn', 'hammerOn'], ['nePullOff', 'pullOff'], ['neHarmonic', 'harmonic'],
  ['nePalmMute', 'palmMute'], ['neDead', 'mute'], ['neVibrato', 'vibrato'], ['neTap', 'tap'],
  ['neSlap', 'slap'], ['nePluck', 'pluck'], ['neAccent', 'accent'],
];
// What the popup decides about a note: its checkboxes, and the bend and the
// slide, which have fields of their own. Any other technique the note has
// (tremolo, pinch harmonic…) is kept as it is when the note is saved — the
// popup has no say over it, and saving only a new fret dropped it (BUG-0413).
const POPUP_TECHNIQUES = new Set([...TECH_CHECK_IDS.map(([, v]) => v), 'bend', 'slide']);
function techniquesBeyondThePopup(n) {
  return n ? (n.techniques || []).filter(t => !POPUP_TECHNIQUES.has(t)) : [];
}
let neContext = null;  // { time, string, keep } of the popup currently open, or null
let noteMove = null;   // a note being dragged in "Editar notas": {note, el, startX, startY, moved, target}
let neLast = null;     // the note last clicked, moved or saved in "Editar notas": {time, string}
let susDrag = null;    // a tail being dragged in "Editar notas": {note, el, x0, hx0, startX, grid, sustain}

// ---- Note-edit bookkeeping --------------------------------------------------
// The list shown here is BOTH the edits already committed to the job (seeded in
// loadArrangements) and the ones pending in this session — they are the same
// thing to the backend, which stores the whole dict. Clearing is therefore a
// real edit: it takes effect on the next "Aplicar e reconstruir".
function noteEditCounts() {
  const kind = currentKind();
  const mine = (noteOverridesByKind[kind] || []).length;
  let total = 0;
  for (const k of Object.keys(noteOverridesByKind)) total += (noteOverridesByKind[k] || []).length;
  return { mine, total, kind };
}

function updateNoteEditsInfo() {
  const el = document.getElementById('noteEditsInfo');
  const one = document.getElementById('clearNoteEdits');
  const all = document.getElementById('clearNoteEditsAll');
  if (!el || !one || !all) return;
  const { mine, total, kind } = noteEditCounts();
  el.textContent = total
    ? T('{mine} nesta pista ({kind}), {total} no total', { mine, kind: arrLabel(kind), total })
    : T('nenhuma');
  one.disabled = !mine;
  all.disabled = !total;
}

async function clearNoteEdits(everyArrangement) {
  const { mine, total, kind } = noteEditCounts();
  const n = everyArrangement ? total : mine;
  if (!n) return;
  const where = everyArrangement ? T('de todas as pistas') : T('da pista {kind}', { kind: arrLabel(kind) });
  if (!await confirmModal(
    T('Descartar {n} edição(ões) de notas {where}?\n\nInclui as que já foram aplicadas em reconstruções anteriores. As notas voltam ao que está no ficheiro Guitar Pro assim que fizeres "Aplicar e reconstruir".', { n, where }))) return;
  if (everyArrangement) noteOverridesByKind = {};
  else delete noteOverridesByKind[kind];
  noteDeleteUndo = null;  // nothing left for it to restore on top of
  updateNoteEditsInfo();
  updatePendingChangesInfo();
  showArr(currentArr);
  toast(T('{n} edição(ões) descartada(s) — pendente até "Aplicar e reconstruir".', { n }), 'ok');
}

document.getElementById('clearNoteEdits').addEventListener('click', () => clearNoteEdits(false));
document.getElementById('clearNoteEditsAll').addEventListener('click', () => clearNoteEdits(true));

function findBuiltNoteAt(chartTime, string, idx = currentArr) {
  const a = arrangements[idx];
  if (!a) return null;
  return a.notes.find(n => n.string === string && Math.abs(n.time - chartTime) < 0.03) || null;
}
function findPendingNoteOverrideAt(chartTime, string) {
  const list = noteOverridesByKind[currentKind()] || [];
  return list.find(o => o.string === string && Math.abs(o.time - chartTime) < 0.03 && !o.deleted) || null;
}

function openNoteEditPopup(chartTime, string, clientX, clientY) {
  const a = arrangements[currentArr];
  if (!a) return;
  const pending = findPendingNoteOverrideAt(chartTime, string);
  const existing = findBuiltNoteAt(chartTime, string);
  const base = pending || existing;
  neContext = { time: chartTime, string, keep: techniquesBeyondThePopup(base) };
  neLast = { time: chartTime, string };

  document.getElementById('nePopupTitle').textContent = base ? T('Editar nota') : T('Nova nota');
  const stringSel = document.getElementById('neString');
  stringSel.innerHTML = [0, 1, 2, 3, 4, 5].slice(0, stringCount(a))
    .map(i => `<option value="${i}">${esc(stringLabel(i, a.tuning_offsets))}</option>`).join('');
  stringSel.value = String(string);
  document.getElementById('neFret').value = base ? base.fret : 0;
  document.getElementById('neSustain').value = base ? base.sustain : 0.25;
  const techs = base ? (base.techniques || []) : [];
  for (const [id, val] of TECH_CHECK_IDS) document.getElementById(id).checked = techs.includes(val);
  document.getElementById('neBend').value = base ? (base.bend_semitones || 0) : 0;
  // The bend's shape: the pending edit's own points, else the built note's
  // curve (GitHub issue #21).
  const peak = base ? (base.bend_semitones || 0) : 0;
  const sus = base ? (base.sustain || 0) : 0.25;
  const curveFr = !(peak > 0) ? [] : pending && Array.isArray(pending.bend_points) ? pending.bend_points
    : existing && existing.bend_semitones === peak ? bendFractions(existing.bend_curve, existing.sustain) : [];
  const shaped = bendShapeOf(curveFr, peak);
  neContext.fileCurve = shaped.shape === 'file' ? { points: curveFr, peak } : null;
  document.getElementById('neBendShape').value = shaped.shape;
  setBendTimes(shaped.shape === 'rise' || shaped.shape === 'pre' || shaped.shape === 'file'
    ? [0, 0.4, 0.6, 0.9] : shaped.p, sus);
  refreshBendShapeRow();
  const unpitched = base ? (base.slide_unpitch_to != null ? base.slide_unpitch_to >= 0
    : !!base.slide_unpitched) : false;
  const slideTo = base ? (unpitched ? (base.slide_unpitch_to ?? base.slide_to)
    : (base.slide_to_fret ?? (base.slide_to >= 0 ? base.slide_to : null))) : null;
  document.getElementById('neSlideTo').value = slideTo == null || slideTo < 0 ? '' : slideTo;
  document.getElementById('neSlideKind').value = unpitched ? 'unpitched' : 'pitched';
  document.getElementById('neSlideLen').value = '';
  document.getElementById('neLinkNext').checked = !!(base && base.link_next);
  document.getElementById('neDelete').style.display = base ? '' : 'none';

  const pop = document.getElementById('noteEditPopup');
  pop.hidden = false;
  placePopup(pop, clientX, clientY);
}
function closeNoteEditPopup() { document.getElementById('noteEditPopup').hidden = true; neContext = null; }

// Upsert (or push) a pending override for the CURRENT arrangement, keyed by
// (time, string) — matches _apply_note_overrides' merge key on the backend.
function upsertNoteOverride(ov) { upsertNoteOverrideOf(currentKind(), ov); }
function upsertNoteOverrideOf(k, ov) {
  if (!k) return;
  if (!noteOverridesByKind[k]) noteOverridesByKind[k] = [];
  const list = noteOverridesByKind[k];
  const i = list.findIndex(o => o.string === ov.string && Math.abs(o.time - ov.time) < 0.03);
  if (i >= 0) list[i] = ov; else list.push(ov);
}

// The note as the score shows it now (built + pending edits) at a slot.
function visibleNoteAt(t, string) {
  const a = arrangements[currentArr];
  if (!a) return null;
  const merged = mergeNoteOverrides(a.notes, noteOverridesByKind[currentKind()] || []);
  return merged.find(n => n.string === string && Math.abs(n.time - t) < 0.03) || null;
}
function noteAsOverride(n, time, string, fret) {
  return {
    time, string, fret, sustain: n.sustain || 0, techniques: (n.techniques || []).slice(),
    bend_semitones: n.bend_semitones || 0, bend_points: noteBendPoints(n),
    slide_to_fret: n.slide_to >= 0 ? n.slide_to : null,
    deleted: false,
  };
}
// Where a dragged note would land: the nearest point of the note-edit grid
// (or its own time, when that is nearer), and the string under the pointer.
// A drag that barely moves sideways keeps the note's own time (BUG-0414): a
// note off the grid (a triplet, a synced chart) jumped to the grid point beside
// it on a 2-3 px wobble of a drag meant only to change the string.
const MOVE_KEEP_TIME_PX = 10;
function noteMoveTarget(nm, dx, dy, altKey) {
  const a = arrangements[currentArr];
  const warp = buildTimeWarp(syncAnchors);
  if (nm.origX == null) nm.origX = timeToX(warp(previewScale(nm.note.time)));
  if (!nm.grid || nm.gridAlt !== altKey) {
    nm.grid = noteEditGrid(altKey).map(t => [t, timeToX(warp(previewScale(t)))]);
    nm.gridAlt = altKey;
  }
  const x = nm.origX + dx;
  let time = nm.note.time, gx = nm.origX;
  if (nm.grid.length && Math.abs(dx) >= MOVE_KEEP_TIME_PX) {
    let lo = 0, hi = nm.grid.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (nm.grid[mid][1] <= x) lo = mid; else hi = mid; }
    const best = Math.abs(nm.grid[lo][1] - x) <= Math.abs(nm.grid[hi][1] - x) ? nm.grid[lo] : nm.grid[hi];
    if (Math.abs(best[1] - x) < Math.abs(nm.origX - x)) [time, gx] = best;
  }
  const row = staffRow(a);
  const strings = (nm.chord || [nm.note]).map(n => n.string);
  const lowest = nm.note.string - Math.min(...strings);
  const highest = stringCount(a) - 1 - (Math.max(...strings) - nm.note.string);
  const string = Math.max(lowest, Math.min(highest, Math.round(nm.note.string - dy / row)));
  return { time, x: gx, string, row };
}
// Moves a note to another time and/or string, keeping its fret, sustain and
// techniques — the same pending edits a delete and an insert make.
function moveNote(n, time, string) {
  if (string === n.string && Math.abs(time - n.time) < 0.03) return;
  const clash = visibleNoteAt(time, string);
  if (clash) { toast(T('Já há uma nota nessa corda nesse tempo.'), 'err'); return; }
  deleteNoteAt(n.time, n.string);
  upsertNoteOverride(noteAsOverride(n, time, string, n.fret));
  neLast = { time, string };
  showArr(currentArr);
  updatePendingChangesInfo();
}
// Where a dragged tail would end: the nearest point of the note-edit grid
// after the note (Alt: free), never past the next note on that string nor the
// end of the chart's beat grid. Dragged back onto the note, no sustain.
function sustainDragTarget(sd, dx, altKey) {
  const a = arrangements[currentArr];
  const n = sd.note;
  const scale = tabPx * (tempoScaleLive / builtScale);
  let sustain = Math.max(0, (sd.hx0 + dx - sd.x0) / scale);
  if (sd.hx0 + dx - sd.x0 <= NOTE_R + 2) sustain = 0;
  else if (!altKey && snapToBeats) {
    if (!sd.grid) {
      const warp = buildTimeWarp(syncAnchors);
      sd.grid = noteEditGrid(false).filter(t => t > n.time + 0.01).map(t => [t, timeToX(warp(previewScale(t)))]);
    }
    const x = sd.hx0 + dx;
    let best = null;
    for (const g of sd.grid) if (!best || Math.abs(g[1] - x) < Math.abs(best[1] - x)) best = g;
    if (best) sustain = best[0] - n.time;
  }
  const merged = soundingNotes(a);
  const next = merged.find(m => m.string === n.string && m.time > n.time + 0.03);
  // the build's own gap before the next attack (music.apply_sustain_gap)
  let limit = next ? next.time - n.time - Math.min(0.05, 0.15 * (next.time - n.time)) : Infinity;
  const beats = a.beats || [];
  if (beats.length) limit = Math.min(limit, beats[beats.length - 1] - n.time);
  return Math.max(0, Math.min(sustain, limit));
}
function setNoteSustain(n, sustain) {
  sustain = sustain < 0.05 ? 0 : Math.round(sustain * 1000) / 1000;
  if (Math.abs(sustain - (n.sustain || 0)) < 0.001) { showArr(currentArr); return; }
  const ov = noteAsOverride(n, n.time, n.string, n.fret);
  ov.sustain = sustain;
  upsertNoteOverride(ov);
  neLast = { time: n.time, string: n.string };
  showArr(currentArr);
  updatePendingChangesInfo();
}
// The note and every note struck with it (its chord), as the score shows them.
function chordNotesAt(n) {
  const a = arrangements[currentArr];
  const merged = mergeNoteOverrides(a.notes, noteOverridesByKind[currentKind()] || []);
  return merged.filter(m => Math.abs(m.time - n.time) < 0.03);
}
// Shift+drag: a copy of the note or chord where it was dropped, the original
// left where it is. Every note keeps its fret, sustain and techniques; the
// chord moves by the same strings and time as the note that was grabbed.
function copyNotes(chord, grabbed, time, string) {
  const dt = time - grabbed.time, ds = string - grabbed.string;
  if (ds === 0 && Math.abs(dt) < 0.03) return;
  const copies = chord.map(n => ({ n, time: n.time + dt, string: n.string + ds }));
  if (copies.some(c => visibleNoteAt(c.time, c.string))) {
    toast(T('Já há uma nota nessa corda nesse tempo.'), 'err');
    return;
  }
  copies.forEach(c => upsertNoteOverride(noteAsOverride(c.n, c.time, c.string, c.n.fret)));
  neLast = { time, string };
  showArr(currentArr);
  updatePendingChangesInfo();
}
// Dragging a selected note in "Editar notas" moves every selected note — its
// chord, a riff — by the same time and strings as the grabbed one: the CONTENT
// moves (delete + insert edits), the timeline does not, so no tempo changes and
// a note can go past others. A clash with a note left behind refuses it all.
function selectedChordNotes() {
  const a = arrangements[currentArr];
  const merged = mergeNoteOverrides(a.notes, noteOverridesByKind[currentKind()] || []);
  return merged.filter(m => [...selectedTimes].some(t => Math.abs(m.time - t) < 0.03));
}
function moveNotes(notes, grabbed, time, string) {
  const dt = time - grabbed.time, ds = string - grabbed.string;
  if (ds === 0 && Math.abs(dt) < 0.03) return;
  const a = arrangements[currentArr];
  const merged = mergeNoteOverrides(a.notes, noteOverridesByKind[currentKind()] || []);
  const isMoving = m => notes.some(n => n.string === m.string && Math.abs(n.time - m.time) < 0.001);
  const moved = notes.map(n => ({ n, time: n.time + dt, string: n.string + ds }));
  const beats = a.beats || [];
  if (moved.some(c => c.time < 0 || (beats.length && c.time > beats[beats.length - 1]))) {
    toast(T('As notas sairiam da música — a partitura só vai até ao último compasso.'), 'err');
    return;
  }
  if (merged.some(m => !isMoving(m) && moved.some(c => c.string === m.string && Math.abs(c.time - m.time) < 0.03))) {
    toast(T('Já há uma nota nessa corda nesse tempo.'), 'err');
    return;
  }
  notes.forEach(n => deleteNoteAt(n.time, n.string));
  moved.forEach(c => upsertNoteOverride(noteAsOverride(c.n, c.time, c.string, c.n.fret)));
  const times = [...selectedTimes].map(t => t + dt);
  selectedTimes.clear();
  times.forEach(t => selectedTimes.add(t));
  if (selectionAnchor !== null) selectionAnchor += dt;
  neLast = { time, string };
  updateSelectionInfo();
  showArr(currentArr);
  updatePendingChangesInfo();
}
// Dragging a bar line in "Arrastar" (an idea read in the Charter editor): the
// bar's downbeat goes to `target` (display time), as a pending anchor. Plain,
// the bars between the nearest corrections on either side stretch or shrink —
// both ends of the chart are pinned where they show, so nothing outside them
// moves. With moveAfter (Shift) the bar and everything after it move by the
// difference: only the stretch before it changes tempo. Null when it would
// fold the timeline back (past a neighbouring correction).
function planBarLineDrag(anchors, warp, { origin, target, span, moveAfter }) {
  const EPS = 0.05;
  const plan = anchors.map(p => p.slice());
  const put = (o, t) => {
    const i = plan.findIndex(([x]) => Math.abs(x - o) < EPS);
    if (i >= 0) plan[i] = [o, t]; else plan.push([o, t]);
  };
  const delta = target - warp(origin);
  if (span) {
    const [startO, endO] = span;
    if (!plan.some(([o]) => o <= startO + EPS)) put(startO, warp(startO));
    if (!plan.some(([o]) => o >= endO - EPS)) put(endO, warp(endO));
  }
  if (moveAfter) for (const p of plan) if (p[0] > origin + EPS) p[1] += delta;
  put(origin, target);
  plan.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < plan.length; i++) if (plan[i][1] <= plan[i - 1][1] + 0.01) return null;
  return plan;
}

// "Arrastar" is a SYNC tool: each drag is a correction of the timeline, which
// cannot fold back on itself. Said when a drag tried, so the user knows the
// note's place is changed in "Editar notas" instead.
function warnIfAnchorsCross() {
  if (syncAnchors.some((p, i) => i && p[1] <= syncAnchors[i - 1][1]))
    toast(T('Em "Arrastar" a nota acerta o tempo da música e não pode passar a correção vizinha. Para mudar uma nota ou um acorde de sítio, usa "Editar notas".'), 'err');
}
// ↑/↓ in "Editar notas": the last note clicked or moved one fret up or down
// (Ctrl: an octave), and it sounds — how Sibelius changes a note's pitch.
function stepNoteFret(d) {
  if (!neLast) return false;
  const n = visibleNoteAt(neLast.time, neLast.string);
  if (!n) { neLast = null; return false; }
  const fret = Math.max(0, Math.min(24, n.fret + d));
  if (fret !== n.fret) {
    upsertNoteOverride(noteAsOverride(n, n.time, n.string, fret));
    showArr(currentArr);
    updatePendingChangesInfo();
    playNote(noteMidi(arrangements[currentArr], n.string, fret), n.time, 0);
  }
  return true;
}
document.addEventListener('keydown', e => {
  if (syncMode !== 'editnotes' || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
  if (e.altKey || e.metaKey || e.shiftKey) return;
  if (typingInField()) return;
  if (!document.getElementById('noteEditPopup').hidden) return;
  if (!onScorePage()) return;
  const step = (e.ctrlKey ? 12 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
  if (stepNoteFret(step)) e.preventDefault();
});

(function wireNoteEditPopup() {
  const pop = document.getElementById('noteEditPopup');
  if (!pop) return;
  document.getElementById('neCancel').addEventListener('click', closeNoteEditPopup);
  document.getElementById('neBend').addEventListener('input', refreshBendShapeRow);
  document.getElementById('neBendShape').addEventListener('change', refreshBendShapeRow);
  document.getElementById('neSave').addEventListener('click', () => {
    if (!neContext) return;
    const string = parseInt(document.getElementById('neString').value, 10);
    const fret = parseInt(document.getElementById('neFret').value, 10);
    if (isNaN(fret) || fret < 0 || fret > 24) { toast(T('traste inválido (0-24)'), 'err'); return; }
    const sustain = Math.max(0, parseFloat(document.getElementById('neSustain').value) || 0);
    const techniques = TECH_CHECK_IDS.filter(([id]) => document.getElementById(id).checked).map(([, v]) => v)
      .concat(neContext.keep || []);
    const bend_semitones = Math.max(0, parseFloat(document.getElementById('neBend').value) || 0);
    // The bend marks the note a bend (the writer writes none otherwise —
    // GitHub issue #21), and its shape becomes the note's curve.
    const bi = techniques.indexOf('bend');
    if (bend_semitones > 0 && bi < 0) techniques.push('bend');
    if (!(bend_semitones > 0) && bi >= 0) techniques.splice(bi, 1);
    let bend_points = [];
    if (bend_semitones > 0) {
      const shape = document.getElementById('neBendShape').value;
      if (shape === 'file') {
        const fc = neContext.fileCurve;
        bend_points = !fc ? [] : fc.peak === bend_semitones ? null
          : fc.points.map(([x, st]) => [x, +(st * bend_semitones / fc.peak).toFixed(3)]);
      } else if (shape !== 'rise') {
        if (shape !== 'pre' && !(sustain > 0.03)) {
          toast(T('Um bend com forma precisa de uma nota que dure (sustain).'), 'err'); return;
        }
        const ts = ['neBendT1', 'neBendT2', 'neBendT3', 'neBendT4']
          .map(id => parseFloat(document.getElementById(id).value));
        const uses = { hold: [0, 1], release: [0, 1, 2, 3], prerelease: [2, 3], pre: [] }[shape];
        const p = [0, 1, 1, 1];
        let last = 0;
        for (const i of uses) {
          const t = ts[i];
          if (!(t >= last - 1e-9) || t > sustain + 1e-9) {
            toast(T('Os tempos do bend vão por ordem, de 0 até à duração da nota ({s} s).', { s: +sustain.toFixed(3) }), 'err');
            return;
          }
          p[i] = sustain > 0 ? t / sustain : 0;
          last = t;
        }
        bend_points = bendPointsFor(shape, bend_semitones, p);
      }
    }
    const slideRaw = document.getElementById('neSlideTo').value.trim();
    const slideTarget = slideRaw === '' ? null : parseInt(slideRaw, 10);
    if (slideTarget != null && (isNaN(slideTarget) || slideTarget < 0 || slideTarget > 24)) {
      toast(T('traste inválido (0-24)'), 'err'); return;
    }
    const unpitched = document.getElementById('neSlideKind').value === 'unpitched';
    const slide_to_fret = unpitched ? null : slideTarget;
    const slide_unpitch_to = unpitched && slideTarget != null ? slideTarget : -1;
    let link_next = document.getElementById('neLinkNext').checked;
    if (slideTarget != null && !techniques.includes('slide')) techniques.push('slide');
    // Changing the string moves the note: delete the old (time, oldString)
    // slot and upsert the new one, so the merge key stays consistent.
    if (string !== neContext.string) {
      upsertNoteOverride({
        time: neContext.time, string: neContext.string, fret: 0, sustain: 0,
        techniques: [], bend_semitones: 0, slide_to_fret: null, deleted: true,
      });
    }
    // "Dura": a slide shorter than the note slides, then HOLDS its landing
    // fret — a linked note at the landing fret for the rest (GitHub issue #12;
    // in Rocksmith a slide lasts its whole sustain).
    const slideLen = parseFloat(document.getElementById('neSlideLen').value);
    let held = null;
    if (slide_to_fret != null && slideLen > 0 && slideLen < sustain - 0.02) {
      held = { time: +(neContext.time + slideLen).toFixed(3), string, fret: slide_to_fret,
               sustain: +(sustain - slideLen).toFixed(3), techniques: [], bend_semitones: 0,
               slide_to_fret: null, deleted: false, link_next: link_next, slide_unpitch_to: -1 };
      link_next = true;
    }
    upsertNoteOverride({
      time: neContext.time, string, fret, sustain: held ? +slideLen.toFixed(3) : sustain, techniques,
      bend_semitones, bend_points, slide_to_fret, deleted: false, link_next, slide_unpitch_to,
    });
    if (held) upsertNoteOverride(held);
    neLast = { time: neContext.time, string };
    closeNoteEditPopup();
    showArr(currentArr);
    toast(T('Nota guardada — pendente até "Aplicar e reconstruir".'), 'ok');
  });
  document.getElementById('neDelete').addEventListener('click', () => {
    if (!neContext) return;
    upsertNoteOverride({
      time: neContext.time, string: neContext.string, fret: 0, sustain: 0,
      techniques: [], bend_semitones: 0, slide_to_fret: null, deleted: true,
    });
    closeNoteEditPopup();
    showArr(currentArr);
    toast(T('Nota removida — pendente até "Aplicar e reconstruir".'), 'ok');
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeNoteEditPopup(); });
  document.addEventListener('pointerdown', e => {
    if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('#tabsvg')) closeNoteEditPopup();
  });
})();

function renderAnchorsList() {
  const el = document.getElementById('syncAnchorsList');
  if (!syncAnchors.length) { el.innerHTML = ''; updatePendingChangesInfo(); return; }
  // The target time is an editable number (not just text) so a correction can
  // be typed exactly instead of only ever being set by dragging.
  // A correction CROSSES the previous one when a later point in the score is
  // sent to an earlier instant in the recording. The timeline would have to fold
  // back on itself, so the backend refuses to build it — flag it here, while it
  // can still be fixed, instead of failing at "Aplicar e reconstruir".
  el.innerHTML = syncAnchors.map(([o, n], i) => {
    const crosses = i > 0 && n <= syncAnchors[i - 1][1];
    const warn = crosses
      ? ` <span style="color:#e6483c" title="${T('Esta correção manda um ponto MAIS À FRENTE da partitura para um instante ANTERIOR ao da correção acima — impossível de aplicar. Corrige o valor ou remove uma delas.')}">${T('⚠ cruza a anterior')}</span>`
      : '';
    return `<div class="anchor-row"${crosses ? ' style="border-left:3px solid #e6483c;padding-left:.4rem"' : ''}>${T('Correção {i}:', { i: i + 1 })} ${o.toFixed(3)}s →
     <input type="number" step="0.001" value="${n.toFixed(3)}" data-i="${i}" class="anchor-edit" style="width:6rem">s
     <button type="button" data-i="${i}" class="anchor-remove">${T('remover')}</button>${warn}</div>`;
  }).join('') + `<div class="anchor-row">
     <button type="button" id="clearAnchors" class="secondary">${T('Limpar correções pendentes')}</button></div>`;
  el.querySelectorAll('.anchor-edit').forEach(inp => inp.addEventListener('change', () => {
    const i = parseInt(inp.dataset.i, 10);
    const v = parseFloat(inp.value);
    if (!isNaN(v)) { syncAnchors[i][1] = v; placedByHand(syncAnchors[i][0]); }
    renderAnchorsList();  // a typed value can create/clear a crossing — re-flag
    showArr(currentArr);
    updatePendingChangesInfo();
  }));
  el.querySelectorAll('.anchor-remove').forEach(b => b.addEventListener('click', () => {
    syncAnchors.splice(parseInt(b.dataset.i, 10), 1);
    renderAnchorsList();
    showArr(currentArr);  // redraw so the removed correction's marker disappears
    updatePendingChangesInfo();
  }));
  document.getElementById('clearAnchors').addEventListener('click', () => {
    syncAnchors.length = 0; renderAnchorsList(); showArr(currentArr);
  });
}

// The single "Aplicar e reconstruir": commits afinação (shared) + the job-level
// offset_s (frozen since creation; per-track start is a pending anchor, below)
// + the CURRENT arrangement's tempo and pending drift anchors (which include
// any "Início da música" edit for this tab) in one rebuild. Other arrangements
// keep their own already-committed sync untouched.
// One rebuild per click: a double-click used to fork two new versions.
let applyingAll = false;

async function applyAll(opts = {}) {
  if (!selectedJob || applyingAll) return;
  applyingAll = true;
  const applyBtn = document.getElementById('applyAll');
  applyBtn.disabled = true;
  try {
    await applyAllNow(opts);
  } finally {
    applyingAll = false;
    applyBtn.disabled = false;
  }
}

// opts.barEdits ({kind: [edit]}) and opts.barMaps ({chart index: map}): bars
// or beats inserted/removed in this rebuild, after its sync — everything else
// sent in the built clock goes where they move it.
async function applyAllNow(opts = {}) {
  mainSyncFollow();  // what the main chart changed must reach the others first
  lyricsFollowSync();  // the rows sent must carry every pending chart correction
  const applyToAll = document.getElementById('applyToAllChk').checked;
  rebuildBarMaps = opts.barMaps || null;
  let b;
  try {
    const toneSets = toneSetsForRebuild(applyToAll);
    const payload = {
      cent_offset: centOffsetLive,
      offset_s: offsetLive,
      lead_in_s: Math.max(0, parseFloat(document.getElementById('leadInS').value) || 0),
      // 0 = to the recording's end (the default, also what an empty field means)
      song_end_s: isGpJob() ? Math.max(0, parseFloat(document.getElementById('songEndS').value) || 0) : null,
      arrangement: currentKind(),
      tempo_scale: tempoScaleLive,
      sync_anchors: syncAnchors.length ? syncAnchors : null,
      apply_to_all: applyToAll,
      // Every OTHER chart's pending sync too — before, only the chart on screen
      // was committed and the rest was lost at the rebuild.
      other_sync: applyToAll ? null : otherPendingSync(),
      import_mutes: document.getElementById('muteChk').checked,
      dynamic_difficulty: document.getElementById('ddChk').checked,
      broken_chords: document.getElementById('arpChk').checked,
      smooth_bar_times: selectedJob && selectedJob.video_bar_times ? document.getElementById('smoothBarChk').checked : null,
      // Sent only when changed: null keeps it, "" is the whole recording again.
      backing_without: isGpJob() && document.getElementById('backingSel').value !== (selectedJob.backing_without || '')
        ? document.getElementById('backingSel').value : null,
      // null keeps the stored rows; [] drops them, so the build reads the GP
      // file's own lyrics again ("Voltar à letra da pauta").
      lyrics_events: lyricsEvents.length ? lyricsAfterBarEdits(serializeLyrics()) : (lyricsBackToScore ? [] : null),
      lyrics_follow_chart: isGpJob() ? lyricsFollowChart : null,
      // Send the FULL current tone state for GP jobs (even when empty) so that
      // clearing tones/changes actually persists — null would mean "keep the
      // old value". Non-GP jobs have no tones, so send null to skip the guard.
      tones: isGpJob() ? jobTones : null,
      tone_base: isGpJob() ? (toneSets.song.tone_base || '') : null,
      tone_names: isGpJob() ? toneSets.song.tone_names : null,
      tone_changes: isGpJob() ? toneSets.song.tone_changes : null,
      // Each chart's own set; {} = every chart uses the song's (the default).
      arrangement_tones: isGpJob() ? toneSets.perTrack : null,
      // Only sent once the user actually touches the section editor — untouched,
      // null leaves each arrangement's own GP-authored sections alone (unlike
      // tones, which never had a prior non-user-supplied default to lose).
      section_overrides: isGpJob() ? sectionsForRebuild() : null,
      // Genuinely per-arrangement (unlike tone_changes/sections) — sent as
      // one dict covering every tab's pending edits from this session, same
      // no-prior-default reasoning as tone_changes (an untouched job sends {}).
      note_overrides: isGpJob() ? noteOverridesForRebuild(applyToAll) : null,
      // Each chart's own FHPs, carried through its pending sync; {} = all automatic.
      hand_positions: isGpJob() ? fhpForRebuild() : null,
      bar_edits: opts.barEdits || null,
    };
    b = await getJSON(`/jobs/${selectedJob.id}/rebuild`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    toast(err.message || T('erro'));
    return;
  } finally {
    rebuildBarMaps = null;
  }
  toast(T('A reconstruir…'), 'ok');
  dropDraft(selectedJob.id);  // the new version is built with them
  stopPendingHistory();
  // Every chart's pending sync was sent (other_sync), so all of it is built.
  for (const list of Object.values(syncAnchorsByKind)) list.length = 0;
  autoPlacedByKind = {};
  syncAnchors.length = 0;
  tempoScaleByKind = {};
  resetMainFollow();
  // The rows just sent already carry the corrections; clearing the pending
  // sync must not carry them back before the new build's rows load.
  resetLyricFollow();
  noteOverridesByKind = {};  // baked into the new build regardless of applyToAll
  noteOverridesBuilt = '{}';
  fhpByKind = {};
  fhpBuilt = '{}';
  selectJob(b.id, { force: true });
  offerDropPrevious(b.id);
}
document.getElementById('applyAll').addEventListener('click', applyAll);

// Every rebuild makes a new version and keeps the old one. "Aplicar e
// reconstruir" asks whether the old one can go; the answer waits, per new
// version and in localStorage so it survives closing the app, until that
// version is BUILT — a failed rebuild keeps the old one
// (POST /jobs/{id}/drop-previous, which also moves the stems the new one uses).
const DROP_PREV_KEY = 'rf-drop-previous';
function dropPrevPending() {
  try { return JSON.parse(localStorage.getItem(DROP_PREV_KEY) || '{}') || {}; } catch { return {}; }
}
function setDropPrev(id, on) {
  try {
    const pending = dropPrevPending();
    if (on) pending[id] = 1; else delete pending[id];
    localStorage.setItem(DROP_PREV_KEY, JSON.stringify(pending));
  } catch { /* no storage: the old version simply stays */ }
}
async function offerDropPrevious(newId) {
  if (!(await confirmModal(T('Apagar a versão anterior deste projeto (e o PSARC dela) assim que a nova ficar pronta? Se a reconstrução falhar, a anterior fica.')))) return;
  setDropPrev(newId, true);
  try { maybeDropPrevious(await getJSON(`/jobs/${newId}`)); } catch { /* the poll tries again */ }
}
const droppingPrev = new Set();
async function maybeDropPrevious(j) {
  if (!j || !dropPrevPending()[j.id] || droppingPrev.has(j.id)) return;
  if (j.status === 'failed') {
    setDropPrev(j.id, false);
    toast(T('A reconstrução falhou — a versão anterior foi mantida.'));
    return;
  }
  if (j.status !== 'completed') return;
  setDropPrev(j.id, false);
  if (!j.rebuilt_from) return;
  droppingPrev.add(j.id);
  try {
    const out = await getJSON(`/jobs/${j.id}/drop-previous`, { method: 'POST' });
    if (selectedJob && selectedJob.id === out.id) { selectedJob = out; renderDetailHead(out); }
    toast(T('Versão anterior apagada.'), 'ok');
    refreshJobs();
  } catch (err) {
    toast(T('não foi possível apagar a versão anterior: {msg}', { msg: err.message }));
  } finally {
    droppingPrev.delete(j.id);
  }
}

// Reload the GP file into the current job (keeping all sync/tone/lyric/tuning
// overrides). Forks a new job on the backend, same as a rebuild.
const reloadGpBtn = document.getElementById('reloadGpBtn');
const reloadGpInput = document.getElementById('reloadGpInput');
reloadGpBtn.addEventListener('click', () => { if (isGpJob()) reloadGpInput.click(); });
reloadGpInput.addEventListener('change', async () => {
  const file = reloadGpInput.files[0];
  if (!file || !selectedJob) return;
  const info = document.getElementById('reloadGpInfo');
  const prev = info.textContent;
  info.textContent = T('A recarregar…');
  reloadGpBtn.disabled = true;
  try {
    const fd = new FormData();
    fd.append('gp', file);
    // The file's own audio (GP8) is the one its sync points describe — used
    // unless unticked; a file without audio keeps the current recording.
    fd.append('use_embedded_audio', document.getElementById('reloadGpUseAudio').checked ? 'true' : 'false');
    const wasFromGp = !!selectedJob.recording_from_gp;
    const r = await fetch(`/jobs/${selectedJob.id}/reload-gp`, { method: 'POST', body: fd });
    const b = await r.json();
    if (r.ok) {
      toast(b.recording_from_gp && !wasFromGp
        ? T('GP recarregado com o áudio que vem dentro dele (o início passou para o do ficheiro) — a reconstruir…')
        : b.recording_from_gp ? T('GP recarregado, com o áudio dele — a reconstruir…') : T('GP recarregado — a reconstruir…'), 'ok');
      selectJob(b.id, { force: true });
      offerDropPrevious(b.id);
    }
    else toast(b.detail || T('erro ao recarregar o GP'));
  } finally {
    reloadGpInput.value = '';  // allow re-selecting the same filename
    reloadGpBtn.disabled = false;
    info.textContent = prev;
  }
});

// Export / import the hand-tuned sync state as a portable JSON file, so manual
// anchors/tempo/offset/tuning/lyrics/tracks survive re-creating a job.
// Bake the sync corrections back into a COPY of the Guitar Pro file, so the fix
// is permanent in Guitar Pro itself and not only inside RockForge. The bars sent
// are exactly the ones the score draws in amber (retempoedBars → the same
// barTempoTable the drawing uses), so what is shown is what gets written.
//
// Honest limit, surfaced in the UI and again in the result: ONLY tempo is
// exportable. A jump — a constant shift of the whole passage — cannot be
// expressed as a BPM change (it would need a bar inserted or removed), so it
// stays a RockForge-side correction.
// Generate a NEW Guitar Pro file from the built arrangement — the note editor's
// edits and the corrected timeline included. The trade against the tempo-only
// export above (which patches a copy of the user's own file) is that this one
// carries ONE track: the report repeats that every time, not just on failure.
document.getElementById('exportArrGpBtn').addEventListener('click', async () => {
  if (!selectedJob) return;
  const a = arrangements[currentArr];
  if (!a) { toast(T('abre um arranjo primeiro')); return; }
  const btn = document.getElementById('exportArrGpBtn');
  btn.disabled = true;
  try {
    const b = await getJSON(
      `/jobs/${selectedJob.id}/export-arrangement-gp?arrangement=${encodeURIComponent(a.kind)}`,
      { method: 'POST' });
    const notes = [T('<b>{n} nota(s)</b> em {m} compasso(s)', { n: b.notes_written, m: b.measures })];
    if (b.quantized) notes.push(T('{n} ajustada(s) à grelha (máx {ms} ms)', { n: b.quantized, ms: b.max_shift_ms }));
    if (b.notes_dropped) notes.push(T('{n} fora dos compassos, não escrita(s)', { n: b.notes_dropped }));
    document.getElementById('exportGpInfo').innerHTML =
      T('{notes} em <code>{file}</code>.', { notes: notes.join(' — '), file: esc(b.filename) }) + ' ' +
      esc(b.warnings.join(' '));
    const link = document.createElement('a');
    link.href = `/jobs/${selectedJob.id}/corrected-gp`;
    link.download = b.filename;
    link.click();
    toast(T('GP gerado: {n} nota(s).', { n: b.notes_written }), 'ok');
  } catch (err) {
    toast(T('falha ao gerar o GP: {msg}', { msg: err.message }));
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('exportGpBtn').addEventListener('click', async () => {
  if (!selectedJob) return;
  const a = arrangements[currentArr];
  if (!a) { toast(T('abre um arranjo primeiro')); return; }
  // Bars inserted here are not in the file, and after one the numbers differ.
  const src = a.source_bars || [];
  const all = retempoedBars(a);
  const bars = src.length
    ? all.map(c => ({ ...c, measure: src[c.measure - 1] })).filter(c => Number.isInteger(c.measure))
    : all;
  const inserted = all.length - bars.length;
  if (!bars.length) {
    toast(inserted
      ? T('só mudaram de andamento compassos inseridos aqui, que o ficheiro GP não tem')
      : T('nenhum compasso mudou de andamento — não há nada para escrever no ficheiro GP'));
    return;
  }
  // The endpoint bounds BPM to (10, 400); a wild warp can push a bar outside it.
  // Drop those rather than letting the whole export 422, and say how many.
  const writable = bars.filter(b => b.bpm > GP_EXPORT_MIN_BPM && b.bpm < GP_EXPORT_MAX_BPM);
  const dropped = bars.length - writable.length;
  if (!writable.length) {
    toast(T('os andamentos corrigidos estão fora do intervalo que o Guitar Pro aceita (10-400 BPM)'));
    return;
  }
  const btn = document.getElementById('exportGpBtn');
  btn.disabled = true;
  try {
    const b = await getJSON(`/jobs/${selectedJob.id}/export-gp`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ corrections: writable.map(c => ({ measure: c.measure, bpm: c.bpm })) }),
    });
    const rounded = b.applied.filter(x => x.rounded).length;
    const notes = [];
    if (dropped) notes.push(T('{n} compasso(s) fora de 10-400 BPM ignorado(s)', { n: dropped }));
    if (inserted) notes.push(T('{n} compasso(s) inserido(s) aqui deixado(s) de fora — o ficheiro não os tem', { n: inserted }));
    if (rounded) notes.push(T('{n} arredondado(s) — este formato guarda o tempo como inteiro', { n: rounded }));
    document.getElementById('exportGpInfo').innerHTML =
      T('<b>{n} compasso(s)</b> escritos em <code>{file}</code>', { n: b.applied.length, file: esc(b.filename) }) +
      (notes.length ? ` — ${esc(notes.join('; '))}` : '') +
      T('. Só o <b>tempo</b> é exportável: um desfasamento constante continua a ser uma correção só do RockForge.');
    // Download the copy. Same-origin navigation, so the Basic-auth credentials
    // (when ROCKFORGE_API_TOKEN is set) ride along as on any other link.
    const link = document.createElement('a');
    link.href = `/jobs/${selectedJob.id}/corrected-gp`;
    link.download = b.filename;
    link.click();
    toast(T('GP corrigido: {n} compasso(s).', { n: b.applied.length }), 'ok');
  } catch (err) {
    toast(T('falha ao exportar o GP: {msg}', { msg: err.message }));
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('exportSyncBtn').addEventListener('click', async () => {
  if (!selectedJob) return;
  try {
    const r = await fetch(`/jobs/${selectedJob.id}/sync-state`);
    const b = await r.json();
    if (!r.ok) { toast(b.detail || T('erro ao exportar sync')); return; }
    const name = (b.song || selectedJob.id).replace(/[^\w.-]+/g, '_');
    const blob = new Blob([JSON.stringify(b, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${name}.sync.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast(T('Sync exportado.'), 'ok');
  } catch { toast(T('erro ao exportar sync')); }
});

const importSyncInput = document.getElementById('importSyncInput');
document.getElementById('importSyncBtn').addEventListener('click', () => {
  if (selectedJob) importSyncInput.click();
});
importSyncInput.addEventListener('change', async () => {
  const file = importSyncInput.files[0];
  if (!file || !selectedJob) return;
  try {
    const payload = JSON.parse(await file.text());
    if (!payload || typeof payload.sync !== 'object')
      { toast(T('ficheiro de sync inválido')); return; }
    const r = await fetch(`/jobs/${selectedJob.id}/import-sync`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const b = await r.json();
    if (r.ok) { toast(T('Sync importado — a reconstruir…'), 'ok'); selectJob(b.id, { force: true }); }
    else toast(b.detail || T('erro ao importar sync'));
  } catch { toast(T('erro ao ler o ficheiro de sync')); }
  finally { importSyncInput.value = ''; }
});

// ============ Tones: gear builder + base/extra/changes ============
async function loadGearCatalogue() {
  if (gearCatalogue) return gearCatalogue;
  try {
    gearCatalogue = await getJSON('/gear-catalogue');
  } catch {
    gearCatalogue = { amps: [], cabinets: [], pedals: [], racks: [], descriptors: {} };
  }
  return gearCatalogue;
}

function descriptorNameToCode(name) {
  const d = (gearCatalogue && gearCatalogue.descriptors) || {};
  return d[name] || null;
}
function descriptorCodeToName(code) {
  const d = (gearCatalogue && gearCatalogue.descriptors) || {};
  for (const [name, c] of Object.entries(d)) if (c === code) return name;
  return code;
}
function gearByKey(list, key) { return (list || []).find(g => g.key === key) || null; }

async function loadTones(id) {
  await loadGearCatalogue();
  loadGearModel();  // ahead of the first note played with a tone
  previewToneTouched = false;  // new project: let the preview default to the score's tones
  try {
    const t = await getJSON(`/jobs/${id}/tones`);
    if (staleFor(id)) return;
    jobTones = t.tones || [];
    songToneSet = cleanToneSet(t);
    toneSetByKind = {};
    for (const [kind, set] of Object.entries(t.arrangement_tones || {})) toneSetByKind[kind] = cleanToneSet(set);
  } catch {
    jobTones = []; songToneSet = cleanToneSet({}); toneSetByKind = {};
  }
  tonesPerTrack = Object.keys(toneSetByKind).length > 0;
  toneSetKind = null;
  toneSetToGlobals(songToneSet);
  switchToneSet();
  renderTonePanel();
  loadToneSuggestions(id);
  initTonePlanCard();
}

// A tone set as stored ({tone_base, tone_names, tone_changes}), its changes
// kept sorted by time — the invariant every read path relies on (see
// activeToneKeyAt, called once per note in the synth render).
function cleanToneSet(t) {
  return {
    tone_base: (t && t.tone_base) || null,
    tone_names: ((t && t.tone_names) || []).slice(),
    tone_changes: ((t && t.tone_changes) || []).map(c => ({ time: +c.time, name: c.name }))
      .sort((a, b) => a.time - b.time),
  };
}
function toneSetFromGlobals() {
  return { tone_base: toneBase, tone_names: toneNames.slice(), tone_changes: toneChanges.slice() };
}
function toneSetToGlobals(set) {
  const c = cleanToneSet(set);
  toneBase = c.tone_base; toneNames = c.tone_names; toneChanges = c.tone_changes;
}
function stashToneSet() {
  if (toneSetKind) toneSetByKind[toneSetKind] = toneSetFromGlobals();
  else songToneSet = toneSetFromGlobals();
}
// Put the right set in the globals for the chart on screen. True when it changed.
function switchToneSet() {
  const want = tonesPerTrack ? currentKind() : null;
  if (want === toneSetKind) return false;
  stashToneSet();
  toneSetKind = want;
  toneSetToGlobals(want ? (toneSetByKind[want] || songToneSet) : songToneSet);
  return true;
}
// Any chart's tone set — the live globals for the one being edited.
function toneSetFor(kind) {
  if (!tonesPerTrack || !kind || kind === toneSetKind) return toneSetFromGlobals();
  return toneSetByKind[kind] || songToneSet;
}
// Turn per-track tones on (each chart starts from the song's set) or off (every
// chart takes the set of the one on screen).
function setTonesPerTrack(on) {
  if (on === tonesPerTrack) return;
  stashToneSet();
  if (on) {
    for (const a of arrangements) toneSetByKind[a.kind] = cleanToneSet(songToneSet);
  } else {
    songToneSet = cleanToneSet(toneSetFor(toneSetKind));
    toneSetByKind = {};
  }
  tonesPerTrack = on;
  toneSetKind = null;
  toneSetToGlobals(songToneSet);
  switchToneSet();
  renderTonePanel();
}
// What "Aplicar e reconstruir" sends: the song-level set plus, per track, its own.
// A tone change is kept in the built clock and drawn through its chart's
// pending tempo/anchors, like a note; the build keeps the time it is given, so
// it is sent where it is SHOWN, or a sync correction made in the same rebuild
// would move the notes away from it (BUG-0338). Each chart's own set through
// that chart's map; the song's set — and everything with "Aplicar sync a
// todos" — through the chart on screen's, the one it is drawn on.
function toneChangesShown(changes, idx) {
  if (idx < 0) return changes;
  return changes
    .map(c => ({ ...c, time: Math.max(0, Math.round(chartDisplayTime(idx, c.time) * 1000) / 1000) }))
    .sort((x, y) => x.time - y.time);
}
function toneSetsForRebuild(applyToAll = false) {
  stashToneSet();
  const perTrack = {};
  if (tonesPerTrack) {
    arrangements.forEach((a, idx) => {
      const set = toneSetByKind[a.kind] || songToneSet;
      perTrack[a.kind] = {
        tone_base: set.tone_base || null, tone_names: set.tone_names,
        tone_changes: toneChangesShown(set.tone_changes, applyToAll ? currentArr : idx),
      };
    });
  }
  return { song: { ...songToneSet, tone_changes: toneChangesShown(songToneSet.tone_changes, currentArr) }, perTrack };
}
// A tone removed from the project leaves every chart's set, not only the one on screen.
function forgetToneKey(key) {
  const drop = set => cleanToneSet({
    tone_base: set.tone_base === key ? null : set.tone_base,
    tone_names: set.tone_names.filter(k => k !== key),
    tone_changes: set.tone_changes.filter(c => c.name !== key),
  });
  stashToneSet();
  songToneSet = drop(songToneSet);
  for (const k of Object.keys(toneSetByKind)) toneSetByKind[k] = drop(toneSetByKind[k]);
  toneSetToGlobals(toneSetKind ? toneSetByKind[toneSetKind] : songToneSet);
}

// A project with no tone of its own: the build gives every chart DLC Builder's
// default for its path (gear/default_tones.py — Lead/Combo the lead route,
// Rhythm the rhythm one, the Bass its own). Said wherever tones are shown, so
// "no tones" never reads as "no sound".
function standardToneFor(kind) {
  if (/bass/i.test(kind || '')) return T('Bass (Eden WT550)');
  return /rhythm/i.test(kind || '') ? T('Rhythm (Orange AD50)') : T('Lead (Marshall Plexi)');
}
function standardTonesText() {
  const kinds = arrangements.length ? arrangements.map(a => a.kind) : ['Lead', 'Rhythm'];
  return kinds.map(k => `${arrangements.length ? esc(arrLabel(k)) + ': ' : ''}${standardToneFor(k)}`)
    .filter((v, i, all) => all.indexOf(v) === i).join(' · ');
}

// One card per project tone: its name, the gear it is built from and its
// character (the same drive estimate the preview voice uses), and its volume
// the way the tone editor shows it (higher = louder).
// The tone's in-game level on its card (GitHub issue #24: a quiet tone had to be
// opened in the editor to be turned up). The same scale as the editor's Volume
// field and DLC Builder's: 0.1..36, higher = louder, stored negated.
const TONE_VOL_MIN = 0.1, TONE_VOL_MAX = 36;

function toneVolumeRowHtml(t) {
  const v = t.volume != null ? Math.round(-t.volume * 10) / 10 : 18;
  return `<div class="tn-vol" data-vol-key="${esc(t.key)}">
    <span class="tn-vol-label">${T('Volume no jogo')}</span>
    <input type="range" class="tn-vol-range" min="${TONE_VOL_MIN}" max="${TONE_VOL_MAX}" step="0.1" value="${v}" aria-label="${esc(T('Volume no jogo'))}">
    <input type="number" class="tn-vol-num" min="${TONE_VOL_MIN}" max="${TONE_VOL_MAX}" step="0.1" value="${v}" aria-label="${esc(T('Volume no jogo'))}">
    <span class="tn-vol-hint">${T('mais alto = mais forte')}</span>
  </div>`;
}

function setToneVolume(row, value) {
  const key = row.dataset.volKey;
  const i = jobTones.findIndex(t => t.key === key);
  if (i < 0) return;
  let v = Math.min(TONE_VOL_MAX, Math.max(TONE_VOL_MIN, parseFloat(value)));
  if (!Number.isFinite(v)) v = -jobTones[i].volume;
  v = Math.round(v * 10) / 10;
  // A new object: undo snapshots and the stashed per-track sets hold the old one.
  jobTones[i] = { ...jobTones[i], volume: -v };
  // Updated in place, not redrawn: a redraw would take the focus off the slider
  // under the arrow keys.
  for (const el of row.querySelectorAll('.tn-vol-range, .tn-vol-num')) el.value = v;
  const tag = row.closest('.tn-tone')?.querySelector('.tn-vol-tag');
  if (tag) tag.textContent = T('Volume {v}', { v });
  notePendingChange();
}

document.getElementById('toneChips').addEventListener('input', e => {
  const range = e.target.closest('.tn-vol-range');
  if (!range) return;
  const num = range.parentElement.querySelector('.tn-vol-num');
  if (num) num.value = range.value;
});
document.getElementById('toneChips').addEventListener('change', e => {
  const input = e.target.closest('.tn-vol-range, .tn-vol-num');
  if (!input) return;
  setToneVolume(input.closest('.tn-vol'), input.value);
});

function toneCardHtml(t, opts = {}) {
  const cat = gearCatalogue || {};
  const gearName = (list, g) => g && g.key ? ((gearByKey(list, g.key) || {}).name || g.key) : '';
  const effects = [...(t.pre || []), ...(t.post || []), ...(t.racks || [])].filter(g => g && g.key)
    .map(g => gearName([...(cat.pedals || []), ...(cat.racks || [])], g));
  const gear = [gearName(cat.amps, t.amp), ...effects.slice(0, 2)].filter(Boolean).join(' · ');
  const ch = toneCharacter(t) || { drive: 0 };
  const kind = ch.drive < 0.3 ? { label: T('Limpo'), color: '#5bb8ff' }
    : ch.drive < 0.6 ? { label: T('Crunch'), color: '#e0a54a' }
      : { label: T('Distorção'), color: '#ff6b6b' };
  const vol = t.volume != null ? Math.round(-t.volume * 10) / 10 : null;
  return `<div class="tn-tone">
    <div class="tn-tone-name"><span class="tn-dot" style="background:${kind.color}"></span>${esc(t.name || t.key)}${fittedBadge(t)}</div>
    ${gear ? `<div class="tn-tone-gear">${esc(gear)}</div>` : ''}
    <div class="tn-tags"><span class="tn-tag">${kind.label}</span>${vol != null ? `<span class="tn-tag tn-vol-tag">${T('Volume {v}', { v: vol })}</span>` : ''}</div>
    ${opts.volume ? toneVolumeRowHtml(t) : ''}
    ${listenButtonHtml(t)}
  </div>`;
}

// ── "Ouvir" a tone — an APPROXIMATION, never the game's sound ──
// RockForge does not model amps: the real sound of a tone exists only in the
// game (or DLC Builder), which renders it from the gear keys. What plays here
// is the score's own preview voice (a plucked string, voiceNote) shaped by the
// tone's character — drive and brightness read from its descriptors, amp knobs
// and pedals (toneCharacter) — through the shared cabinet EQ: enough to tell a
// clean tone from a crunch or a high-gain one, or a dark one from a bright one,
// among many tones listed by name (GitHub issue #17). A bass tone plays a bass
// line, a guitar tone a short riff.
const TONE_PREVIEW_GUITAR = [  // [start s, MIDI notes, length s]
  [0.00, [40, 47, 52], 0.55], [0.60, [40, 47, 52], 0.22], [0.90, [43, 50, 55], 0.6],
  [1.55, [64], 0.2], [1.75, [67], 0.2], [1.95, [69], 0.7], [2.75, [45, 52, 57], 1.3],
];
const TONE_PREVIEW_BASS = [
  [0.00, [28], 0.35], [0.40, [28], 0.35], [0.80, [31], 0.35], [1.20, [33], 0.6],
  [1.90, [40], 0.3], [2.25, [38], 0.3], [2.60, [33], 1.2],
];
const STRUM_S = 0.012;
let tonePreviewSrcs = [];
const listenTones = new Map();  // data-listen-id → the tone a card shows
let listenSeq = 0;

function listenButtonHtml(tone) {
  const id = `l${++listenSeq}`;
  listenTones.set(id, tone);
  return `<button type="button" class="secondary tn-listen" data-listen-id="${id}" title="${esc(listenTitle())}">${icon('play')}`
    + `<span class="no-wwise">${T('Ouvir (aproximação)')}</span><span class="only-wwise">${T('Ouvir (Wwise do jogo)')}</span></button>`
    // A/B (advanced, with Wwise only): the SAME phrase through our approximation at the same loudness
    + `<button type="button" class="secondary tn-listen-approx only-wwise" data-adv data-listen-id="${id}" title="${esc(T('A aproximação do RockForge, sem o Wwise — para comparar'))}">${icon('play')}${T('Ouvir aproximação')}</button>`;
}
function listenTitle() {
  return wwiseRenderAvailable
    ? T('Toca uma frase pelos efeitos do próprio jogo, no teu Wwise 2013 (o motor do Rocksmith 2014), com os valores dos teus botões. Demora alguns segundos da primeira vez.')
    : T('Toca uma frase por este tom — pedais, amplificador, coluna e racks montados pelo RockForge a partir dos botões de cada peça. É uma aproximação: o som exato só existe no jogo.');
}

// ── Tones through the game's own effects (the player's Wwise 2013) ──
// With Wwise 2013 here (GET /tone-render), every tone is heard ONLY that way:
// "Ouvir" and the score with a tone are rendered by the player's Wwise with the
// PC game's effects and the tone's knobs (POST /tone-render); the approximation
// (tone-chain.js) is what plays when there is no Wwise. The notes are the
// preview's Karplus voice with no tone, or the player's own DI recording for
// "Ouvir". Each render is played at the preview's one loudness plus the tone's
// Volume step, measured on the "Ouvir" phrase of that tone.
let wwiseRenderAvailable = false;
function setWwiseMode(on) {
  wwiseRenderAvailable = !!on;
  document.body.classList.toggle('wwise-tones', wwiseRenderAvailable);
  populatePreviewTones();  // the default choice depends on it
  renderAllCharts();       // a project already open
  document.querySelectorAll('.tn-listen, #teListen').forEach(b => { b.title = listenTitle(); });
  const lib = document.getElementById('toneLibListen');
  if (lib) {
    const t = wwiseRenderAvailable ? T('Ouvir este tom no Wwise do jogo') : T('Ouvir uma aproximação deste tom — não é o som real do jogo');
    lib.title = t; lib.setAttribute('aria-label', t);
  }
}
fetch('/tone-render').then(r => (r.ok ? r.json() : null)).then(a => setWwiseMode(a && a.available))
  .catch(() => { /* no server answer: the approximation */ });

const WWISE_SR = 48000;
// "Som estéreo nos tons (Wwise)" (Definições → Geral, rf-wwise-stereo, on unless '0'): the game's
// reverb and delay make width and a mono render throws it away, so the render is asked in stereo
// (POST /tone-render `stereo=1`: 1 or 2 channels back). Every cache keyed by what was rendered
// carries stereoTag() — '' when off, so with it off every key and signature is what it always was.
let wwiseStereo = true;
try { wwiseStereo = localStorage.getItem('rf-wwise-stereo') !== '0'; } catch { /* storage blocked: on */ }
function stereoTag() { return wwiseStereo ? '|st' : ''; }
(function initWwiseStereo() {
  const chk = document.getElementById('sWwiseStereo');
  if (!chk) return;
  chk.checked = wwiseStereo;
  chk.addEventListener('change', () => {
    wwiseStereo = chk.checked;
    try { localStorage.setItem('rf-wwise-stereo', wwiseStereo ? '1' : '0'); } catch { /* no storage */ }
    // the layers' signatures changed: render (or reuse) the buffers of the new setting
    try { refreshTickTrack(); refreshDiTrack(); renderAllCharts(); } catch { /* not started yet */ }
  });
})();
// "Guitarra sintética" (Definições → Geral, rf-guitar-voice): 'real' (default) is the voice that
// enters the game's effects with what an electric guitar has (a pick, the string's pitch rising at
// the attack, the magnetic pickup and the cable, small differences between strings: guitarDiSamples);
// 'simple' is the Karplus voice as it always was. Only what enters Wwise (the "Ouvir" phrase, its
// level and the score) — never the plain tick, "Ouvir aproximação" or the DI recording. A cache keyed
// by what was rendered carries voiceTag(): '' with 'simple', so then every key is what it always was.
let guitarVoiceReal = true;
try { guitarVoiceReal = localStorage.getItem('rf-guitar-voice') !== 'simple'; } catch { /* storage blocked: real */ }
// What names the real voice in every key: a hash of the code that makes it, so a voice that is changed
// later can never be handed the render the server kept of an older one.
let _voiceId = null;
function voiceId() {
  if (!_voiceId) {
    _voiceId = hashText([guitarDiSamples, diPlanNote, startDiNote, diStrumOffsets].map(String).join('\n')
      + JSON.stringify(GUITAR_VARIANTS) + DI_RISE_S + STRUM_S).slice(0, 8);
  }
  return _voiceId;
}
function voiceTag(real, bass) { return real ? `|dv-${voiceId()}${bass ? 'b' : ''}` : ''; }
(function initGuitarVoice() {
  const sel = document.getElementById('sGuitarVoice');
  if (!sel) return;
  sel.value = guitarVoiceReal ? 'real' : 'simple';
  sel.addEventListener('change', () => {
    guitarVoiceReal = sel.value !== 'simple';
    try { localStorage.setItem('rf-guitar-voice', guitarVoiceReal ? 'real' : 'simple'); } catch { /* no storage */ }
    // the layers' signatures changed: render (or reuse) the buffers of the new voice
    try { refreshTickTrack(); refreshDiTrack(); renderAllCharts(); } catch { /* not started yet */ }
  });
})();

// ── The "Realista" voice: what is chosen per note, outside the samples ──
// A note's own variation (which pick, how its pitch settles, its string's tuning) comes from a
// deterministic generator seeded by the note's time and pitch, so the same score renders the same
// bytes and every cache keeps working. The samples themselves come in a few variants per
// (pitch, length), so a long song makes a few hundred buffers and not one per note.
const GUITAR_VARIANTS = [  // the pick: where it strikes (a fraction of the string), how hard (dB), the click (ms)
  { attack: 1 / 6, db: -1, click: 3.0 }, { attack: 1 / 7, db: 2, click: 2.0 },
  { attack: 1 / 8, db: -2, click: 4.0 }, { attack: 1 / 9, db: 1, click: 2.5 },
];
const DI_RISE_S = 0.15;  // the pitch of a struck string settles from sharp in this time
function diMix(a, b) {
  let h = (Math.imul(a | 0, 0x9E3779B1) ^ Math.imul(b | 0, 0x85EBCA6B)) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D) >>> 0; h ^= h >>> 12; h = Math.imul(h, 0x297A2D39) >>> 0; h ^= h >>> 15;
  return h >>> 0;
}
function diRng(seed) {
  let st = seed | 0;
  return () => {
    st = (st + 0x6D2B79F5) | 0;
    let t = Math.imul(st ^ (st >>> 15), 1 | st);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// What one note of the real voice is: its pick (variant), its string's tuning, how far its pitch
// rises at the attack (+5..+12 cents, more for a harder pick; none when the note glides) and the
// spacing it takes in a chord.
function diPlanNote(t, midi, len, bass, glide) {
  const rnd = diRng(diMix(Math.round(t * 1000), midi));
  const variant = Math.min(GUITAR_VARIANTS.length - 1, Math.floor(rnd() * GUITAR_VARIANTS.length));
  const detune = (rnd() * 2 - 1) * 3, spacing = STRUM_S * (0.7 + 0.6 * rnd());
  const hz = midiToHz(midi), strength = (GUITAR_VARIANTS[variant].db + 2) / 4;
  return { hz, dur: len, damping: karplusDamping(hz, len), bass: !!bass, variant,
    detune: glide ? 0 : detune, rise: glide ? 0 : 5 + 7 * strength, spacing, glide: glide || null };
}
function guitarKey(sr, pl) { return `g${pl.bass ? 'b' : 'g'}${pl.variant}|${karplusKey(sr, pl.hz, pl.dur, pl.damping)}`; }
function guitarParams(pl) { const v = GUITAR_VARIANTS[pl.variant]; return { damping: pl.damping, bass: pl.bass, attack: v.attack, db: v.db, click: v.click }; }
function guitarSeed(pl) { return diMix(pl.variant + 1, pl.bass ? 7 : 3); }
// When each note of `events` ({t, midi}) starts, as seconds after its own time: notes that start
// together are a strum, low string first, each one a step of about STRUM_S after the one before.
function diStrumOffsets(events, plans) {
  const off = new Float64Array(events.length);
  const idx = events.map((_, i) => i).sort((a, b) => events[a].t - events[b].t || a - b);
  for (let g = 0; g < idx.length;) {
    let e = g + 1;
    while (e < idx.length && events[idx[e]].t - events[idx[g]].t < 0.004) e++;
    const grp = idx.slice(g, e).sort((a, b) => events[a].midi - events[b].midi || a - b);
    let at = 0;
    for (let k = 1; k < grp.length; k++) { at += plans[grp[k]].spacing; off[grp[k]] = at; }
    g = e;
  }
  return off;
}
// The pitch of a note that does not glide: its string's tuning, sharp at the attack and settling.
// A note that glides keeps the glide, as voiceNote does.
function startDiNote(ctx, dest, pl, buf, t0, gain) {
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const glide = pl.glide;
  if (glide && glide.semis) {
    const start = t0 + pl.dur * (glide.from || 0);
    src.playbackRate.setValueAtTime(1, start);
    src.playbackRate.linearRampToValueAtTime(Math.pow(2, glide.semis / 12), t0 + pl.dur);
  } else if (glide && glide.curve) {
    const rate = st => Math.pow(2, st / 12), c = glide.curve;
    src.playbackRate.setValueAtTime(c[0][0] <= 0 ? rate(c[0][1]) : 1, t0);
    for (const [f, st] of c) src.playbackRate.linearRampToValueAtTime(rate(st), t0 + pl.dur * f);
  } else {
    src.playbackRate.setValueAtTime(Math.pow(2, (pl.detune + pl.rise) / 1200), t0);
    src.playbackRate.linearRampToValueAtTime(Math.pow(2, pl.detune / 1200), t0 + DI_RISE_S);
  }
  const g = ctx.createGain(); g.gain.value = gain;
  src.connect(g); g.connect(dest);
  src.start(t0); src.stop(t0 + pl.dur + 0.05);
  return src;
}
// Lets the page draw and sound between the slices of a long job. A message task: the
// browser draws a frame that is due before it (scheduler.yield() resumes first, ahead of
// the frame — the slices then ran back to back), and it is not slowed in a hidden tab.
const _yieldChannel = new MessageChannel();
let _yieldWaiting = [];
_yieldChannel.port1.onmessage = () => { const w = _yieldWaiting; _yieldWaiting = []; for (const r of w) r(); };
function yieldToMain() {
  return new Promise(r => { _yieldWaiting.push(r); _yieldChannel.port2.postMessage(0); });
}
const WWISE_TAIL_S = 2.5;     // room for a delay's or reverb's tail after the last note
const DI_MAX_S = 30;
const DI_TRACK_MAX_S = 900;  // the whole song, over the recording (the "Ouvir" keeps DI_MAX_S)
const DI_PEAK = 0.45;         // a DI is brought to the synthesized phrase's peak
const wwiseRenders = new Map();  // request signature → Promise<{data, skipped}>

// The render in progress: while a request is out, the server's own count of
// its steps (a Wwise run of two effects, the cabinet) is read every 0.6 s and
// shown as a bar; `renderPart` says which tone of the score it is when there
// are several. Nothing shows for a render the server already has.
let wwiseStep = null;  // the step of the render running: {step, total}
let renderWatchers = 0, renderTimer = null, renderPart = null;
function watchRender() {
  renderWatchers++;
  if (!renderTimer) renderTimer = setInterval(pollRender, 600);
  return () => {
    if (--renderWatchers > 0) return;
    clearInterval(renderTimer); renderTimer = null; wwiseStep = null;
    document.getElementById('renderProgress').hidden = true;
  };
}
async function pollRender() {
  let st = null;
  try { st = await (await fetch('/tone-render/progress')).json(); } catch { return; }
  const box = document.getElementById('renderProgress');
  if (!renderWatchers || !st || !st.active || !st.total) { if (!box.hidden) box.hidden = true; return; }
  const step = Math.min(st.total, st.done + 1);
  wwiseStep = { step, total: st.total };
  if (playWaitsForWwise()) updatePlayBtn();
  const text = playWaitsForWwise() ? wwiseWaitText() : renderPart && renderPart.parts > 1
    ? T('A renderizar a partitura no Wwise — tom {part} de {parts}, passo {step} de {total}', { ...renderPart, step, total: st.total })
    : T('A renderizar no Wwise — passo {step} de {total}', { step, total: st.total });
  // Only what changed is written (a poll every 0.6 s that finds the same step touches nothing).
  const label = document.getElementById('renderProgressText');
  if (label.textContent !== text) label.textContent = text;
  const bar = document.getElementById('renderProgressBar');
  if (bar.max !== st.total) bar.max = st.total;
  if (bar.value !== st.done) bar.value = st.done;
  if (box.hidden) box.hidden = false;
}

function wav16Bytes(samples, rate) {
  const n = samples.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const str = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-32767, Math.min(32767, Math.round(samples[i] * 32767))), true);
  return buf;
}
function wwiseToneJson(tone) {
  return JSON.stringify({ amp: tone.amp, cabinet: tone.cabinet, pre: tone.pre || [], post: tone.post || [], racks: tone.racks || [] });
}

// One render: `dry` (Float32Array at WWISE_SR) through `tone`. `phrase` names
// the preview's phrase ('guitar'/'bass', kept by the server by tone alone — the
// pluck is noise, never the same bytes) or 'custom' (kept by its bytes).
// `take`: the caller keeps the answer's bytes (and may hand them over to a worker, which
// empties them here), so it is not kept for a next request.
// One request at a time: the server renders one after the other, and requests
// waiting there hold the browser's connections to it (six in all). With all six
// taken the page's own heartbeat could not go out, and the server, thinking the
// page gone, shut itself down in the middle. `first` goes before the others (the
// chart on screen, a tone's "Ouvir"); `stale`: no longer wanted, dropped here.
const wwiseLine = [];
let wwiseBusy = false;
function wwiseTurn(run, { first = () => true, stale = () => false } = {}) {
  return new Promise((resolve, reject) => {
    wwiseLine.push({ run, first, stale, resolve, reject });
    wwiseNext();
  });
}
async function wwiseNext() {
  if (wwiseBusy || !wwiseLine.length) return;
  const at = wwiseLine.findIndex(x => x.first());
  const [x] = wwiseLine.splice(Math.max(0, at), 1);
  wwiseBusy = true;
  try {
    if (x.stale()) throw staleRender();
    x.resolve(await x.run());
  } catch (err) { x.reject(err); } finally { wwiseBusy = false; wwiseNext(); }
}
function wwiseRender(tone, dry, phrase, sig, take = false, turn = undefined) {
  const stereo = wwiseStereo;
  const key = `${phrase}|${sig}|${wwiseToneJson(tone)}${stereo ? '|st' : ''}`;
  if (!wwiseRenders.has(key)) {
    const job = wwiseTurn(async () => {
      const form = new FormData();
      form.append('tone', wwiseToneJson(tone));
      form.append('phrase', phrase);
      if (stereo) form.append('stereo', '1');
      if (phrase === 'custom') form.append('key', hashText(sig));
      // `dry` is the samples, or a function that makes their WAV (a SampleBank: in the worker)
      const wav = typeof dry === 'function' ? await dry() : perfTask('wwise:wav16', () => wav16Bytes(dry, WWISE_SR));
      form.append('dry', new Blob([wav], { type: 'audio/wav' }), 'dry.wav');
      const unwatch = watchRender();
      let r;
      try { r = await fetch('/tone-render', { method: 'POST', body: form }); } finally { unwatch(); }
      if (!r.ok) {
        let msg = `HTTP ${r.status}`;
        try { msg = (await r.json()).detail || msg; } catch { /* not JSON */ }
        throw new Error(msg);
      }
      let skipped = [];
      try { skipped = JSON.parse(r.headers.get('X-Render-Skipped') || '[]'); } catch { /* none */ }
      const channels = parseInt(r.headers.get('X-Render-Channels') || '1', 10) === 2 ? 2 : 1;
      return { data: await r.arrayBuffer(), skipped, channels };
    }, turn);
    job.catch(() => wwiseRenders.delete(key));
    wwiseRenders.set(key, job);
    while (wwiseRenders.size > 48) wwiseRenders.delete(wwiseRenders.keys().next().value);
  }
  const job = wwiseRenders.get(key);
  return take ? job.then(r => { wwiseRenders.delete(key); return r; }) : job;
}
async function decodeWwise(data) {
  const copy = perfTask('wwise:decode-copy', () => data.slice(0));
  return new OfflineAudioContext(1, 1, WWISE_SR).decodeAudioData(copy);
}
function rmsDbOf(d) {
  let e = 0;
  for (let i = 0; i < d.length; i++) e += d[i] * d[i];
  return 10 * Math.log10(e / Math.max(1, d.length) + 1e-20);
}
// The same over the channels of one or two arrays (their power averaged); one array = rmsDbOf.
function rmsDbOfChannels(list) {
  let e = 0, n = 0;
  for (const d of list) { for (let i = 0; i < d.length; i++) e += d[i] * d[i]; n += d.length; }
  return 10 * Math.log10(e / Math.max(1, n) + 1e-20);
}
function rmsDbOfBuffer(b) {
  return rmsDbOfChannels(Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c)));
}

// The "Ouvir" phrase with no tone at all, as the preview's voice feeds a chain.
// `real`: the "Realista" voice (guitarDiSamples), else the Karplus voice as it always was.
async function synthPhrase(tone, real = false) {
  const bass = isBassToneDict(tone);
  const phrase = bass ? TONE_PREVIEW_BASS : TONE_PREVIEW_GUITAR;
  const end = Math.max(...phrase.map(([at, notes, len]) => at + notes.length * STRUM_S + len)) + WWISE_TAIL_S;
  const octx = new OfflineAudioContext(1, Math.ceil(end * WWISE_SR), WWISE_SR);
  if (real) {
    const events = [];
    for (const [at, notes, len] of phrase) for (const m of notes) events.push({ t: 0.05 + at, midi: m, len, chord: notes.length > 1 });
    const plans = events.map(ev => diPlanNote(ev.t, ev.midi, ev.len, bass, null));
    const off = diStrumOffsets(events, plans), got = await guitarAhead(WWISE_SR, plans);
    events.forEach((ev, k) => {
      const pl = plans[k], key = guitarKey(WWISE_SR, pl);
      startDiNote(octx, octx.destination, pl, got.get(key) || guitarBuffer(WWISE_SR, pl), ev.t + off[k], (ev.chord ? 0.32 : 0.5) * 0.9);
    });
    return (await octx.startRendering()).getChannelData(0);
  }
  for (const [at, notes, len] of phrase) {
    notes.forEach((m, i) => {
      const hz = midiToHz(m), src = octx.createBufferSource();
      src.buffer = karplusBuffer(octx, hz, len, karplusDamping(hz, len));
      const g = octx.createGain(); g.gain.value = (notes.length > 1 ? 0.32 : 0.5) * 0.9;
      src.connect(g); g.connect(octx.destination);
      src.start(0.05 + at + i * STRUM_S);
    });
  }
  return (await octx.startRendering()).getChannelData(0);
}

// How loud the tone comes out of Wwise for the synthesized phrase (dB RMS):
// what brings it, and every part of the score in that tone, to the preview's
// loudness. Kept per tone.
const wwiseToneLevels = new Map();
function wwiseToneLevel(tone, real = guitarVoiceReal) {
  const key = wwiseToneJson(tone) + stereoTag() + voiceTag(real, false);
  if (!wwiseToneLevels.has(key)) {
    const job = (async () => {
      const kind = isBassToneDict(tone) ? 'bass' : 'guitar';
      // the real voice is kept by the server under a name of its own, never the simple voice's render
      const { data } = real
        ? await wwiseRender(tone, await synthPhrase(tone, true), 'custom', `pv-${kind}-${voiceId()}`)
        : await wwiseRender(tone, await synthPhrase(tone), kind, kind);
      const lvl = await decodeWwise(data);
      return perfTask('wwise:rms', () => rmsDbOfBuffer(lvl));
    })();
    job.catch(() => wwiseToneLevels.delete(key));
    wwiseToneLevels.set(key, job);
  }
  return wwiseToneLevels.get(key);
}
const PREVIEW_LOUDNESS_DB = -21;  // tone-chain.js's toneLevelDb: one loudness for every tone
function wwiseGainFor(tone, levelDb) {
  return Math.pow(10, (PREVIEW_LOUDNESS_DB + ToneChain.volumeStepDb(tone.volume) - levelDb) / 20);
}

// ── The player's own DI recording (kept in this browser only) ──
const diRaw = new Map();  // 'guitar' | 'bass' → {name, data: ArrayBuffer}
const _diSamples = new Map();  // `which|maxS` → Promise<Float32Array>
function diDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('rockforge-di', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('di');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function diStore(mode, fn) {
  const db = await diDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('di', mode);
    fn(tx.objectStore('di'));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
async function loadDis() {
  try {
    const db = await diDb();
    await new Promise(resolve => {
      const req = db.transaction('di', 'readonly').objectStore('di').openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (c) { diRaw.set(c.key, c.value); c.continue(); } else resolve();
      };
      req.onerror = () => resolve();
    });
  } catch { /* no IndexedDB here: the synthesized phrase */ }
  renderDiCard();
}
// The DI as the render takes it: mono, WWISE_SR, at most `maxS` (DI_MAX_S for
// the "Ouvir", DI_TRACK_MAX_S for the layer over the recording), its peak
// at DI_PEAK (how hot the player's interface recorded it says nothing about the
// guitar), and room for the tone's tail.
function diSamples(which, maxS = DI_MAX_S) {
  const entry = diRaw.get(which);
  if (!entry) return null;
  const ck = `${which}|${maxS}`;
  if (!_diSamples.has(ck)) {
    _diSamples.set(ck, (async () => {
      const buf = await new OfflineAudioContext(1, 1, WWISE_SR).decodeAudioData(entry.data.slice(0));
      const n = Math.min(buf.length, Math.round(maxS * WWISE_SR));
      const out = new Float32Array(n + Math.round(WWISE_TAIL_S * WWISE_SR));
      let peak = 0;
      for (let i = 0; i < n; i++) {
        let v = 0;
        for (let c = 0; c < buf.numberOfChannels; c++) v += buf.getChannelData(c)[i];
        out[i] = v / buf.numberOfChannels;
        peak = Math.max(peak, Math.abs(out[i]));
      }
      if (peak > 0) for (let i = 0; i < n; i++) out[i] *= DI_PEAK / peak;
      return out;
    })());
  }
  return _diSamples.get(ck);
}
function forgetDiSamples(which) {
  for (const k of [..._diSamples.keys()]) if (k.startsWith(`${which}|`)) _diSamples.delete(k);
}
function renderDiCard() {
  const list = document.getElementById('diList');
  if (!list) return;
  const name = w => (w === 'bass' ? T('Baixo') : T('Guitarra'));
  list.textContent = diRaw.size
    ? [...diRaw].map(([w, v]) => `${name(w)}: ${v.name}`).join(' · ')
    : T('Sem gravação tua: o "Ouvir" toca notas sintetizadas.');
  document.getElementById('diClear').disabled = !diRaw.has(document.getElementById('diTarget').value);
  syncDiControls();
  refreshDiTrack();  // a recording added or removed starts or stops the layer
}
document.getElementById('diTarget').addEventListener('change', renderDiCard);
document.getElementById('diFile').addEventListener('change', async e => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const which = document.getElementById('diTarget').value === 'bass' ? 'bass' : 'guitar';
  try {
    const data = await file.arrayBuffer();
    await new OfflineAudioContext(1, 1, WWISE_SR).decodeAudioData(data.slice(0));  // it has to be audio
    const entry = { name: file.name, data };
    await diStore('readwrite', st => st.put(entry, which));
    diRaw.set(which, entry);
    forgetDiSamples(which);
    renderDiCard();
    toast(T('Gravação DI guardada: {name}', { name: file.name }));
  } catch {
    toast(T('Esse ficheiro não se lê como áudio.'));
  }
});
document.getElementById('diClear').addEventListener('click', async () => {
  const which = document.getElementById('diTarget').value === 'bass' ? 'bass' : 'guitar';
  try { await diStore('readwrite', st => st.delete(which)); } catch { /* nothing kept */ }
  diRaw.delete(which);
  forgetDiSamples(which);
  renderDiCard();
});
loadDis();

async function previewToneWwise(tone, btn) {
  if (!tone) return;
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  stopTonePreview();
  if (btn) btn.disabled = true;
  renderPart = null;
  try {
    const which = isBassToneDict(tone) ? 'bass' : 'guitar';
    const di = diRaw.get(which);
    const real = guitarVoiceReal;
    const level = await wwiseToneLevel(tone, real);
    const { data, skipped } = di
      ? await wwiseRender(tone, await diSamples(which), 'custom', `di:${which}:${di.name}:${di.data.byteLength}`)
      : real
        ? await wwiseRender(tone, await synthPhrase(tone, true), 'custom', `pv-${which}-${voiceId()}`)
        : await wwiseRender(tone, await synthPhrase(tone), which, which);
    const buf = await audioCtx.decodeAudioData(data.slice(0));
    const src = audioCtx.createBufferSource(); src.buffer = buf;
    const g = audioCtx.createGain();
    // a DI is played at its own render's loudness (it is not the phrase)
    g.gain.value = wwiseGainFor(tone, di ? rmsDbOfBuffer(buf) : level);
    src.connect(g); g.connect(audioCtx.destination);
    src.start();
    tonePreviewSrcs.push(src);
    if (skipped.length) toast(T('Ficou de fora do render: {list}', { list: skipped.join('; ') }));
  } catch (err) {
    toast(T('O render no Wwise falhou: {msg}', { msg: err.message || String(err) }));
  } finally {
    if (btn) btn.disabled = false;
  }
}

// The "Ouvir" phrase through RockForge's own approximation (voiceNote → the
// tone's chain and cabinet), rendered offline: the same notes and timing as
// synthPhrase, so it can be heard against the Wwise render of that phrase.
async function renderToneApproxBuffer(tone) {
  const phrase = isBassToneDict(tone) ? TONE_PREVIEW_BASS : TONE_PREVIEW_GUITAR;
  const end = Math.max(...phrase.map(([at, notes, len]) => at + notes.length * STRUM_S + len)) + WWISE_TAIL_S;
  const octx = new OfflineAudioContext(1, Math.ceil(end * WWISE_SR), WWISE_SR);
  await loadGearCatalogue();
  await loadGearModel();
  await ensureCabIr(octx, (tone.cabinet && tone.cabinet.key) || '');
  if (toneChainReady()) await toneLevelFor(tone);
  const ch = toneCharacter(tone) || { drive: 0, bright: 0.5 };
  for (const [at, notes, len] of phrase) {
    const peak = notes.length > 1 ? 0.32 : 0.5;
    notes.forEach((m, i) => {
      voiceNote(octx, octx.destination, midiToHz(m), 0.05 + at + i * STRUM_S, len, peak, ch);
    });
  }
  return octx.startRendering();
}
// "Ouvir aproximação": that buffer at the loudness the Wwise "Ouvir" plays at.
async function previewToneApproxAB(tone, btn) {
  if (!tone) return;
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  stopTonePreview();
  if (btn) btn.disabled = true;
  try {
    const buf = await renderToneApproxBuffer(tone);
    const g = audioCtx.createGain();
    g.gain.value = Math.pow(10, (PREVIEW_LOUDNESS_DB + ToneChain.volumeStepDb(tone.volume) - rmsDbOf(buf.getChannelData(0))) / 20);
    const src = audioCtx.createBufferSource(); src.buffer = buf;
    src.connect(g); g.connect(audioCtx.destination);
    src.start();
    tonePreviewSrcs.push(src);
  } finally {
    if (btn) btn.disabled = false;
  }
}

function isBassToneDict(tone) {
  return !!(tone && tone.amp && /^Bass_/.test(tone.amp.key || ''));
}

function stopTonePreview() {
  for (const src of tonePreviewSrcs) { try { src.stop(); } catch { /* already stopped */ } }
  tonePreviewSrcs = [];
}

// "Ouvir" of any tone: through the game's effects when the player has Wwise
// 2013, else the approximation.
async function previewTone(tone, btn) {
  if (wwiseRenderAvailable) return previewToneWwise(tone, btn);
  return previewToneApprox(tone);
}
async function previewToneApprox(tone) {
  if (!tone) return;
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  stopTonePreview();
  await loadGearCatalogue();
  await loadGearModel();
  await ensureCabIr(audioCtx, (tone.cabinet && tone.cabinet.key) || '');
  if (toneChainReady()) await toneLevelFor(tone);
  const ch = toneCharacter(tone) || { drive: 0, bright: 0.5 };
  const phrase = isBassToneDict(tone) ? TONE_PREVIEW_BASS : TONE_PREVIEW_GUITAR;
  const t0 = audioCtx.currentTime + 0.05;
  for (const [at, notes, len] of phrase) {
    const peak = notes.length > 1 ? 0.32 : 0.5;
    notes.forEach((m, i) => {
      tonePreviewSrcs.push(voiceNote(audioCtx, audioCtx.destination, midiToHz(m),
        t0 + at + i * STRUM_S, len, peak, ch));
    });
  }
}

document.addEventListener('click', e => {
  const ab = e.target.closest && e.target.closest('.tn-listen-approx');
  if (ab) { previewToneApproxAB(listenTones.get(ab.dataset.listenId), ab).catch(() => { /* no sound */ }); return; }
  const btn = e.target.closest && e.target.closest('.tn-listen');
  if (!btn) return;
  previewTone(listenTones.get(btn.dataset.listenId), btn);
});

// A bundle-clock time as the recording's m:ss.t, the clock the score shows.
function fmtClockTenths(s) {
  if (!isFinite(s) || s < 0) s = 0;
  // Round first: 69.96 s must read 1:10.0, not 1:010.0 (9.96 is < 10, its
  // tenths are not) nor 0:60.0.
  const tenths = Math.round(s * 10);
  const m = Math.floor(tenths / 600), sec = (tenths - m * 600) / 10;
  return `${m}:${sec < 10 ? '0' : ''}${sec.toFixed(1)}`;
}

function renderTonePanel() {
  notePendingChange();
  if (toneSuggestions && toneSuggestions.tracks) renderToneSuggestions();
  const isGp = selectedJob && selectedJob.source_type === 'gp';
  document.getElementById('tonePanel').style.display = selectedJob ? '' : 'none';
  document.getElementById('detectTones').style.display = selectedJob ? '' : 'none';
  document.getElementById('openToneBuilder').style.display = isGp ? '' : 'none';
  if (!selectedJob) return;

  const chips = document.getElementById('toneChips');
  chips.innerHTML = jobTones.length
    ? jobTones.map(t => toneCardHtml(t, { volume: true })).join('')
    : `<div class="tn-standard"><span class="pv-chip unk">${icon('wave')}${T('Tons standard')}</span>
       <span>${T('Sem tons teus, cada pista usa o tom por defeito do DLC Builder — {list}. Cria os teus em "+ Criar / editar tons".',
    { list: standardTonesText() })}</span></div>`;

  renderToneSetUi(false);
  renderToneChangesList();
  populatePreviewTones();
  renderToneSuggestions();
  renderCabIrCard();
}

// The controls that show ONE chart's set (base, extras, changes, which track).
// No redraw of the score unless `redraw` — showArr calls this mid-draw.
function renderToneSetUi(withChanges = true) {
  if (!selectedJob) return;
  const multi = arrangements.length > 1;
  document.getElementById('toneTrackRow').hidden = !multi;
  document.getElementById('toneShared').checked = !tonesPerTrack;
  const tabs = document.getElementById('toneTrackTabs');
  tabs.hidden = !(multi && tonesPerTrack);
  tabs.innerHTML = arrangements.map((a, i) =>
    `<button type="button" role="tab" class="tn-tab" data-i="${i}" aria-selected="${i === currentArr}">${esc(arrLabel(a.kind))}</button>`).join('');

  const baseSel = document.getElementById('toneBaseSel');
  baseSel.innerHTML = `<option value="">${jobTones.length ? '—' : esc(T('Tom standard: {tone}', { tone: standardToneFor(currentKind()) }))}</option>` +
    jobTones.map(t => `<option value="${esc(t.key)}">${esc(t.name || t.key)}</option>`).join('');
  baseSel.value = toneBase || '';

  const extra = document.getElementById('toneExtraChecks');
  extra.innerHTML = jobTones.length
    ? jobTones.map(t => `<label class="tn-pill"><input type="checkbox" class="tone-extra" value="${esc(t.key)}" ${toneNames.includes(t.key) ? 'checked' : ''}> ${esc(t.name || t.key)}</label>`).join('')
    : `<span class="tn-empty">${T('Cria tons primeiro.')}</span>`;
  if (withChanges) renderToneChangesList(false);
}

document.getElementById('toneShared').addEventListener('change', e => {
  if (e.target.checked && tonesPerTrack) {
    const kind = currentKind();
    if (!confirm(T('Todas as pistas passam a usar os tons de {track}. Continuar?', { track: arrLabel(kind) }))) {
      e.target.checked = false; return;
    }
  }
  setTonesPerTrack(!e.target.checked);
  if (arrangements.length) showArr(currentArr);
});
document.getElementById('toneTrackTabs').addEventListener('click', e => {
  const tab = e.target.closest('.tn-tab');
  if (tab) showArr(parseInt(tab.dataset.i, 10) || 0);
});

// Keep the "Testar tom" selector in sync with the CREATED tones. Disabled when
// the user hasn't created any tone (nothing to preview). With tones, it offers
// "Seguir partitura" (mirror the tones marked on the score, switching per note)
// plus each individual tone to audition alone. Defaults to following the score
// when tones are marked, unless the user has chosen otherwise.
function populatePreviewTones() {
  const sel = document.getElementById('previewTone');
  if (!sel) return;
  const prev = sel.value;
  const hasTones = jobTones.length > 0;
  let html = `<option value="">${T('Voz simples (sem tom)')}</option>`;
  if (hasTones) {
    html += `<option value="__follow__">${T('Seguir partitura (tons marcados)')}</option>` +
      jobTones.map(t => `<option value="${esc(t.key)}">${esc(t.name || t.key)}</option>`).join('');
  }
  sel.innerHTML = html;
  sel.disabled = !hasTones;
  sel.title = hasTones ? '' : T('Cria um tom primeiro ("+ Criar / editar tons")');
  const valid = ['', '__follow__', ...jobTones.map(t => t.key)];
  if (previewToneTouched && valid.includes(prev)) {
    sel.value = prev;  // respect the user's explicit choice across tone edits
  } else {
    // With the player's Wwise every tone is heard through it, so a project with
    // tones follows them by default — even one with no base tone marked (the
    // score then plays the first tone, as the game does); 'Voz simples' stays
    // a choice the user makes.
    sel.value = hasTones && (toneBase || toneChanges.length || toneNames.length || wwiseRenderAvailable) ? '__follow__' : '';
  }
  const changed = previewToneKey !== sel.value;
  previewToneKey = sel.value;
  if (changed) { refreshTickTrack(); refreshDiTrack(); }
}

document.getElementById('previewTone').addEventListener('change', async e => {
  previewToneKey = e.target.value;
  previewToneTouched = true;
  renderAllCharts();
  refreshTickTrack();
  refreshDiTrack();
  // The synthesized audio source bakes the voice in, so re-render it if active.
  if (selectedJob && audioSourceName.startsWith('synth:')) {
    const at = currentPlayheadT, wasPlaying = audioIsPlaying();
    stopPlayback();
    await decodeWaveform(selectedJob.id);
    audioSeek(at);
    if (wasPlaying) audioPlay();
  }
});

document.getElementById('toneBaseSel').addEventListener('change', e => {
  toneBase = e.target.value || null;
  renderToneTimeline();
  if (arrangements.length) showArr(currentArr);  // refresh the on-score tone markers
});
document.getElementById('toneExtraChecks').addEventListener('change', e => {
  if (!e.target.classList.contains('tone-extra')) return;
  const checked = [...document.querySelectorAll('.tone-extra:checked')].map(c => c.value);
  if (checked.length > 4) { e.target.checked = false; toast(T('Máximo de 4 tons extra.')); return; }
  toneNames = checked;
  if (arrangements.length) showArr(currentArr);
});

// Replacing the list removes a time field that still has the focus, and its
// blur fires that field's change again in the middle of the replacement.
let renderingToneChanges = false;
function renderToneChangesList(redraw = true) {
  if (renderingToneChanges) return;
  renderingToneChanges = true;
  try { renderToneChangesListNow(redraw); } finally { renderingToneChanges = false; }
}
function renderToneChangesListNow(redraw) {
  const el = document.getElementById('toneChangesList');
  if (!toneChanges.length) {
    el.innerHTML = `<span class="tn-empty">${T('Sem mudanças de tom. Ativa o modo "Mudança de tom" e clica numa nota.')}</span>`;
  } else {
    const sorted = toneChanges;  // already time-sorted (see loadTones)
    el.innerHTML = sorted.map((c, i) => {
      const name = (jobTones.find(t => t.key === c.name) || {}).name || c.name;
      const shown = Math.max(0, toneChangeDisplay(c.time) - viewOrigin);
      return `<div class="tn-change"><span class="tn-change-time">${fmtClockTenths(shown)}</span>
        <input type="number" step="0.001" min="0" value="${shown.toFixed(3)}" class="tn-change-input" data-i="${i}"
          aria-label="${T('Tempo (s)')}" title="${T('Segundos da gravação em que este tom começa a tocar')}">
        ${icon('forward')}<span class="tn-change-tone">${esc(name)}</span>
        <button type="button" class="secondary tone-change-cursor" data-i="${i}" title="${T('Põe esta mudança onde está o cursor')}">${T('= cursor')}</button>
        <button type="button" class="secondary tone-change-rm" data-i="${i}">${T('Remover')}</button></div>`;
    }).join('');
    el.querySelectorAll('.tn-change-input').forEach(inp => inp.addEventListener('change', () => {
      const v = parseFloat(inp.value);
      if (Number.isFinite(v)) setToneChangeTime(sorted[parseInt(inp.dataset.i, 10)], toneChangeChartTime(Math.max(0, v) + viewOrigin));
      else renderToneChangesList(false);
    }));
    el.querySelectorAll('.tone-change-cursor').forEach(b => b.addEventListener('click', () => {
      setToneChangeTime(sorted[parseInt(b.dataset.i, 10)], toneChangeChartTime(currentPlayheadT + viewOrigin));
    }));
    el.querySelectorAll('.tone-change-rm').forEach(b => b.addEventListener('click', () => {
      const target = sorted[parseInt(b.dataset.i, 10)];
      toneChanges = toneChanges.filter(c => c !== target);
      renderToneChangesList();
    }));
  }
  renderToneTimeline();
  // Keep the on-score tone markers (amber 🎸) in sync with the changes list —
  // adding/removing a change (or deleting/renaming a tone) redraws the score.
  if (redraw && arrangements.length) showArr(currentArr);
}

// The chart on screen's tones over time (its base, then each change), as the
// pasted plan's preview draws them; nothing to draw without a tone or a change.
function renderToneTimeline() {
  const el = document.getElementById('toneTimeline');
  if (!el) return;
  const kind = currentKind();
  el.hidden = !(kind && (toneBase || toneChanges.length));
  if (el.hidden) { el.innerHTML = ''; return; }
  const nameOf = key => key ? ((jobTones.find(t => t.key === key) || {}).name || key)
    : T('Tom standard: {tone}', { tone: standardToneFor(kind) });
  el.innerHTML = toneTimelineChart({
    kind, base: toneBase, changes: toneChanges, nameOf,
    clock: t => fmtClockTenths(Math.max(0, t - viewOrigin)),
    colorOf: key => toneColor(jobTones, key),
  });
  el.querySelectorAll('.ts-seg[data-t]').forEach(seg => seg.addEventListener('click', () => {
    audioSeek(Math.max(0, parseFloat(seg.dataset.t) - viewOrigin));
  }));
}

// A tone change is stored in the chart's clock and drawn like a note, through
// the pending tempo/anchors; the list, "= cursor" and the drag work in the
// time it is SHOWN at, so these convert both ways.
function toneChangeDisplay(chartTime) { return buildTimeWarp(syncAnchors)(previewScale(chartTime)); }
function toneChangeChartTime(display) {
  const warp = buildTimeWarp(syncAnchors);
  return Math.max(0, invertIncreasing(t => warp(previewScale(t)), display));
}
// A new object, never the old one changed in place: the stashed per-track set
// shares the objects with the list on screen.
function setToneChangeTime(change, chartTime) {
  if (!change || !Number.isFinite(chartTime)) return;
  toneChanges = toneChanges.map(c => (c === change ? { ...c, time: chartTime } : c))
    .sort((a, b) => a.time - b.time);
  renderToneChangesList();
}

function placeToneChange(chartTime) {
  if (!toneNames.length) { toast(T('Marca primeiro tons "extra" para poder trocar.')); return; }
  const opts = toneNames.map((k, i) => {
    const n = (jobTones.find(t => t.key === k) || {}).name || k;
    return `${i + 1}) ${n}`;
  }).join('\n');
  const pick = prompt(T('Trocar para qual tom?\n{opts}', { opts }), '1');
  if (pick === null) return;
  const idx = parseInt(pick, 10) - 1;
  if (isNaN(idx) || idx < 0 || idx >= toneNames.length) { toast(T('Escolha inválida.')); return; }
  toneChanges.push({ time: chartTime, name: toneNames[idx] });
  toneChanges.sort((a, b) => a.time - b.time);  // keep the sorted invariant (see loadTones)
  renderToneChangesList();
  toast(T('Mudança de tom adicionada.'), 'ok');
}

// ---- Section editor (song structure markers: intro/verso/refrão…) ----
// songSections is shared across every arrangement (like toneChanges) — see
// the state declaration above for why sectionsTouched gates the rebuild send.
function renderSectionsList() {
  notePendingChange();
  const el = document.getElementById('sectionsList');
  if (!el) return;
  if (!songSections.length) {
    el.innerHTML = `<span class="meta">${T('Sem secções. Usa "+ Adicionar no cursor" ou o modo "Secção" (clica numa nota).')}</span>`;
  } else {
    el.innerHTML = songSections.map((s, i) => `<div class="anchor-row">
      <input type="number" step="0.001" value="${s.time.toFixed(3)}" data-section-time="${i}" style="width:6rem">s
      <input type="text" value="${esc(s.name)}" data-section-name="${i}" style="width:10rem">
      <button type="button" class="section-rm" data-i="${i}">${T('remover')}</button></div>`).join('');
    el.querySelectorAll('[data-section-time]').forEach(inp => inp.addEventListener('change', () => {
      const i = parseInt(inp.dataset.sectionTime, 10);
      const v = parseFloat(inp.value);
      if (!isNaN(v)) songSections[i].time = Math.max(0, v);
      songSections.sort((a, b) => a.time - b.time);
      sectionsTouched = true;
      renderSectionsList();
    }));
    el.querySelectorAll('[data-section-name]').forEach(inp => inp.addEventListener('change', () => {
      const i = parseInt(inp.dataset.sectionName, 10);
      songSections[i].name = inp.value.trim() || T('Secção');
      sectionsTouched = true;
      renderSectionsList();
    }));
    el.querySelectorAll('.section-rm').forEach(b => b.addEventListener('click', () => {
      songSections.splice(parseInt(b.dataset.i, 10), 1);
      sectionsTouched = true;
      renderSectionsList();
    }));
  }
  // Keep the on-score section markers in sync with the list — adding/renaming/
  // removing/redraws the score, same as the tone-change list does.
  if (arrangements.length) showArr(currentArr);
}

// Sent where the score draws them (the chart on screen's pending tempo/anchors,
// like the song's tone set): the build applies a sync correction to the notes
// and keeps a section's time as given, so a correction made in the same
// rebuild left the section behind (BUG-0339). The GP file's own sections are
// warped by the build itself, so untouched they are not sent (null).
function sectionsForRebuild() {
  if (!sectionsTouched && !sectionsEdited) return null;
  return songSections
    .map(s => ({ ...s, time: Math.max(0, Math.round(chartDisplayTime(currentArr, s.time) * 1000) / 1000) }))
    .sort((x, y) => x.time - y.time);
}

function placeSectionMarker(chartTime) {
  const name = prompt(T('Nome da secção:'), T('Nova secção'));
  if (name === null) return;
  songSections.push({ time: chartTime, name: name.trim() || T('Secção') });
  songSections.sort((a, b) => a.time - b.time);
  sectionsTouched = true;
  renderSectionsList();
  toast(T('Secção adicionada.'), 'ok');
}

document.getElementById('addSectionAtCursor')?.addEventListener('click', () => {
  if (!arrangements.length) return;
  // The cursor is display time; stored in the chart clock, like every section.
  songSections.push({ time: toneChangeChartTime(currentPlayheadT + viewOrigin), name: T('Nova secção') });
  songSections.sort((a, b) => a.time - b.time);
  sectionsTouched = true;
  renderSectionsList();
});

// ---- Tone builder modal ----
function openToneBuilder() {
  if (!selectedJob || selectedJob.source_type !== 'gp') { toast(T('Tons só se aplicam a projetos Guitar Pro.')); return; }
  loadGearCatalogue().then(() => {
    renderToneListEditor();
    loadToneLibrary();
    document.getElementById('toneEditForm').style.display = 'none';
    document.getElementById('toneEditEmpty').style.display = '';
    editingToneKey = null;
    document.getElementById('toneOverlay').hidden = false;
  });
}
function closeToneBuilder() {
  document.getElementById('toneOverlay').hidden = true;
  renderTonePanel();  // reflect any new/removed tones in the panel
}
document.getElementById('openToneBuilder').addEventListener('click', openToneBuilder);
document.getElementById('toneClose').addEventListener('click', closeToneBuilder);

function renderToneListEditor() {
  const el = document.getElementById('toneListEditor');
  el.innerHTML = jobTones.length
    ? jobTones.map(t => `<button type="button" class="secondary tone-pick ${t.key === editingToneKey ? 'active-mode' : ''}" data-key="${esc(t.key)}" style="text-align:left">${esc(t.name || t.key)}</button>`).join('')
    : `<span class="meta">${T('Ainda sem tons.')}</span>`;
  el.querySelectorAll('.tone-pick').forEach(b =>
    b.addEventListener('click', () => editToneInForm(b.dataset.key)));
}

async function loadToneLibrary() {
  try {
    const r = await fetch('/tone-library');
    toneLibrary = r.ok ? ((await r.json()).tones || []) : [];
  } catch { toneLibrary = []; }
  populateToneLibSelect();
}
function populateToneLibSelect() {
  const sel = document.getElementById('toneLibSelect');
  if (!sel) return;
  const prev = sel.value;
  sel.innerHTML = '<option value="">—</option>' +
    toneLibrary.map(t => `<option value="${esc(t.key)}">${esc(t.name || t.key)}</option>`).join('');
  if (toneLibrary.some(t => t.key === prev)) sel.value = prev;
}
document.getElementById('toneLibListen').addEventListener('click', () => {
  const src = toneLibrary.find(t => t.key === document.getElementById('toneLibSelect').value);
  if (!src) { toast(T('Escolhe um tom da biblioteca.')); return; }
  previewTone(src);
});
document.getElementById('toneLibLoad').addEventListener('click', () => {
  const key = document.getElementById('toneLibSelect').value;
  const src = toneLibrary.find(t => t.key === key);
  if (!src) { toast(T('Escolhe um tom da biblioteca.')); return; }
  addToneToProject(src);
  toast(T('Tom carregado da biblioteca.'), 'ok');
});
// Copy a tone into this project. If the key already exists here, suffix it so
// the load never silently overwrites a tone the user already dialled.
function addToneToProject(src) {
  const tone = JSON.parse(JSON.stringify(src));
  if (jobTones.some(t => t.key === tone.key)) {
    let n = 1, base = tone.key;
    while (jobTones.some(t => t.key === tone.key)) tone.key = `${base}_${++n}`;
  }
  jobTones.push(tone);
  editingToneKey = tone.key;
  editToneInForm(tone.key);
  renderToneListEditor();
  renderTonePanel();
  return tone;
}
document.getElementById('toneLibDelete').addEventListener('click', async () => {
  const key = document.getElementById('toneLibSelect').value;
  if (!key) { toast(T('Escolhe um tom da biblioteca.')); return; }
  const r = await fetch(`/tone-library/${encodeURIComponent(key)}`, { method: 'DELETE' });
  if (!r.ok) { toast(T('Não foi possível remover.')); return; }
  toneLibrary = (await r.json()).tones || [];
  populateToneLibSelect();
  toast(T('Removido da biblioteca.'), 'ok');
});
document.getElementById('teSaveLibrary').addEventListener('click', async () => {
  const tone = jobTones.find(t => t.key === editingToneKey);
  if (!tone) { toast(T('Guarda o tom primeiro (Guardar tom).')); return; }
  const r = await fetch('/tone-library', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(tone),
  });
  if (!r.ok) { toast(T('Não foi possível guardar na biblioteca.')); return; }
  toneLibrary = (await r.json()).tones || [];
  populateToneLibSelect();
  toast(T('Guardado na biblioteca.'), 'ok');
});

// ── "Descrever o som": one tone from a few words (/tone-prompt, /tone-text,
// /tone-ask). The tone that comes back goes into the project like a library
// tone (addToneToProject) and opens in the editor; what the reader adapted is
// listed under the box.
function toneDescription() {
  return { description: document.getElementById('toneDescText').value.trim(),
    bass: document.getElementById('toneDescBass').checked };
}
function showToneDescResult(body, fromAi) {
  const info = document.getElementById('toneDescInfo');
  const tones = body.tones || [];
  for (const t of tones) addToneToProject(t);
  const notes = tones.map(t => (body.notes || {})[t.key]).filter(Boolean);
  const warns = body.warnings || [];
  info.innerHTML = (tones.length
    ? `${icon('check')} ${esc(T('Tom criado: {n}. Está aberto no editor — ouve, ajusta e guarda.', { n: tones.map(t => t.name || t.key).join(', ') }))}`
    : '') +
    (fromAi && body.model ? ` <span>${esc(T('(respondeu {m})', { m: body.model }))}</span>` : '') +
    notes.map(n => `<div>${esc(n)}</div>`).join('') +
    (warns.length ? `<ul>${warns.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : '');
}
document.getElementById('toneDescCopy').addEventListener('click', async () => {
  const d = toneDescription();
  if (!d.description) { toast(T('Descreve primeiro o som.')); return; }
  try {
    const r = await getJSON(`/tone-prompt?description=${encodeURIComponent(d.description)}&bass=${d.bass}`);
    await navigator.clipboard.writeText(r.prompt);
    document.getElementById('toneDescPasteWrap').open = true;
    toast(T('Pedido copiado. Cola-o no ChatGPT (ou noutro assistente) e depois cola aqui a resposta.'), 'ok');
  } catch (e) {
    toast(T('Não foi possível copiar: {err}', { err: e.message || e }), 'err');
  }
});
document.getElementById('toneDescRead').addEventListener('click', async () => {
  const text = document.getElementById('toneDescAnswer').value;
  if (!text.trim()) { toast(T('Cola primeiro a resposta do assistente.')); return; }
  const info = document.getElementById('toneDescInfo');
  try {
    const body = await getJSON('/tone-text', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
    showToneDescResult(body, false);
  } catch (e) {
    info.textContent = e.message || String(e);
  }
});
let toneDescAsking = false;
document.getElementById('toneDescAsk').addEventListener('click', async () => {
  const d = toneDescription();
  if (!d.description) { toast(T('Descreve primeiro o som.')); return; }
  if (toneDescAsking) return;
  if (!await aiReadyToAsk(18000 + d.description.length, 1500)) return;
  const info = document.getElementById('toneDescInfo');
  const btn = document.getElementById('toneDescAsk');
  toneDescAsking = true;
  btn.disabled = true;
  info.textContent = T('A perguntar a {m}… pode demorar um minuto.', { m: (aiState.models || {})[aiState.provider] || aiState.provider });
  try {
    const r = await fetch('/tone-ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
    const body = await r.json().catch(() => ({}));
    if (r.ok) showToneDescResult(body, true);
    else {
      info.textContent = typeof body.detail === 'string' ? body.detail : T('A IA não respondeu.');
      if (body.answer) {
        document.getElementById('toneDescAnswer').value = body.answer;
        document.getElementById('toneDescPasteWrap').open = true;
      }
    }
  } catch (e) {
    info.textContent = e.message || String(e);
  } finally {
    toneDescAsking = false;
    btn.disabled = false;
  }
});

// ── The tones of the songs in the player's Rocksmith dlc folder ──
// (GET /tone-collection, DLC Builder's tone collection). The scan runs on the
// server; while it does, the list is polled and grows.
let toneCollTimer = null;
let toneCollSearchTimer = null;
// Opened to PICK one tone (a stand-in for a suggested tone) instead of adding
// tones to the project: the card's button picks it and the list closes.
let toneCollPick = null;
function openToneCollection(pick) {
  toneCollPick = pick && typeof pick.onPick === 'function' ? pick : null;
  const hint = document.getElementById('tcPickHint');
  hint.hidden = !toneCollPick;
  hint.textContent = toneCollPick ? T('Escolhe o tom que entra no lugar de «{name}».', { name: toneCollPick.label }) : '';
  document.getElementById('toneCollOverlay').hidden = false;
  refreshToneCollection(true);
}
function closeToneCollection() {
  document.getElementById('toneCollOverlay').hidden = true;
  clearTimeout(toneCollTimer);
  toneCollTimer = null;
  const pick = toneCollPick;
  toneCollPick = null;
  if (pick && pick.onClose) pick.onClose();
}
async function refreshToneCollection(fillFolder) {
  const q = document.getElementById('tcSearch').value;
  const artist = document.getElementById('tcArtist').value;
  let data;
  try {
    data = await getJSON(`/tone-collection?q=${encodeURIComponent(q)}&artist=${encodeURIComponent(artist)}`);
  } catch (e) {
    document.getElementById('tcStatus').textContent = T('Não foi possível ler a coleção: {msg}', { msg: e.message });
    return;
  }
  const folderEl = document.getElementById('tcFolder');
  if (fillFolder && !folderEl.value) folderEl.value = data.folder || data.suggested_folder || '';
  renderToneCollStatus(data);
  renderToneCollArtists(data.artists || []);
  renderToneCollList(data);
  clearTimeout(toneCollTimer);
  if (data.status.state === 'scanning' && !document.getElementById('toneCollOverlay').hidden)
    toneCollTimer = setTimeout(() => refreshToneCollection(false), 800);
}
function renderToneCollStatus(data) {
  const st = data.status || {};
  const el = document.getElementById('tcStatus');
  document.getElementById('tcScan').disabled = st.state === 'scanning';
  if (st.state === 'scanning') {
    el.textContent = st.total
      ? T('A ler {done} de {total} ficheiros… {name}', { done: st.done, total: st.total, name: st.current || '' })
      : T('A procurar ficheiros .psarc…');
  } else if (st.state === 'error') {
    el.textContent = T('A leitura falhou: {msg}', { msg: st.error || '' });
  } else if (data.scanned_at) {
    const when = new Date(data.scanned_at * 1000).toLocaleString();
    el.textContent = (data.unreadable
      ? T('{files} ficheiros lidos ({bad} sem leitura possível), {tones} tons · {when}', { files: data.files, bad: data.unreadable, tones: data.tones_total, when })
      : T('{files} ficheiros lidos, {tones} tons · {when}', { files: data.files, tones: data.tones_total, when }))
      + (data.blocked_folders
        ? ' · ' + T('{n} pastas sem permissão de leitura ficaram de fora', { n: data.blocked_folders })
        : '');
  } else {
    el.textContent = data.suggested_folder || data.folder
      ? T('Carrega em "Ler a pasta" para listar os tons das tuas músicas.')
      : T('Indica a pasta dlc do Rocksmith e carrega em "Ler a pasta".');
  }
}
function renderToneCollArtists(artists) {
  const sel = document.getElementById('tcArtist');
  const keep = sel.value;
  const option = (label, value) => {
    const o = document.createElement('option');
    o.textContent = label;
    o.value = value;
    return o;
  };
  sel.replaceChildren(option(T('Todos os artistas ({n})', { n: artists.length }), ''));
  for (const a of artists) sel.append(option(`${a.name} (${a.tones})`, a.name));
  sel.value = artists.some(a => a.name === keep) ? keep : '';
}
// A card's artist filters the list by that artist (same as picking it above).
function filterToneCollArtist(name) {
  const sel = document.getElementById('tcArtist');
  const opt = [...sel.options].find(o => o.value && o.value.localeCompare(name, undefined, { sensitivity: 'base' }) === 0);
  if (!opt) return;
  sel.value = opt.value;
  refreshToneCollection(false);
}
function renderToneCollList(data) {
  const list = document.getElementById('tcList');
  const count = document.getElementById('tcCount');
  list.replaceChildren();
  const shown = data.entries.length;
  count.textContent = !data.tones_total ? ''
    : shown < data.matched
      ? T('{n} tons encontrados — a mostrar {shown}; escreve mais para afinar.', { n: data.matched, shown })
      : (data.matched === 1 ? T('1 tom encontrado.') : T('{n} tons encontrados.', { n: data.matched }));
  for (const e of data.entries) {
    // Built with DOM calls: names come from other people's files.
    const card = document.createElement('div');
    card.className = 'lyr-card';
    const body = document.createElement('div');
    body.className = 'lyr-body';
    const title = document.createElement('b');
    title.textContent = e.name;
    const song = document.createElement('div');
    song.className = 'lyr-meta';
    song.append(e.song || '');
    if (e.artist) {
      const who = document.createElement('button');
      who.type = 'button';
      who.className = 'tc-artist';
      who.textContent = e.artist;
      who.title = T('Ver só os tons deste artista');
      who.addEventListener('click', () => filterToneCollArtist(e.artist));
      song.append(e.song ? ' — ' : '', who);
    }
    if (e.arrangements.length) song.append(` · ${e.arrangements.join(', ')}`);
    const gear = document.createElement('div');
    gear.className = 'lyr-preview';
    gear.textContent = [e.amp, e.cabinet, ...e.effects].filter(Boolean).join(' · ');
    body.append(title, song, gear);
    const use = document.createElement('button');
    use.type = 'button';
    use.textContent = toneCollPick ? T('Escolher este') : T('Usar neste projeto');
    use.addEventListener('click', () => takeCollectionTone(e.id, toneCollPick ? 'pick' : 'project', e));
    const lib = document.createElement('button');
    lib.type = 'button';
    lib.className = 'secondary';
    lib.title = T('Guardar na biblioteca');
    lib.setAttribute('aria-label', T('Guardar na biblioteca'));
    lib.innerHTML = icon('star');
    lib.addEventListener('click', () => takeCollectionTone(e.id, 'library'));
    const hear = document.createElement('button');
    hear.type = 'button';
    hear.className = 'secondary';
    hear.title = T('Ouvir uma aproximação deste tom — não é o som real do jogo');
    hear.setAttribute('aria-label', hear.title);
    hear.innerHTML = icon('play');
    hear.addEventListener('click', () => listenCollectionTone(e.id));
    card.append(body, hear, use, lib);
    list.append(card);
  }
}
const collectionToneCache = new Map();
async function listenCollectionTone(id) {
  let tone = collectionToneCache.get(id);
  if (!tone) {
    try {
      tone = (await getJSON(`/tone-collection/tone?id=${encodeURIComponent(id)}`)).tone;
    } catch (e) { toast(e.message); return; }
    collectionToneCache.set(id, tone);
  }
  previewTone(tone);
}
async function takeCollectionTone(id, where, row) {
  let tone;
  try {
    tone = (await getJSON(`/tone-collection/tone?id=${encodeURIComponent(id)}`)).tone;
  } catch (e) { toast(e.message); return; }
  if (where === 'pick' && toneCollPick) {
    toneCollPick.onPick(tone, row);
    closeToneCollection();
    return;
  }
  if (where === 'project') {
    addToneToProject(tone);
    toast(T('Tom adicionado ao projeto — fica pendente até "Aplicar e reconstruir".'), 'ok');
    return;
  }
  try {
    toneLibrary = (await getJSON('/tone-library', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(tone),
    })).tones || [];
  } catch (e) { toast(e.message); return; }
  populateToneLibSelect();
  toast(T('Guardado na biblioteca.'), 'ok');
}
document.getElementById('toneCollOpen').addEventListener('click', openToneCollection);
document.getElementById('toneCollClose').addEventListener('click', closeToneCollection);
document.getElementById('tcScan').addEventListener('click', async () => {
  const folder = document.getElementById('tcFolder').value.trim();
  try {
    await getJSON('/tone-collection/scan', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ folder }),
    });
  } catch (e) { toast(e.message); return; }
  refreshToneCollection(false);
});
document.getElementById('tcArtist').addEventListener('change', () => refreshToneCollection(false));
document.getElementById('tcSearch').addEventListener('input', () => {
  clearTimeout(toneCollSearchTimer);
  toneCollSearchTimer = setTimeout(() => refreshToneCollection(false), 250);
});

function populateGearSelect(sel, items, selectedKey, placeholder, filter) {
  const q = (filter || '').trim().toLowerCase();
  let list = items || [];
  if (q) list = list.filter(g => `${g.name} ${g.key}`.toLowerCase().includes(q));
  // Always keep the current selection in the list, so filtering never silently
  // drops (and thus changes) the chosen gear.
  if (selectedKey && !list.some(g => g.key === selectedKey)) {
    const cur = (items || []).find(g => g.key === selectedKey);
    if (cur) list = [cur, ...list];
  }
  // Cabinets share one display name across all mic/position variants (e.g.
  // "Marshall1960A" appears ~9×), so show the FULL key (Cab_Marshall1960A_57_Cone)
  // — the exact config name from the tone file — to tell them apart. Other gear
  // (amps/pedals/racks) keep their friendly name.
  const label = g => (g.key.includes('Cab_') ? g.key : g.name);
  sel.innerHTML = (placeholder ? `<option value="">${placeholder}</option>` : '') +
    list.map(g => `<option value="${esc(g.key)}">${esc(label(g))}</option>`).join('');
  if (selectedKey) sel.value = selectedKey;
  if (q && !list.length) sel.innerHTML = `<option value="">${T('— sem resultados —')}</option>`;
}

// Map a knob value to the dial's rotation: min -> -135°, max -> +135° (270° sweep).
function knobAngle(v, min, max) {
  const frac = (max === min) ? 0 : (v - min) / (max - min);
  return -135 + Math.max(0, Math.min(1, frac)) * 270;
}
function renderKnobs(container, gearItem, values) {
  if (!gearItem || !gearItem.knobs || !gearItem.knobs.length) {
    container.innerHTML = ''; container.style.display = 'none'; return;  // no empty faceplate
  }
  container.style.display = '';
  container.innerHTML = gearItem.knobs.map(k => {
    const v = (values && k.key in values) ? values[k.key] : k.default;
    return `<div class="knob" data-min="${k.min}" data-max="${k.max}" data-step="${k.step}" data-default="${k.default}" title="${esc(T('{name} — arrasta para rodar, ou escreve o valor; duplo-clique repõe', { name: k.name }))}">
      <div class="knob-dial" style="transform:rotate(${knobAngle(v, k.min, k.max).toFixed(1)}deg)"></div>
      <span class="knob-name">${esc(k.name)}</span>
      <input type="number" class="knob-val" data-knob="${esc(k.key)}" min="${k.min}" max="${k.max}" step="${k.step}" value="${v}">
    </div>`;
  }).join('');
  container.querySelectorAll('.knob').forEach(wireKnob);
}
function wireKnob(knob) {
  const dial = knob.querySelector('.knob-dial');
  const input = knob.querySelector('.knob-val');
  const min = parseFloat(knob.dataset.min), max = parseFloat(knob.dataset.max);
  const step = parseFloat(knob.dataset.step) || 1;
  const spin = () => { dial.style.transform = `rotate(${knobAngle(parseFloat(input.value) || min, min, max).toFixed(1)}deg)`; };
  const decimals = (String(step).split('.')[1] || '').length;
  const apply = raw => {
    let v = Math.max(min, Math.min(max, raw));
    v = Math.round(v / step) * step;                       // snap to the knob's step
    v = Math.max(min, Math.min(max, parseFloat(v.toFixed(4))));
    input.value = decimals ? v.toFixed(decimals) : String(v);
    spin();
  };
  input.addEventListener('input', spin);                    // typing turns the dial
  dial.addEventListener('dblclick', () => apply(parseFloat(knob.dataset.default)));
  dial.addEventListener('pointerdown', e => {
    e.preventDefault();
    dial.setPointerCapture(e.pointerId);
    const startY = e.clientY, startV = parseFloat(input.value) || min;
    const sens = (max - min) / 150;                         // ~150px of drag = full sweep
    const move = ev => apply(startV - (ev.clientY - startY) * sens);
    // pointercancel (tab/window blur mid-drag, a touch gesture the browser
    // cancels) never fires pointerup — without also cleaning up here, `move`
    // stays attached and the NEXT drag stacks another listener on top, so each
    // later turn spins 2x/3x as fast for the same pixel delta.
    const up = () => {
      dial.removeEventListener('pointermove', move);
      dial.removeEventListener('pointerup', up);
      dial.removeEventListener('pointercancel', up);
    };
    dial.addEventListener('pointermove', move);
    dial.addEventListener('pointerup', up);
    dial.addEventListener('pointercancel', up);
  });
}
function readKnobs(container) {
  const out = {};
  container.querySelectorAll('input[data-knob]').forEach(i => { out[i.dataset.knob] = parseFloat(i.value); });
  return out;
}

function gearListFor(category) {
  return category === 'rack' ? gearCatalogue.racks : gearCatalogue.pedals;
}

// Per-gear hand-made knob positions (fractions of the bundled image) so the
// functional knobs sit exactly ON the drawn knobs. `name` matches the catalogue
// knob's display name; coords are pixels in the WxH source image. Only gear
// listed here uses the aligned overlay — everything else uses the generic strip.
// TODO (see TODO.md): map the remaining racks/pedals/amps one by one.
const KNOB_LAYOUTS = {
  'Rack_StudioCompressor': { w: 588, h: 120, knobs: [
    { name: 'Threshold', x: 103, y: 60, r: 13 },  // drawn as "Input"
    { name: 'Attack',    x: 302, y: 35, r: 9 },
    { name: 'Release',   x: 391, y: 60, r: 13 },
    { name: 'Ratio',     x: 479, y: 60, r: 13 },
  ] },
};

function wireAlignedKnob(oknob, input, g) {
  const min = g.min, max = g.max, step = g.step || 1;
  const decimals = (String(step).split('.')[1] || '').length;
  const ptr = oknob.querySelector('.ptr');
  const spin = () => { ptr.style.transform =
    `translateX(-50%) rotate(${knobAngle(parseFloat(input.value) || min, min, max).toFixed(1)}deg)`; };
  const apply = raw => {
    let v = Math.max(min, Math.min(max, raw));
    v = Math.round(v / step) * step;
    v = Math.max(min, Math.min(max, parseFloat(v.toFixed(4))));
    input.value = decimals ? v.toFixed(decimals) : String(v);
    spin();
  };
  spin();
  input.addEventListener('input', spin);
  oknob.addEventListener('dblclick', () => apply(parseFloat(g.default)));
  oknob.addEventListener('pointerdown', e => {
    e.preventDefault();
    oknob.setPointerCapture(e.pointerId);
    const startY = e.clientY, startV = parseFloat(input.value) || min;
    const sens = (max - min) / 150;
    const move = ev => apply(startV - (ev.clientY - startY) * sens);
    // See wireKnob's comment above: pointercancel must also clean up, or an
    // interrupted drag leaves `move` attached and the next drag stacks another.
    const up = () => {
      oknob.removeEventListener('pointermove', move);
      oknob.removeEventListener('pointerup', up);
      oknob.removeEventListener('pointercancel', up);
    };
    oknob.addEventListener('pointermove', move);
    oknob.addEventListener('pointerup', up);
    oknob.addEventListener('pointercancel', up);
  });
}

// Render a gear that HAS a layout: picture with knobs overlaid at the drawn
// positions, value inputs (with data-knob so readKnobs still works) below.
function renderAlignedEffect(panel, gearItem, layout, values) {
  panel.className = 'te-eff-panel gear-aligned';
  const W = layout.w, H = layout.h;
  const byName = {}; (gearItem.knobs || []).forEach(k => { byName[k.name] = k; });
  const matched = layout.knobs.filter(kn => byName[kn.name]);
  let ov = `<div class="rack-overlay"><img class="te-eff-img" src="/gear-image/${encodeURIComponent(gearItem.key)}" alt="">`;
  let vr = '<div class="te-eff-knobs rack-values">';
  matched.forEach((kn, i) => {
    const g = byName[kn.name];
    const v = (values && g.key in values) ? values[g.key] : g.default;
    ov += `<div class="oknob" data-i="${i}" title="${esc(T('{name} — arrasta ou escreve o valor', { name: kn.name }))}"
      style="left:${(kn.x / W * 100).toFixed(3)}%;top:${(kn.y / H * 100).toFixed(3)}%;width:${(2 * kn.r / W * 100).toFixed(3)}%">
      <div class="hit"></div><div class="ptr"></div></div>`;
    vr += `<div class="vcell" style="left:${(kn.x / W * 100).toFixed(3)}%">
      <span class="vname">${esc(kn.name)}</span>
      <input type="number" class="knob-val" data-knob="${esc(g.key)}" min="${g.min}" max="${g.max}" step="${g.step}" value="${v}"></div>`;
  });
  panel.innerHTML = ov + '</div>' + vr + '</div>';
  const oknobs = panel.querySelectorAll('.oknob');
  const inputs = panel.querySelectorAll('.rack-values input[data-knob]');
  matched.forEach((kn, i) => wireAlignedKnob(oknobs[i], inputs[i], byName[kn.name]));
}

// Render a gear WITHOUT a layout: the plain generic knob strip (no image).
function renderGenericEffect(panel, gearItem, values) {
  panel.className = 'te-eff-panel';
  panel.innerHTML = '<div class="te-eff-knobs tuninggrid knob-face" style="border-radius:6px"></div>';
  renderKnobs(panel.querySelector('.te-eff-knobs'), gearItem, values);
}

function renderEffectGear(panel, gearItem, values) {
  const layout = gearItem && KNOB_LAYOUTS[gearItem.key];
  if (layout) renderAlignedEffect(panel, gearItem, layout, values);
  else renderGenericEffect(panel, gearItem, values);
}

function addEffectRow(category, gearKey, values) {
  const wrap = document.getElementById('teEffects');
  const row = document.createElement('div');
  row.className = 'te-effect';
  row.style = 'border:1px solid var(--line);border-radius:8px;padding:.4rem .5rem';
  row.innerHTML = `
    <div class="anchor-row" style="flex-wrap:wrap">
      <select class="te-eff-cat">
        <option value="pre">${T('Pré-pedal')}</option>
        <option value="post">${T('Pós-pedal')}</option>
        <option value="rack">Rack</option>
      </select>
      <input type="text" class="te-eff-search" placeholder="${T('procurar…')}" style="min-width:8rem;font-size:.8rem;padding:.22rem .45rem">
      <select class="te-eff-gear" style="min-width:11rem"></select>
      <button type="button" class="icon te-eff-rm">${T('remover')}</button>
    </div>
    <div class="te-eff-panel"></div>`;
  wrap.appendChild(row);
  const catSel = row.querySelector('.te-eff-cat');
  const gearSel = row.querySelector('.te-eff-gear');
  const searchEl = row.querySelector('.te-eff-search');
  const panelEl = row.querySelector('.te-eff-panel');
  catSel.value = category || 'pre';
  const fillGear = (selKey, vals) => {
    populateGearSelect(gearSel, gearListFor(catSel.value), selKey, null, searchEl.value);
    renderEffectGear(panelEl, gearByKey(gearListFor(catSel.value), gearSel.value), vals);
  };
  fillGear(gearKey, values);
  catSel.addEventListener('change', () => { searchEl.value = ''; fillGear(null, null); });
  searchEl.addEventListener('input', () =>
    populateGearSelect(gearSel, gearListFor(catSel.value), gearSel.value, null, searchEl.value));
  gearSel.addEventListener('change', () =>
    renderEffectGear(panelEl, gearByKey(gearListFor(catSel.value), gearSel.value), null));
  row.querySelector('.te-eff-rm').addEventListener('click', () => row.remove());
}

function blankFormDefaults() {
  document.getElementById('teName').value = '';
  document.getElementById('teVolume').value = '18';
  document.getElementById('teDescriptors').value = '';
  document.getElementById('teAmpSearch').value = '';
  document.getElementById('teCabSearch').value = '';
  const amps = gearCatalogue.amps, cabs = gearCatalogue.cabinets;
  populateGearSelect(document.getElementById('teAmp'), amps, amps[0] && amps[0].key, null);
  renderKnobs(document.getElementById('teAmpKnobs'), amps[0], null);
  setGearImage('teAmpImg', amps[0] && amps[0].key, 'amp');
  populateGearSelect(document.getElementById('teCab'), cabs, cabs[0] && cabs[0].key, null);
  setGearImage('teCabImg', cabs[0] && cabs[0].key, 'cabinet');
  document.getElementById('teEffects').innerHTML = '';
}

function showEditForm() {
  document.getElementById('toneEditForm').style.display = '';
  document.getElementById('toneEditEmpty').style.display = 'none';
}

function newToneInForm() {
  editingToneKey = null;
  blankFormDefaults();
  showEditForm();
  renderToneListEditor();
}

function editToneInForm(key) {
  const t = jobTones.find(x => x.key === key);
  if (!t) return;
  editingToneKey = key;
  document.getElementById('teName').value = t.name || '';
  // Shown like DLC Builder does, positive and louder upwards; stored negative.
  document.getElementById('teVolume').value = t.volume != null ? -t.volume : 18;
  document.getElementById('teDescriptors').value = (t.descriptors || []).map(descriptorCodeToName).join(', ');
  document.getElementById('teAmpSearch').value = '';
  document.getElementById('teCabSearch').value = '';
  populateGearSelect(document.getElementById('teAmp'), gearCatalogue.amps, t.amp && t.amp.key, null);
  renderKnobs(document.getElementById('teAmpKnobs'), gearByKey(gearCatalogue.amps, t.amp && t.amp.key), t.amp && t.amp.knobs);
  setGearImage('teAmpImg', t.amp && t.amp.key, 'amp');
  populateGearSelect(document.getElementById('teCab'), gearCatalogue.cabinets, t.cabinet && t.cabinet.key, null);
  setGearImage('teCabImg', t.cabinet && t.cabinet.key, 'cabinet');
  const eff = document.getElementById('teEffects');
  eff.innerHTML = '';
  for (const p of (t.pre || [])) if (p) addEffectRow('pre', p.key, p.knobs);
  for (const p of (t.post || [])) if (p) addEffectRow('post', p.key, p.knobs);
  for (const p of (t.racks || [])) if (p) addEffectRow('rack', p.key, p.knobs);
  showEditForm();
  renderToneListEditor();
}

document.getElementById('newTone').addEventListener('click', newToneInForm);

// A brand-neutral SVG placeholder per gear TYPE (our own art), shown when the
// user hasn't supplied their own picture. Purely decorative.
function genericGearSvg(type) {
  const amber = '#ffb454', panel = '#23252e', line = '#3a3d47', grille = '#14151a';
  if (type === 'cabinet') {
    return `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 130'>
      <rect x='6' y='6' width='308' height='118' rx='8' fill='${panel}' stroke='${line}'/>
      <rect x='18' y='18' width='284' height='94' rx='5' fill='${grille}' stroke='${line}'/>
      ${[95, 225].map(cx => `<circle cx='${cx}' cy='65' r='38' fill='#1a1c23' stroke='${line}' stroke-width='2'/><circle cx='${cx}' cy='65' r='13' fill='#2a2c35' stroke='${amber}' stroke-width='1.5'/>`).join('')}
    </svg>`;
  }
  if (type === 'pedal' || type === 'rack') {
    return `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 130'>
      <rect x='95' y='10' width='130' height='110' rx='10' fill='${panel}' stroke='${line}'/>
      <circle cx='132' cy='44' r='12' fill='#2a2c35' stroke='${amber}' stroke-width='1.5'/>
      <circle cx='188' cy='44' r='12' fill='#2a2c35' stroke='${amber}' stroke-width='1.5'/>
      <circle cx='160' cy='60' r='4' fill='${amber}'/>
      <rect x='112' y='80' width='96' height='30' rx='6' fill='${grille}' stroke='${line}'/>
    </svg>`;
  }
  // Amp faceplate (NO drawn knobs — the real rotary knobs overlay it, so they
  // always match the gear's actual controls). A brushed-metal strip + grille.
  return `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 130'>
    <defs><linearGradient id='fp' x1='0' y1='0' x2='0' y2='1'>
      <stop offset='0' stop-color='#3a3d47'/><stop offset='1' stop-color='#22242c'/></linearGradient></defs>
    <rect x='4' y='10' width='312' height='110' rx='10' fill='#1a1c23' stroke='${line}'/>
    <rect x='12' y='18' width='296' height='94' rx='6' fill='url(#fp)' stroke='${line}'/>
    <rect x='222' y='26' width='78' height='78' rx='5' fill='${grille}' stroke='${line}'/>
    <rect x='24' y='26' width='150' height='16' rx='3' fill='#101116' stroke='${line}'/>
    <text x='99' y='38' fill='${amber}' font-family='sans-serif' font-size='10' text-anchor='middle' opacity='.7' letter-spacing='3'>AMPLIFIER</text>
  </svg>`;
}
// Show a gear picture (work_dir/gear_images/<key> or the bundled web/gear_images)
// if one exists. A REAL photo carries its own drawn knobs, so the panel switches
// to the stacked "picture above, functional knobs below" layout (`.gear-photo`)
// to avoid doubling them; the generic knob-less SVG faceplate keeps the overlay.
// `photoOnly` (effects): with no real image, show NOTHING (the generic pedal SVG
// HAS drawn knobs, so it must not back the knob strip) — keep the plain strip.
function applyGearImageEl(img, key, type, photoOnly) {
  if (!img) return;
  const panel = img.closest('.gear-panel, .te-eff-panel');
  const setPhoto = on => { if (panel) panel.classList.toggle('gear-photo', on); };
  img.onload = () => { img.style.display = ''; setPhoto(img.dataset.real === '1'); };
  img.onerror = () => {
    img.onerror = null; img.dataset.real = '0'; setPhoto(false);
    if (photoOnly) { img.removeAttribute('src'); img.style.display = 'none'; }
    else img.src = 'data:image/svg+xml,' + encodeURIComponent(genericGearSvg(type));
  };
  if (photoOnly && !key) {                         // no gear picked → show nothing
    img.onerror = null; img.dataset.real = '0'; setPhoto(false);
    img.removeAttribute('src'); img.style.display = 'none'; return;
  }
  img.dataset.real = key ? '1' : '0';
  img.src = key ? '/gear-image/' + encodeURIComponent(key)
                : 'data:image/svg+xml,' + encodeURIComponent(genericGearSvg(type));
}
function setGearImage(imgId, key, type) {
  applyGearImageEl(document.getElementById(imgId), key, type, false);
}
document.getElementById('teAmp').addEventListener('change', e => {
  renderKnobs(document.getElementById('teAmpKnobs'), gearByKey(gearCatalogue.amps, e.target.value), null);
  setGearImage('teAmpImg', e.target.value, 'amp');
});
document.getElementById('teCab').addEventListener('change', e => setGearImage('teCabImg', e.target.value, 'cabinet'));
// Search bars filter the amp / cabinet lists (keeping the current pick visible).
document.getElementById('teAmpSearch').addEventListener('input', e => {
  if (!gearCatalogue) return;
  const sel = document.getElementById('teAmp');
  populateGearSelect(sel, gearCatalogue.amps, sel.value, null, e.target.value);
  setGearImage('teAmpImg', sel.value, 'amp');
});
document.getElementById('teCabSearch').addEventListener('input', e => {
  if (!gearCatalogue) return;
  const sel = document.getElementById('teCab');
  populateGearSelect(sel, gearCatalogue.cabinets, sel.value, null, e.target.value);
  setGearImage('teCabImg', sel.value, 'cabinet');
});
document.getElementById('teAddEffect').addEventListener('click', () => addEffectRow('pre', null, null));

function slugify(s) {
  return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'tom';
}

// The gear the editor shows, as a tone (no key): what "Guardar tom" stores
// and what "Ouvir" plays, unsaved changes included.
function toneEditorGear() {
  const descriptors = document.getElementById('teDescriptors').value
    .split(',').map(s => s.trim()).filter(Boolean)
    .map(descriptorNameToCode).filter(Boolean);

  const pre = [], post = [], racks = [];
  document.querySelectorAll('#teEffects .te-effect').forEach(row => {
    const cat = row.querySelector('.te-eff-cat').value;
    const gearSel = row.querySelector('.te-eff-gear');
    if (!gearSel.value) return;
    const pedal = { key: gearSel.value, knobs: readKnobs(row.querySelector('.te-eff-knobs')) };
    (cat === 'rack' ? racks : cat === 'post' ? post : pre).push(pedal);
  });
  return {
    volume: -Math.min(36, Math.max(0.1, parseFloat(document.getElementById('teVolume').value) || 18)),
    descriptors,
    amp: { key: document.getElementById('teAmp').value, knobs: readKnobs(document.getElementById('teAmpKnobs')) },
    cabinet: { key: document.getElementById('teCab').value, knobs: {} },
    pre, post, racks,
  };
}

document.getElementById('teListen').addEventListener('click', () => {
  const gear = toneEditorGear();
  if (!gear.amp.key) { toast(T('Escolhe amplificador e cabine.')); return; }
  previewTone(gear);
});

document.getElementById('teSave').addEventListener('click', () => {
  const name = document.getElementById('teName').value.trim();
  if (!name) { toast(T('Dá um nome ao tom.')); return; }
  const ampKey = document.getElementById('teAmp').value;
  const cabKey = document.getElementById('teCab').value;
  if (!ampKey || !cabKey) { toast(T('Escolhe amplificador e cabine.')); return; }

  let key = editingToneKey;
  if (!key) {
    key = slugify(name);
    let n = 1, base = key;
    while (jobTones.some(t => t.key === key)) key = `${base}_${++n}`;
  }
  const tone = { key, name, ...toneEditorGear() };
  const i = jobTones.findIndex(t => t.key === key);
  if (i >= 0) jobTones[i] = tone; else jobTones.push(tone);
  editingToneKey = key;
  renderToneListEditor();
  renderTonePanel();
  toast(T('Tom guardado.'), 'ok');
});

document.getElementById('teDelete').addEventListener('click', () => {
  if (!editingToneKey) { document.getElementById('toneEditForm').style.display = 'none'; document.getElementById('toneEditEmpty').style.display = ''; return; }
  jobTones = jobTones.filter(t => t.key !== editingToneKey);
  forgetToneKey(editingToneKey);
  editingToneKey = null;
  document.getElementById('toneEditForm').style.display = 'none';
  document.getElementById('toneEditEmpty').style.display = '';
  renderToneListEditor();
  renderTonePanel();
  toast(T('Tom removido.'), 'ok');
});

// ---- Lyrics editor ----
function renderLyricsRows() {
  notePendingChange();
  document.getElementById('lyricsSyncRow').hidden = !lyricsEvents.length;
  document.getElementById('lyricsEmpty').hidden = lyricsEvents.length > 0;
  document.getElementById('lyricsCount').textContent = lyricsEvents.length
    ? T('{n} palavras', { n: lyricsEvents.length }) : '';
  const tb = document.getElementById('lyricsRows');
  tb.innerHTML = lyricsEvents.map((e, i) => `
    <tr data-i="${i}"${e.lineBreak ? ' class="ly-line-end"' : ''}>
      <td><input type="number" step="0.001" min="0" value="${e.time.toFixed(3)}" class="ly-time" aria-label="${T('Tempo (s)')}"><span class="ly-clock">${fmtClockTenths(e.time)}</span></td>
      <td><input type="text" value="${esc(e.lyric)}" class="ly-text" aria-label="${T('Palavra')}"></td>
      <td><input type="checkbox" class="ly-break" ${e.lineBreak ? 'checked' : ''} aria-label="${T('Fim de linha')}"></td>
      <td><input type="number" step="0.001" min="0.1" value="${e.length.toFixed(3)}" class="ly-length" aria-label="${T('Duração (s)')}"></td>
      <td><button type="button" class="icon ly-remove" title="${T('Remover')}" aria-label="${T('Remover')}">${icon('x')}</button></td>
    </tr>`).join('');
  tb.querySelectorAll('tr').forEach(tr => {
    const i = parseInt(tr.dataset.i, 10);
    const redraw = () => { if (arrangements.length) showArr(currentArr); updatePendingChangesInfo(); };
    tr.querySelector('.ly-time').addEventListener('change', e => {
      lyricsEvents[i].time = parseFloat(e.target.value) || 0;
      tr.querySelector('.ly-clock').textContent = fmtClockTenths(lyricsEvents[i].time);
      redraw();
    });
    // 'change' only (fires on blur/Enter) — an 'input' handler here rebuilt the
    // WHOLE score SVG on every keystroke, which froze typing on a long song.
    tr.querySelector('.ly-text').addEventListener('change', e => { lyricsEvents[i].lyric = e.target.value; redraw(); });
    tr.querySelector('.ly-break').addEventListener('change', e => {
      lyricsEvents[i].lineBreak = e.target.checked;
      tr.classList.toggle('ly-line-end', e.target.checked);
      redraw();
    });
    tr.querySelector('.ly-length').addEventListener('change', e => { lyricsEvents[i].length = Math.max(0.1, parseFloat(e.target.value) || 0.1); redraw(); });
    tr.querySelector('.ly-remove').addEventListener('click', () => { lyricsEvents.splice(i, 1); renderLyricsRows(); redraw(); });
  });
  renderInspLyrics();
}

function eventsToRows(events) {
  return events.map(e => {
    const lineBreak = e.lyric.endsWith('+');
    return { time: e.time, length: e.length, lyric: lineBreak ? e.lyric.slice(0, -1) : e.lyric, lineBreak };
  });
}

function serializeLyrics() {
  return lyricsEvents
    .filter(e => e.lyric.trim())
    .map(e => ({ time: e.time, length: e.length, lyric: e.lineBreak ? `${e.lyric}+` : e.lyric }));
}

const LYRICS_STATUS_LABEL = {
  none: '', detecting: T('a iniciar (a carregar modelos ML)…'), normalizing: T('a normalizar áudio…'),
  separating: T('a isolar a voz (Demucs) — pode demorar vários minutos…'),
  transcribing: T('a transcrever (WhisperX)…'),
  aligning: T('a sincronizar a letra com a gravação (WhisperX)…'),
  ready: T('deteção concluída'), empty: T('nenhuma letra detetada'),
  unavailable: T('deteção indisponível (extra "lyrics" não instalado)'),
};
// The status line, with the real reason when a detection failed: "unavailable"
// is also what a failure on an installed WhisperX ends in.
function lyricsStatusText(body) {
  if (body.status === 'unavailable' && body.reason && body.reason !== 'missing')
    return T('a deteção falhou: {reason}', { reason: body.reason });
  return LYRICS_STATUS_LABEL[body.status] || '';
}
// Stage start/end percentages and expected duration (ms) for smooth interpolation.
const LYRICS_STAGES = {
  detecting:    { start: 0.02, end: 0.08, dur: 60000 },
  normalizing:  { start: 0.08, end: 0.15, dur: 30000 },
  separating:   { start: 0.15, end: 0.80, dur: 300000 },
  transcribing: { start: 0.80, end: 0.98, dur: 90000 },
  aligning:     { start: 0.80, end: 0.98, dur: 60000 },
};
const LYRICS_DETECTING_STATUSES = new Set(['detecting', 'normalizing', 'separating', 'transcribing', 'aligning']);

// How long (ms) each stage is allowed before we flag it as stuck.
const LYRICS_STUCK_MS = { detecting: 5*60*1000, normalizing: 10*60*1000, separating: 30*60*1000, transcribing: 15*60*1000, aligning: 15*60*1000 };
let _lyricsLastStatus = null, _lyricsStatusSince = 0;

function updateLyricsProgress(status, log, forceStuck) {
  const wrap = document.getElementById('lyricsProgressWrap');
  const bar  = document.getElementById('lyricsProgressBar');
  const pct  = document.getElementById('lyricsProgressPct');
  const logEl = document.getElementById('lyricsLog');

  if (status !== _lyricsLastStatus) { _lyricsLastStatus = status; _lyricsStatusSince = Date.now(); }

  const isActive = LYRICS_DETECTING_STATUSES.has(status);
  const elapsed  = Date.now() - _lyricsStatusSince;
  const stuck    = forceStuck || (isActive && elapsed > (LYRICS_STUCK_MS[status] || 8*60*1000));

  if (status in LYRICS_STAGES) {
    wrap.style.display = '';
    const stage = LYRICS_STAGES[status];
    const t = Math.min(elapsed / stage.dur, 1);
    const eased = t < 1 ? t * (2 - t) : 1;
    const frac = stage.start + (stage.end - stage.start) * eased;
    const pctVal = Math.round(frac * 100);
    bar.style.width = `${pctVal}%`;
    pct.textContent  = `${pctVal}%`;
    bar.className    = stuck ? 'stuck' : (isActive ? 'active' : '');
  } else {
    wrap.style.display = 'none';
    bar.style.width = '0%';
    pct.textContent = '';
    bar.className = '';
  }
  if (log && log.length) {
    logEl.textContent = log.join('\n');
    logEl.scrollTop = logEl.scrollHeight;
  } else if (status === 'detecting') {
    logEl.textContent = T('a aguardar o worker…');
  } else {
    logEl.textContent = '';
  }
}

// Which chart the lyrics follow: the first in the build's own slot order — the
// same chart the build times the GP file's lyrics on (gp_pipeline's `first`).
const LYRIC_REF_ORDER = ['Lead', 'Rhythm', 'Combined', 'Alternate Lead', 'Alternate Rhythm', 'Bass'];
function lyricRefArr() {
  for (const k of LYRIC_REF_ORDER) {
    const i = arrangements.findIndex(a => a.kind === k);
    if (i >= 0) return i;
  }
  return arrangements.length ? 0 : -1;
}
// Lyric-clock padding of the BUILT bundle (lyric time + this = bundle time).
let lyricPadBuilt = 0;
// Built lyric time → where the reference chart's PENDING tempo/anchors put it,
// in the same (lyric) clock: the notes' preview (previewScale + the anchor
// warp) applied to the lyric's bundle time. Identity when nothing is pending.
// A snapshot: it reads the pending state now, not when it is called.
function lyricSyncMap() {
  const a = arrangements[lyricRefArr()];
  if (!isGpJob() || !a) return t => t;
  const ratio = tempoRatioOf(a);
  const warp = buildTimeWarp((syncAnchorsByKind[a.kind] || []).map(p => p.slice()));
  const shift = scoreShift, pad = lyricPadBuilt;
  const lead = livePad();
  const origin = Math.max(0, MIN_LEAD - offsetLive) + leadInBuilt;
  return t => warp((t + pad - shift) * ratio + lead) - origin;
}
function lyricSyncSig() {
  const a = arrangements[lyricRefArr()];
  if (!isGpJob() || !a) return '';
  return JSON.stringify([a.kind, a.tempo_scale || 1, tempoScaleByKind[a.kind] ?? null,
    syncAnchorsByKind[a.kind] || [], offsetLive, scoreShift, lyricPadBuilt]);
}
// x with f(x) = y for an increasing f (the sync maps are piecewise linear).
function invertIncreasing(f, y) {
  let lo = y - 1, hi = y + 1;
  for (let k = 0; k < 40 && f(lo) > y; k++) lo = y - 2 ** (k + 1);
  for (let k = 0; k < 40 && f(hi) < y; k++) hi = y + 2 ** (k + 1);
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < y) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}
// The rows are always kept where they are SHOWN (every lyric tool works in that
// clock), so when the reference chart's pending sync changes they are carried
// from the old map to the new one: back through the old, forward through the
// new. Undoing a correction brings them back. Called before every redraw.
let lyricFollowSig = null, lyricFollowMap = t => t;
function resetLyricFollow() { lyricFollowSig = lyricSyncSig(); lyricFollowMap = lyricSyncMap(); }
function lyricsFollowSync() {
  const sig = lyricSyncSig();
  if (sig === lyricFollowSig) return;
  const prev = lyricFollowMap, next = lyricSyncMap();
  const baseline = !lyricFollowSig;  // nothing to carry from (not loaded yet)
  lyricFollowSig = sig; lyricFollowMap = next;
  if (baseline || !lyricsFollowChart || !lyricsEvents.length) return;
  for (const r of lyricsEvents) {
    const start = invertIncreasing(prev, r.time);
    const end = invertIncreasing(prev, r.time + r.length);
    r.time = Math.max(0, next(start));
    r.length = Math.max(0.05, next(end) - r.time);
  }
  renderLyricsRows();
  updatePendingChangesInfo();
}
function setLyricsFollowChart(on) {
  lyricsFollowChart = !!on;
  updateLyricFollowUi();
}
function updateLyricFollowUi() {
  const box = document.getElementById('ilFollowChart');
  if (!box) return;
  box.checked = lyricsFollowChart;
  box.disabled = !isGpJob();
  const a = arrangements[lyricRefArr()];
  document.getElementById('ilFollowRef').textContent = a ? T('(pista {track})', { track: arrLabel(a.kind) }) : '';
}
document.getElementById('ilFollowChart').addEventListener('change', e => setLyricsFollowChart(e.target.checked));

// "Voltar à letra da pauta": the editor's rows are dropped on the next rebuild
// and the build reads the lyrics from the GP file again — the way to get the
// score's own phrasing back after the rows replaced it.
let lyricsBackToScore = false;
document.getElementById('lyricsFromScore').addEventListener('click', async () => {
  if (!(await confirmModal(T('Descartar a letra do editor e voltar a lê-la do ficheiro Guitar Pro? Acontece em "Aplicar e reconstruir"; as edições feitas aqui perdem-se.')))) return;
  lyricsEvents = [];
  lyricSelected = null;
  lyricsBackToScore = true;
  setLyricsFollowChart(true);
  renderLyricsRows();
  updatePendingChangesInfo();
  document.getElementById('lyricsInfo').textContent =
    T('A letra da pauta volta a ser lida em "Aplicar e reconstruir".');
});

async function loadLyrics(id) {
  const r = await fetch(`/jobs/${id}/lyrics`);
  if (!r.ok) return;
  const body = await r.json();
  if (staleFor(id)) return;
  lyricsBackToScore = false;
  lyricsEvents = eventsToRows(body.events);
  lyricsBuilt = JSON.stringify(serializeLyrics());
  setLyricsFollowChart(body.follow_chart);
  resetLyricFollow();
  renderLyricsRows();
  updatePendingChangesInfo();
  document.getElementById('lyricsInfo').textContent = lyricsStatusText(body);
  document.getElementById('lyricsLanguage').value = body.language || '';
  updateLyricsProgress(body.status, body.log);
  clearInterval(lyricsPollTimer);
  if (LYRICS_DETECTING_STATUSES.has(body.status)) {
    const startedAt = Date.now();
    lyricsPollTimer = pollJob('lyrics', b => {
      let label = lyricsStatusText(b);
      const elapsed = Date.now() - _lyricsStatusSince;
      const stuckMs = LYRICS_STUCK_MS[b.status] || 8*60*1000;
      const isStuck = LYRICS_DETECTING_STATUSES.has(b.status) && elapsed > stuckMs;
      if (b.status === 'detecting' && !(b.log || []).length && Date.now() - startedAt > 30000)
        label += T(' — sem resposta do worker há mais de 30s; verifica logs/worker.log');
      if (isStuck)
        label += T(' — sem progresso há {min} min; verifica logs/worker.log', { min: Math.round(elapsed/60000) });
      document.getElementById('lyricsInfo').textContent = label;
      updateLyricsProgress(b.status, b.log, isStuck);
      if (LYRICS_DETECTING_STATUSES.has(b.status)) return false;
      lyricsEvents = eventsToRows(b.events);
      // A failed alignment must not cost the lyrics it was aligning: they
      // may exist only in the editor (loaded from LRCLIB, not yet rebuilt).
      if (lyricsBeforeAlign && b.status !== 'ready') {
        lyricsEvents = lyricsBeforeAlign;
        toast(T('A sincronização não correu — a letra ficou como estava. Vê o registo acima.'));
      } else {
        setLyricsFollowChart(b.follow_chart);  // detected/aligned: timed to the recording
      }
      lyricsBeforeAlign = null;
      resetLyricFollow();
      renderLyricsRows();
      return true;
    });
  }
}

async function detectLyrics() {
  if (!selectedJob) return;
  if (!await fetchOrToast(`/jobs/${selectedJob.id}/detect-lyrics`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chosen_language: document.getElementById('lyricsLanguage').value }),
  })) return;
  toast(T('A detetar letra… (pode demorar)'), 'ok');
  await loadLyrics(selectedJob.id);
}
document.getElementById('detectLyrics').addEventListener('click', detectLyrics);

// ── Lyrics found online (LRCLIB) + synchronising them to the recording ───────
// Found → CHOSEN → placed. An entry with timestamps goes straight into the
// editor (its times are those of the release it was made from); the tools
// below then line it up with THIS recording: shift it, or have WhisperX
// measure every word on the vocals (/detect-lyrics with align_lines).
let lyricsCandidates = [];
let lyricsBeforeAlign = null;  // the editor's rows while an alignment runs
const redrawScore = () => { if (arrangements.length) showArr(currentArr); };


// An LRC time tag, [mm:ss.xx], rounded to the hundredth before splitting so
// 59.997 s is [01:00.00], not [00:60.00].
const lrcTag = t => {
  const cs = Math.round(Math.max(0, t) * 100);
  const m = Math.floor(cs / 6000);
  return `[${String(m).padStart(2, '0')}:${((cs - m * 6000) / 100).toFixed(2).padStart(5, '0')}]`;
};

// Plain lyrics (no timing) as alignment lines.
const plainLines = text => text.split(/\r?\n/).map(t => t.trim()).filter(Boolean)
  .map(t => ({ time: null, text: t }));

// The editor's words regrouped into the lines they end ("+"), each at the time
// of its first word — what alignment needs to know where to look.
function editorLines() {
  const lines = [];
  let cur = null;
  for (const e of [...lyricsEvents].sort((a, b) => a.time - b.time)) {
    const w = e.lyric.trim();
    if (!w) continue;
    if (!cur) cur = { time: e.time, text: '' };
    // A trailing '-' joins THIS syllable to the next one; the space before a
    // syllable depends on whether the one before it joined (BUG-0378: a word
    // split in syllables was glued to the word before it).
    const piece = w.endsWith('-') ? w.slice(0, -1) : w;
    cur.text += cur.text && !cur.joinNext ? ` ${piece}` : piece;
    cur.joinNext = w.endsWith('-');
    if (e.lineBreak) { lines.push({ time: cur.time, text: cur.text }); cur = null; }
  }
  if (cur) lines.push({ time: cur.time, text: cur.text });
  return lines;
}

// One LRCLIB result's description — shared by the Letra page and the wizard.
// Built with DOM calls: every string here comes from a third party.
function lyricsCardBody(c, recordingS) {
  const body = document.createElement('div');
  body.className = 'lyr-body';
  const title = document.createElement('b');
  title.textContent = `${c.track} — ${c.artist}`;
  const meta = document.createElement('span');
  meta.className = 'lyr-meta';
  const badge = document.createElement('span');
  badge.className = 'lyr-badge ' + (c.synced ? 'synced' : 'plain');
  badge.textContent = c.instrumental ? T('instrumental') : c.synced ? T('sincronizada') : T('só texto');
  let len = '';
  if (c.duration) {
    len = fmtClock(c.duration);
    if (recordingS) {
      const gap = recordingS - c.duration;
      len += Math.abs(gap) < 2 ? T(' (igual à tua gravação)')
        : T(' (a tua gravação: {len}, {gap} s)', { len: fmtClock(recordingS), gap: `${gap > 0 ? '+' : '−'}${Math.round(Math.abs(gap))}` });
    }
  }
  meta.append(badge, [c.album, len].filter(Boolean).join(' · '));
  const preview = document.createElement('span');
  preview.className = 'lyr-preview';
  preview.textContent = (c.plain || '').split('\n').filter(Boolean).slice(0, 2).join('\n');
  body.append(title, meta, preview);
  return body;
}

function renderLyricsCandidates() {
  const el = document.getElementById('lyricsResults');
  el.replaceChildren();
  for (const c of lyricsCandidates) {
    const card = document.createElement('div');
    card.className = 'lyr-card';
    const body = lyricsCardBody(c, waveDuration);
    const acts = document.createElement('div');
    acts.className = 'lyr-acts';
    const btn = (label, fn) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'secondary'; b.textContent = label;
      b.addEventListener('click', fn);
      acts.append(b);
    };
    if (c.synced) btn(T('Usar'), () => useLyricsCandidate(c));
    else if (c.plain) btn(T('Sincronizar com a gravação'), () => alignLyrics(plainLines(c.plain), 'plain'));
    card.append(body, acts);
    el.append(card);
  }
}

document.getElementById('lyricsSearch').addEventListener('click', async () => {
  if (!selectedJob) return;
  const info = document.getElementById('lyricsSearchInfo');
  const btn = document.getElementById('lyricsSearch');
  btn.disabled = true;
  info.textContent = T('A procurar…');
  try {
    const q = `title=${encodeURIComponent(selectedJob.title || '')}&artist=${encodeURIComponent(selectedJob.artist || '')}`
      + (waveDuration ? `&duration=${waveDuration.toFixed(1)}` : '');
    const r = await getJSON(`/lyrics-lookup?${q}`);
    lyricsCandidates = r.candidates || [];
    info.textContent = lyricsCandidates.length
      ? T('{n} resultado(s) no LRCLIB — escolhe a versão da tua gravação.', { n: lyricsCandidates.length })
      : T('Nada encontrado no LRCLIB para "{title}" de {artist}. Remixes de fãs e músicas feitas por IA raramente lá estão — usa "Detetar letra" ou escreve-a no editor.',
        { title: r.searched_title, artist: r.searched_artist });
  } catch (err) {
    lyricsCandidates = [];
    info.textContent = T('Não consegui procurar agora ({err}).', { err: err.message });
  } finally {
    btn.disabled = false;
  }
  renderLyricsCandidates();
});

async function useLyricsCandidate(c) {
  if (lyricsEvents.length && !(await confirmModal(T('Substituir a letra que está no editor por esta?')))) return;
  try {
    const r = await getJSON('/lyrics/parse', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: c.synced, offset_s: 0 }),
    });
    lyricsEvents = eventsToRows(r.events);
    setLyricsFollowChart(false);  // an LRC is timed to a recording, not to the score
  } catch (err) {
    toast(T('Não foi possível usar esta letra: {err}', { err: err.message }));
    return;
  }
  renderLyricsRows();
  redrawScore();
  document.getElementById('lyricsSearchInfo').textContent =
    T('Letra carregada com os tempos do LRCLIB. Ouve-a na partitura: se estiver adiantada ou atrasada, usa "1ª palavra = cursor"; se sair do tempo a meio, "Sincronizar com a gravação".');
  toast(T('Letra carregada — "Aplicar e reconstruir" para a incluir.'), 'ok');
}

// ── Lyrics from a YouTube video's subtitles ─────────────────────────────────
// The project's own video first (its Songsterr times or its downloaded audio
// came from it, so its subtitles' times fit the recording), then a search by
// the song's name. Written subtitles are preferred to automatic ones.
let lyricsVideos = [];
function renderYoutubeVideos() {
  const el = document.getElementById('lyricsYtResults');
  el.replaceChildren();
  for (const v of lyricsVideos) {
    const card = document.createElement('div');
    card.className = 'lyr-card';
    const body = document.createElement('div');
    body.className = 'lyr-body';
    const title = document.createElement('b');
    title.textContent = v.title || T('O vídeo do projeto ({id})', { id: v.id });
    const meta = document.createElement('span');
    meta.className = 'lyr-meta';
    meta.textContent = [v.project_video && v.title ? T('o vídeo do projeto') : '', v.channel,
      v.duration ? fmtClock(v.duration) : ''].filter(Boolean).join(' · ');
    body.append(title, meta);
    const acts = document.createElement('div');
    acts.className = 'lyr-acts';
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'secondary'; b.textContent = T('Usar');
    b.addEventListener('click', () => useYoutubeLyrics(v, b));
    acts.append(b);
    card.append(body, acts);
    el.append(card);
  }
}

document.getElementById('lyricsYtSearch').addEventListener('click', async () => {
  if (!selectedJob) return;
  const info = document.getElementById('lyricsYtInfo');
  const btn = document.getElementById('lyricsYtSearch');
  btn.disabled = true;
  info.textContent = T('A procurar no YouTube…');
  try {
    const r = await getJSON(`/jobs/${selectedJob.id}/youtube-lyrics/search`);
    lyricsVideos = r.videos || [];
    info.textContent = lyricsVideos.length
      ? T('{n} vídeo(s) para "{query}" — escolhe um com a letra nas legendas.', { n: lyricsVideos.length, query: r.query })
      : T('Nenhum vídeo encontrado para "{query}".', { query: r.query });
  } catch (err) {
    lyricsVideos = [];
    info.textContent = T('Não consegui procurar no YouTube ({err}).', { err: err.message });
  } finally {
    btn.disabled = false;
  }
  renderYoutubeVideos();
});

async function useYoutubeLyrics(v, button) {
  if (lyricsEvents.length && !(await confirmModal(T('Substituir a letra que está no editor por esta?')))) return;
  const info = document.getElementById('lyricsYtInfo');
  button.disabled = true;
  info.textContent = T('A ler as legendas do vídeo…');
  let r;
  try {
    r = await getJSON(`/jobs/${selectedJob.id}/youtube-lyrics`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ video: v.id, language: document.getElementById('lyricsLanguage').value }),
    });
  } catch (err) {
    info.textContent = T('Não foi possível usar as legendas deste vídeo: {err}', { err: err.message });
    return;
  } finally {
    button.disabled = false;
  }
  lyricsEvents = eventsToRows(r.events);
  setLyricsFollowChart(false);  // timed to a video, not to the score
  renderLyricsRows();
  redrawScore();
  const kind = r.kind === 'auto' ? T('legendas automáticas (podem ter erros)') : T('legendas escritas');
  info.textContent = r.same_video_as_recording
    ? T('Letra carregada das {kind} do vídeo da tua gravação — os tempos já devem bater.', { kind })
    : T('Letra carregada das {kind}. Os tempos são os desse vídeo: ouve-a na partitura e usa "1ª palavra = cursor", ou "Sincronizar com a gravação".', { kind });
  toast(T('Letra carregada — "Aplicar e reconstruir" para a incluir.'), 'ok');
}

function shiftLyrics(delta) {
  if (!lyricsEvents.length || !Number.isFinite(delta) || !delta) return;
  const first = Math.min(...lyricsEvents.map(e => e.time));
  const d = Math.max(delta, -first);  // never before the recording starts
  for (const e of lyricsEvents) e.time = Math.round((e.time + d) * 1000) / 1000;
  renderLyricsRows();
  redrawScore();
  updatePendingChangesInfo();
}
document.getElementById('lyricsFirstToCursor').addEventListener('click', () => {
  if (!lyricsEvents.length) return;
  // Same clock as "+ palavra": the playhead minus the built lead-in.
  const target = Math.max(0, currentPlayheadT - leadInBuilt);
  shiftLyrics(target - Math.min(...lyricsEvents.map(e => e.time)));
});
const lyricsStep = () => Math.abs(parseFloat(document.getElementById('lyricsShift').value) || 0.5);
document.getElementById('lyricsShiftBack').addEventListener('click', () => shiftLyrics(-lyricsStep()));
document.getElementById('lyricsShiftFwd').addEventListener('click', () => shiftLyrics(lyricsStep()));

// ── Letra next to the score (the Partitura inspector's "Letra" tab) ──────────
// The Letra page's timing tools, where the words are actually heard: click a
// word on the score and move it — alone, or with everything after it — to the
// cursor. Same rows, same clock (playhead minus leadInBuilt), so every edit
// here is an ordinary pending lyric edit ridden by "Aplicar e reconstruir".
// The selection is the ROW OBJECT, not its index: sorting or deleting rows
// renumbers them, and a reload replaces them (dropping the selection).
let lyricSelected = null;
const lyricCursorTime = () => Math.max(0, currentPlayheadT - leadInBuilt);
const ilStep = () => Math.abs(parseFloat(document.getElementById('ilShift').value) || 0.1);
const lyricsByTime = () => [...lyricsEvents].sort((a, b) => a.time - b.time);

function lyricsEdited() {
  renderLyricsRows();  // also refreshes this inspector
  redrawScore();
  updatePendingChangesInfo();
}

function selectLyric(e) {
  lyricSelected = e && lyricsEvents.includes(e) ? e : null;
  renderInspLyrics();
  redrawScore();
}

// Moves one word and every word from it onward by delta. Earlier words stay
// where they are, so the word cannot be pushed back past the one before it
// (that would reorder the lyric).
function shiftLyricsFrom(word, delta) {
  if (!lyricsEvents.includes(word) || !Number.isFinite(delta) || !delta) return false;
  const t0 = word.time;
  const earlier = lyricsEvents.filter(w => w.time < t0).map(w => w.time);
  const floor = earlier.length ? Math.max(...earlier) + 0.01 : 0;
  const d = Math.max(delta, floor - t0);
  if (!d) return false;
  for (const w of lyricsEvents) {
    if (w.time >= t0) w.time = Math.round((w.time + d) * 1000) / 1000;
  }
  return d !== delta;  // true when the move was limited
}

function renderInspLyrics() {
  const body = document.getElementById('inspLyrics');
  if (!body) return;
  updateLyricFollowUi();
  if (lyricSelected && !lyricsEvents.includes(lyricSelected)) lyricSelected = null;
  const words = lyricsEvents.filter(e => e.lyric.trim()).length;
  document.getElementById('ilCount').textContent = words ? T('{n} palavra(s)', { n: words }) : '';
  document.getElementById('ilEmpty').hidden = lyricsEvents.length > 0;
  document.getElementById('ilAllTools').hidden = !lyricsEvents.length;
  const e = lyricSelected;
  document.getElementById('ilNoSel').hidden = !!e;
  document.getElementById('ilSelTools').hidden = !e;
  document.getElementById('ilPickAtCursor').disabled = !lyricsEvents.length;
  if (!e) return;
  const set = (id, v) => {
    const el = document.getElementById(id);
    if (document.activeElement !== el) el.value = v;  // never under the user's typing
  };
  set('ilWord', e.lyric);
  set('ilTime', e.time.toFixed(3));
  document.getElementById('ilBreak').checked = !!e.lineBreak;
  const order = lyricsByTime();
  const i = order.indexOf(e);
  document.getElementById('ilPrev').disabled = i <= 0;
  document.getElementById('ilNext').disabled = i >= order.length - 1;
  document.getElementById('ilSelInfo').textContent =
    T('palavra {i} de {n} · {after} depois dela', { i: i + 1, n: order.length, after: order.length - i - 1 });
}

document.getElementById('ilOpenPage').addEventListener('click', ev => {
  ev.preventDefault();
  showSection('letras');
});
document.getElementById('ilFirstToCursor').addEventListener('click', () => {
  if (!lyricsEvents.length) return;
  shiftLyrics(lyricCursorTime() - Math.min(...lyricsEvents.map(e => e.time)));
});
document.getElementById('ilShiftBack').addEventListener('click', () => shiftLyrics(-ilStep()));
document.getElementById('ilShiftFwd').addEventListener('click', () => shiftLyrics(ilStep()));
document.getElementById('ilFromHere').addEventListener('click', () => {
  const e = lyricSelected;
  if (!e) return;
  if (shiftLyricsFrom(e, lyricCursorTime() - e.time)) {
    toast(T('A palavra não pode passar para antes da anterior — ficou logo a seguir a ela.'));
  }
  lyricsEdited();
});
document.getElementById('ilWordNudgeBack').addEventListener('click', () => {
  if (lyricSelected) { shiftLyricsFrom(lyricSelected, -ilStep()); lyricsEdited(); }
});
document.getElementById('ilWordNudgeFwd').addEventListener('click', () => {
  if (lyricSelected) { shiftLyricsFrom(lyricSelected, ilStep()); lyricsEdited(); }
});
document.getElementById('ilWordToCursor').addEventListener('click', () => {
  if (!lyricSelected) return;
  lyricSelected.time = Math.round(lyricCursorTime() * 1000) / 1000;
  lyricsEdited();
});
document.getElementById('ilTime').addEventListener('change', ev => {
  if (!lyricSelected) return;
  lyricSelected.time = Math.max(0, parseFloat(ev.target.value) || 0);
  lyricsEdited();
});
document.getElementById('ilWord').addEventListener('change', ev => {
  if (!lyricSelected) return;
  lyricSelected.lyric = ev.target.value;
  lyricsEdited();
});
document.getElementById('ilBreak').addEventListener('change', ev => {
  if (!lyricSelected) return;
  lyricSelected.lineBreak = ev.target.checked;
  lyricsEdited();
});
const stepLyric = dir => {
  const order = lyricsByTime();
  const next = order[order.indexOf(lyricSelected) + dir];
  if (next) selectLyric(next);
};
document.getElementById('ilPrev').addEventListener('click', () => stepLyric(-1));
document.getElementById('ilNext').addEventListener('click', () => stepLyric(1));
document.getElementById('ilRemove').addEventListener('click', () => {
  const e = lyricSelected;
  if (!e) return;
  const order = lyricsByTime();
  const i = order.indexOf(e);
  lyricsEvents.splice(lyricsEvents.indexOf(e), 1);
  lyricSelected = order[i + 1] || order[i - 1] || null;
  lyricsEdited();
});
// The word being sung at the cursor: the last one starting at or before it.
document.getElementById('ilPickAtCursor').addEventListener('click', () => {
  const t = lyricCursorTime();
  const order = lyricsByTime();
  selectLyric(order.filter(e => e.time <= t + 1e-6).pop() || order[0] || null);
});
document.getElementById('ilAddAtCursor').addEventListener('click', () => {
  const e = { time: Math.round(lyricCursorTime() * 1000) / 1000, length: 0.5, lyric: '', lineBreak: false };
  lyricsEvents.push(e);
  lyricSelected = e;
  lyricsEdited();
  document.getElementById('ilWord').focus();
});

async function alignLyrics(lines, what) {
  if (!selectedJob || !lines.length) return;
  const msg = what === 'plain'
    ? T('Esta letra não tem tempos: o WhisperX vai procurar cada palavra na voz da música inteira (alguns minutos, precisa dos extras ML). Continuar?')
    : T('O WhisperX vai medir na gravação o tempo de cada palavra desta letra (alguns minutos, precisa dos extras ML). Substitui os tempos atuais. Continuar?');
  if (!(await confirmModal(msg))) return;
  try {
    await getJSON(`/jobs/${selectedJob.id}/detect-lyrics`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ align_lines: lines,
        chosen_language: document.getElementById('lyricsLanguage').value }),
    });
  } catch (err) {
    toast(T('Não foi possível sincronizar: {err}', { err: err.message }));
    return;
  }
  toast(T('A sincronizar a letra com a gravação… (pode demorar)'), 'ok');
  lyricsBeforeAlign = lyricsEvents.map(e => ({ ...e }));
  await loadLyrics(selectedJob.id);
}
document.getElementById('lyricsAlign').addEventListener('click', () => alignLyrics(editorLines(), 'editor'));

// ── Tone detection ───────────────────────────────────────────────────────────

async function detectTones() {
  if (!selectedJob) return;
  if (!await fetchOrToast(`/jobs/${selectedJob.id}/detect-tones`, { method: 'POST' })) return;
  toast(T('A detetar tom… (pode demorar)'), 'ok');
  document.getElementById('toneDetectionWrap').style.display = '';
  document.getElementById('toneDetectionLog').textContent = T('a iniciar…');
  document.getElementById('toneDetectionResult').innerHTML = '';
  pollToneDetection();
}

let _toneDetectionPoll = null;
function pollToneDetection() {
  clearInterval(_toneDetectionPoll);
  _toneDetectionPoll = pollJob('detected-tones', (d, jobId) => {
    document.getElementById('toneDetectionLog').textContent = (d.log || []).join('\n');
    if (d.status === 'ready') {
      renderToneDetectionResult(d);
      loadToneSuggestions(jobId);
      loadAttackSources();  // the separation it ran left every instrument behind
      return true;
    }
    if (d.status === 'unavailable') {
      document.getElementById('toneDetectionResult').innerHTML =
        `<span class="meta" style="color:#e88">${T('Deteção falhou — vê o log acima.')}</span>`;
      return true;
    }
    return false;
  });
}

// Keeps the last detection payload so per-candidate "usar" buttons can look up
// a tone dict by its key (the ranked candidate lists live here).
let _lastToneDetection = null;

function _profileBar(label, value) {
  const pct = Math.round((Number(value) || 0) * 100);
  return `<div class="tone-prof-row"><span>${esc(label)}</span>` +
    `<span class="tone-prof-track"><span class="tone-prof-fill" style="width:${pct}%"></span></span>` +
    `<span class="tone-prof-val">${pct}%</span></div>`;
}

// A handed-out preset fitted to the player's guitar (Definições → Tons e IA)
// says so; the note goes before the tone enters the project.
function fittedBadge(t) {
  const changes = (t && t.fitted) || [];
  if (!changes.length) return '';
  return `<span class="tone-fitted" title="${esc(changes.join('\n'))}">${icon('guitar')} ${esc(T('ajustado à tua guitarra'))}</span>`;
}
function withoutFitted(t) {
  if (!t || !t.fitted) return t;
  const { fitted: _fitted, ...rest } = t;
  return rest;
}

function _candidateList(role, candidates, bassCharacter) {
  if (!candidates || !candidates.length) return '';
  // The bass tones carry no % (GitHub issue #16): the separated bass is only
  // read as clean or distorted, which says which end the list starts from.
  const bass = role === 'bass';
  const rows = candidates.map(c => {
    const m = Math.round(Number(c.match) || 0);
    return `<div class="tone-cand"><span class="tone-cand-name">${esc(c.name || c.key)}${fittedBadge(c)}</span>` +
      (bass ? listenButtonHtml(c)
        : `<span class="tone-cand-match" title="${T('Semelhança estimada com o gravado')}">${m}%</span>`) +
      `<button type="button" class="secondary tone-cand-use" data-role="${esc(role)}" data-key="${esc(c.key)}">${T('usar')}</button></div>`;
  }).join('');
  const title = role === 'lead' ? T('Lead — tons semelhantes')
    : bass ? T('Baixo — tons de baixo') : T('Rhythm — tons semelhantes');
  const order = !bass ? T('(ordenados por semelhança)')
    : bassCharacter === 'distorted'
    ? T('(o baixo separado soa muito distorcido: do distorcido ao limpo — ouve e escolhe)')
    : bassCharacter === 'light'
    ? T('(o baixo separado não soa muito distorcido: do limpo ao distorcido — ouve e escolhe)')
    : T('(do limpo ao distorcido — ouve e escolhe)');
  return `<div class="tone-cand-group"><div class="meta" style="margin:.4rem 0 .2rem">${esc(title)} ` +
    `<span class="meta">${order}</span></div>${rows}</div>`;
}

function renderToneDetectionResult(d) {
  _lastToneDetection = d;
  const cat = d.category || '?';
  const catLabel = { clean: T('Limpo (Clean)'), crunch: 'Crunch', high_gain: T('Distorcido (High Gain)') }[cat] || cat;
  const p = d.profile || {};
  let profileHtml = '';
  if (p && (p.gain_level !== undefined)) {
    profileHtml = `<div class="tone-prof" style="margin-top:.4rem">` +
      _profileBar(T('Ganho/distorção'), p.gain_level) +
      _profileBar(T('Brilho'), p.brightness) +
      _profileBar(T('Graves'), p.low_end) +
      `</div>`;
  }
  const el = document.getElementById('toneDetectionResult');
  // The detection reads the separated GUITAR and proposes guitar tones; a Bass
  // chart never takes them (it keeps its own bass tones or the standard one).
  const kinds = arrangements.map(a => a.kind);
  const bassList = kinds.includes('Bass') ? _candidateList('bass', d.bass_candidates, d.bass_character) : '';
  const bassNote = bassList
    ? `<div class="meta" style="margin-top:.3rem">${T('A gravação tem baixo: os tons de baixo abaixo vão só para o arranjo de baixo; os de guitarra nunca vão para o baixo.')}</div>`
    : kinds.includes('Bass')
    ? `<div class="meta" style="margin-top:.3rem">${kinds.every(k => k === 'Bass')
      ? T('A deteção lê a guitarra da gravação e propõe tons de guitarra. Este projeto só tem baixo: o baixo usa o tom de baixo standard ou os tons de baixo que criares.')
      : T('Os tons detetados são de guitarra: o arranjo de baixo não os usa — fica com o tom de baixo standard ou com os tons de baixo que criares.')}</div>`
    : '';
  el.innerHTML =
    bassNote +
    `<div style="margin-top:.3rem"><strong>${T('Categoria detetada:')}</strong> ${esc(catLabel)}</div>` +
    profileHtml +
    `<div class="anchor-row" style="margin-top:.4rem">` +
    `<button type="button" id="applyDetectedTones" class="secondary">${T('Aplicar melhores (Lead + Rhythm)')}</button></div>` +
    `<div class="meta" style="margin-top:.3rem">${T('Não encontraste o tom certo? Experimenta os semelhantes abaixo — cada um dá a sua % de semelhança com o gravado.')}</div>` +
    _candidateList('lead', d.lead_candidates) +
    _candidateList('rhythm', d.rhythm_candidates) +
    bassList;
  document.getElementById('applyDetectedTones').addEventListener('click', () => applyDetectedTones(d));
  el.querySelectorAll('.tone-cand-use').forEach(btn => {
    btn.addEventListener('click', () => applyOneTone(btn.dataset.role, btn.dataset.key));
  });
}

// Look up a candidate tone dict by role + key in the last detection payload.
function _findCandidate(role, key) {
  const list = (role === 'lead' ? _lastToneDetection.lead_candidates
    : role === 'bass' ? _lastToneDetection.bass_candidates : _lastToneDetection.rhythm_candidates) || [];
  return list.find(c => c.key === key) || null;
}

// Apply one candidate for a role, replacing only that role's RF-detected tone
// (so picking a different Lead doesn't wipe the Rhythm the user already chose).
function applyOneTone(role, key) {
  if (!_lastToneDetection) return;
  const tone = withoutFitted(_findCandidate(role, key));
  if (!tone) { toast(T('Tom não encontrado.')); return; }
  if (role === 'bass') { applyBassTone(tone); return; }
  if (refuseGuitarToneOnBass()) return;
  const prefix = role === 'lead' ? 'RFLead_' : 'RFRhythm_';
  const replaced = jobTones.filter(t => t.key.startsWith(prefix)).map(t => t.key);
  jobTones = jobTones.filter(t => !t.key.startsWith(prefix));
  jobTones.push(tone);
  if (role === 'lead' || replaced.includes(toneBase)) toneBase = tone.key;
  // The new tone takes the replaced one's place among the (at most four)
  // switchable tones. It used to list EVERY project tone, and with five or
  // more the rebuild was refused (GitHub issue #9).
  toneNames = toneNames.filter(k => !replaced.includes(k));
  if (!toneNames.includes(tone.key)) toneNames.push(tone.key);
  if (toneNames.length > 4) toneNames = [toneBase, ...toneNames.filter(k => k !== toneBase)].slice(0, 4);
  renderTonePanel();
  toast(T('Tom "{name}" aplicado — "Aplicar e reconstruir" para gravar.', { name: tone.name || tone.key }), 'ok');
}

// The tones on screen are the Bass's own set (per-track tones, the Bass tab):
// a guitar tone there would put a guitar amp on the bass (GitHub issue #16).
function refuseGuitarToneOnBass() {
  if (toneSetKind !== 'Bass') return false;
  toast(T('Estás a editar os tons do baixo: um tom de guitarra não vai para o baixo. Usa um dos tons de baixo, ou muda para outra pista.'), 'warn');
  return true;
}

// A bass preset goes to the Bass chart only (its own set), never to the guitars.
function applyBassTone(tone) {
  jobTones = jobTones.filter(t => !t.key.startsWith('RFBass_') || t.key === tone.key);
  applyToneSuggestion([{ kind: 'Bass', tones: [tone], base: tone.key, names: [tone.key], changes: [] }]);
}

function applyDetectedTones(detected) {
  if (!detected.lead || !detected.rhythm) { toast(T('Sem tons detetados.')); return; }
  if (refuseGuitarToneOnBass()) return;
  const lead = withoutFitted(detected.lead);
  const rhythm = withoutFitted(detected.rhythm);
  // Merge into current tones, replacing any existing RF-detected ones.
  jobTones = jobTones.filter(t => !t.key.startsWith('RF'));
  jobTones.push(lead, rhythm);
  toneBase = lead.key;
  toneNames = [lead.key, rhythm.key];
  renderTonePanel();
  toast(T('Tons sugeridos aplicados — "Aplicar e reconstruir" para gravar.'), 'ok');
}

document.getElementById('detectTones').addEventListener('click', detectTones);

// ── Tone suggestions per part of each track (GET /tone-suggestions) ──────────
// The recording's tone over time read against what each track PLAYS in each
// part (tone_analysis/sections.py). Computed from the current build.

const toneTrackOpen = {};  // kind → whether its suggestion card is unfolded (kept across re-renders)
const TONE_ROLE = {
  clean: { label: T('Limpo'), color: '#5bb8ff' },
  rhythm: { label: T('Ritmo'), color: '#e0a54a' },
  lead: { label: T('Solo'), color: '#ff6b6b' },
  silent: { label: T('Não toca'), color: '#3a3d48' },
};
const TONE_CONFIDENCE = { high: T('confiança alta'), medium: T('confiança média'), low: T('confiança baixa') };

function toneReasonText(r) {
  const pct = `${Math.round((Number(r.value) || 0) * 100)}%`;
  switch (r.code) {
    case 'gain': return T('distorção na gravação {pct}', { pct });
    case 'chords': return T('acordes em {pct} das notas', { pct });
    case 'palm_mute': return T('palm mute em {pct}', { pct });
    case 'lead': return T('bends/vibrato/ligados em {pct}', { pct });
    case 'high': return T('casa 12 ou acima em {pct}', { pct });
    case 'ring': return T('notas a soar (let ring) em {pct}', { pct });
    case 'no_audio': return T('a guitarra quase não se ouve aqui — usei o som geral da música');
    default: return r.code;
  }
}

// The user's stand-ins for suggested tones: {suggested key: {tone, source,
// label}}. The switch points stay the app's; only which tone plays at them
// changes. One map for every track, since the same preset is usually suggested
// on several. Kept with the project (PATCH /tone-swaps, read back with the
// suggestions), so leaving it does not lose them.
let toneSwaps = {};
let toneSwapsJob = null;
async function saveToneSwaps() {
  if (!selectedJob) return;
  try {
    await getJSON(`/jobs/${selectedJob.id}/tone-swaps`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ swaps: toneSwaps }),
    });
  } catch (e) { toast(T('Não foi possível guardar as trocas de tom: {msg}', { msg: e.message })); }
}

// A plan with its tone keys mapped through keyMap: names deduplicated, and a
// change to the tone already playing (two suggestions swapped for one tone)
// dropped. Pure.
function swapPlan(plan, keyMap) {
  const k = key => keyMap[key] || key;
  const names = [];
  for (const n of plan.names || []) { const m = k(n); if (!names.includes(m)) names.push(m); }
  const base = plan.base ? k(plan.base) : null;
  const changes = [];
  let current = base;
  for (const c of (plan.changes || []).slice().sort((x, y) => x.time - y.time)) {
    const m = k(c.name);
    if (m === current) continue;
    changes.push({ time: +c.time, name: m });
    current = m;
  }
  return { tone_base: base, tone_names: names, tone_changes: changes };
}

// Every distinct tone the plans suggest, in first-seen order.
function suggestedTones(tracks) {
  const seen = new Map();
  for (const t of tracks || []) for (const tone of t.tones || []) if (!seen.has(tone.key)) seen.set(tone.key, tone);
  return [...seen.values()];
}

// The picker of what plays in place of the suggested tone ``key`` (named ``name``):
// the same one map, whether it is picked above the tracks or in a part's row.
function toneSwapSelect(key, name) {
  const opts = (items, prefix) => items.map(t => `<option value="${prefix}${esc(t.key)}">${esc(t.name || t.key)}</option>`).join('');
  const sw = toneSwaps[key];
  const listed = sw && ((sw.source === 'project' && jobTones.some(t => t.key === sw.tone.key)) ||
    (sw.source === 'library' && toneLibrary.some(t => t.key === sw.tone.key)));
  const picked = sw && !listed
    ? `<option value="c:" selected>${esc(sw.label || sw.tone.name || sw.tone.key)}</option>` : '';
  return `<select class="ts-swap" data-key="${esc(key)}" data-label="${esc(name)}" aria-label="${esc(T('Trocar {name} por', { name }))}">
      <option value="">${esc(T('{name} (o sugerido)', { name }))}</option>${picked}
      ${jobTones.length ? `<optgroup label="${esc(T('Tons do projeto'))}">${opts(jobTones, 'p:')}</optgroup>` : ''}
      ${toneLibrary.length ? `<optgroup label="${esc(T('Biblioteca'))}">${opts(toneLibrary, 'l:')}</optgroup>` : ''}
      <option value="__coll__">${T('Dos teus PSARC…')}</option></select>`;
}

function toneSwapsHtml(tracks) {
  const rows = suggestedTones(tracks).map(s =>
    `<div class="ts-swap-row"><b>${esc(s.name || s.key)}</b>${toneSwapSelect(s.key, s.name || s.key)}</div>`).join('');
  return `<div class="ts-swaps"><div class="ts-swaps-intro">${T('Trocar os tons sugeridos — as trocas ficam nos mesmos pontos, com os tons que escolheres:')}</div><div class="ts-swap-grid">${rows}</div></div>`;
}

function wireToneSwaps(body) {
  body.querySelectorAll('.ts-swap').forEach(sel => {
    const key = sel.dataset.key;
    const sw = toneSwaps[key];
    if (sw && sw.source === 'project') sel.value = `p:${sw.tone.key}`;
    else if (sw && sw.source === 'library') sel.value = `l:${sw.tone.key}`;
    else sel.value = '';
    if (sw && !sel.value) sel.value = 'c:';  // its own option (a PSARC tone, or one no longer listed)
    sel.addEventListener('change', () => {
      const v = sel.value;
      if (v === '__coll__') {
        const label = sel.dataset.label;
        openToneCollection({
          label,
          onPick: (tone, row) => {
            toneSwaps[key] = { tone, source: 'collection', label: `${tone.name || tone.key} · ${row.song || ''}${row.artist ? ' — ' + row.artist : ''}` };
            saveToneSwaps();
          },
          onClose: renderToneSuggestions,
        });
        return;
      }
      if (v === 'c:') return;  // re-picking what is already chosen
      if (!v) delete toneSwaps[key];
      else if (v.startsWith('p:')) toneSwaps[key] = { tone: jobTones.find(t => t.key === v.slice(2)), source: 'project' };
      else if (v.startsWith('l:')) toneSwaps[key] = { tone: toneLibrary.find(t => t.key === v.slice(2)), source: 'library' };
      if (toneSwaps[key] && !toneSwaps[key].tone) delete toneSwaps[key];
      saveToneSwaps();
      renderToneSuggestions();
    });
  });
}

async function loadToneSuggestions(id) {
  toneSuggestions = null;
  if (toneSwapsJob !== id) { toneSwaps = {}; toneSwapsJob = id; }
  loadToneLibrary().then(() => { if (toneSuggestions) renderToneSuggestions(); });
  const card = document.getElementById('toneSuggestCard');
  if (!selectedJob || !isGpJob() || selectedJob.status !== 'completed') { card.hidden = true; return; }
  card.hidden = false;
  try {
    const r = await fetch(`/jobs/${id}/tone-suggestions`);
    if (selectedJob && selectedJob.id !== id) return;
    toneSuggestions = r.ok ? await r.json() : { error: r.status };
    if (toneSuggestions.swaps) toneSwaps = toneSuggestions.swaps;
  } catch {
    toneSuggestions = { error: 0 };
  }
  renderToneSuggestions();
  if (tonePlan) renderTonePlan();  // its chart draws the distortion measured there
  renderToneTimeline();
}

function renderToneSuggestions() {
  const body = document.getElementById('toneSuggestBody');
  if (!body) return;
  const d = toneSuggestions;
  const top = document.getElementById('toneSuggestApplyAll');
  top.hidden = !(d && d.tracks && d.tracks.length);
  if (!d) { body.innerHTML = `<span class="tn-empty">${T('a carregar…')}</span>`; return; }
  if (d.error) {
    body.innerHTML = d.error === 409
      ? `<span class="tn-empty">${T('Clica em "Detetar tom": além do tom geral, mede o som da guitarra ao longo da música, e aqui aparece uma sugestão de tom para cada parte de cada pista.')}</span>`
      : `<span class="tn-empty" style="color:#e88">${T('Não foi possível calcular as sugestões.')}</span>`;
    return;
  }
  body.innerHTML = toneSwapsHtml(d.tracks) + d.tracks.map((t, ti) => toneTrackHtml(t, ti, d.timeline || [])).join('');
  wireToneSwaps(body);
  body.querySelectorAll('.ts-apply').forEach(btn => btn.addEventListener('click', e => {
    e.preventDefault();  // inside the <summary>: do not also fold the track
    applyToneSuggestion([d.tracks[parseInt(btn.dataset.i, 10)]]);
  }));
  body.querySelectorAll('details.ts-track').forEach(el => el.addEventListener('toggle', () => {
    toneTrackOpen[el.dataset.kind] = el.open;
  }));
  body.querySelectorAll('.ts-seg[data-t]').forEach(el => el.addEventListener('click', () => {
    audioSeek(Math.max(0, parseFloat(el.dataset.t) - viewOrigin));
  }));
}

function toneTrackHtml(t, ti, timeline) {
  const segs = t.segments || [];
  const t0 = segs.length ? segs[0].start : 0;
  const t1 = segs.length ? segs[segs.length - 1].end : 1;
  const span = Math.max(0.001, t1 - t0);
  const bars = gainBars(timeline, t0, t1);
  const strip = segs.map(g => {
    const role = TONE_ROLE[g.role] || TONE_ROLE.silent;
    const w = ((g.end - g.start) / span * 100).toFixed(3);
    const tip = `${g.name} · ${fmtClock(g.start - viewOrigin)}–${fmtClock(g.end - viewOrigin)} · ${role.label}${g.tone_name ? ' · ' + g.tone_name : ''}`;
    return `<div class="ts-seg" data-t="${g.start}" style="width:${w}%;background:${role.color}" title="${esc(tip)}"><span>${esc(g.name)}</span></div>`;
  }).join('');
  const rows = toneRuns(segs).map(run => {
    const g = run[0], last = run[run.length - 1];
    const role = TONE_ROLE[g.role] || TONE_ROLE.silent;
    const name = run.length > 1 ? `${g.name}–${last.name}` : g.name;
    const when = `${fmtClock(g.start - viewOrigin)}–${fmtClock(last.end - viewOrigin)}`;
    const roleCell = `<span class="ts-role"><span class="ts-dot" style="background:${role.color}"></span>${role.label}</span>`;
    if (g.role === 'silent') {
      return `<div class="ts-row" role="row"><div class="ts-cols"><span class="ts-part" role="cell">${esc(name)}</span>` +
        `<span class="ts-when" role="cell">${when}</span><span role="cell">${roleCell}</span>` +
        `<span class="ts-tone" role="cell">—</span><span role="cell"></span></div>` +
        `<div class="ts-why">${T('não toca — mantém o tom anterior')}</div></div>`;
    }
    const matches = run.map(x => Math.round(x.match));
    const lo = Math.min(...matches), hi = Math.max(...matches);
    const conf = ['low', 'medium', 'high'].find(c => run.some(x => x.confidence === c)) || 'low';
    const why = runReasons(run).map(toneReasonText).join(' · ');
    // the suggested tone can be swapped right here: the same choice as above the tracks
    const suggested = g.tone_name || g.tone_key;
    return `<div class="ts-row" role="row"><div class="ts-cols"><span class="ts-part" role="cell">${esc(name)}</span>` +
      `<span class="ts-when" role="cell">${when}</span><span role="cell">${roleCell}</span>` +
      `<span class="ts-tone" role="cell">${toneSwapSelect(g.tone_key, suggested)}</span>` +
      `<span class="ts-match" role="cell">${lo === hi ? lo : `${lo}–${hi}`}%<span class="meta">${TONE_CONFIDENCE[conf]}</span></span></div>` +
      (why ? `<div class="ts-why">${T('porquê:')} ${esc(why)}</div>` : '') + '</div>';
  }).join('');
  const switches = (t.changes || []).length;
  const open = t.kind in toneTrackOpen ? toneTrackOpen[t.kind] : ti === 0;
  const legend = Object.values(TONE_ROLE).map(r => `<span><i style="background:${r.color}"></i>${r.label}</span>`).join('') +
    `<span><i style="background:#c85bff"></i>${T('Distorção da gravação')}</span>`;
  return `<details class="ts-track" data-kind="${esc(t.kind)}"${open ? ' open' : ''}>
    <summary>${icon('chev-down')}<span class="ts-track-name">${esc(arrLabel(t.kind))}</span>
      <span class="ts-track-meta">${T('{n} tom(ns), {m} troca(s)', { n: (t.names || []).length, m: switches })}</span>
      <button type="button" class="secondary tn-btn tn-push ts-apply" data-i="${ti}">${T('Aplicar a esta pista')}</button></summary>
    <div class="ts-body">
      <div>
        <svg class="ts-gain" viewBox="0 0 100 30" preserveAspectRatio="none" aria-label="${T('Distorção ao longo da música')}">${bars}</svg>
        <div class="ts-strip">${strip}</div>
      </div>
      <div class="ts-legend">${legend}</div>
      <div class="ts-table" role="table" aria-label="${T('Tom sugerido por parte')}">
        <div class="ts-cols ts-thead" role="row"><span role="columnheader">${T('Parte')}</span><span role="columnheader">${T('Quando')}</span>` +
        `<span role="columnheader">${T('Papel')}</span><span role="columnheader">${T('Tom sugerido')}</span><span role="columnheader">${T('Acerto')}</span></div>
        ${rows}
      </div>
    </div>
  </details>`;
}

// The recording's distortion over [t0, t1] (bundle clock), one bar per window
// of a 100×30 viewBox, scaled to the song's loudest-distortion window so the
// rise and fall shows; windows where the guitar is not playing are grey.
function gainBars(timeline, t0, t1) {
  const span = Math.max(0.001, t1 - t0);
  const inRange = timeline.filter(w => w[0] >= t0 && w[0] < t1);
  const bw = inRange.length ? Math.max(0.15, 100 / span * 0.9) : 0;
  const top = Math.max(0.3, ...timeline.map(w => Number(w[1]) || 0));
  return inRange.map(w => {
    const h = Math.max(1, Math.round((Number(w[1]) || 0) / top * 28));
    const x = ((w[0] - t0) / span * 100).toFixed(3);
    return `<rect x="${x}" y="${30 - h}" width="${bw.toFixed(3)}" height="${h}" fill="${w[2] ? '#c85bff' : '#3a3d48'}"/>`;
  }).join('');
}

// Consecutive parts with the same role and tone read as one line (the strip
// above still shows each part); the weakest confidence of the run is the one said.
function toneRuns(segs) {
  const runs = [];
  for (const g of segs) {
    const prev = runs.length ? runs[runs.length - 1][0] : null;
    if (prev && prev.role === g.role && prev.tone_key === g.tone_key) runs[runs.length - 1].push(g);
    else runs.push([g]);
  }
  return runs;
}
// A run's reasons: each code's value averaged over the parts that gave it.
function runReasons(run) {
  const acc = new Map();
  for (const g of run) for (const r of g.reasons || []) {
    const e = acc.get(r.code) || { code: r.code, sum: 0, n: 0 };
    e.sum += Number(r.value) || 0; e.n += 1; acc.set(r.code, e);
  }
  return [...acc.values()].map(e => ({ code: e.code, value: e.sum / e.n }));
}

// Bring a plan's tones into the project and make them the track's own set.
// With one chart the song-level set IS that chart's, so nothing goes per-track.
// A stand-in from the library or a PSARC is copied into the project (once; a
// different tone under the same key gets a suffixed copy). Returns its key.
function swapToneKey(sw) {
  if (sw.source === 'project' && jobTones.some(t => t.key === sw.tone.key)) return sw.tone.key;
  const same = jobTones.find(t => t.key === sw.tone.key);
  if (same && JSON.stringify(same) === JSON.stringify(sw.tone)) return same.key;
  const tone = JSON.parse(JSON.stringify(sw.tone));
  let n = 1;
  const base = tone.key;
  while (jobTones.some(t => t.key === tone.key)) tone.key = `${base}_${++n}`;
  jobTones.push(tone);
  sw.tone = tone;
  sw.source = 'project';
  return tone.key;
}
function applyToneSuggestion(plans) {
  const keyMap = {};
  for (const [key, sw] of Object.entries(toneSwaps)) keyMap[key] = swapToneKey(sw);
  if (Object.keys(keyMap).length) saveToneSwaps();  // they now point at the project's copies
  for (const p of plans) {
    for (const tone of p.tones || []) {
      if (!keyMap[tone.key] && !jobTones.some(t => t.key === tone.key)) jobTones.push(withoutFitted(tone));
    }
  }
  const setOf = p => cleanToneSet(swapPlan(p, keyMap));
  if (arrangements.length <= 1) {
    toneSetToGlobals(setOf(plans[0]));
  } else {
    setTonesPerTrack(true);
    stashToneSet();
    for (const p of plans) toneSetByKind[p.kind] = setOf(p);
    toneSetKind = null;
    toneSetToGlobals(songToneSet);
    switchToneSet();
  }
  renderTonePanel();
  if (arrangements.length) showArr(currentArr);
  toast(plans.length > 1
    ? T('Tons sugeridos aplicados a todas as pistas — "Aplicar e reconstruir" para gravar.')
    : T('Tons sugeridos aplicados a {track} — "Aplicar e reconstruir" para gravar.', { track: arrLabel(plans[0].kind) }), 'ok');
}

document.getElementById('toneSuggestApplyAll').addEventListener('click', () => {
  if (toneSuggestions && toneSuggestions.tracks) applyToneSuggestion(toneSuggestions.tracks);
});

// ── Tones from a pasted text (tone_plan.py) ───────────────────────────────────
// "Copiar o pedido" puts a request for ChatGPT (or any assistant) on the
// clipboard — the song, its charts, sections with bars and times, the answer
// format, the game's gear; the answer pasted back is read by the server
// (POST /tone-plan/preview, nothing stored) and shown, and "Aplicar" makes it
// ordinary pending tone edits, like "Aplicar a esta pista".
let tonePlan = null;   // the last preview answer, until applied or discarded

function initTonePlanCard() {
  tonePlan = null;
  const card = document.getElementById('tonePlanCard');
  card.hidden = !(selectedJob && isGpJob() && selectedJob.status === 'completed');
  document.getElementById('tonePlanText').value = '';
  document.getElementById('tonePlanAskInfo').textContent = '';
  renderTonePlan();
}

document.getElementById('tonePlanCopy').addEventListener('click', async () => {
  if (!selectedJob) return;
  try {
    const r = await getJSON(`/jobs/${selectedJob.id}/tone-plan/prompt`);
    await navigator.clipboard.writeText(r.prompt);
    toast(T('Pedido copiado. Cola-o no ChatGPT (ou noutro assistente) e depois cola aqui a resposta.'), 'ok');
  } catch (e) {
    toast(T('Não foi possível copiar: {err}', { err: e.message || e }), 'err');
  }
});

// "Perguntar à IA": the same request, sent by the server to the AI chosen in
// Definições → Tons e IA; its answer fills the paste box and is read like a
// pasted one. An answer that is not a plan still shows what the AI said.
let tonePlanAsking = false;
document.getElementById('tonePlanAsk').addEventListener('click', async () => {
  if (!selectedJob || tonePlanAsking) return;
  const id = selectedJob.id;
  let prompt = '';
  try { prompt = (await getJSON(`/jobs/${id}/tone-plan/prompt`)).prompt || ''; } catch (e) { toast(e.message || String(e)); return; }
  if (!await aiReadyToAsk(prompt.length, 3000)) return;
  const info = document.getElementById('tonePlanAskInfo');
  const btn = document.getElementById('tonePlanAsk');
  const model = (aiState.models || {})[aiState.provider] || aiState.provider;
  tonePlanAsking = true;
  btn.disabled = true;
  info.textContent = T('A perguntar a {m}… pode demorar um ou dois minutos.', { m: model });
  try {
    const r = await fetch(`/jobs/${id}/tone-plan/ask`, { method: 'POST' });
    const body = await r.json().catch(() => ({}));
    if (selectedJob && selectedJob.id !== id) return;
    if (body.answer) document.getElementById('tonePlanText').value = body.answer;
    if (!r.ok) {
      tonePlan = { error: body.detail || r.status };
      info.textContent = body.answer ? T('A IA respondeu, mas não com um plano de tons: a resposta está na caixa abaixo.') : '';
    } else {
      tonePlan = body;
      info.textContent = T('Respondeu: {m}. Vê o que vai mudar antes de aplicar.', { m: body.model || model });
    }
  } catch (e) {
    tonePlan = { error: e.message || String(e) };
    info.textContent = '';
  } finally {
    tonePlanAsking = false;
    btn.disabled = false;
  }
  renderTonePlan();
});

document.getElementById('tonePlanPreview').addEventListener('click', async () => {
  if (!selectedJob) return;
  const text = document.getElementById('tonePlanText').value;
  if (!text.trim()) { toast(T('Cola primeiro a resposta do assistente.')); return; }
  const id = selectedJob.id;
  try {
    const r = await fetch(`/jobs/${id}/tone-plan/preview`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }),
    });
    const body = await r.json().catch(() => ({}));
    if (selectedJob && selectedJob.id !== id) return;
    if (!r.ok) { tonePlan = { error: body.detail || r.status }; renderTonePlan(); return; }
    tonePlan = body;
  } catch (e) {
    tonePlan = { error: e.message || String(e) };
  }
  renderTonePlan();
});

function renderTonePlan() {
  const box = document.getElementById('tonePlanResult');
  const p = tonePlan;
  box.hidden = !p;
  if (!p) { box.innerHTML = ''; return; }
  if (p.error) {
    box.innerHTML = `<span class="tn-empty" style="color:#e88">${esc(typeof p.error === 'string' ? p.error : T('Não foi possível ler a resposta.'))}</span>`;
    return;
  }
  const nameOf = key => { const t = p.tones.find(x => x.key === key); return t ? (t.name || t.key) : key; };
  const clock = t => fmtClockTenths(Math.max(0, t - (p.pad_s || 0)));
  const tones = p.tones.map(t => {
    const note = p.notes && p.notes[t.key];
    return toneCardHtml(t).replace(/<\/div>\s*$/, `${note ? `<div class="tp-note">${esc(note)}</div>` : ''}</div>`);
  }).join('');
  const tracks = p.tracks.map(tr => {
    const rows = [`<div class="tn-change"><span class="tn-change-time">${T('início')}</span>${icon('forward')}<b>${esc(nameOf(tr.tone_base))}</b></div>`]
      .concat((tr.tone_changes || []).map(c =>
        `<div class="tn-change"><span class="tn-change-time">${clock(c.time)}</span>${icon('forward')}<b>${esc(nameOf(c.name))}</b></div>`));
    return `<div class="tp-track"><span class="tp-track-name">${esc(arrLabel(tr.kind))}</span>${toneTimelineChart({ kind: tr.kind, base: tr.tone_base, changes: tr.tone_changes, nameOf, clock, colorOf: key => toneColor(p.tones, key) })}<div class="tn-changes">${rows.join('')}</div></div>`;
  }).join('') || `<span class="tn-empty">${T('A resposta não diz onde entra cada tom: só os tons passam para o projeto.')}</span>`;
  const warns = (p.warnings || []).length
    ? `<details class="tp-warn-wrap" open><summary>${T('{n} adaptação(ões) — lê antes de aplicar', { n: p.warnings.length })}</summary><ul class="tp-warn">${p.warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul></details>`
    : '';
  const sources = (p.sources || []).length
    ? `<div><span class="tn-label">${T('Fontes que o assistente indicou')}</span><ul class="tp-sources">${p.sources.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`
    : '';
  box.innerHTML = `<span class="tn-label">${T('Tons')}</span><div class="tn-tones">${tones}</div>
    <span class="tn-label">${T('Onde entra cada um')}</span>${tracks}
    ${warns}${sources}
    <p class="tn-hint">${T('São a opinião do assistente, não uma medição: confere de ouvido. "Aplicar" muda os tons como uma edição tua — podes desfazer, e só fica gravado com "Aplicar e reconstruir".')}</p>
    <div class="tp-acts"><button type="button" id="tonePlanApply" class="tn-btn">${T('Aplicar')}</button>
      <button type="button" id="tonePlanDiscard" class="secondary tn-btn">${T('Descartar')}</button></div>`;
  box.querySelectorAll('.ts-seg[data-t]').forEach(el => el.addEventListener('click', () => {
    audioSeek(Math.max(0, parseFloat(el.dataset.t) - viewOrigin));
  }));
  document.getElementById('tonePlanApply').addEventListener('click', () => applyTonePlan(p));
  document.getElementById('tonePlanDiscard').addEventListener('click', () => { tonePlan = null; renderTonePlan(); });
}

// A tone's colour follows the tone (its place in the plan), never its rank in
// a track, so one tone reads the same on every chart. Eight hues checked for
// colour-blind separation on the page's dark surface; a ninth tone is grey.
const TONE_PLAN_COLORS = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767'];
function toneColor(tones, key) {
  return TONE_PLAN_COLORS[tones.findIndex(t => t.key === key)] || '#6b6e78';
}

// The tone a chart plays at each moment, drawn like "Sugestões por secção": the
// recording's distortion over it (once "Detetar tom" has measured it), a strip
// with the tone that sounds at each moment, and the chart's sections under it.
// Used by the pasted plan's preview and by "Tons de cada pista" (the set as it
// is now, so what was applied stays drawn). Times are the build's clock.
function toneTimelineChart({ kind, base, changes: list, colorOf, nameOf, clock }) {
  const a = arrangements.find(x => x.kind === kind);
  const beats = (a && a.beats) || [];
  const changes = (list || []).slice().sort((x, y) => x.time - y.time);
  const t0 = beats.length ? beats[0] : 0;
  const t1 = Math.max(beats.length ? beats[beats.length - 1] : 0, ...changes.map(c => c.time + 1), t0 + 1);
  const span = t1 - t0;
  const runs = [{ key: base, start: t0 }];
  for (const c of changes) {
    if (c.time <= t0) runs[0].key = c.name;
    else if (c.time < t1) runs.push({ key: c.name, start: c.time });
  }
  const strip = runs.map((r, i) => {
    const end = i + 1 < runs.length ? runs[i + 1].start : t1;
    const w = ((end - r.start) / span * 100).toFixed(3);
    const name = nameOf(r.key);
    const tip = `${name} · ${clock(r.start)}–${clock(end)}`;
    return `<div class="ts-seg" data-t="${r.start}" style="width:${w}%;background:${colorOf(r.key)}" title="${esc(tip)}"><span>${esc(name)}</span></div>`;
  }).join('');
  // each section's name gets the room up to the next one (cut short, never on top of it)
  const inside = ((a && a.sections) || []).filter(x => x.time >= t0 && x.time < t1);
  const secs = inside.map((x, i) => {
    const left = (x.time - t0) / span * 100;
    const next = i + 1 < inside.length ? (inside[i + 1].time - t0) / span * 100 : 100;
    return `<span class="tp-sec" style="left:${left.toFixed(3)}%;width:${(next - left).toFixed(3)}%" title="${esc(`${x.name} · ${clock(x.time)}`)}">${esc(x.name)}</span>`;
  }).join('');
  const timeline = (toneSuggestions && toneSuggestions.timeline) || [];
  const curve = timeline.length
    ? `<svg class="ts-gain" viewBox="0 0 100 30" preserveAspectRatio="none" aria-label="${T('Distorção ao longo da música')}">${gainBars(timeline, t0, t1)}</svg>`
    : '';
  const used = [...new Set(runs.map(r => r.key))];
  const legend = used.map(k => `<span><i style="background:${colorOf(k)}"></i>${esc(nameOf(k))}</span>`).join('') +
    (curve ? `<span><i style="background:#c85bff"></i>${T('Distorção da gravação')}</span>` : '');
  return `<div class="tp-chart"><div class="${curve ? '' : 'tp-strip-only'}">${curve}<div class="ts-strip">${strip}</div></div>
    ${secs ? `<div class="tp-secs">${secs}</div>` : ''}
    <div class="ts-legend">${legend}</div>
    ${curve ? '' : `<span class="tn-hint">${T('Com "Detetar tom", aparece também por cima a distorção da gravação, para comparares com estes tons.')}</span>`}</div>`;
}

// The plan's tones join the project (a different tone under a key already
// there gets a suffixed copy; the same tone is reused, so applying twice adds
// nothing) and each chart it names gets its own set; the others keep theirs.
function applyTonePlan(p) {
  const keyMap = {};
  for (const tone of p.tones) {
    const same = jobTones.find(t => t.key === tone.key);
    if (same && JSON.stringify(same) === JSON.stringify(tone)) { keyMap[tone.key] = tone.key; continue; }
    const copy = JSON.parse(JSON.stringify(tone));
    let n = 1;
    while (jobTones.some(t => t.key === copy.key)) copy.key = `${tone.key}_${++n}`;
    jobTones.push(copy);
    keyMap[tone.key] = copy.key;
  }
  const setOf = t => cleanToneSet(swapPlan({ base: t.tone_base, names: t.tone_names, changes: t.tone_changes }, keyMap));
  const tracks = (p.tracks || []).filter(t => arrangements.some(a => a.kind === t.kind) || arrangements.length === 0);
  if (tracks.length && arrangements.length <= 1) {
    toneSetToGlobals(setOf(tracks[0]));
  } else if (tracks.length) {
    setTonesPerTrack(true);
    stashToneSet();
    for (const t of tracks) toneSetByKind[t.kind] = setOf(t);
    toneSetKind = null;
    toneSetToGlobals(songToneSet);
    switchToneSet();
  }
  tonePlan = null;
  renderTonePlan();
  renderTonePanel();
  if (arrangements.length) showArr(currentArr);
  toast(tracks.length
    ? T('Tons importados — "Aplicar e reconstruir" para gravar.')
    : T('Tons acrescentados ao projeto — "Aplicar e reconstruir" para gravar.'), 'ok');
}

// ── Stem separation (selectable audio source for fine-tuning) ─────────────────

const STEM_LABELS = {
  guitar: T('Guitarra'), bass: T('Baixo'), drums: T('Bateria'),
  vocals: T('Voz'), piano: T('Piano'), other: T('Outros'),
};

let availableStems = [];  // Demucs stem names present on disk (drums excluded)

// Rebuild the "Fonte de áudio" <select> from three groups: the full mix, a
// synthesized clean reference per arrangement (Lead/Rhythm/Combined — needs no
// Demucs), and any separated recording stems. Keeps the current pick if it
// still exists, else falls back to the full mix.
function populateAudioSources() {
  const sel = document.getElementById('audioSource');
  if (!sel) return;
  const prev = sel.value;
  const values = [''];
  let html = `<option value="">${T('Mistura completa')}</option>`;
  for (const a of arrangements) {
    const v = `synth:${a.kind}`;
    values.push(v);
    html += `<option value="${esc(v)}">${T('{track} (sintetizada)', { track: esc(arrLabel(a.kind)) })}</option>`;
  }
  if (vocalLine.notes.length) {
    const v = `synth:${VOICE_SOURCE}`;
    values.push(v);
    html += `<option value="${v}">${T('Voz (sintetizada)')}</option>`;
  }
  for (const name of availableStems) {
    values.push(name);
    html += `<option value="${esc(name)}">${esc(STEM_LABELS[name] || name)}</option>`;
  }
  sel.innerHTML = html;
  sel.value = values.includes(prev) ? prev : '';
  audioSourceName = sel.value;
  populateLevelsSources();
  renderBackingRow();
}

// "Gravação: sem um instrumento" (r/rocksmith, 2026-11-08: "a bass backing track
// without original bass stem to play bass"): build this version from the other
// stems of a separation. A pending build option like DD — it rides "Aplicar e
// reconstruir" as backing_without ("" = the whole recording again).
let backingFor = null;  // the job the select was filled for (keeps an unsent pick)
function renderBackingRow() {
  const row = document.getElementById('backingRow');
  const sel = document.getElementById('backingSel');
  if (!row || !sel) return;
  const j = selectedJob;
  row.hidden = !(j && j.source_type === 'gp');
  if (row.hidden) { document.getElementById('backingInfo').textContent = ''; return; }
  const built = j.backing_without || '';
  const keep = backingFor === j.id ? sel.value : built;
  backingFor = j.id;
  const names = [...availableStems];
  if (built && !names.includes(built)) names.push(built);
  sel.innerHTML = `<option value="">${esc(T('Completa, com todos os instrumentos'))}</option>`
    + names.map(n => `<option value="${esc(n)}">${esc(T('Sem: {stem}', { stem: STEM_LABELS[n] || n }))}</option>`).join('');
  sel.value = keep === '' || names.includes(keep) ? keep : '';
  renderBackingInfo();
}
function renderBackingInfo() {
  const sel = document.getElementById('backingSel');
  const info = document.getElementById('backingInfo');
  if (!sel || !info) return;
  const none = !availableStems.length && !sel.value;
  document.getElementById('backingSeparate').hidden = !none || stemsBusy;
  if (none) {
    info.textContent = T('Para tirar um instrumento (o baixo, por exemplo, para o tocares tu), separa primeiro os instrumentos.');
  } else if (sel.value) {
    const label = (STEM_LABELS[sel.value] || sel.value).toLowerCase();
    info.textContent = T('O PSARC sai como outra música no jogo, com "({label})" no título, ao lado da que tem todos os instrumentos. A separação nunca é perfeita: pode ouvir-se um resto do instrumento tirado.', { label: T('sem {stem}', { stem: label }) });
  } else {
    info.textContent = T('Podes construir esta versão sem um dos instrumentos separados, para o tocares tu.');
  }
}
document.getElementById('backingSel')?.addEventListener('change', renderBackingInfo);
document.getElementById('backingSeparate')?.addEventListener('click', () => {
  document.getElementById('backingSeparate').hidden = true;
  separateStems();
});

let stemsBusy = false;  // a separation of the open project is running
async function separateStems() {
  if (!selectedJob) return;
  if (!await fetchOrToast(`/jobs/${selectedJob.id}/separate-stems`, { method: 'POST' })) { levelsWantStems = null; return; }
  stemsBusy = true;
  toast(T('A separar instrumentos… (pode demorar minutos)'), 'ok');
  document.getElementById('stemsStatus').textContent = T('a iniciar…');
  pollStems();
}

let _stemsPoll = null;
function pollStems() {
  clearInterval(_stemsPoll);
  _stemsPoll = pollJob('stems', d => {
    const st = document.getElementById('stemsStatus');
    if (d.status === 'ready') {
      stemsBusy = false;
      availableStems = d.stems || [];
      // Asked for by the bars: they move onto the chart's own instrument.
      if (levelsWantStems && selectedJob && levelsWantStems === selectedJob.id) {
        const a = arrangements[currentArr];
        const want = a && a.kind === 'Bass' ? 'bass' : 'guitar';
        if (availableStems.includes(want)) {
          levelsSource = `stem:${want}`;
          levelsKind = 'onset';
          try { if (localStorage.getItem('rf-levels-kind') === 'volume') levelsKind = 'volume'; } catch { /* no storage */ }
          const kindSel = document.getElementById('levelsKind');
          if (kindSel) kindSel.value = levelsKind;
          toast(T('Instrumentos separados — as barras mostram agora: {stem}. A bateria também está na lista das barras.', { stem: STEM_LABELS[want] }), 'ok');
        }
      }
      levelsWantStems = null;
      populateAudioSources();
      loadAttackSources();
      if (arrangements.length) showArr(currentArr);
      st.textContent = T('{n} stems prontos (a guitarra é todas as guitarras juntas)', { n: availableStems.length });
      return true;
    }
    if (d.status === 'unavailable') {
      stemsBusy = false;
      levelsWantStems = null;
      st.textContent = T('separação falhou — precisa do extra [ml] (Demucs).');
      st.style.color = '#e88';
      return true;
    }
    if (d.status && d.status !== 'none') {
      const label = { detecting: T('a iniciar'), normalizing: T('a normalizar áudio'),
        separating: T('a separar (Demucs)…') }[d.status] || d.status;
      st.textContent = label + '…';
    }
    return false;
  });
}

// Populate the audio-source selector for a job: the synthesized per-arrangement
// references are always available (no Demucs); separated stems are added if the
// job already has them (so reopening doesn't re-run Demucs).
async function loadStems(id) {
  availableStems = [];
  stemsBusy = false;
  audioSourceName = '';
  document.getElementById('stemsStatus').textContent = '';
  document.getElementById('stemsStatus').style.color = '';
  populateAudioSources();
  try {
    const r = await fetch(`/jobs/${id}/stems`);
    if (!r.ok) return;
    const d = await r.json();
    if (staleFor(id)) return;
    if (d.status === 'separating' || d.status === 'normalizing' || d.status === 'detecting') {
      document.getElementById('stemsStatus').textContent = T('separação em curso…');
      stemsBusy = true;
      pollStems();
    } else if ((d.stems || []).length) {
      availableStems = d.stems;
      populateAudioSources();
    }
  } catch { /* ignore */ }
}

document.getElementById('separateStems').addEventListener('click', separateStems);
document.getElementById('audioSource').addEventListener('change', async e => {
  audioSourceName = e.target.value;
  if (!selectedJob) return;
  // Re-decode the chosen source; keep the playhead where it was.
  const at = currentPlayheadT;
  const wasPlaying = audioIsPlaying();
  stopPlayback();
  await decodeWaveform(selectedJob.id);
  audioSeek(at);
  if (wasPlaying) audioPlay();
});

function loadCoverArt(j) {
  if (capaResultsFor !== j.id) {
    capaResultsFor = j.id;
    capaCandidates = [];
    document.getElementById('capaResults').replaceChildren();
    document.getElementById('capaSearchInfo').textContent = '';
    document.getElementById('capaYoutube').value = j.youtube_video ? `https://youtu.be/${j.youtube_video}` : '';
  }
  const img = document.getElementById('coverArtPreview');
  const info = document.getElementById('coverArtInfo');
  if (j.cover_art) {
    img.src = `/jobs/${j.id}/cover?t=${Date.now()}`;
    img.hidden = false;
    info.textContent = T('capa carregada — substitui o ficheiro para alterar.');
  } else {
    img.hidden = true;
    img.src = '';
    info.textContent = T('sem capa.');
  }
}

async function uploadProjectCover(file) {
  if (!selectedJob || !file) return false;
  const fd = new FormData();
  fd.append('file', file);
  const b = await fetchOrToast(`/jobs/${selectedJob.id}/cover`, { method: 'POST', body: fd });
  if (!b) return false;
  selectedJob.cover_art = b.cover_art;
  loadCoverArt(selectedJob);
  toast(T('Capa carregada — "Aplicar e reconstruir" para a incluir no bundle.'), 'ok');
  return true;
}
document.getElementById('coverArtFile').addEventListener('change', async ev => {
  if (await uploadProjectCover(ev.target.files[0])) ev.target.value = '';
});

// ── A cover from anywhere else: Google Images, a pasted link, a pasted image ──
// The search opens in the browser (nothing is asked of Google from here); the
// image the user finds comes back as its address or the image itself. An
// address goes through /cover/fetch-link (public sites only, checked by the
// server) and every route ends in the ordinary cover file: the wizard's input
// or the Capa page's upload, so nothing downstream knows the difference.
function coverSearchUrl(artist, name) {
  const q = [artist, name, 'album cover'].map(s => (s || '').trim()).filter(Boolean).join(' ');
  return `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(q)}`;
}
async function fetchCoverLink(url) {
  const r = await fetch('/cover/fetch-link', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }),
  });
  if (!r.ok) {
    let detail = '';
    try { detail = (await r.json()).detail; } catch { /* not JSON */ }
    throw new Error(detail || T('não consegui descarregar a imagem'));
  }
  const blob = await r.blob();
  const ext = blob.type === 'image/png' ? 'png' : 'jpg';
  return new File([blob], `capa.${ext}`, { type: blob.type });
}
// A pasted or dropped image the cover upload takes as it is (JPEG/PNG), or
// one the server first turns into a PNG.
async function coverFileFrom(file) {
  if (file.type === 'image/png' || file.type === 'image/jpeg') return file;
  const dataUrl = await new Promise((ok, fail) => {
    const rd = new FileReader();
    rd.onload = () => ok(rd.result);
    rd.onerror = () => fail(rd.error);
    rd.readAsDataURL(file);
  });
  return fetchCoverLink(dataUrl);
}
function setWizardCoverFile(file) {
  const inp = document.getElementById('wzCoverFile');
  const dt = new DataTransfer();
  dt.items.add(file);
  inp.files = dt.files;
  inp.dispatchEvent(new Event('change'));
}
async function useCoverFile(where, file) {
  const info = document.getElementById(where === 'wz' ? 'wzCoverLinkInfo' : 'capaCoverLinkInfo');
  if (where === 'wz') {
    setWizardCoverFile(file);
    info.textContent = T('Imagem pronta — vai ser a capa do projeto.');
  } else if (await uploadProjectCover(file)) {
    info.textContent = T('Capa carregada — "Aplicar e reconstruir" para a incluir no bundle.');
  }
}
function wireCoverElsewhere(where, names) {
  document.getElementById(`${where}CoverGoogle`).addEventListener('click', () => {
    const { artist, name } = names();
    if (!artist && !name) { toast(T('Escreve o título e a banda primeiro.')); return; }
    window.open(coverSearchUrl(artist, name), '_blank', 'noopener');
  });
  const field = document.getElementById(`${where}CoverLink`);
  const btn = document.getElementById(`${where}CoverLinkBtn`);
  const info = document.getElementById(`${where}CoverLinkInfo`);
  const go = async () => {
    const url = field.value.trim();
    if (!url) { toast(T('Cola o link da imagem.')); return; }
    btn.disabled = true;
    info.textContent = T('a descarregar a imagem…');
    try {
      await useCoverFile(where, await fetchCoverLink(url));
      field.value = '';
    } catch (err) {
      info.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  };
  btn.addEventListener('click', go);
  field.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
}
wireCoverElsewhere('wz', () => {
  const form = document.getElementById('gpJobForm');
  const v = n => form.querySelector(`input[name=${n}]`).value.trim();
  return { artist: v('artist'), name: v('album') || v('title') };
});
wireCoverElsewhere('capa', () => ({
  artist: (selectedJob && selectedJob.artist) || '',
  name: (selectedJob && (selectedJob.album || selectedJob.title)) || '',
}));
// An image pasted (Ctrl+V) while the wizard's step 4 or the Capa page is on
// screen becomes the cover; text pastes are left alone.
document.addEventListener('paste', async e => {
  const file = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/'));
  if (!file) return;
  const wzOpen = !document.getElementById('newJobOverlay').hidden && wizardStep === 4;
  const capaOpen = !document.getElementById('detailOverlay').hidden
    && !document.getElementById('sectionCapa').hidden;
  const where = wzOpen ? 'wz' : capaOpen ? 'capa' : null;
  if (!where) return;
  e.preventDefault();
  const info = document.getElementById(`${where}CoverLinkInfo`);
  try {
    await useCoverFile(where, await coverFileFrom(file));
    if (where === 'wz') info.textContent = T('Imagem colada — vai ser a capa do projeto.');
  } catch (err) {
    info.textContent = err.message;
  }
});

// ── Album, year and cover lookup (wizard step 4 + the Capa page) ──────────────
// /album-lookup asks iTunes and MusicBrainz/Cover Art Archive by title + band
// and returns candidates; the USER picks one — nothing is filled from a guess
// they cannot see. Each card shows the matched track and the source, so a
// wrong match (a cover version, a compilation) is visible before it is used.
const ALBUM_KIND = { album: T('álbum'), ep: 'EP', single: 'single', compilation: T('compilação') };
const ALBUM_SOURCE = { itunes: 'iTunes', musicbrainz: 'MusicBrainz', youtube: 'YouTube' };

// ``youtube``: the id of the song's video, whose thumbnail is added to the list
// (album_lookup.youtube_candidate) — on its own when the title/band are missing.
async function lookupAlbums(title, artist, youtube) {
  let q = `title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`;
  if (youtube) q += `&youtube=${encodeURIComponent(youtube)}`;
  const r = await getJSON(`/album-lookup?${q}`);
  lastAlbumLookup = r;
  return r.candidates || [];
}
let lastAlbumLookup = null;

// Said when a search comes back empty: WHAT was searched (the main artist,
// without the featuring credit) and why a real answer can be "nothing" — a
// fan remix, a cover or an AI-made song is simply not in these catalogues.
function albumNothingFound() {
  const r = lastAlbumLookup || {};
  const what = r.searched_title ? T('"{title}" de {artist}', { title: r.searched_title, artist: r.searched_artist }) : T('este título e banda');
  const down = (r.failures || []).length
    ? T(' (não consegui perguntar a {services}.)', { services: r.failures.map(f => f.split(':')[0]).join(', ') }) : '';
  return T('Nada encontrado para {what} no iTunes nem no MusicBrainz{down}. Remixes de fãs, versões e músicas feitas por IA não estão nestes catálogos — corrige o título/banda e procura de novo, ou carrega a capa à mão.',
    { what, down });
}

// Build the grid with DOM calls, not innerHTML: the URLs and names come from
// third-party services.
function renderAlbumGrid(el, candidates, selected, onPick, { withNone = false } = {}) {
  el.replaceChildren();
  const card = (idx, artChild, title, lines) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'album-card' + (idx === selected ? ' selected' : '');
    b.dataset.idx = String(idx);
    const art = document.createElement('div');
    art.className = 'album-art';
    art.append(artChild);
    const t = document.createElement('b');
    t.textContent = title;
    b.append(art, t);
    for (const line of lines) {
      const s = document.createElement('span');
      s.textContent = line;
      b.append(s);
    }
    b.addEventListener('click', () => onPick(idx));
    el.append(b);
    return b;
  };
  const placeholder = name => {
    const d = document.createElement('div');
    d.innerHTML = icon(name);
    return d.firstElementChild;
  };
  candidates.forEach((c, i) => {
    let art = placeholder('image');
    if (c.thumb_url) {
      art = document.createElement('img');
      art.alt = '';
      art.loading = 'lazy';
      art.src = c.thumb_url;
      // No cover at that address (common on the Cover Art Archive): say so on
      // the card instead of showing a broken image.
      art.addEventListener('error', () => {
        c.cover_broken = true;
        art.replaceWith(placeholder('image'));
      });
    }
    if (c.source === 'youtube') {
      card(i, art, T('Imagem do vídeo do YouTube'), [T('cortada ao centro, em quadrado'), 'YouTube']);
      return;
    }
    const meta = [c.year, ALBUM_KIND[c.kind] || c.kind].filter(Boolean).join(' · ');
    card(i, art, c.album, [meta, `"${c.track}" · ${ALBUM_SOURCE[c.source] || c.source}`]);
  });
  if (withNone && candidates.length)
    card(-1, placeholder('x'), T('Sem capa'), [T('não usar nenhuma imagem')]);
}

// The song's YouTube video as the wizard knows it: the link in step 3's "Não
// tens o áudio?" (where a Songsterr video and a GP8 file's YouTube audio are
// written too), else the Songsterr video whose times are in use.
function wizardYoutubeVideo() {
  const v = songsterrChosenVideo();
  return youtubeVideoId(document.getElementById('ytLink').value) || (v && v.video_id) || '';
}

// What a search found, said honestly when the only card is the video's image.
function albumResultsLine(candidates, found) {
  const albums = candidates.filter(c => c.source !== 'youtube').length;
  if (albums) return found;
  return albumNothingFound() + ' ' + T('Fica a imagem do vídeo do YouTube.');
}

// Wizard step 4: searched once automatically on arrival (title and band are
// normally already there from the GP file), again on demand.
let wzAlbumCandidates = [];
let wzAlbumPick = null;          // index into wzAlbumCandidates, -1 = no cover
let wzAlbumAutoDone = false;

function resetWizardAlbum() {
  wzAlbumCandidates = [];
  wzAlbumPick = null;
  wzAlbumAutoDone = false;
  document.getElementById('wzAlbumResults').replaceChildren();
  document.getElementById('wzAlbumInfo').textContent = '';
  document.getElementById('wzCoverUrl').value = '';
}

// A card and an image from the computer are two answers to one question:
// choosing one drops the other (the server also lets the file win).
function clearWizardCoverFile() {
  const inp = document.getElementById('wzCoverFile');
  if (!inp.files.length) return;
  inp.value = '';
  inp.dispatchEvent(new Event('change'));
}
document.getElementById('wzCoverFile').addEventListener('change', ev => {
  if (!ev.target.files.length) return;
  wzAlbumPick = null;
  document.getElementById('wzCoverUrl').value = '';
  renderAlbumGrid(document.getElementById('wzAlbumResults'), wzAlbumCandidates, null,
    i => pickWizardAlbum(i), { withNone: true });
});

function pickWizardAlbum(idx, { fillEmptyOnly = false } = {}) {
  const form = document.getElementById('gpJobForm');
  clearWizardCoverFile();
  wzAlbumPick = idx;
  const c = wzAlbumCandidates[idx];
  document.getElementById('wzCoverUrl').value = c && c.cover_url ? c.cover_url : '';
  if (c && c.album) {  // a video's image brings no album or year
    const album = form.querySelector('input[name=album]');
    const year = form.querySelector('input[name=year]');
    if (!fillEmptyOnly || !album.value.trim()) album.value = c.album;
    if (c.year && (!fillEmptyOnly || !year.value.trim())) year.value = String(c.year);
  }
  renderAlbumGrid(document.getElementById('wzAlbumResults'), wzAlbumCandidates, idx,
    i => pickWizardAlbum(i), { withNone: true });
}

async function searchWizardAlbum() {
  const form = document.getElementById('gpJobForm');
  const title = form.querySelector('input[name=title]').value.trim();
  const artist = form.querySelector('input[name=artist]').value.trim();
  const info = document.getElementById('wzAlbumInfo');
  const video = wizardYoutubeVideo();
  if ((!title || !artist) && !video) { info.textContent = T('Preenche o título e a banda para procurar.'); return; }
  const btn = document.getElementById('wzAlbumSearch');
  btn.disabled = true;
  info.textContent = T('A procurar…');
  try {
    wzAlbumCandidates = await lookupAlbums(title, artist, video);
  } catch (err) {
    wzAlbumCandidates = [];
    info.textContent = T('Não consegui procurar agora ({msg}). Podes preencher à mão.', { msg: err.message });
    document.getElementById('wzAlbumResults').replaceChildren();
    return;
  } finally {
    btn.disabled = false;
  }
  if (!wzAlbumCandidates.length) {
    info.textContent = albumNothingFound();
    document.getElementById('wzAlbumResults').replaceChildren();
    document.getElementById('wzCoverUrl').value = '';
    return;
  }
  info.textContent = albumResultsLine(wzAlbumCandidates, T('{n} resultado(s) — escolhe o álbum e a capa certos.', { n: wzAlbumCandidates.length }));
  // Preselect the best guess but never overwrite what the user (or the GP
  // file) already typed; clicking a card is an explicit choice and does.
  // An image already chosen from the computer stays the cover.
  if (document.getElementById('wzCoverFile').files.length) {
    renderAlbumGrid(document.getElementById('wzAlbumResults'), wzAlbumCandidates, null,
      i => pickWizardAlbum(i), { withNone: true });
    return;
  }
  pickWizardAlbum(0, { fillEmptyOnly: true });
}
document.getElementById('wzAlbumSearch').addEventListener('click', searchWizardAlbum);

function maybeAutoAlbumSearch() {
  if (wzAlbumAutoDone) return;
  wzAlbumAutoDone = true;
  searchWizardAlbum();
}

// Wizard step 4: synced lyrics from LRCLIB, chosen BEFORE the project exists,
// so the first build already carries them. The chosen LRC text goes to
// /jobs/gp as ``lyrics_lrc`` — stored exactly like an uploaded LRC file (which
// still wins). The best synced result is preselected unless the GP file brings
// its own lyrics (an LRC would replace them) or an LRC file was chosen.
let wzLyricsCandidates = [];
let wzLyricsPick = -1;           // index into wzLyricsCandidates, -1 = none
let wzLyricsAutoDone = false;
let wzGpHasLyrics = false;       // set from /gp/inspect
// /pdf/import's estimated_bars (track index → bars whose rhythm the converter
// estimated), handed to /jobs/gp so the viewer can offer them for review.
let wzEstimatedBars = {};
let wzRecordingS = null;         // the chosen audio file's length, when known

function resetWizardLyrics() {
  wzLyricsCandidates = [];
  wzLyricsPick = -1;
  wzLyricsAutoDone = false;
  wzRecordingS = null;
  document.getElementById('wzLyricsResults').replaceChildren();
  document.getElementById('wzLyricsInfo').textContent = '';
  document.getElementById('wzLyricsLrc').value = '';
}

function wizardLrcFileChosen() {
  const f = document.querySelector('#gpJobForm input[name=lrc]');
  return !!(f && f.files && f.files.length);
}

function renderWizardLyrics() {
  const el = document.getElementById('wzLyricsResults');
  el.replaceChildren();
  wzLyricsCandidates.forEach((c, i) => {
    const card = document.createElement('div');
    card.className = 'lyr-card' + (i === wzLyricsPick ? ' picked' : '');
    const acts = document.createElement('div');
    acts.className = 'lyr-acts';
    if (c.synced) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = i === wzLyricsPick ? '' : 'secondary';
      b.textContent = i === wzLyricsPick ? T('Escolhida ✓') : T('Usar');
      b.addEventListener('click', () => pickWizardLyrics(i === wzLyricsPick ? -1 : i));
      acts.append(b);
    } else {
      const note = document.createElement('span');
      note.className = 'meta';
      note.textContent = c.plain ? T('sem tempos — sincroniza-a depois na página Letra') : '';
      acts.append(note);
    }
    card.append(lyricsCardBody(c, wzRecordingS), acts);
    el.append(card);
  });
}

function pickWizardLyrics(idx) {
  const c = wzLyricsCandidates[idx];
  wzLyricsPick = c && c.synced ? idx : -1;
  document.getElementById('wzLyricsLrc').value = wzLyricsPick >= 0 ? c.synced : '';
  const info = document.getElementById('wzLyricsInfo');
  if (wzLyricsPick < 0) info.textContent = T('Sem letra do LRCLIB — podes procurá-la depois na página Letra.');
  else if (wizardLrcFileChosen()) info.textContent = T('Escolheste também um ficheiro LRC: é esse que vai ser usado.');
  else info.textContent = T('Vai ser usada a letra de "{track}" ({album}). Os tempos são os da gravação original: ajusta-os depois na página Letra se a tua versão tiver outra introdução.',
    { track: c.track, album: c.album || 'LRCLIB' });
  renderWizardLyrics();
}

// Length of an audio file picked in step 3, read by the browser itself.
function audioFileDuration(file) {
  return new Promise(resolve => {
    if (!file) { resolve(null); return; }
    const url = URL.createObjectURL(file);
    const el = new Audio();
    const done = v => { URL.revokeObjectURL(url); resolve(v); };
    el.preload = 'metadata';
    el.onloadedmetadata = () => done(Number.isFinite(el.duration) ? el.duration : null);
    el.onerror = () => done(null);
    setTimeout(() => done(null), 4000);
    el.src = url;
  });
}

async function searchWizardLyrics() {
  const form = document.getElementById('gpJobForm');
  const title = form.querySelector('input[name=title]').value.trim();
  const artist = form.querySelector('input[name=artist]').value.trim();
  const info = document.getElementById('wzLyricsInfo');
  if (!title || !artist) { info.textContent = T('Preenche o título e a banda para procurar.'); return; }
  const btn = document.getElementById('wzLyricsSearch');
  btn.disabled = true;
  info.textContent = T('A procurar…');
  const audio = form.querySelector('input[name=audio]');
  try {
    // Inside the try: a recording the browser cannot read must not leave the
    // button disabled for good (the finally re-enables it).
    wzRecordingS = await audioFileDuration(audio && audio.files && audio.files[0]);
    const q = `title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`
      + (wzRecordingS ? `&duration=${wzRecordingS.toFixed(1)}` : '');
    const r = await getJSON(`/lyrics-lookup?${q}`);
    wzLyricsCandidates = r.candidates || [];
    if (!wzLyricsCandidates.length) {
      pickWizardLyrics(-1);
      info.textContent = T('Nada encontrado no LRCLIB para "{title}" de {artist}. Podes carregar um LRC abaixo, ou tratar da letra depois de criar.',
        { title: r.searched_title, artist: r.searched_artist });
      return;
    }
  } catch (err) {
    wzLyricsCandidates = [];
    info.textContent = T('Não consegui procurar agora ({msg}). Podes tratar da letra depois de criar.', { msg: err.message });
    renderWizardLyrics();
    return;
  } finally {
    btn.disabled = false;
  }
  const best = wzLyricsCandidates.findIndex(c => c.synced);
  if (best >= 0 && !wzGpHasLyrics && !wizardLrcFileChosen()) {
    pickWizardLyrics(best);
  } else {
    wzLyricsPick = -1;
    document.getElementById('wzLyricsLrc').value = '';
    info.textContent = T('{n} resultado(s) no LRCLIB.', { n: wzLyricsCandidates.length }) + ' '
      + (wzGpHasLyrics ? T('A pauta já traz letra — escolhe uma daqui só se a quiseres substituir por esta, com tempos.')
        : best < 0 ? T('Nenhuma tem tempos — sincroniza-a depois na página Letra.') : T('Escolhe a versão da tua gravação.'));
    renderWizardLyrics();
  }
}
document.getElementById('wzLyricsSearch').addEventListener('click', searchWizardLyrics);
document.querySelector('#gpJobForm input[name=lrc]').addEventListener('change', () => {
  if (wzLyricsPick >= 0) pickWizardLyrics(wzLyricsPick);  // refresh which one will be used
});

function maybeAutoLyricsSearch() {
  if (wzLyricsAutoDone) return;
  wzLyricsAutoDone = true;
  searchWizardLyrics();
}

// Capa page: the same candidates, applied to an existing project.
let capaCandidates = [];
let capaResultsFor = null;   // results belong to one project

async function applyCapaCandidate(idx) {
  const c = capaCandidates[idx];
  if (!selectedJob || !c) return;
  renderAlbumGrid(document.getElementById('capaResults'), capaCandidates, idx, applyCapaCandidate);
  const info = document.getElementById('capaSearchInfo');
  const done = [];
  try {
    if (c.cover_url && !c.cover_broken) {
      info.textContent = T('A descarregar a capa…');
      const b = await getJSON(`/jobs/${selectedJob.id}/cover-from-url`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: c.cover_url }),
      });
      selectedJob.cover_art = b.cover_art;
      loadCoverArt(selectedJob);
      done.push(T('capa'));
    }
    if (document.getElementById('capaFillMeta').checked && c.album) {
      const j = await getJSON(`/jobs/${selectedJob.id}/metadata`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: selectedJob.title, artist: selectedJob.artist,
          album: c.album, year: c.year ?? selectedJob.year ?? null,
        }),
      });
      Object.assign(selectedJob, { album: j.album, year: j.year });
      renderDetailHead(selectedJob);
      refreshJobs();
      done.push(T('álbum e ano'));
    }
  } catch (err) {
    info.textContent = T('Não foi possível: {msg}', { msg: err.message });
    toast(T('Não foi possível aplicar: {msg}', { msg: err.message }));
    return;
  }
  info.textContent = done.length ? T('Aplicado: {what}.', { what: done.join(' + ') }) : T('Esse resultado não tem capa.');
  if (done.length) toast(T('Aplicado — "Aplicar e reconstruir" para o incluir no bundle.'), 'ok');
}

// The Capa page's video: a link typed there, else the one the project was
// created with (JobOut.youtube_video).
function capaYoutubeVideo() {
  const typed = document.getElementById('capaYoutube').value.trim();
  if (typed) return youtubeVideoId(typed) || '';
  return (selectedJob && selectedJob.youtube_video) || '';
}

document.getElementById('capaSearch').addEventListener('click', async () => {
  if (!selectedJob) return;
  const typed = document.getElementById('capaYoutube').value.trim();
  if (typed && !youtubeVideoId(typed)) { toast(T('Esse link não é de um vídeo do YouTube.')); return; }
  const info = document.getElementById('capaSearchInfo');
  const grid = document.getElementById('capaResults');
  const btn = document.getElementById('capaSearch');
  btn.disabled = true;
  info.textContent = T('A procurar…');
  try {
    capaCandidates = await lookupAlbums(selectedJob.title || '', selectedJob.artist || '', capaYoutubeVideo());
  } catch (err) {
    capaCandidates = [];
    grid.replaceChildren();
    info.textContent = T('Não consegui procurar agora ({msg}).', { msg: err.message });
    return;
  } finally {
    btn.disabled = false;
  }
  info.textContent = capaCandidates.length
    ? albumResultsLine(capaCandidates, T('{n} resultado(s) — clica no certo para o aplicar.', { n: capaCandidates.length }))
    : albumNothingFound();
  renderAlbumGrid(grid, capaCandidates, null, applyCapaCandidate);
});

document.getElementById('addLyricRow').addEventListener('click', () => {
  // Store the un-padded recording-clock time (the playhead is in padded display
  // time), so a new word lands under the cursor and round-trips through rebuild.
  lyricsEvents.push({
    time: Math.max(0, currentPlayheadT - leadInBuilt), length: 0.5, lyric: '', lineBreak: false,
  });
  renderLyricsRows();
});

document.getElementById('sortLyrics').addEventListener('click', () => {
  lyricsEvents.sort((a, b) => a.time - b.time);
  renderLyricsRows();
});

document.getElementById('exportLrc').addEventListener('click', () => {
  if (!lyricsEvents.length) { toast(T('Sem letras para exportar.')); return; }
  const sorted = [...lyricsEvents].sort((a, b) => a.time - b.time);
  let lines = [];
  let currentLine = [];
  for (const e of sorted) {
    const word = e.lyric.trim();
    if (!word) continue;
    if (!currentLine.length) currentLine = [e];
    else currentLine.push(e);
    if (e.lineBreak) {
      const text = currentLine.map(w => w.lyric.trim()).join(' ');
      lines.push(`${lrcTag(currentLine[0].time)}${text}`);
      currentLine = [];
    }
  }
  if (currentLine.length) {
    const text = currentLine.map(w => w.lyric.trim()).join(' ');
    lines.push(`${lrcTag(currentLine[0].time)}${text}`);
  }
  const lrc = lines.join('\n') + '\n';
  const blob = new Blob([lrc], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  const title = selectedJob ? (selectedJob.title || 'lyrics') : 'lyrics';
  a.download = `${title}.lrc`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast(T('LRC exportado.'), 'ok');
});

function updatePendingChangesInfo() {
  const el = document.getElementById('pendingChangesInfo');
  if (!el) return;
  const parts = [];
  const builtOffset = selectedJob ? (selectedJob.offset_s || 0) : 0;
  if (Math.abs(offsetLive - builtOffset) > 0.01) parts.push(T('offset'));
  if (Math.abs(tempoScaleLive - builtScale) > 0.001) parts.push(T('andamento'));
  if (Math.abs(centOffsetLive - centOffsetBuilt) > 0.05) parts.push(T('desvio da afinação'));
  if (selectedJob && isGpJob()) {
    const end = parseFloat(document.getElementById('songEndS').value) || 0;
    if (Math.abs(end - (selectedJob.song_end_s || 0)) > 0.0005) parts.push(T('fim da música'));
  }
  if (selectedJob && isGpJob() && document.getElementById('backingSel').value !== (selectedJob.backing_without || '')) {
    parts.push(T('gravação'));
  }
  if (selectedJob && isGpJob() && document.getElementById('arpChk').checked !== (selectedJob.broken_chords !== false)) {
    parts.push(T('arpejos no jogo'));
  }
  if (syncAnchors.length) parts.push(T('{n} ponto(s) de correção', { n: syncAnchors.length }));
  if (JSON.stringify(noteOverridesByKind) !== noteOverridesBuilt) parts.push(T('edições de notas'));
  if (JSON.stringify(fhpByKind) !== fhpBuilt) parts.push(T('posições da mão'));
  if (JSON.stringify(serializeLyrics()) !== lyricsBuilt) parts.push(T('letra'));
  el.textContent = parts.length ? T('Pendente: {changes}', { changes: parts.join(', ') }) : '';
  notePendingChange();
}

// ── Undo / redo of the pending edits ─────────────────────────────────────────
// One snapshot holds everything "Aplicar e reconstruir" would send — every
// chart's tempo and corrections, the note edits, the lyric rows, the sections,
// the tones, the build options — as plain data. An edit anywhere ends up
// calling notePendingChange (updatePendingChangesInfo, showArr and the tone,
// section and lyric panels' render do); 400 ms after the last one the state is
// compared with the newest snapshot and, when it differs, becomes a new step.
// Undo/redo restore a whole snapshot, so a step is whatever the user did
// between two pauses — a drag, a tempo change, a word typed — on any page.
const HIST_MAX = 100;
let pendingHist = [];        // JSON snapshots, oldest first
let pendingHistAt = -1;      // the one on screen
let pendingHistJob = null;   // the project version they belong to
let pendingTimer = null;
let restoringPending = false;
let pendingBase = null;      // the version as built: what a draft is compared with

function pendingSnapshot() {
  stashToneSet();  // the chart on screen's tone set back in its place
  const tempo = {};
  for (const a of arrangements) {
    const live = a.kind === currentKind() ? tempoScaleLive : tempoScaleByKind[a.kind];
    if (live != null && Math.abs(live - (a.tempo_scale || 1)) > 1e-4) tempo[a.kind] = live;
  }
  const anchors = {};
  for (const [kind, list] of Object.entries(syncAnchorsByKind)) {
    if (list.length) anchors[kind] = list.map(pt => pt.slice());
  }
  const auto = {};  // which of them the automatic sync placed
  for (const [kind, list] of Object.entries(anchors)) {
    const own = list.map(([o]) => o).filter(o => isAutoPlaced(kind, o));
    if (own.length) auto[kind] = own;
  }
  return {
    offset: offsetLive,
    cents: centOffsetLive,
    leadIn: document.getElementById('leadInS').value,
    songEnd: document.getElementById('songEndS').value,
    mutes: document.getElementById('muteChk').checked,
    dd: document.getElementById('ddChk').checked,
    arps: document.getElementById('arpChk').checked,
    smooth: document.getElementById('smoothBarChk').checked,
    backing: document.getElementById('backingSel').value,
    tempo, anchors, auto,
    notes: JSON.parse(JSON.stringify(noteOverridesByKind)),
    fhp: JSON.parse(JSON.stringify(fhpByKind)),
    lyrics: lyricsEvents.map(r => ({ time: r.time, length: r.length, lyric: r.lyric, lineBreak: !!r.lineBreak })),
    lyricsBackToScore, lyricsFollowChart,
    sections: songSections.map(x => ({ time: x.time, name: x.name })),
    sectionsTouched,
    tones: JSON.parse(JSON.stringify({ jobTones, songToneSet, toneSetByKind, tonesPerTrack })),
  };
}

function restorePending(snap) {
  if (tapState && tapState.mode === 'attacks') finishMarkedRun();  // kept: the marked attacks are not a pending edit
  tapState = null;  // an undo while marking ends the marking
  renderTapUi();
  restoringPending = true;
  try {
    offsetLive = snap.offset;
    setCentOffsetLive(snap.cents);
    document.getElementById('leadInS').value = snap.leadIn;
    document.getElementById('songEndS').value = snap.songEnd || '';
    document.getElementById('muteChk').checked = snap.mutes;
    document.getElementById('ddChk').checked = snap.dd;
    document.getElementById('arpChk').checked = snap.arps !== false;
    document.getElementById('smoothBarChk').checked = !!snap.smooth;
    const bsel = document.getElementById('backingSel');
    if (bsel && [...bsel.options].some(o => o.value === (snap.backing || ''))) bsel.value = snap.backing || '';
    renderBackingInfo();
    tempoScaleByKind = { ...snap.tempo };
    syncAnchorsByKind = {};
    autoPlacedByKind = JSON.parse(JSON.stringify(snap.auto || {}));
    for (const [kind, list] of Object.entries(snap.anchors)) syncAnchorsByKind[kind] = list.map(pt => pt.slice());
    const a = arrangements[currentArr];
    if (a) {
      tempoScaleLive = (a.kind in tempoScaleByKind) ? tempoScaleByKind[a.kind] : builtScale;
      syncAnchors = syncAnchorsByKind[a.kind] || (syncAnchorsByKind[a.kind] = []);
      updateTempoControls();
    }
    noteOverridesByKind = JSON.parse(JSON.stringify(snap.notes));
    noteDeleteUndo = null;  // its record describes a state that is no longer on screen
    fhpByKind = JSON.parse(JSON.stringify(snap.fhp || {}));
    closeFhpPopup();
    lyricsEvents = snap.lyrics.map(r => ({ ...r }));
    lyricSelected = null;
    lyricsBackToScore = snap.lyricsBackToScore;
    setLyricsFollowChart(snap.lyricsFollowChart);
    songSections = snap.sections.map(x => ({ ...x }));
    sectionsTouched = snap.sectionsTouched;
    const t = JSON.parse(JSON.stringify(snap.tones));
    jobTones = t.jobTones; songToneSet = t.songToneSet; toneSetByKind = t.toneSetByKind;
    tonesPerTrack = t.tonesPerTrack;
    toneSetKind = null;
    toneSetToGlobals(songToneSet);
    switchToneSet();
    // The rows and the other charts already carry what the snapshot's sync
    // did to them: nothing may carry them again.
    resetMainFollow();
    resetLyricFollow();
    renderTonePanel();
    renderSectionsList();
    renderLyricsRows();
    renderAnchorsList();
    if (arrangements.length) showArr(currentArr);
    updatePendingChangesInfo();
  } finally {
    restoringPending = false;
  }
}

function notePendingChange() {
  if (restoringPending || !selectedJob || pendingHistJob !== selectedJob.id) return;
  clearTimeout(pendingTimer);
  pendingTimer = setTimeout(recordPending, 400);
}

function recordPending() {
  clearTimeout(pendingTimer);
  pendingTimer = null;
  if (restoringPending || !selectedJob || pendingHistJob !== selectedJob.id) return;
  if (tapState) return;  // a run of taps is recorded once, when it ends
  const snap = JSON.stringify(pendingSnapshot());
  if (snap === pendingHist[pendingHistAt]) return;
  pendingHist = pendingHist.slice(0, pendingHistAt + 1);
  pendingHist.push(snap);
  if (pendingHist.length > HIST_MAX) pendingHist.shift();
  pendingHistAt = pendingHist.length - 1;
  updateUndoButtons();
  saveDraft();
}

// ── Autosave: the pending edits survive closing the app ──────────────────────
// The snapshot on screen is kept in localStorage per project VERSION (a rebuild
// is a new version, built with them), so closing the tab, the app or the
// machine before "Aplicar e reconstruir" does not lose an afternoon of
// corrections. Reopening that version offers them back. Only this browser
// keeps them; nothing reaches the server until the rebuild.
const DRAFT_PREFIX = 'rf-draft:';
const DRAFT_MAX = 20;
function saveDraft() {
  if (!pendingHistJob || pendingHistAt < 0) return;
  const key = DRAFT_PREFIX + pendingHistJob;
  const snap = pendingHist[pendingHistAt];
  try {
    if (snap === pendingBase) { localStorage.removeItem(key); return; }
    localStorage.setItem(key, JSON.stringify({ t: Date.now(), snap }));
    pruneDrafts();
  } catch { /* no storage, or full: the edits simply are not kept */ }
}
function dropDraft(jobId) {
  try { localStorage.removeItem(DRAFT_PREFIX + jobId); } catch { /* no storage */ }
}
function pruneDrafts() {
  const drafts = [];
  for (let k = 0; k < localStorage.length; k++) {
    const key = localStorage.key(k);
    if (!key || !key.startsWith(DRAFT_PREFIX)) continue;
    let t = 0;
    try { t = JSON.parse(localStorage.getItem(key)).t || 0; } catch { /* unreadable: oldest */ }
    drafts.push([t, key]);
  }
  drafts.sort((a, b) => b[0] - a[0]);
  for (const [, key] of drafts.slice(DRAFT_MAX)) localStorage.removeItem(key);
}
async function offerDraft(jobId) {
  let draft = null;
  try { draft = JSON.parse(localStorage.getItem(DRAFT_PREFIX + jobId) || 'null'); } catch { /* unreadable */ }
  if (!draft || !draft.snap || draft.snap === pendingBase) return;
  const when = new Date(draft.t || Date.now()).toLocaleString(document.documentElement.lang || undefined);
  const yes = await confirmModal(T('Este projeto tem alterações por aplicar, guardadas automaticamente em {when}. Recuperá-las?', { when }));
  if (!selectedJob || selectedJob.id !== jobId || pendingHistJob !== jobId) return;
  if (!yes) { dropDraft(jobId); return; }
  try {
    restorePending(JSON.parse(draft.snap));
  } catch {
    toast(T('Não foi possível recuperar as alterações guardadas.'));
    dropDraft(jobId);
    return;
  }
  recordPending();  // a step of its own: undo goes back to the version as built
  toast(T('Alterações recuperadas — "Aplicar e reconstruir" para as guardar no projeto.'), 'ok');
}

// Called once a project version's charts, lyrics and tones are all loaded:
// what is on screen then is the first step, the one undo stops at.
function startPendingHistory() {
  clearTimeout(pendingTimer);
  pendingTimer = null;
  pendingHistJob = selectedJob ? selectedJob.id : null;
  pendingHist = pendingHistJob ? [JSON.stringify(pendingSnapshot())] : [];
  pendingHistAt = pendingHist.length - 1;
  pendingBase = pendingHist[0] || null;
  updateUndoButtons();
  if (pendingHistJob) offerDraft(pendingHistJob);
}
function stopPendingHistory() {
  clearTimeout(pendingTimer);
  pendingTimer = null;
  pendingHistJob = null;
  pendingHist = [];
  pendingHistAt = -1;
  pendingBase = null;
  updateUndoButtons();
}

function undoPending() {
  if (pendingTimer) recordPending();  // an edit not yet recorded is the step to undo
  if (pendingHistAt <= 0) return;
  pendingHistAt--;
  restorePending(JSON.parse(pendingHist[pendingHistAt]));
  updateUndoButtons();
  saveDraft();
}
function redoPending() {
  if (pendingTimer) recordPending();
  if (pendingHistAt >= pendingHist.length - 1) return;
  pendingHistAt++;
  restorePending(JSON.parse(pendingHist[pendingHistAt]));
  updateUndoButtons();
  saveDraft();
}
function updateUndoButtons() {
  const u = document.getElementById('undoBtn'), r = document.getElementById('redoBtn');
  if (u) u.disabled = pendingHistAt <= 0;
  if (r) r.disabled = pendingHistAt < 0 || pendingHistAt >= pendingHist.length - 1;
}
document.getElementById('undoBtn').addEventListener('click', undoPending);
document.getElementById('redoBtn').addEventListener('click', redoPending);
for (const id of ['leadInS', 'songEndS', 'muteChk', 'ddChk', 'arpChk', 'smoothBarChk', 'backingSel'])
  document.getElementById(id).addEventListener('change', () => { updatePendingChangesInfo(); notePendingChange(); });
// "Fim da música": seconds of the recording file, the clock the lyrics use
// (the playhead minus the built intro silence). Empty = the recording's end.
document.getElementById('songEndCursor').addEventListener('click', () => {
  document.getElementById('songEndS').value = Math.max(0, currentPlayheadT - leadInBuilt).toFixed(3);
  updatePendingChangesInfo();
  notePendingChange();
});
document.getElementById('songEndClear').addEventListener('click', () => {
  document.getElementById('songEndS').value = '';
  updatePendingChangesInfo();
  notePendingChange();
});
// Ctrl+Z / Ctrl+Shift+Z (or Ctrl+Y) on every page of an open project. Inside a
// text field they stay the field's own undo; a dialog on top keeps them too.
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const key = e.key.toLowerCase();
  if (key !== 'z' && key !== 'y') return;
  if (typingInField()) return;
  if (!selectedJob || document.getElementById('detailOverlay').hidden) return;
  if (document.querySelector('.modal-overlay:not([hidden]), .settings-view:not([hidden])')) return;
  e.preventDefault();
  if (key === 'y' || e.shiftKey) redoPending(); else undoPending();
});

// Piecewise-linear remap from (chartTime, correctedTime) anchors — JS port of
// gp_pipeline._build_time_warp. A single anchor is a uniform shift applied
// everywhere; with two or more anchors (an excerpt drag), notes outside the
// anchor range are left untouched (identity) — only the excerpt between the
// first and last anchor is rigidly shifted/stretched.
// A time this close outside the first or last correction is on it: a map taken
// back through another lands a hair off, and lost the whole correction there.
// The build does the same (_build_time_warp).
const WARP_EDGE_S = 0.001;
function buildTimeWarp(anchors) {
  if (!anchors.length) return t => t;
  const pts = [...anchors].sort((a, b) => a[0] - b[0]);
  return function (t) {
    if (pts.length === 1) {
      const [x0, y0] = pts[0];
      return t + (y0 - x0);
    }
    if (t < pts[0][0] - WARP_EDGE_S || t > pts[pts.length - 1][0] + WARP_EDGE_S) return t;
    // Binary search for the bracketing pair. This runs for every note, beat,
    // bar and grid point on every redraw AND every playhead frame, so a linear
    // scan made the whole viewer slow down in proportion to how many drift
    // corrections the user had placed — exactly the "fica mais lenta enquanto
    // corrijo" symptom.
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (pts[mid][0] <= t) lo = mid; else hi = mid;
    }
    const [x0, y0] = pts[lo], [x1, y1] = pts[hi];
    if (x1 === x0) return t + (y0 - x0);
    return y0 + (y1 - y0) * (t - x0) / (x1 - x0);
  };
}

// The anchor list (pure) that moves a block of notes — chart origins
// [p.startO, p.endO], the selection's first and last — by p.delta, and nothing
// else: anchors already inside the block move with it, the rest stay, the
// notes just outside it (p.prevO / p.nextO, null when the block reaches that
// end) are pinned where they show now, and both ends of the chart (p.span) are
// pinned so the multi-anchor warp, identity outside its range, keeps every
// other note where it is. Without the pins a pending "Início" (a lone anchor:
// a uniform shift) stopped being one, and the notes between it and the block
// stretched along with the drag.
function planBlockMove(anchors, warp, p) {
  const EPS = 0.05;
  const out = [];
  const put = (o, t) => {
    const i = out.findIndex(([x]) => Math.abs(x - o) < EPS);
    if (i >= 0) out[i] = [o, t]; else out.push([o, t]);
  };
  for (const [o, t] of anchors) {
    put(o, o >= p.startO - EPS && o <= p.endO + EPS ? t + p.delta : t);
  }
  if (p.span) {
    put(p.span[0], warp(p.span[0]) + (p.prevO == null ? p.delta : 0));
    put(p.span[1], warp(p.span[1]) + (p.nextO == null ? p.delta : 0));
  }
  if (p.prevO != null) put(p.prevO, warp(p.prevO));
  if (p.nextO != null) put(p.nextO, warp(p.nextO));
  put(p.startO, warp(p.startO) + p.delta);
  put(p.endO, warp(p.endO) + p.delta);
  return out.sort((x, y) => x[0] - y[0]);
}

// Every note of this chart from the cursor to the end becomes the selection —
// then, in "Arrastar", dragging any of them moves them all (planBlockMove).
function selectFromCursor() {
  if (!isGpJob() || !arrangements.length) return;
  const warp = buildTimeWarp(syncAnchors);
  const at = currentPlayheadT + viewOrigin - 0.005;
  selectedTimes.clear();
  let first = null;
  for (const g of document.getElementById('tabsvg').querySelectorAll('.note-grp')) {
    const gt = parseFloat(g.dataset.t);
    if (warp(previewScale(gt)) >= at) {
      selectedTimes.add(gt);
      if (first === null || gt < first) first = gt;
    }
  }
  selectionAnchor = first;
  updateSelectionInfo();
  showArr(currentArr);
  if (selectedTimes.size) {
    toast(T('{n} nota(s) selecionada(s), do cursor até ao fim. No modo "Arrastar", arrasta uma delas para as moveres todas.', { n: selectedTimes.size }), 'ok');
  } else toast(T('Não há notas depois do cursor.'));
}
document.getElementById('selectFromCursor').addEventListener('click', selectFromCursor);

// "Um só andamento": every bar of this chart at one BPM (setBarsTempo over
// them all), the start left where it shows — for a tab whose tempo changes
// mid-song where the recording does not.
function chartMeasureRange(a) {
  const bars = (a && a.bars) || [];
  return bars.length ? [bars[0].measure, bars[bars.length - 1].measure] : null;
}
function refreshOneBpm() {
  const el = document.getElementById('oneBpm');
  if (!el || document.activeElement === el) return;
  const range = chartMeasureRange(arrangements[currentArr]);
  const bpm = range && barDisplayBpm(range[0]);
  el.placeholder = bpm ? bpm.toFixed(1) : '';
}
document.getElementById('oneBpmApply').addEventListener('click', () => {
  const el = document.getElementById('oneBpm');
  const range = chartMeasureRange(arrangements[currentArr]);
  const info = document.getElementById('oneBpmInfo');
  if (!range) { info.textContent = T('sem compassos nesta pista'); return; }
  const bpm = parseFloat(el.value) || parseFloat(el.placeholder);
  const r = setBarsTempo(range[0], range[1], bpm);
  info.textContent = r.ok
    ? T('Todos os compassos a {bpm} BPM. Agora acerta o início (Passo 1) e corrige daí em diante.', { bpm: (+bpm).toFixed(1) })
    : r.why;
});

function setAnchor(origT, newT) {
  const i = syncAnchors.findIndex(([o]) => Math.abs(o - origT) < 0.05);
  if (i >= 0) syncAnchors[i] = [origT, newT];
  else syncAnchors.push([origT, newT]);
  // Keep them in CHART order. They used to sit in insertion order, so the list
  // could show "Correção 4: 196.93s" above "Correção 5: 195.88s" — the numbering
  // implied an order the music does not have, and a correction that crossed
  // another was invisible until the rebuild rejected it. The warp itself sorts
  // internally (here and in the backend), so this changes no timing — only what
  // the user is shown, and the numbering that follows from it.
  syncAnchors.sort((a, b) => a[0] - b[0]);
  placedByHand(origT);
}

// A tool that adds an anchor beside others must pin both ends of the chart:
// the multi-anchor warp is identity outside its range, so without the pins a
// lone "Início" (a uniform shift) stopped being one the moment a second anchor
// appeared — the notes after the new one lost the shift, the bars before the
// first note folded back, and the rebuild failed with "beats must be in
// chronological order" (BUG-0295's family). The start is pinned where it shows
// now; the end there too, or at `endTarget` when the tool moves the tail.
function pinChartEnds(warp, endTarget = null) {
  const span = chartSpan(currentArr);
  if (!span) return;
  const [startO, endO] = span;
  const EPS = 0.05;
  if (!syncAnchors.some(([o]) => o <= startO + EPS)) setAnchor(startO, warp(startO));
  if (endTarget != null || !syncAnchors.some(([o]) => o >= endO - EPS)) {
    setAnchor(endO, endTarget != null ? endTarget : warp(endO));
  }
}

// Chart-time positions of the current snap grid: measure downbeats ('bars'),
// whole beats (1), or beats subdivided into 2/3/4 (interpolated between real
// ebeats, so tempo changes are respected). Feeds both the drawn grid and snap.
function snapGridTimes() {
  const a = arrangements[currentArr];
  if (!a || snapDiv === 'cursor') return [];  // 'cursor' snaps live in snapDisplay, no grid
  if (snapDiv === 'bars') return (a.bars || []).map(b => b.time);
  if (snapDiv === 'marked') return markedChartTimes();
  return beatGridTimes(a, Number(snapDiv));
}
// The chart's beats, each subdivided into `div` (interpolated between the real
// ebeats, so tempo changes are respected).
function beatGridTimes(a, div) {
  const beats = a.beats || [];
  if (div <= 1 || beats.length < 2) return beats.slice();
  const out = [];
  for (let i = 0; i < beats.length - 1; i++) {
    const b0 = beats[i], b1 = beats[i + 1];
    for (let k = 0; k < div; k++) out.push(b0 + (b1 - b0) * k / div);
  }
  out.push(beats[beats.length - 1]);
  return out;
}

// Display-space positions of the snap grid, warped through the same
// previewScale + pending anchors as the notes so they track live sync edits.
function beatDisplayPositions() {
  const times = snapGridTimes();
  if (!times.length) return [];
  const warp = buildTimeWarp(syncAnchors);
  return times.map(bt => warp(previewScale(bt)));
}

// Select every note-group whose chart time lies between the Shift-range pivot
// (last plain click) and the just-clicked note, inclusive.
function rangeSelect(t) {
  const anchor = selectionAnchor != null ? selectionAnchor : t;
  const lo = Math.min(anchor, t), hi = Math.max(anchor, t);
  for (const g of document.getElementById('tabsvg').querySelectorAll('.note-grp')) {
    const gt = parseFloat(g.dataset.t);
    if (gt >= lo - 1e-6 && gt <= hi + 1e-6) selectedTimes.add(gt);
  }
  selectionAnchor = anchor;
  updateSelectionInfo();
}

// ---- Guided "detect first note" flow (3 clicks) ----
// Always pins the CURRENT arrangement's clicked note to the marked audio
// point as a per-track pending anchor — same mechanism as Step 1's other
// controls (setTrackStart), just reached via "mark by ear, then click the
// note" instead of typing/dragging.
function firstNoteStatus(text) {
  const el = document.getElementById('firstNoteInfo');
  if (el) el.textContent = text;
  const btn = document.getElementById('detectFirstNote');
  if (btn) btn.classList.toggle('active-mode', firstNoteFlow !== null);
}
function startFirstNoteFlow() {
  if (!isGpJob()) return;
  if (firstNoteFlow) { cancelFirstNoteFlow(); return; }  // clicking again cancels
  firstNoteFlow = 'audio';
  firstNoteStatus(T('1) Clica na forma de onda onde COMEÇA o som da 1ª nota (clica de novo para ajustar).'));
}
function cancelFirstNoteFlow() {
  firstNoteFlow = null;
  firstNoteStatus(T('Deteção cancelada.'));
  if (arrangements.length) showArr(currentArr);
}
// Handle a click during the flow. Returns true if it consumed the click.
function firstNoteFlowClick(e, svg) {
  if (!firstNoteFlow) return false;
  const grp = e.target.closest('.note-grp');
  if (grp && firstNoteFlow === 'note') {
    // 3rd click: pin THIS note to the marked audio point as a pending anchor
    // for the current tab only. origT is the UNwarped previewScale position
    // (not buildTimeWarp(syncAnchors) of it) so re-running the flow on the
    // same note updates the same anchor slot instead of compounding into a
    // 2nd point (setAnchor matches by origT) — same convention as setTrackStart.
    const chartT = parseFloat(grp.dataset.t);
    const origT = previewScale(chartT);
    firstNoteFlow = null;
    shiftTrackStart(origT, firstNoteAudioT + viewOrigin);
    renderAnchorsList();
    updatePendingChangesInfo();
    firstNoteStatus(T('Início desta pista fixado em {s}s — "Aplicar e reconstruir" para gravar.', { s: firstNoteAudioT.toFixed(2) }));
    toast(T('Início atualizado'), 'ok');
    showArr(currentArr);
    return true;
  }
  // 2nd click (or re-adjust): the point on the waveform where the note sounds.
  const rect = svg.getBoundingClientRect();
  firstNoteAudioT = Math.max(0, (e.clientX - rect.left - 30) / tabPx);
  audioSeek(firstNoteAudioT);  // move the playhead there to confirm by ear
  firstNoteFlow = 'note';
  firstNoteStatus(T('2) Som marcado em {s}s — clica na 1ª NOTA para a alinhar aí (ou clica noutro ponto para ajustar).', { s: firstNoteAudioT.toFixed(2) }));
  showArr(currentArr);
  return true;
}

// Snap a display time to the nearest beat (from the cached grid), or — when
// snapDiv is 'cursor' — directly to the live playhead position, since that's
// a single point, not a grid (no nearest-neighbor search needed). This is
// what makes dragging reliably land on the cursor: 'tap'/'movefrom' modes
// already snapped a CLICK to the playhead, but a drag in 'drag'/'excerpt'
// mode only ever snapped to the beat grid, which is the "arrastar para o
// cursor nem sempre funciona" symptom. `bypass` (Alt held, or the snap
// toggle off) returns the raw value unchanged for free/fine placement.
function snapDisplay(dispT, bypass) {
  if (bypass || !snapToBeats) return dispT;
  if (snapDiv === 'cursor') return currentPlayheadT + viewOrigin;
  if (!snapPositions.length) return dispT;
  let best = dispT, bestD = Infinity;
  for (const bd of snapPositions) {
    const d = Math.abs(bd - dispT);
    if (d < bestD) { bestD = d; best = bd; }
  }
  return best;
}

// "Novo beat (detetar)": ask the backend for the recording's tempo from the
// clicked point and re-tempo the following notes to it. Two anchors — a fixed
// pivot at the click and the last note stretched by the detected factor — make
// _build_time_warp linearly re-space only [click, last]; nothing before moves.
async function reTempoFromHere(grp) {
  if (!selectedJob) return;
  const warp = buildTimeWarp(syncAnchors);
  const chartT = parseFloat(grp.dataset.t);
  // Anchor origins are UNwarped previewScale times (the warp's domain); displayed
  // positions come from warp() so the pivot stays put and the tail stretches
  // correctly even with pending anchors present.
  const origT = previewScale(chartT);
  const dispT = warp(origT);
  const notes = arrangements[currentArr] ? arrangements[currentArr].notes : [];
  const lastChartT = notes.length ? Math.max(...notes.map(n => n.time)) : chartT;
  const origLast = previewScale(lastChartT);
  const dispLast = warp(origLast);
  if (dispLast <= dispT + 0.01) { toast(T('é a última nota — nada para re-espaçar'), 'err'); return; }
  const fromS = Math.max(0, dispT - viewOrigin);  // click's time in the recording
  // The chart's tempo as it plays RIGHT NOW at the click (authored spacing ×
  // tempo_scale × pending anchors). The factor is applied below as a relative
  // stretch of this timeline's tail, so this — not the GP header tempo — is what
  // it has to be measured against; it also centres the detector's tempo prior,
  // which otherwise defaults to 120 and reads a slow song at double time.
  const info = liveInfoAtTime(dispT, warp);
  const chartBpm = info && info.bpm ? info.bpm : null;
  toast(T('A detetar andamento…'), 'ok');
  try {
    const r = await fetch(`/jobs/${selectedJob.id}/detect-tempo`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from_s: fromS, chart_bpm: chartBpm }),
    });
    const b = await r.json();
    if (!r.ok) { toast(b.detail || T('erro'), 'err'); return; }
    const factor = b.suggested_factor;
    const span = chartSpan(currentArr);
    pinChartEnds(warp, span ? dispT + (warp(span[1]) - dispT) * factor : null);
    setAnchor(origT, dispT);                                     // fixed pivot at the click
    setAnchor(origLast, dispT + (dispLast - dispT) * factor);   // stretch the tail to the local BPM
    renderAnchorsList();
    updatePendingChangesInfo();
    showArr(currentArr);
    const ref = b.reference_bpm ? ' ' + T('(partitura {bpm})', { bpm: b.reference_bpm.toFixed(1) }) : '';
    toast(T('Andamento: {bpm} BPM{ref} → ×{factor}', { bpm: b.detected_bpm.toFixed(1), ref, factor: factor.toFixed(3) }), 'ok');
  } catch { toast(T('falha na deteção'), 'err'); }
}

function updateSelectionInfo() {
  const info = document.getElementById('selectionInfo');
  const clearBtn = document.getElementById('clearSelection');
  const n = selectedTimes.size;
  info.textContent = n ? T('{n} nota(s) selecionada(s) — arrasta uma para mover todas em bloco', { n }) : '';
  clearBtn.hidden = n === 0;
  const copyBtn = document.getElementById('copyNotes');
  if (copyBtn) copyBtn.disabled = n === 0;
  updateDeleteNotesUi();
}

(() => {
  let dragging = null; // single note: { grps, startX, origT }
  let groupDrag = null; // selection drag: { startX, times }
  let rubberBand = null; // { startX }
  let editBox = null; // "Editar notas": a press on empty staff — a box once it moves, else a seek
  let lyricDrag = null; // lyric word drag: { el, startX, index }
  let toneDrag = null; // tone-change marker drag: { el, startX, scroll, change, moved }
  let barDrag = null; // "Arrastar" on a bar line: { origin, startX, scroll, shown, bar, plan }
  const svg = document.getElementById('tabsvg');
  const wrap = document.getElementById('tabwrap');

  // Auto-scroll #tabwrap horizontally while any drag/rubber-band gesture's
  // pointer nears the visible edge. Without this, none of them can ever
  // reach a note scrolled off-screen: the mouse itself is bounded by the
  // browser viewport, and #tabwrap's native overflow-x:auto never scrolls on
  // its own while a pointer-capture drag is in progress (the classic "box
  // selection only grabs what's currently visible" bug).
  const AUTO_SCROLL_EDGE_PX = 48;
  const AUTO_SCROLL_MAX_PX = 22;
  let autoScrollRAF = null;
  let lastClientX = 0, lastClientY = 0, lastAltKey = false;

  function activeGesture() { return rubberBand || groupDrag || dragging || lyricDrag || toneDrag || barDrag; }

  function autoScrollStep() {
    if (!activeGesture()) { autoScrollRAF = null; return; }
    const rect = wrap.getBoundingClientRect();
    let dx = 0;
    if (lastClientX < rect.left + AUTO_SCROLL_EDGE_PX) {
      const t = (rect.left + AUTO_SCROLL_EDGE_PX - lastClientX) / AUTO_SCROLL_EDGE_PX;
      dx = -Math.ceil(AUTO_SCROLL_MAX_PX * Math.min(1, t));
    } else if (lastClientX > rect.right - AUTO_SCROLL_EDGE_PX) {
      const t = (lastClientX - (rect.right - AUTO_SCROLL_EDGE_PX)) / AUTO_SCROLL_EDGE_PX;
      dx = Math.ceil(AUTO_SCROLL_MAX_PX * Math.min(1, t));
    }
    if (dx !== 0) {
      wrap.scrollLeft = Math.max(0, wrap.scrollLeft + dx);
      // Re-run the gesture's own live update at the new scroll position — the
      // mouse hasn't moved, but the SVG has shifted under it (e.g. the
      // rubber-band box's SVG-local x/width must grow to keep tracking it).
      handlePointerMove(lastClientX, lastClientY, lastAltKey);
    }
    autoScrollRAF = requestAnimationFrame(autoScrollStep);
  }
  function startAutoScrollLoop() {
    if (!autoScrollRAF) autoScrollRAF = requestAnimationFrame(autoScrollStep);
  }
  function stopAutoScrollLoop() {
    if (autoScrollRAF) cancelAnimationFrame(autoScrollRAF);
    autoScrollRAF = null;
  }

  document.getElementById('clearSelection').addEventListener('click', () => {
    selectedTimes.clear();
    updateSelectionInfo();
    showArr(currentArr);
  });

  svg.addEventListener('pointerdown', e => {
    // Stop the browser's native text/drag selection (Shift+click is a classic
    // trigger for it) from highlighting the SVG's <text> labels — technique
    // letters, tuning names, bar numbers — while the custom note-selection/
    // drag logic below runs.
    e.preventDefault();
    // Guided "detect first note" flow intercepts all clicks while armed.
    if (firstNoteFlowClick(e, svg)) return;
    // Tone-change marker: drag it to move where the tone starts.
    const tm = e.target.closest('.tone-mark');
    if (tm) {
      const change = toneChanges[parseInt(tm.dataset.ti, 10)];
      if (change) {
        toneDrag = { el: tm, startX: e.clientX, scroll: wrap.scrollLeft, change, moved: false };
        tm.setPointerCapture(e.pointerId);
        return;
      }
    }
    // Lyric word drag: grab a word on the tab to reposition it in time.
    const lw = e.target.closest('.lyric-word');
    if (lw) {
      const li = parseInt(lw.dataset.li, 10);
      lyricDrag = { el: lw, startX: e.clientX, index: li };
      lw.setPointerCapture(e.pointerId);
      return;
    }
    const grp = e.target.closest('.note-grp');
    // Align-by-bar on the bar line itself: the bar's start, with or without a
    // note there. Anywhere else on empty staff still seeks, as in every mode.
    const barHit = !grp && e.target.closest('.bar-hit');
    if (syncMode === 'baralign' && barHit) {
      openBarAlignPopup(parseFloat(barHit.dataset.t), e.clientX, e.clientY);
      return;
    }
    if (syncMode === 'drag' && barHit) {
      const chartT = parseFloat(barHit.dataset.t);
      const origin = previewScale(chartT);
      barDrag = {
        origin, chartT, startX: e.clientX, scroll: wrap.scrollLeft,
        shown: buildTimeWarp(syncAnchors)(origin), plan: null, moved: false,
      };
      svg.setPointerCapture(e.pointerId);
      return;
    }
    // "Editar notas": the handle at the end of a note's tail sets its sustain.
    const susHandle = syncMode === 'editnotes' && grp && e.target.closest('.sus-handle');
    if (susHandle) {
      const single = susHandle.closest('.note-single');
      const note = visibleNoteAt(parseFloat(grp.dataset.t), parseInt(single.dataset.string, 10));
      if (note) {
        const warp = buildTimeWarp(syncAnchors);
        susDrag = {
          note, el: susHandle, startX: e.clientX, sustain: note.sustain || 0,
          x0: timeToX(warp(previewScale(note.time))),
        };
        // the tail's end as drawn (the handle may sit short of it, clear of the next note)
        susDrag.hx0 = susDrag.x0 + Math.max((note.sustain || 0) * tabPx * (tempoScaleLive / builtScale), NOTE_R + 2);
        svg.setPointerCapture(e.pointerId);
      }
      return;
    }
    // Multi-select (works in ANY mode — a modifier is unambiguous):
    // Shift+click selects the range from the pivot note to this one; Ctrl/Cmd+
    // click toggles a single note in/out of the selection.
    if (grp && e.shiftKey && syncMode === 'editnotes' && e.target.closest('.note-single')) {
      // Shift+drag in "Editar notas" duplicates the note or chord and drags
      // the copy; released without moving it is the ordinary Shift+click.
      const single = e.target.closest('.note-single');
      const t = parseFloat(grp.dataset.t);
      const note = visibleNoteAt(t, parseInt(single.dataset.string, 10));
      if (note) {
        noteMove = {
          note, el: grp, chord: chordNotesAt(note), copy: true,
          startX: e.clientX, startY: e.clientY, moved: false, target: null,
        };
        svg.setPointerCapture(e.pointerId);
        return;
      }
    }
    if (grp && e.shiftKey) {
      rangeSelect(parseFloat(grp.dataset.t));
      showArr(currentArr);
      return;
    }
    if (grp && (e.ctrlKey || e.metaKey)) {
      const t = parseFloat(grp.dataset.t);
      if (selectedTimes.has(t)) selectedTimes.delete(t); else selectedTimes.add(t);
      selectionAnchor = t;
      updateSelectionInfo();
      showArr(currentArr);
      return;
    }
    // Tap-sync mode: click a note to anchor it at the current playhead position.
    // The anchor ORIGIN must be the UNwarped previewScale time (the warp's
    // domain, same as 'drag' and the backend) — NOT warp(previewScale(...)),
    // which is only equal when there are no pending anchors and otherwise
    // corrupts the map (e.g. after a Step-1 "Início" anchor).
    if (syncMode === 'tap' && grp) {
      const origT = previewScale(parseFloat(grp.dataset.t));
      if (syncAnchors.length) pinChartEnds(buildTimeWarp(syncAnchors));
      setAnchor(origT, currentPlayheadT + viewOrigin);  // move this note to the playhead
      renderAnchorsList();
      updatePendingChangesInfo();
      showArr(currentArr);
      return;
    }
    // Move-from-here: shift the clicked note and ALL following notes (in a block)
    // to the current playhead, leaving everything before untouched. Origins are
    // the UNwarped previewScale times (the warp's domain); targets are their
    // CURRENT displayed position + delta, so it composes with any pending anchors.
    if (syncMode === 'movefrom' && grp) {
      const warp = buildTimeWarp(syncAnchors);
      const clickedRaw = parseFloat(grp.dataset.t);
      const origClicked = previewScale(clickedRaw);
      const dispClicked = warp(origClicked);  // where the clicked note currently shows
      const notes = arrangements[currentArr] ? arrangements[currentArr].notes : [];
      const lastRaw = notes.length ? Math.max(...notes.map(n => n.time)) : clickedRaw;
      const origLast = previewScale(lastRaw);
      const dispLast = warp(origLast);
      if (dispLast <= dispClicked + 0.01) {
        toast(T('é a última nota — usa "Arrastar nota"'), 'err');
        return;
      }
      const delta = (currentPlayheadT + viewOrigin) - dispClicked;  // brings clicked note to cursor
      const span = chartSpan(currentArr);
      pinChartEnds(warp, span ? warp(span[1]) + delta : null);  // the tail after the last note too
      // Pin the note immediately BEFORE the click at its current display, so the
      // region before the click stays put. Without this, when a prior anchor
      // (e.g. Step-1 "Início") already exists, adding only the clicked+last
      // anchors turns the uniform pre-click segment into an interpolated one and
      // drags the preceding notes along ("mover seguintes moved notes behind it").
      const priorTimes = notes.map(n => n.time).filter(t => t < clickedRaw - 1e-6);
      if (priorTimes.length) {
        const origPrev = previewScale(Math.max(...priorTimes));
        setAnchor(origPrev, warp(origPrev));  // hold everything up to here in place
      }
      setAnchor(origClicked, dispClicked + delta);  // clicked note lands on the playhead
      setAnchor(origLast, dispLast + delta);         // block end shifts by the same amount
      renderAnchorsList();
      updatePendingChangesInfo();
      showArr(currentArr);
      return;
    }
    // New beat (detect): measure the recording's tempo from the clicked point and
    // re-space the following notes to it. The click point is a fixed pivot
    // (identity) and the last note is stretched by the detected factor, so
    // _build_time_warp linearly re-tempos only [click, last]; nothing before moves.
    if (syncMode === 'newbeat' && grp) {
      reTempoFromHere(grp);
      return;
    }
    // Align-by-bar: click a note → popup with bar numbers (the note's bar
    // pre-selected) → align that bar to the cursor (or another track's same bar).
    if (syncMode === 'baralign' && grp) {
      openBarAlignPopup(parseFloat(grp.dataset.t), e.clientX, e.clientY);
      return;
    }
    // Fret-hand position: click a note to start one there (or edit the one that
    // starts there), or the FHP band under the staff to edit that one.
    const fhpBar = !grp && e.target.closest('.fhp-bar');
    if (syncMode === 'fhp' && (grp || fhpBar)) {
      if (fhpBar) openFhpPopup(0, e.clientX, e.clientY, parseInt(fhpBar.dataset.k, 10));
      else openFhpPopup(parseFloat(grp.dataset.t), e.clientX, e.clientY);
      return;
    }
    // Tone change: click a note to switch to one of the extra tones from there.
    if (syncMode === 'tonechange' && grp) {
      placeToneChange(parseFloat(grp.dataset.t));
      return;
    }
    // Section marker: click a note to name a song-structure section starting there.
    if (syncMode === 'section' && grp) {
      placeSectionMarker(parseFloat(grp.dataset.t));
      return;
    }
    // Note editor: a SINGLE click on an existing note (by its exact string
    // within a chord) edits/removes it. A single click on EMPTY space does NOT
    // insert here — it falls through to the seek branch below, so clicking the
    // score to move the cursor keeps working in this mode too (matching every
    // other note-click mode). Inserting a new note is a DOUBLE click on empty
    // space (see the svg 'dblclick' handler), which is unambiguous.
    if (syncMode === 'editnotes') {
      const single = e.target.closest('.note-single');
      if (grp && single) {
        // A click opens the note's popup (on release); a drag moves it — along
        // the score in time, up or down to another string (same fret).
        const string = parseInt(single.dataset.string, 10);
        const note = visibleNoteAt(parseFloat(grp.dataset.t), string);
        if (note) {
          noteMove = { note, el: single, startX: e.clientX, startY: e.clientY, moved: false, target: null };
          // A selected note carries the whole selection (its chord, a riff).
          if (selectedTimes.has(parseFloat(grp.dataset.t))) {
            noteMove.chord = selectedChordNotes();
            noteMove.els = [...svg.querySelectorAll('.note-grp.selected')];
            noteMove.group = true;
          }
          svg.setPointerCapture(e.pointerId);
        }
        return;
      }
      // Empty space: a drag draws a box that selects the notes in it (to move
      // a chord or a passage); a plain click still moves the cursor (on release).
      if (!grp && !e.target.closest('.lyric-word, .fhp-bar, .sus-handle')) {
        const rect = svg.getBoundingClientRect();
        editBox = { x0: e.clientX, startX: e.clientX - rect.left, add: e.ctrlKey || e.metaKey };
        svg.setPointerCapture(e.pointerId);
        return;
      }
    }
    if (syncMode === 'excerpt' && !(grp && selectedTimes.has(parseFloat(grp.dataset.t)))) {
      // start a rubber-band selection (also when starting on an unselected note)
      const rect = svg.getBoundingClientRect();
      rubberBand = { startX: e.clientX - rect.left };
      const box = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      box.id = 'selectionBox';
      box.setAttribute('x', rubberBand.startX);
      box.setAttribute('y', '0');
      box.setAttribute('width', '0');
      box.setAttribute('height', String(tabH));
      svg.appendChild(box);
      svg.setPointerCapture(e.pointerId);
      return;
    }
    // "Duas pistas": a drag on empty staff draws a box here too (with no mode),
    // so notes can be picked to pass to the other chart; a click still seeks.
    if (!grp && !syncMode && pairShown() && !e.target.closest('.lyric-word, .fhp-bar, .tone-mark')) {
      const rect = svg.getBoundingClientRect();
      editBox = { x0: e.clientX, startX: e.clientX - rect.left, add: e.ctrlKey || e.metaKey };
      svg.setPointerCapture(e.pointerId);
      return;
    }
    if (!grp) {
      // Click on empty staff/waveform → clear any selection and move the audio
      // (and playhead) there. The x-axis is recording time: rt = (x - 30) / tabPx.
      if (selectedTimes.size) { selectedTimes.clear(); selectionAnchor = null; updateSelectionInfo(); showArr(currentArr); }
      const rect = svg.getBoundingClientRect();
      audioSeek(Math.max(0, (e.clientX - rect.left - 30) / tabPx));
      return;
    }
    const t = parseFloat(grp.dataset.t);
    if (syncMode !== 'drag') {
      // Outside "Arrastar" (neutral / excerpt) a plain click on a note just
      // selects it (and sets the Shift-range pivot) — no anchor drag.
      selectedTimes.clear(); selectedTimes.add(t); selectionAnchor = t;
      // With no mode, the cursor also goes to the note and the fretboard picks
      // it ("Todas as notas"); in a mode the cursor is a target, so it stays.
      if (!syncMode) focusNoteOnFretboard(t, e.target.closest('.note-single'));
      updateSelectionInfo(); showArr(currentArr);
      return;
    }
    snapPositions = beatDisplayPositions();  // cache the snap grid for this drag
    if (selectedTimes.size > 1 && selectedTimes.has(t)) {
      // drag the whole selection together
      const grps = [...svg.querySelectorAll('.note-grp.selected')];
      groupDrag = { grps, startX: e.clientX, times: [...selectedTimes], origT: t };
      grps.forEach(g => g.setPointerCapture(e.pointerId));
      return;
    }
    dragging = { grp, startX: e.clientX, origT: t };
    grp.setPointerCapture(e.pointerId);
  });
  function handlePointerMove(clientX, clientY, altKey) {
    lastClientX = clientX; lastClientY = clientY; lastAltKey = altKey;
    if (susDrag) {
      susDrag.sustain = sustainDragTarget(susDrag, clientX - susDrag.startX, altKey);
      const w = susDrag.sustain * tabPx * (tempoScaleLive / builtScale);
      const hx = susDrag.x0 + Math.max(w, NOTE_R + 2);
      susDrag.el.setAttribute('x', hx - 3);
      let tail = susDrag.tail;
      if (!tail) {
        tail = susDrag.tail = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        tail.setAttribute('class', 'sus-preview');
        tail.setAttribute('y', parseFloat(susDrag.el.getAttribute('y')) + 4);
        tail.setAttribute('height', '6');
        tail.setAttribute('x', susDrag.x0);
        susDrag.el.parentNode.insertBefore(tail, susDrag.el.parentNode.firstChild);
      }
      tail.setAttribute('width', Math.max(0, w));
      return;
    }
    if (noteMove) {
      const dx = clientX - noteMove.startX, dy = clientY - noteMove.startY;
      if (!noteMove.moved && Math.hypot(dx, dy) <= 4) return;
      if (!noteMove.moved && noteMove.copy) {
        noteMove.ghost = noteMove.el.cloneNode(true);
        noteMove.ghost.classList.add('note-ghost');
        noteMove.ghost.classList.remove('selected');
        noteMove.el.parentNode.appendChild(noteMove.ghost);
      }
      noteMove.moved = true;
      noteMove.target = noteMoveTarget(noteMove, dx, dy, altKey);
      const tg = noteMove.target;
      const shift = `translate(${tg.x - noteMove.origX},${-(tg.string - noteMove.note.string) * tg.row})`;
      if (noteMove.els && !noteMove.copy) noteMove.els.forEach(g => g.setAttribute('transform', shift));
      else (noteMove.ghost || noteMove.el).setAttribute('transform', shift);
      return;
    }
    if (editBox && !rubberBand) {
      if (Math.abs(clientX - editBox.x0) <= 4) return;
      if (!editBox.add) { selectedTimes.clear(); svg.querySelectorAll('.note-grp.selected').forEach(g => g.classList.remove('selected')); }
      rubberBand = { startX: editBox.startX };
      const box = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      box.id = 'selectionBox';
      box.setAttribute('x', editBox.startX);
      box.setAttribute('y', '0');
      box.setAttribute('width', '0');
      box.setAttribute('height', String(tabH));
      svg.appendChild(box);
    }
    if (barDrag) {
      const dx = clientX - barDrag.startX + wrap.scrollLeft - barDrag.scroll;
      if (!barDrag.moved && Math.abs(dx) <= 3) return;
      barDrag.moved = true;
      let target = barDrag.shown + dx / tabPx;
      // Onto the cursor or a tap marked by ear when that is the snap; the beat
      // grid is the one being moved, so it is no target. Alt: free.
      if (snapDiv === 'cursor' || snapDiv === 'marked') target = snapDisplay(target, altKey);
      const plan = planBarLineDrag(syncAnchors, buildTimeWarp(syncAnchors), {
        origin: barDrag.origin, target, span: chartSpan(currentArr), moveAfter: lastShiftKey,
      });
      if (plan) { barDrag.plan = plan; barDrag.target = target; }
      drawBarDragGhost(barDrag);
      return;
    }
    if (toneDrag) {
      // The score scrolls under a pointer held at the edge: count that too.
      const dx = clientX - toneDrag.startX + wrap.scrollLeft - toneDrag.scroll;
      if (Math.abs(dx) > 3) toneDrag.moved = true;
      toneDrag.el.setAttribute('transform', `translate(${dx},0)`);
      return;
    }
    if (lyricDrag) {
      const dx = clientX - lyricDrag.startX;
      lyricDrag.el.setAttribute('transform', `translate(${dx},0)`);
      return;
    }
    if (rubberBand) {
      const rect = svg.getBoundingClientRect();
      const x = clientX - rect.left;
      const box = document.getElementById('selectionBox');
      box.setAttribute('x', String(Math.min(rubberBand.startX, x)));
      box.setAttribute('width', String(Math.abs(x - rubberBand.startX)));
      return;
    }
    if (groupDrag) {
      // Snap the whole selection: the earliest note lands on a beat, the rest
      // shift rigidly with it. Alt bypasses the snap for free placement.
      const dx = clientX - groupDrag.startX;
      const warp = buildTimeWarp(syncAnchors);
      const startDisp = warp(previewScale(Math.min(...groupDrag.times)));
      const snapped = snapDisplay(startDisp + dx / tabPx, altKey);
      const sdx = (snapped - startDisp) * tabPx;
      groupDrag.grps.forEach(g => g.setAttribute('transform', `translate(${sdx},0)`));
      return;
    }
    if (!dragging) return;
    const dx = clientX - dragging.startX;
    const origDisp = buildTimeWarp(syncAnchors)(previewScale(dragging.origT));
    const snapped = snapDisplay(origDisp + dx / tabPx, altKey);
    dragging.grp.setAttribute('transform', `translate(${(snapped - origDisp) * tabPx},0)`);
  }
  // The bar line's ghost while it is dragged: where it goes, and the tempo the
  // bars on either side would take there.
  function drawBarDragGhost(bd) {
    let line = document.getElementById('barDragGhost');
    let label = document.getElementById('barDragLabel');
    if (!line) {
      line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.id = 'barDragGhost';
      label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      label.id = 'barDragLabel';
      svg.append(line, label);
    }
    const x = timeToX(bd.target != null ? bd.target : bd.shown);
    line.setAttribute('x1', x); line.setAttribute('x2', x);
    line.setAttribute('y1', '24'); line.setAttribute('y2', String(tabH));
    label.setAttribute('x', x + 4); label.setAttribute('y', '20');
    const a = arrangements[currentArr];
    const bi = (a.bars || []).findIndex(b => Math.abs(b.time - bd.chartT) < 1e-6);
    let txt = '';
    if (bd.plan && bi >= 0) {
      const { barBpm } = barTempoTable(a, buildTimeWarp(bd.plan));
      const before = bi > 0 ? barBpm(bi - 1).eff : 0, after = barBpm(bi).eff;
      txt = [before ? `♩${before}` : '', after ? `♩${after}` : ''].filter(Boolean).join(' | ');
    }
    label.textContent = txt;
  }
  function clearBarDragGhost() {
    document.getElementById('barDragGhost')?.remove();
    document.getElementById('barDragLabel')?.remove();
  }
  let lastShiftKey = false;
  svg.addEventListener('pointermove', e => {
    lastShiftKey = e.shiftKey;
    handlePointerMove(e.clientX, e.clientY, e.altKey);
    if (rubberBand || groupDrag || dragging || lyricDrag || toneDrag || barDrag || susDrag || (noteMove && noteMove.moved)) startAutoScrollLoop();
  });
  svg.addEventListener('pointerup', e => {
    stopAutoScrollLoop();
    if (susDrag) {
      const sd = susDrag;
      susDrag = null;
      sd.tail?.remove();
      setNoteSustain(sd.note, sd.sustain);
      return;
    }
    if (noteMove) {
      const nm = noteMove;
      noteMove = null;
      nm.el.removeAttribute('transform');
      nm.els?.forEach(g => g.removeAttribute('transform'));
      nm.ghost?.remove();
      if (!nm.moved) {
        if (nm.copy) { rangeSelect(nm.note.time); showArr(currentArr); }
        else openNoteEditPopup(nm.note.time, nm.note.string, e.clientX, e.clientY);
        return;
      }
      if (nm.target) {
        if (nm.copy) copyNotes(nm.chord, nm.note, nm.target.time, nm.target.string);
        else if (nm.group) moveNotes(nm.chord, nm.note, nm.target.time, nm.target.string);
        else moveNote(nm.note, nm.target.time, nm.target.string);
      }
      return;
    }
    if (barDrag) {
      const bd = barDrag;
      barDrag = null;
      clearBarDragGhost();
      if (!bd.moved) {  // a click on the line: the ordinary seek
        const rect = svg.getBoundingClientRect();
        audioSeek(Math.max(0, (e.clientX - rect.left - 30) / tabPx));
        return;
      }
      if (!bd.plan) {
        toast(T('A linha do compasso não pode passar a correção vizinha.'), 'err');
        return;
      }
      if (Math.abs(bd.target - bd.shown) <= 0.003) return;
      syncAnchors.splice(0, syncAnchors.length, ...bd.plan);
      placedByHand(bd.origin);
      renderAnchorsList();
      updatePendingChangesInfo();
      showArr(currentArr);
      return;
    }
    if (toneDrag) {
      const td = toneDrag;
      toneDrag = null;
      td.el.removeAttribute('transform');
      const shown = toneChangeDisplay(td.change.time);
      if (td.moved) {
        const dx = e.clientX - td.startX + wrap.scrollLeft - td.scroll;
        setToneChangeTime(td.change, toneChangeChartTime(Math.max(viewOrigin, shown + dx / tabPx)));
      } else {
        audioSeek(Math.max(0, shown - viewOrigin));  // a click: the cursor to where it starts
      }
      return;
    }
    if (lyricDrag) {
      const dx = e.clientX - lyricDrag.startX;
      lyricDrag.el.removeAttribute('transform');
      const deltaS = dx / tabPx;
      const word = lyricsEvents[lyricDrag.index];
      if (Math.abs(deltaS) > 0.005) word.time = Math.max(0, word.time + deltaS);
      // A click (or a drag) on a word opens its tools beside the score.
      lyricSelected = word;
      showInspector('lyrics');
      renderLyricsRows();
      showArr(currentArr);
      updatePendingChangesInfo();
      lyricDrag = null;
      return;
    }
    if (editBox) {
      editBox = null;
      if (!rubberBand) {  // a plain click on empty staff: the ordinary seek
        if (selectedTimes.size) { selectedTimes.clear(); selectionAnchor = null; updateSelectionInfo(); showArr(currentArr); }
        const rect = svg.getBoundingClientRect();
        audioSeek(Math.max(0, (e.clientX - rect.left - 30) / tabPx));
        return;
      }
    }
    if (rubberBand) {
      const rect = svg.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const x1 = Math.min(rubberBand.startX, x), x2 = Math.max(rubberBand.startX, x);
      const t1 = xToTime(x1), t2 = xToTime(x2);  // bundle time, same space as previewScale
      document.getElementById('selectionBox')?.remove();
      rubberBand = null;
      if (x2 - x1 > 3) {
        const warp = buildTimeWarp(syncAnchors);
        for (const g of svg.querySelectorAll('.note-grp')) {
          const t = parseFloat(g.dataset.t);
          const dispT = warp(previewScale(t));
          if (dispT >= t1 && dispT <= t2) selectedTimes.add(t);
        }
        updateSelectionInfo();
        showArr(currentArr);
      }
      return;
    }
    if (groupDrag) {
      const dx = e.clientX - groupDrag.startX;
      groupDrag.grps.forEach(g => g.removeAttribute('transform'));
      if (Math.abs(dx) <= 3) {
        // A click (no real drag) on a selected note collapses the selection to
        // just that note (and sets it as the Shift-range pivot).
        selectedTimes.clear(); selectedTimes.add(groupDrag.origT);
        selectionAnchor = groupDrag.origT;
        updateSelectionInfo(); showArr(currentArr);
        groupDrag = null;
        return;
      }
      const warp = buildTimeWarp(syncAnchors);
      // anchors live in display coordinates (previewScale of the chart time)
      const dStart = previewScale(Math.min(...groupDrag.times));
      const dEnd = previewScale(Math.max(...groupDrag.times));
      // Snap the earliest selected note to a beat; shift the group by that delta.
      const snappedStart = snapDisplay(warp(dStart) + dx / tabPx, e.altKey);
      const snapDelta = snappedStart - warp(dStart);
      if (Math.abs(snapDelta) > 0.003) {
        const lo = Math.min(...groupDrag.times), hi = Math.max(...groupDrag.times);
        const all = [...svg.querySelectorAll('.note-grp')].map(g => parseFloat(g.dataset.t));
        const before = all.filter(x => x < lo - 1e-6), after = all.filter(x => x > hi + 1e-6);
        const plan = planBlockMove(syncAnchors, warp, {
          startO: dStart, endO: dEnd, delta: snapDelta, span: chartSpan(currentArr),
          prevO: before.length ? previewScale(Math.max(...before)) : null,
          nextO: after.length ? previewScale(Math.min(...after)) : null,
        });
        syncAnchors.splice(0, syncAnchors.length, ...plan);
        placedByHand(dStart, dEnd);
        renderAnchorsList();
        updatePendingChangesInfo();
        showArr(currentArr);
        warnIfAnchorsCross();
      }
      groupDrag = null;
      return;
    }
    if (!dragging) return;
    const dx = e.clientX - dragging.startX;
    dragging.grp.removeAttribute('transform');
    if (Math.abs(dx) <= 3) {
      // A click (no real drag) selects just this note and makes it the pivot.
      selectedTimes.clear(); selectedTimes.add(dragging.origT);
      selectionAnchor = dragging.origT;
      updateSelectionInfo(); showArr(currentArr);
      dragging = null;
      return;
    }
    const chart = previewScale(dragging.origT);  // display coordinates
    const origDisp = buildTimeWarp(syncAnchors)(chart);
    const target = snapDisplay(origDisp + dx / tabPx, e.altKey);
    // A real drag that actually changes the position becomes an anchor; a tiny
    // move that snaps back to the same beat leaves notes untouched.
    if (Math.abs(target - origDisp) > 0.003) {
      if (syncAnchors.length) pinChartEnds(buildTimeWarp(syncAnchors));
      setAnchor(chart, target);
      renderAnchorsList();
      updatePendingChangesInfo();
      showArr(currentArr);
      warnIfAnchorsCross();
    }
    dragging = null;
  });
  // pointercancel (tab/window blur mid-drag, a touch gesture the browser
  // interrupts) never fires pointerup — without this, a stale dragging/
  // groupDrag/rubberBand/lyricDrag flag survives and misreads the NEXT
  // ordinary mouse move (no button held) as a continuing drag. Unlike
  // pointerup this only resets state — a cancelled gesture must not commit.
  svg.addEventListener('pointercancel', () => {
    stopAutoScrollLoop();
    if (noteMove) {
      noteMove.el.removeAttribute('transform'); noteMove.els?.forEach(g => g.removeAttribute('transform'));
      noteMove.ghost?.remove(); noteMove = null;
    }
    editBox = null;
    if (susDrag) { susDrag.tail?.remove(); susDrag = null; showArr(currentArr); }
    if (lyricDrag) { lyricDrag.el.removeAttribute('transform'); lyricDrag = null; }
    if (toneDrag) { toneDrag.el.removeAttribute('transform'); toneDrag = null; }
    if (barDrag) { barDrag = null; clearBarDragGhost(); }
    if (rubberBand) { document.getElementById('selectionBox')?.remove(); rubberBand = null; }
    if (groupDrag) { groupDrag.grps.forEach(g => g.removeAttribute('transform')); groupDrag = null; }
    if (dragging) { dragging.grp.removeAttribute('transform'); dragging = null; }
  });
  // Insert a new note by DOUBLE-clicking empty staff space in "Editar notas"
  // mode — single click there now seeks (see the editnotes branch above), so
  // the insert gesture must be distinct. A double-click on an existing note is
  // ignored here (the single click already opened its edit popup).
  svg.addEventListener('dblclick', e => {
    if (syncMode !== 'editnotes') return;
    if (e.target.closest('.note-single')) return;
    const rect = svg.getBoundingClientRect();
    const clickY = e.clientY - rect.top;
    const arrNow = arrangements[currentArr];
    const string = Math.min(stringCount(arrNow) - 1,
      Math.max(0, Math.round((STAFF_SB - clickY) / staffRow(arrNow))));
    openNoteEditPopup(nearestChartTimeOn(noteEditGrid(e.altKey), e.clientX - rect.left), string, e.clientX, e.clientY);
  });
})();

// ---- Sync mode buttons ----
const SYNC_MODE_BUTTONS = [
  ['modeArrastar', 'drag'],
  ['modeMarcar', 'tap'],
  ['modeExcerto', 'excerpt'],
  ['modeMover', 'movefrom'],
  ['modeBeat', 'newbeat'],
  ['modeBarAlign', 'baralign'],
  ['modeTone', 'tonechange'],
  ['modeSection', 'section'],
  ['modeEditNotes', 'editnotes'],
  ['modeFhp', 'fhp'],
];
// The key that picks mode i: 1…9, then 0 for the tenth.
const modeKey = i => (i === 9 ? '0' : String(i + 1));
const BAR_DRAG_TIP = T('Arrasta a linha do compasso para onde ele começa na gravação: os compassos de cada lado mudam de andamento. Com Shift, tudo o que vem depois anda com ela.');
const MODE_HELP = {
  drag: T('<b>Arrastar (sincronização):</b> arrasta uma nota para o instante da gravação onde ela deve tocar (encaixa no beat). Muda o <b>tempo</b>, não a nota: as notas entre duas correções esticam ou encolhem, o BPM dos compassos muda, e uma nota não passa a correção vizinha. Para mudar uma nota ou um acorde de sítio, usa <b>Editar notas</b>.') + ' '
    + T('Também podes arrastar a <b>linha de um compasso</b>: os compassos entre as correções vizinhas mudam de andamento (com <b>Shift</b>, tudo o que vem depois anda com ela).'),
  tap: T('<b>Marcar no cursor:</b> dá play, e quando ouvires uma nota na gravação, clica nessa nota na partitura — ela ancora na posição do cursor. Alinhar a tocar.'),
  excerpt: T('<b>Excerto (sincronização):</b> arrasta uma caixa por cima de várias notas e depois arrasta uma delas — o tempo desse trecho move-se em bloco. (Alternativa: Shift+clique numa nota e noutra para selecionar o intervalo.) Para mudar notas de sítio, usa <b>Editar notas</b>.'),
  movefrom: T('<b>Mover seguintes:</b> pausa a gravação no instante certo e clica na 1ª nota desalinhada — essa nota e TODAS as seguintes deslocam-se em bloco para o cursor. Para um trecho inteiro que entrou tarde/cedo.'),
  newbeat: T('<b>Corrigir daqui (detetar andamento) — o modo recomendado:</b> ouve até ao ponto onde a partitura começa a fugir da gravação e clica nessa nota. Mede o BPM real da gravação daí em diante e re-espaça só as notas seguintes. <b>Nada antes do clique se mexe</b>, por isso o que já estava bem fica intacto. Repete sempre que voltar a fugir — cada correção parte de onde a anterior deixou.'),
  baralign: T('<b>Alinhar por compasso:</b> pausa a gravação no instante certo e clica numa nota — ou na <b>linha/número do compasso</b>, para o alinhar pelo seu início mesmo sem notas — abre um popup com esse compasso já escolhido. Confirma com "= cursor" e esse compasso alinha-se ao cursor (ou "= pista" para o mesmo compasso de outra pista). Faz-se várias vezes ao longo da música; cada correção arrasta as notas seguintes. No mesmo popup, <b>Andamento</b> muda o BPM desse compasso (ou de vários seguidos) e o resto da música acompanha, cada compasso com o seu próprio andamento.'),
  tonechange: T('<b>Mudança de tom:</b> clica numa nota para trocar para um dos tons extra a partir daí. Para mudar o tempo em que entra, arrasta a sua marca laranja.'),
  section: T('<b>Secção:</b> clica numa nota para nomear onde começa uma secção (intro/verso/refrão…). Nada a ver com sincronização — é para navegação e o Riff Repeater.'),
  editnotes: T('<b>Editar notas:</b> clica numa nota para a editar (traste, sustain, técnicas, bend/slide) ou remover; <b>arrasta-a</b> para outro tempo ou outra corda (com <b>Shift</b>, arrasta uma cópia da nota ou do acorde); para mover um <b>acorde ou várias notas</b>, arrasta uma caixa no pentagrama vazio (ou Ctrl+clique) e arrasta uma das notas selecionadas — movem-se todas, e podem passar por outras notas; arrasta o <b>fim da cauda</b> para mudar a duração; <b>↑/↓</b> sobem ou descem um traste à última nota clicada; <b>duplo-clique</b> no pentagrama vazio insere uma nota nova, encaixada na grelha (nunca mais larga do que semicolcheias; com Alt, livre). Um clique simples no vazio move o cursor, como nos outros modos. Muda o CONTEÚDO da partitura, não o tempo — fica pendente até "Aplicar e reconstruir".'),
  fhp: T('<b>Posição da mão (FHP):</b> a faixa <b>FHP</b> por baixo da pauta mostra onde a mão fica no jogo, de uma posição até à seguinte (cinzento = automáticas, verde-água = tuas). Clica numa nota para pôr ali uma posição nova (ou mudar a que lá começa), ou clica numa barra da faixa para mudar o traste e a largura, ou apagá-la. A primeira edição copia as automáticas, para só mudares as que estão mal. Uma nota fora da sua posição fica com um anel vermelho. Fica pendente até "Aplicar e reconstruir".'),
  null: T('Nenhum modo ativo. Clica num modo acima. <b>Dica:</b> para um desvio uniforme em todo o trecho, usa antes o <b>Andamento (BPM)</b> — não precisa de âncoras.'),
};
function setSyncMode(mode) {
  const before = syncMode;
  syncMode = mode;  // null = neutral: no mode highlighted, note-drag disabled
  // The bar lines carry the "drag me" tip only in "Arrastar": redraw on the way in or out.
  if (before !== mode && (before === 'drag' || mode === 'drag') && arrangements.length && arrangements[currentArr]) showArr(currentArr);
  SYNC_MODE_BUTTONS.forEach(([bid, bmode]) => {
    const b = document.getElementById(bid);
    if (!b) return;
    b.classList.toggle('active-mode', bmode === syncMode);
    b.setAttribute('aria-checked', String(bmode === syncMode));
  });
  // The "Modo" dropdown's trigger shows the active mode (or that none is).
  const activeBtn = SYNC_MODE_BUTTONS.find(([, bmode]) => bmode === syncMode);
  const src = activeBtn && document.getElementById(activeBtn[0]);
  const ico = document.getElementById('modeMenuIco');
  const lbl = document.getElementById('modeMenuLbl');
  if (ico) ico.innerHTML = icon(src ? src.dataset.ico : 'mouse', 'dd-ico');
  if (lbl) lbl.textContent = src ? src.dataset.name : T('Nenhum modo');
  document.getElementById('modeMenuBtn')?.classList.toggle('has-mode', !!src);
  document.getElementById('tabsvg')?.classList.toggle('mode-baralign', syncMode === 'baralign');
  document.getElementById('tabsvg')?.classList.toggle('mode-editnotes', syncMode === 'editnotes');
  document.getElementById('tabsvg')?.classList.toggle('mode-drag', syncMode === 'drag');
  const help = document.getElementById('modeHelp');
  if (help) help.innerHTML = MODE_HELP[mode] || MODE_HELP.null;
}

// The tool bar's dropdowns: the trigger toggles its menu; picking an item,
// Escape or a click outside closes it; arrow keys move between enabled items.
function wireDropdown(triggerId, menuId) {
  const trigger = document.getElementById(triggerId);
  const menu = document.getElementById(menuId);
  if (!trigger || !menu) return;
  const items = () => [...menu.querySelectorAll('button.dd-item:not(:disabled), a.dd-item')];
  const close = (refocus) => {
    if (menu.hidden) return;
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (refocus) trigger.focus();
  };
  const open = () => {
    document.querySelectorAll('.dd-menu:not([hidden])').forEach(m => {
      if (m !== menu) m.hidden = true;
    });
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    // The job view is a scrolling modal, so a menu near its bottom would open
    // past the edge: flip it upward when there is more room above, and cap
    // its height to the room it gets either way.
    const t = trigger.getBoundingClientRect();
    const box = (trigger.closest('.pv-center, .pv-inspector, .pv-scroll, .modal') || document.documentElement).getBoundingClientRect();
    const below = Math.min(window.innerHeight, box.bottom) - t.bottom - 12;
    const above = t.top - Math.max(0, box.top) - 12;
    const up = menu.scrollHeight > below && above > below;
    menu.classList.toggle('dd-up', up);
    menu.style.maxHeight = `${Math.max(160, up ? above : below)}px`;
    // On a narrow screen a menu anchored to its trigger's right edge opened past the
    // left edge of its scrolling column (the Áudio panel at 760 px), cut off and out of
    // reach: slide it back inside that column and the window.
    menu.style.transform = '';
    const m = menu.getBoundingClientRect();
    const minX = Math.max(0, box.left) + 8, maxX = Math.min(window.innerWidth, box.right) - 8;
    const dx = m.left < minX ? minX - m.left : (m.right > maxX ? Math.max(minX - m.left, maxX - m.right) : 0);
    if (dx) menu.style.transform = `translateX(${Math.round(dx)}px)`;
    (menu.querySelector('.active-mode') || items()[0])?.focus();
  };
  trigger.addEventListener('click', () => (menu.hidden ? open() : close(false)));
  menu.addEventListener('click', e => { if (e.target.closest('button.dd-item, a.dd-item')) close(false); });
  menu.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); close(true); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const list = items();
    const i = list.indexOf(document.activeElement);
    const next = e.key === 'ArrowDown' ? i + 1 : i - 1;
    list[(next + list.length) % list.length]?.focus();
  });
  document.addEventListener('pointerdown', e => {
    if (!menu.hidden && !menu.contains(e.target) && !trigger.contains(e.target)) close(false);
  });
  // A panel with no item to focus (the Áudio sliders) leaves focus outside the
  // menu, where the menu's own Escape never hears it.
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !menu.hidden && !menu.contains(e.target)) close(true);
  });
}
wireDropdown('modeMenuBtn', 'modeMenu');
wireDropdown('homeMoreBtn', 'homeMoreMenu');
wireDropdown('nextStepMore', 'nextStepMenu');
wireDropdown('notesMenuBtn', 'notesMenu');
wireDropdown('audioMenuBtn', 'audioMenu');
SYNC_MODE_BUTTONS.forEach(([id], i) => {
  const btn = document.getElementById(id);
  if (btn) btn.insertAdjacentHTML('beforeend', `<kbd class="dd-kbd" aria-hidden="true">${modeKey(i)}</kbd>`);
});
SYNC_MODE_BUTTONS.forEach(([id, mode]) => {
  document.getElementById(id)?.addEventListener('click', () => {
    // Clicking the active mode again DESELECTS it → neutral (no mode), rather
    // than falling back to "Arrastar". Selection is modifier-driven and stays.
    setSyncMode(syncMode === mode ? null : mode);
  });
});
setSyncMode(syncMode);  // show the help line for the initial mode

// "Simples" / "Avançado" for the whole app ("a aplicação é confusa porque tem muitas
// opções", 2026-11-27; it began in Sincronização: "too many options and whistles on
// the tempo correction page", r/rocksmith). Simples keeps what the usual way through
// a song needs; everything marked data-adv (any page) or data-sync-adv (the sync
// tools) is hidden by the CSS and waits under Avançado. Nothing is removed and no
// edit changes. The choice is in the project's top bar and in Definições → Geral,
// remembered per browser (uiLevelAtStart decides it the first time).
let uiSimple = uiLevelAtStart === 'simple';
const modeOffered = id => !(uiSimple && document.getElementById(id)?.hasAttribute('data-sync-adv'));
// What Simples hides must not stay switched on out of sight: a panel left open, a
// loop that keeps the playback inside it, a metronome or a filter on the music.
const SIMPLE_OFF_SWITCHES = ['show3d', 'showPractice', 'showLegend', 'showLevels', 'showPair', 'fbAllNotes', 'syncMetro'];
function switchOffWhatSimpleHides() {
  for (const id of SIMPLE_OFF_SWITCHES) {
    const chk = document.getElementById(id);
    if (chk && chk.checked) { chk.checked = false; chk.dispatchEvent(new Event('change')); }
  }
  const filter = document.getElementById('playFilter');
  if (filter && filter.value) { filter.value = ''; filter.dispatchEvent(new Event('change')); }
  if (loopA != null || loopB != null) clearLoop();
  if (document.querySelector('.pv-seg [data-insp="sections"].active')) showInspector('sync', false);
  const page = document.querySelector('[data-settings-tab].active');
  if (page && page.hasAttribute('data-adv')) showSettingsPage('geral');
}
function setUiLevel(simple, byUser = false) {
  uiSimple = simple;
  document.body.classList.toggle('ui-simple', simple);
  document.body.classList.toggle('sync-simple', simple);
  document.querySelectorAll('[data-ui-level]').forEach(b => {
    const on = (b.dataset.uiLevel === 'simple') === simple;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  });
  try { localStorage.setItem('rf-ui-level', simple ? 'simple' : 'advanced'); } catch { /* no storage */ }
  // A mode Simples does not offer cannot stay picked out of sight.
  const active = SYNC_MODE_BUTTONS.find(([, m]) => m === syncMode);
  if (active && !modeOffered(active[0])) setSyncMode(null);
  if (simple && byUser) switchOffWhatSimpleHides();
}
document.querySelectorAll('[data-ui-level]').forEach(b =>
  b.addEventListener('click', () => setUiLevel(b.dataset.uiLevel === 'simple', true)));
document.querySelectorAll('[data-go-advanced]').forEach(b =>
  b.addEventListener('click', () => setUiLevel(false, true)));
setUiLevel(uiSimple);
document.querySelectorAll('#syncGuide [data-guide-go]').forEach(b =>
  b.addEventListener('click', () => flashCard(b.dataset.guideGo)));
document.getElementById('syncGuideFix')?.addEventListener('click', () => setSyncMode('newbeat'));
// The tutorial in the guide of the UI's language (Portuguese, else English).
{
  const link = document.getElementById('syncTutorialLink');
  if (link && LANG !== 'pt') link.href = 'https://github.com/F100Pilot/RockForge/blob/main/docs/GUIDE.en.md#tutorial-syncing-the-example-project';
}
document.getElementById('snapBeats')?.addEventListener('change', e => {
  snapToBeats = e.target.checked;
  if (arrangements.length) showArr(currentArr);  // show/hide the grid
});
document.getElementById('snapDiv')?.addEventListener('change', e => {
  const v = e.target.value;
  snapDiv = v === 'bars' || v === 'cursor' || v === 'marked' ? v : Number(v);
  if (arrangements.length) showArr(currentArr);  // redraw the grid at the new resolution
});

// ---- Visual sync tool (GP jobs) ----

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

let tickGain = 1.0;
// The slider reaches 4 for the rendered score (limited, see scoreBus); the plain
// voices have no limiter and keep the 0-2 range they always had.
const TICK_PLAIN_MAX_GAIN = 2;
document.getElementById('tickVolume')?.addEventListener('input', e => {
  tickGain = parseFloat(e.target.value);
  tickLayer.setGain();
});
document.getElementById('syncTick')?.addEventListener('change', () => { refreshTickTrack(); renderAllCharts(); });
document.getElementById('musicVolume')?.addEventListener('input', e => {
  if (playGain) playGain.gain.value = parseFloat(e.target.value);
});

// The metronome's switch and volume, remembered in this browser.
let metroGain = 1.0;
(() => {
  const vol = document.getElementById('metroVolume'), on = document.getElementById('syncMetro');
  try {
    const v = parseFloat(localStorage.getItem('rf-metro-vol'));
    if (vol && Number.isFinite(v)) { vol.value = String(v); metroGain = v; }
    if (on) on.checked = localStorage.getItem('rf-metro') === '1';
  } catch { /* storage blocked */ }
  vol?.addEventListener('input', e => {
    metroGain = parseFloat(e.target.value);
    try { localStorage.setItem('rf-metro-vol', String(metroGain)); } catch { /* storage blocked */ }
  });
  on?.addEventListener('change', () => {
    try { localStorage.setItem('rf-metro', on.checked ? '1' : '0'); } catch { /* storage blocked */ }
    if (audioIsPlaying()) syncResetPointer();
    if (levelsOn && arrangements.length) showArr(currentArr);  // its lane in the audio bars
  });
})();
document.getElementById('playbackSpeed')?.addEventListener('change', e => setPlaybackRate(parseFloat(e.target.value)));
function makeOption(text, value) {
  const o = document.createElement('option');
  o.textContent = text;
  o.value = value;
  return o;
}
// The playback speed, from the selector or from a passage trained faster. `seek` false: the
// caller seeks right after (the A–B loop going back to A), which starts the source at this rate.
function setPlaybackRate(rate, seek = true) {
  const sel = document.getElementById('playbackSpeed');
  if (sel && sel.value !== String(rate)) {
    if (![...sel.options].some(o => o.value === String(rate))) {
      const o = makeOption(`${Math.round(rate * 100)}%`, String(rate));
      const after = [...sel.options].find(x => parseFloat(x.value) < rate);
      sel.add(o, after || null);
    }
    sel.value = String(rate);
  }
  const now = audioTime();          // capture position under the OLD rate first
  playbackRate = rate;
  if (keepPitch && playbackRate !== 1 && playBuffer) prepareStretch();
  if (!seek) return;
  if (audioIsPlaying()) audioSeek(now);  // restart the source at the new rate
  else { const au = document.getElementById('syncAudio'); if (au) au.playbackRate = playbackRate; }
}

// ── Tone preview (test a CREATED tone's character on the score playback) ──────
// RockForge has no amp modelling, so this is an honest *character* approximation
// (clean / crunch / high-gain + brightness) via Web Audio waveshaping — NOT the
// real amp/cabinet sound (that only exists in-game / DLC Builder). The drive is
// derived from the tone's descriptors, its amp Gain knob, and any drive pedals.
let previewToneKey = '';
const _distCurves = {};
function distortionCurve(drive) {
  const bucket = Math.round(drive * 20);  // cache per 5% step (a synth has 100s of notes)
  if (_distCurves[bucket]) return _distCurves[bucket];
  const k = bucket / 20 * 100, n = 1024, curve = new Float32Array(n), deg = Math.PI / 180;
  for (let i = 0; i < n; i++) { const x = i * 2 / n - 1; curve[i] = (3 + k) * x * 20 * deg / (Math.PI + k * Math.abs(x)); }
  return (_distCurves[bucket] = curve);
}
function toneCharacter(tone) {
  if (!tone) return null;
  const d = (tone.descriptors || []).join(' ').toUpperCase();
  // Base drive from the gain category…
  let base = 0.12;
  if (d.includes('HIGH GAIN') || d.includes('DISTORTION') || d.includes('METAL')) base = 0.85;
  else if (d.includes('CRUNCH') || d.includes('OVERDRIVE') || d.includes('DRIVE')) base = 0.5;
  else if (d.includes('CLEAN')) base = 0.06;
  // …refined by the amp's actual knob values, so two tones of the SAME category
  // still sound different when their Gain / tone stack differ.
  let gain = null, treb = null, bass = null, pres = null;
  for (const [k, v] of Object.entries((tone.amp && tone.amp.knobs) || {})) {
    if (isNaN(+v)) continue;
    if (/gain|drive/i.test(k)) gain = +v;
    else if (/pres/i.test(k)) pres = +v;
    else if (/treb|high/i.test(k)) treb = +v;
    else if (/bass|low/i.test(k)) bass = +v;
  }
  let drive = gain != null ? base * 0.4 + (gain / 100) * 0.6 : base;
  const pedals = [...(tone.pre || []), ...(tone.post || []), ...(tone.racks || [])].filter(Boolean);
  if (pedals.some(p => /dist|overdrive|fuzz|metal|drive/i.test(p.key || ''))) drive += 0.18;
  drive = Math.max(0, Math.min(1, drive));
  // Brightness from the tone stack (treble/presence up, bass down) when present,
  // else the role — again so distinct tones read differently.
  let bright = d.includes('BASS') ? 0.25 : d.includes('LEAD') ? 0.7 : 0.5;
  if (treb != null || bass != null || pres != null) {
    const t = (treb ?? 50) / 100, b = (bass ?? 50) / 100, p = (pres ?? 50) / 100;
    bright = Math.max(0.1, Math.min(0.95, 0.35 + t * 0.4 + p * 0.2 - b * 0.15));
  }
  return { drive, bright, tone };
}
let previewToneTouched = false;  // did the user pick a preview source themselves?

// The tone key active at a given CHART time, following the tones marked on the
// score: the last tone change at/before that time, else the base tone (or the
// first extra / first created tone). toneChanges[].time and note.time share the
// chart timeline, so this compares directly.
function activeToneKeyAt(chartTime, kind) {
  const set = toneSetFor(kind);  // that chart's own tones (see switchToneSet)
  let key = set.tone_base || set.tone_names[0] || (jobTones[0] && jobTones[0].key) || null;
  for (const c of set.tone_changes) {  // already time-sorted (see cleanToneSet)
    if (c.time <= chartTime + 1e-6) key = c.name; else break;
  }
  return key;
}

// The character for the note at `chartTime`: none (plain voice), a single forced
// tone, or — in "follow the score" mode ('__follow__') — the tone marked at that
// point, so a chart with several tone changes mirrors each of them as it plays.
function toneCharForNote(chartTime, kind) {
  if (!previewToneKey || wwiseRenderAvailable) return null;  // with Wwise: the rendered track (wwiseScoreBuffer)
  const key = previewToneKey === '__follow__' ? activeToneKeyAt(chartTime, kind) : previewToneKey;
  return key ? toneCharacter(jobTones.find(t => t.key === key)) : null;
}

// Build one plucked note into `ctx` at `dest`, at the note's real pitch. Without
// a tone character it's the plain oscillator pluck (sawtooth+triangle through a
// lowpass); with one, it routes through a waveshaper (drive) and a brighter or
// darker filter to approximate that tone. Shared by the live tick and the
// offline synthesized-arrangement render so both sound the same.
// A plucked-string (Karplus-Strong) note buffer: a noise excitation fed through
// a short delay line with a averaging low-pass in the feedback loop, which is
// what makes it read as a real plucked guitar/bass string (harmonic-rich attack
// decaying to the fundamental) rather than a bare oscillator. `damping` sets the
// sustain. Baked-in attack/release fades avoid the noise-burst click and the
// truncation click at `dur`.
// Rendered buffers are cached per (pitch, duration, damping, sample rate): a
// guitar only has ~50 distinct pitches, and the DSP loop below runs ~10k
// iterations on the MAIN thread — regenerating it for every tick was a large
// per-note cost inside the animation frame, starving the playhead and adding
// GC pressure that glitches the audio. Rounding the pitch to 0.1 Hz is far
// finer than a semitone, so no note changes timbre.
const _karplusCache = new Map();
let _karplusCacheSamples = 0;

// How long a previewed note sounds: its sustain as drawn on screen, never
// shorter than a pick (NOTE_MIN_S, about the length every note had before, so
// short notes sound as they did) and capped so one held note cannot hold a buffer of
// minutes. Rounded to 50 ms so held notes still share cached buffers.
const NOTE_MIN_S = 0.24, NOTE_MAX_S = 6;
function noteSoundLength(sustain) {
  if (!(sustain > NOTE_MIN_S)) return NOTE_MIN_S;
  return Math.min(NOTE_MAX_S, Math.round(sustain * 20) / 20);
}
// A held note must still ring at its end: Karplus-Strong loses `damping` once
// per period, so a fixed 0.99 silenced a high note within a few tenths of a
// second however long it was held. Pick the per-period loss that leaves about
// a quarter of the level at the end, never decaying faster than the plucky
// 0.99 a short note has always used (and still uses, unchanged).
function karplusDamping(hz, dur) {
  if (dur <= NOTE_MIN_S) return 0.99;
  return Math.min(0.9995, Math.max(0.99, Math.pow(0.25, 1 / (Math.max(20, hz) * dur))));
}

// The samples of one plucked note, written into `out` (N = the delay line's
// length). It names nothing outside itself: the worker below runs this same
// function (its source is handed over as text), so a buffer made there and one
// made here cannot sound different.
function karplusSamples(out, N, damping, sr) {
  const total = out.length;
  const ring = new Float32Array(N);
  let prev = 0;
  // The pluck: noise, low-passed three times and with the comb of a pick
  // struck at 1/7 of the string — closer to what a pickup sends than raw
  // noise, whose top harmonics a distorted tone turned into fizz.
  for (let i = 0; i < N; i++) ring[i] = Math.random() * 2 - 1;
  for (let pass = 0; pass < 3; pass++) {
    prev = ring[N - 1];
    for (let i = 0; i < N; i++) { prev = prev * 0.6 + ring[i] * 0.4; ring[i] = prev; }
  }
  const pick = Math.max(1, Math.round(N / 7)), struck = ring.slice();
  let peak = 0;
  for (let i = 0; i < N; i++) { ring[i] = struck[i] - struck[(i + pick) % N]; peak = Math.max(peak, Math.abs(ring[i])); }
  for (let i = 0; i < N; i++) ring[i] /= peak || 1;
  for (let i = 0, pos = 0; i < total; i++) {
    const nx = pos + 1 === N ? 0 : pos + 1;
    const cur = ring[pos];
    out[i] = cur;
    ring[pos] = (cur + ring[nx]) * 0.5 * damping;
    pos = nx;
  }
  const atk = Math.min(total, Math.floor(sr * 0.002)), rel = Math.min(total, Math.floor(sr * 0.008));
  for (let i = 0; i < atk; i++) out[i] *= i / atk;
  for (let i = 0; i < rel; i++) out[total - 1 - i] *= i / rel;
}
// The samples of one note of the "Realista" voice, written into `out` (N = the delay line's length;
// `p` = {damping, bass, attack, db, click}; `seed` the noise of this variant). Like karplusSamples it
// names nothing outside itself (the worker runs its source), and the same arguments give the same
// samples. In order:
//  - the pick: noise whose brightness follows how hard it strikes (p.db, -2..+2), with the comb of a
//    pick at p.attack of the string, and a 2-4 ms click of filtered noise at the onset;
//  - the string: the Karplus loop with the same damping as always;
//  - the magnetic pickup: the comb of its place on the string (1/10 of it on a guitar's bridge
//    pickup, 1/6 on a bass), the resonance of pickup and cable (a 2nd-order low-pass, 3.5 kHz Q 1.8
//    on a guitar; 2.2 kHz Q 1.2 on a bass played with the fingers) and a gentle high-pass (70 / 40 Hz);
//  - then the level: the peak of the old voice (1), times the pick's own +-2 dB.
function guitarDiSamples(out, N, p, sr, seed) {
  const total = out.length, bass = !!p.bass;
  let st = seed | 0;
  const rnd = () => {
    st = (st + 0x6D2B79F5) | 0;
    let t = Math.imul(st ^ (st >>> 15), 1 | st);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const strength = Math.min(1, Math.max(0, (p.db + 2) / 4));
  const pole = 0.72 - 0.24 * strength;  // the harder the pick, the brighter the noise
  const ring = new Float32Array(N);
  let prev = 0;
  for (let i = 0; i < N; i++) ring[i] = rnd() * 2 - 1;
  for (let pass = 0; pass < 3; pass++) {
    prev = ring[N - 1];
    for (let i = 0; i < N; i++) { prev = prev * pole + ring[i] * (1 - pole); ring[i] = prev; }
  }
  const pick = Math.max(1, Math.round(N * p.attack)), struck = ring.slice();
  let peak = 0;
  for (let i = 0; i < N; i++) { ring[i] = struck[i] - struck[(i + pick) % N]; peak = Math.max(peak, Math.abs(ring[i])); }
  for (let i = 0; i < N; i++) ring[i] /= peak || 1;
  for (let i = 0, pos = 0; i < total; i++) {
    const nx = pos + 1 === N ? 0 : pos + 1;
    const cur = ring[pos];
    out[i] = cur;
    ring[pos] = (cur + ring[nx]) * 0.5 * p.damping;
    pos = nx;
  }
  const atk = Math.min(total, Math.floor(sr * 0.002)), rel = Math.min(total, Math.floor(sr * 0.008));
  for (let i = 0; i < atk; i++) out[i] *= i / atk;
  // the click of the pick on the string
  const cl = Math.min(total, Math.max(1, Math.floor(sr * p.click / 1000))), amp = 0.15 + 0.17 * strength;
  let c1 = 0, c2 = 0;
  for (let i = 0; i < cl; i++) {
    c1 = c1 * 0.5 + (rnd() * 2 - 1) * 0.5; c2 = c2 * 0.5 + c1 * 0.5;
    const e = 1 - i / cl;
    out[i] += amp * 2 * c2 * e * e;
  }
  // the pickup's place on the string: its comb (in place, from the end, so what it reads is untouched)
  const dly = (bass ? 1 / 6 : 1 / 10) * (N + 0.5), di = Math.floor(dly), fr = dly - di;
  for (let i = total - 1; i >= 0; i--) {
    const a = i - di, x1 = a >= 0 ? out[a] : 0, x2 = a - 1 >= 0 ? out[a - 1] : 0;
    out[i] -= x1 * (1 - fr) + x2 * fr;
  }
  // the pickup with its cable, then the gentle high-pass (RBJ biquads, direct form I)
  const biquad = (kind, fc, q) => {
    const w = 2 * Math.PI * Math.min(fc, sr * 0.45) / sr, cs = Math.cos(w), al = Math.sin(w) / (2 * q);
    const a0 = 1 + al, a1 = -2 * cs / a0, a2 = (1 - al) / a0;
    const k = kind === 'lp' ? 1 - cs : 1 + cs, b0 = k / 2 / a0, b1 = (kind === 'lp' ? k : -k) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < total; i++) {
      const x = out[i], y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y; out[i] = y;
    }
  };
  biquad('lp', bass ? 2200 : 3500, bass ? 1.2 : 1.8);
  biquad('hp', bass ? 40 : 70, 0.7071);
  peak = 0;
  for (let i = 0; i < total; i++) peak = Math.max(peak, Math.abs(out[i]));
  const k = Math.pow(10, p.db / 20) / (peak || 1);
  for (let i = 0; i < total; i++) out[i] *= k;
  for (let i = 0; i < rel; i++) out[total - 1 - i] *= i / rel;
}
function karplusKey(sr, hz, dur, damping) { return `${sr}:${hz.toFixed(1)}:${dur.toFixed(3)}:${damping}`; }
function karplusDelay(sr, hz) { return Math.max(2, Math.round(sr / Math.max(20, hz))); }
// Bounded by count and by memory (held notes make longer buffers); the buffers
// used longest ago go first, so a long song does not throw away the ones it is
// about to use again.
function cacheKarplus(ck, buf) {
  for (const [k, b] of _karplusCache) {
    if (_karplusCache.size < 256 && _karplusCacheSamples + buf.length <= 20e6) break;
    _karplusCache.delete(k); _karplusCacheSamples -= b.length;
  }
  _karplusCache.set(ck, buf);
  _karplusCacheSamples += buf.length;
}

function karplusBuffer(ctx, hz, dur, damping) {
  const sr = ctx.sampleRate;
  const ck = karplusKey(sr, hz, dur, damping);
  const hit = _karplusCache.get(ck);
  if (hit) { _karplusCache.delete(ck); _karplusCache.set(ck, hit); return hit; }
  const buf = ctx.createBuffer(1, Math.max(1, Math.floor(dur * sr)), sr);
  perfTask('karplus:sync', () => karplusSamples(buf.getChannelData(0), karplusDelay(sr, hz), damping, sr));
  cacheKarplus(ck, buf);
  return buf;
}

// One buffer of the "Realista" voice, made here (the cache, else on the spot).
function guitarBuffer(sr, pl) {
  const key = guitarKey(sr, pl), hit = _karplusCache.get(key);
  if (hit) { _karplusCache.delete(key); _karplusCache.set(key, hit); return hit; }
  const buf = new AudioBuffer({ length: Math.max(1, Math.floor(pl.dur * sr)), sampleRate: sr });
  perfTask('guitar:sync', () => guitarDiSamples(buf.getChannelData(0), karplusDelay(sr, pl.hz), guitarParams(pl), sr, guitarSeed(pl)));
  cacheKarplus(key, buf);
  return buf;
}
// The buffers a score is about to need, made in the worker: Map key → AudioBuffer (null where the
// worker is not there: guitarBuffer makes it on the spot). The Map keeps them for the render, so a
// cache that forgets the oldest cannot make a long song make them twice.
const _diWaiters = new Map();  // key → the promises' resolvers
function guitarAhead(sr, plans) {
  const got = new Map(), jobs = [];
  const w = karplusWorker();
  for (const pl of plans) {
    const key = guitarKey(sr, pl);
    if (got.has(key)) continue;
    const hit = _karplusCache.get(key);
    got.set(key, hit || null);
    if (hit || !w) continue;
    jobs.push(new Promise(resolve => {
      const cur = _diWaiters.get(key);
      if (cur) { cur.push(resolve); return; }
      _diWaiters.set(key, [resolve]);
      w.postMessage({ di: true, key, sr, N: karplusDelay(sr, pl.hz), total: Math.max(1, Math.floor(pl.dur * sr)), p: guitarParams(pl), seed: guitarSeed(pl) });
    }).then(buf => { got.set(key, buf); }));
  }
  return Promise.all(jobs).then(() => got);
}
// The notes about to sound are made AHEAD, in a worker. Made at the moment a
// note sounds, on the page's own thread, a held chord cost tens of ms (six
// strings of a few seconds each): the chord started late and the score
// stuttered. A note not ready in time is still made on the spot, as before.
let _ksWorker;  // undefined: not started yet; null: unavailable
const _ksPending = new Set();
function karplusWorker() {
  if (_ksWorker !== undefined) return _ksWorker;
  try {
    const src = `${karplusSamples}
${guitarDiSamples}
onmessage = e => {
  const d = e.data, out = new Float32Array(d.total);
  if (d.di) guitarDiSamples(out, d.N, d.p, d.sr, d.seed);
  else karplusSamples(out, d.N, d.damping, d.sr);
  postMessage({ key: d.key, sr: d.sr, out, di: !!d.di }, [out.buffer]);
};`;
    _ksWorker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    _ksWorker.onmessage = e => {
      const { key, sr, out, di } = e.data;
      if (di) {  // a buffer of the "Realista" voice somebody is waiting for
        const buf = new AudioBuffer({ length: out.length, sampleRate: sr });
        buf.copyToChannel(out, 0);
        cacheKarplus(key, buf);
        const ws = _diWaiters.get(key); _diWaiters.delete(key);
        if (ws) for (const r of ws) r(buf);
        return;
      }
      _ksPending.delete(key);
      if (!audioCtx || audioCtx.sampleRate !== sr || _karplusCache.has(key)) return;
      const buf = audioCtx.createBuffer(1, out.length, sr);
      buf.copyToChannel(out, 0);
      cacheKarplus(key, buf);
    };
    _ksWorker.onerror = () => {
      _ksWorker = null; _ksPending.clear();
      for (const ws of _diWaiters.values()) for (const r of ws) r(null);  // made on the spot instead
      _diWaiters.clear();
    };
  } catch { _ksWorker = null; }
  return _ksWorker;
}
function prewarmKarplus(ctx, hz, dur, damping) {
  const w = karplusWorker();
  if (!w) return;
  const sr = ctx.sampleRate, key = karplusKey(sr, hz, dur, damping);
  if (_karplusCache.has(key) || _ksPending.has(key)) return;
  _ksPending.add(key);
  w.postMessage({ key, sr, damping, N: karplusDelay(sr, hz), total: Math.max(1, Math.floor(dur * sr)) });
}

// One shared guitar cabinet per audio context, as an EQ chain: a low-mid body
// bump, a mid scoop, and a speaker high-roll-off — the coloration that makes a
// signal read as "through an amp/cab" rather than a raw string. (A synthesized
// convolution IR was tried but only added fizz, since Karplus-Strong is already
// dark; a real captured IR could drop into a ConvolverNode here later.) Every
// note routes through it, so they share one physical cabinet like a real rig.
const _cabinets = new WeakMap();
function getCabinet(ctx) {
  let cab = _cabinets.get(ctx);
  if (cab) return cab;
  const input = ctx.createGain();
  const body = ctx.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 110; body.gain.value = 4; body.Q.value = 0.7;
  const scoop = ctx.createBiquadFilter(); scoop.type = 'peaking'; scoop.frequency.value = 900; scoop.gain.value = -3; scoop.Q.value = 0.9;
  const roll = ctx.createBiquadFilter(); roll.type = 'lowpass'; roll.frequency.value = 4000; roll.Q.value = 0.7;
  const makeup = ctx.createGain(); makeup.gain.value = 1.3;
  input.connect(body); body.connect(scoop); scoop.connect(roll); roll.connect(makeup); makeup.connect(ctx.destination);
  cab = { input };
  _cabinets.set(ctx, cab);
  return cab;
}

// ── A tone's own chain (web/tone-chain.js) ──
// Pedals, amp, cabinet and racks planned from the tone's knobs and built once
// per audio context and tone: every note of that tone goes through it, so a
// chord distorts together as through one amp. Kept for the 8 tones used last.
let _toneChains = new WeakMap();  // ctx → Map(signature → chain)
// How each gear shapes the sound in the player's own game (GET /gear-model:
// its Wwise effects, values and knob curves, read on this machine). Loaded
// once; without a game the chain keeps its own approximation.
let gearModel = null, _gearModelLoad = null;
function loadGearModel() {
  if (gearModel) return Promise.resolve(gearModel);
  if (!_gearModelLoad) {
    _gearModelLoad = getJSON('/gear-model')
      .then(m => { gearModel = m && m.available ? m : { available: false, gears: {} }; _toneChains = new WeakMap(); return gearModel; })
      .catch(() => { gearModel = { available: false, gears: {} }; return gearModel; });
  }
  return _gearModelLoad;
}
function toneChainReady() {
  return !!(window.ToneChain && gearCatalogue && (gearCatalogue.amps || []).length);
}
// Every tone plays at one loudness in the preview, plus its Volume's step
// (ToneChain.toneLevelDb): each tone is played once, offline, through its own
// chain — the "Ouvir" phrase — and its level kept for the page. Without it the
// game's clean and distorted gear came out 20-25 dB apart on our notes (the
// project's Rhythm inaudible next to its Lead), and how loud a guitar through
// the game's cable really is is not known here. A tone not measured yet plays
// at a fixed estimate until it is.
const _toneLevels = new Map();  // tone signature → dB | Promise | null
function toneLevelKey(tone) {
  const cab = (tone.cabinet && tone.cabinet.key) || '';
  return JSON.stringify([tone.amp, tone.cabinet, tone.pre, tone.post, tone.racks, tone.volume])
    + '|' + (cabIrId(cab) || '') + '|' + (gearModel && gearModel.available ? 'game' : '');
}
async function measureToneLevel(tone) {
  const phrase = isBassToneDict(tone) ? TONE_PREVIEW_BASS : TONE_PREVIEW_GUITAR;
  const sr = 48000;
  const end = Math.max(...phrase.map(([at, notes, len]) => at + notes.length * STRUM_S + len)) + 0.5;
  const octx = new OfflineAudioContext(1, Math.ceil(end * sr), sr);
  const ir = await ensureCabIr(octx, (tone.cabinet && tone.cabinet.key) || '');
  const plan = ToneChain.planTone(tone, gearCatalogue, gearModel && gearModel.gears);
  plan.levelDb = ToneChain.MEASURE_LEVEL_DB;
  const chain = ToneChain.buildToneChain(octx, plan, ir);
  chain.output.connect(octx.destination);
  for (const [at, notes, len] of phrase) {
    notes.forEach((m, i) => {
      const hz = midiToHz(m), src = octx.createBufferSource();
      src.buffer = karplusBuffer(octx, hz, len, karplusDamping(hz, len));
      const g = octx.createGain(); g.gain.value = (notes.length > 1 ? 0.32 : 0.5) * 0.9;  // as voiceNote feeds a chain
      src.connect(g); g.connect(chain.input);
      src.start(0.05 + at + i * STRUM_S);
    });
  }
  const y = (await octx.startRendering()).getChannelData(0);
  chain.stop();
  let e = 0;
  for (const v of y) e += v * v;
  return ToneChain.toneLevelDb(10 * Math.log10(e / y.length + 1e-20), tone.volume);
}
function toneLevelFor(tone) {
  const key = toneLevelKey(tone);
  if (!_toneLevels.has(key)) {
    _toneLevels.set(key, measureToneLevel(tone)
      .then(db => { _toneLevels.set(key, db); return db; })
      .catch(() => { _toneLevels.set(key, null); return null; }));
  }
  return _toneLevels.get(key);
}
function getToneChain(ctx, tone) {
  if (!tone || !tone.amp || !toneChainReady()) return null;
  let m = _toneChains.get(ctx);
  if (!m) { m = new Map(); _toneChains.set(ctx, m); }
  const ir = cabIrFor(ctx, (tone.cabinet && tone.cabinet.key) || '');
  const level = toneLevelFor(tone);
  const levelDb = typeof level === 'number' ? level : null;
  const sig = JSON.stringify([tone.amp, tone.cabinet, tone.pre, tone.post, tone.racks, tone.volume]) + '|' + (ir ? ir.rfId : '')
    + '|' + (gearModel && gearModel.available ? 'game' : '') + '|' + levelDb;
  let chain = m.get(sig);
  if (chain) { m.delete(sig); m.set(sig, chain); return chain; }
  const plan = ToneChain.planTone(tone, gearCatalogue, gearModel && gearModel.gears);
  if (levelDb != null) plan.levelDb = levelDb;
  chain = ToneChain.buildToneChain(ctx, plan, ir);
  // the volume AFTER the tone: a distorted tone squashes whatever level goes
  // in, so the Notas slider has to act on what comes out (voiceNote sets it)
  chain.volume = ctx.createGain();
  chain.output.connect(chain.volume);
  chain.volume.connect(ctx.destination);
  m.set(sig, chain);
  while (m.size > 8) {
    const [k, old] = m.entries().next().value;
    m.delete(k); old.stop();
    try { old.volume.disconnect(); } catch { /* already gone */ }
  }
  return chain;
}

// ── Cabinet impulse responses the user gives (kept in this browser only) ──
// '*' = every cabinet, else one cabinet's key. Never a game file: the user's
// own WAV or one under a free licence (the card says so).
const CAB_IR_ALL = '*';
const cabIrRaw = new Map();   // id → {name, data: ArrayBuffer}
let _cabIrDecoded = new WeakMap();  // ctx → Map(id → AudioBuffer | 'pending' | 'failed')
function irDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('rockforge-cab-ir', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('irs');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function irStore(mode, fn) {
  const db = await irDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('irs', mode);
    fn(tx.objectStore('irs'));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
async function loadCabIrs() {
  try {
    const db = await irDb();
    await new Promise(resolve => {
      const req = db.transaction('irs', 'readonly').objectStore('irs').openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (c) { cabIrRaw.set(c.key, c.value); c.continue(); } else resolve();
      };
      req.onerror = () => resolve();
    });
  } catch { /* no IndexedDB here: the cabinets keep their filter */ }
}
// Without one of the user's, a cabinet uses the impulse response of the
// player's own game (GET /gear-ir/<key>: read from gears.psarc on this
// machine, kept in the work folder), when the game has it.
const GAME_IR = 'game:';
const gameIrRaw = new Map();  // cabinet key → Promise({name, data} | null)
function gameHasCabIr(cabKey) {
  const g = cabKey && gearModel && gearModel.available && gearModel.gears && gearModel.gears[cabKey];
  return !!(g && (g.effects || []).some(e => e.kind === 'convolution_reverb'));
}
function gameCabIr(cabKey) {
  if (!gameIrRaw.has(cabKey)) {
    gameIrRaw.set(cabKey, fetch('/gear-ir/' + encodeURIComponent(cabKey))
      .then(r => (r.ok ? r.arrayBuffer().then(data => ({
        name: 'game', data, levelDb: parseFloat(r.headers.get('X-Cabinet-Level-Db')) || 0,
      })) : null))
      .catch(() => null));
  }
  return gameIrRaw.get(cabKey);
}
function cabIrId(cabKey) {
  if (cabIrRaw.has(cabKey)) return cabKey;
  if (cabIrRaw.has(CAB_IR_ALL)) return CAB_IR_ALL;
  return gameHasCabIr(cabKey) ? GAME_IR + cabKey : null;
}
// The decoded impulse response for a cabinet, or null (not given, failed, or
// still decoding — decoding starts here, the next chain built uses it).
function cabIrFor(ctx, cabKey) {
  const id = cabIrId(cabKey);
  if (!id) return null;
  let m = _cabIrDecoded.get(ctx);
  if (!m) { m = new Map(); _cabIrDecoded.set(ctx, m); }
  const have = m.get(id);
  if (have && typeof have === 'object') return have;
  if (!have) ensureCabIr(ctx, cabKey);
  return null;
}
function ensureCabIr(ctx, cabKey) {
  const id = cabIrId(cabKey);
  if (!id) return Promise.resolve(null);
  let m = _cabIrDecoded.get(ctx);
  if (!m) { m = new Map(); _cabIrDecoded.set(ctx, m); }
  const have = m.get(id);
  if (have && typeof have === 'object') return Promise.resolve(have);
  if (have === 'failed') return Promise.resolve(null);
  m.set(id, 'pending');
  const raw = id.startsWith(GAME_IR) ? gameCabIr(id.slice(GAME_IR.length)) : Promise.resolve(cabIrRaw.get(id));
  return raw.then(entry => {
    if (!entry) throw new Error('missing');
    return ctx.decodeAudioData(entry.data.slice(0)).then(buf => {
      buf.rfId = `${id}:${entry.name}`;
      if (entry.levelDb) buf.rfLevelDb = entry.levelDb;  // the game's own level for this microphone
      m.set(id, buf);
      return buf;
    });
  }).catch(() => { m.set(id, 'failed'); return null; });
}
function forgetDecodedIrs() {
  _cabIrDecoded = new WeakMap();
  _toneChains = new WeakMap();
}
function renderCabIrCard() {
  const sel = document.getElementById('cabIrTarget');
  if (!sel) return;
  const cabName = k => (gearByKey(gearCatalogue && gearCatalogue.cabinets, k) || {}).name || k;
  const cabs = [...new Set(jobTones.map(t => t.cabinet && t.cabinet.key).filter(Boolean))];
  const prev = sel.value || CAB_IR_ALL;
  sel.innerHTML = `<option value="${CAB_IR_ALL}">${esc(T('Todas as colunas'))}</option>`
    + cabs.map(k => `<option value="${esc(k)}">${esc(cabName(k))}</option>`).join('');
  sel.value = [...sel.options].some(o => o.value === prev) ? prev : CAB_IR_ALL;
  const list = document.getElementById('cabIrList');
  list.textContent = cabIrRaw.size
    ? [...cabIrRaw].map(([id, v]) => `${id === CAB_IR_ALL ? T('Todas as colunas') : cabName(id)}: ${v.name}`).join(' · ')
    : gearModel && gearModel.available && Object.values(gearModel.gears || {}).some(g => (g.effects || []).some(e => e.kind === 'convolution_reverb'))
      ? T('Sem ficheiro teu: as colunas usam a resposta a impulso do teu Rocksmith.')
      : T('Sem resposta a impulso: as colunas usam um filtro aproximado.');
  document.getElementById('cabIrClear').disabled = !cabIrRaw.has(sel.value);
}
document.getElementById('cabIrTarget').addEventListener('change', renderCabIrCard);
document.getElementById('cabIrFile').addEventListener('change', async e => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const target = document.getElementById('cabIrTarget').value || CAB_IR_ALL;
  try {
    const data = await file.arrayBuffer();
    // checked before it is kept: it has to decode as audio
    const probe = new OfflineAudioContext(1, 1, 48000);
    await probe.decodeAudioData(data.slice(0));
    const entry = { name: file.name, data };
    await irStore('readwrite', st => st.put(entry, target));
    cabIrRaw.set(target, entry);
    forgetDecodedIrs();
    renderCabIrCard();
    toast(T('Resposta a impulso guardada: {name}', { name: file.name }));
  } catch {
    toast(T('Esse ficheiro não se lê como áudio.'));
  }
});
document.getElementById('cabIrClear').addEventListener('click', async () => {
  const target = document.getElementById('cabIrTarget').value || CAB_IR_ALL;
  try { await irStore('readwrite', st => st.delete(target)); } catch { /* nothing kept */ }
  cabIrRaw.delete(target);
  forgetDecodedIrs();
  renderCabIrCard();
});
loadCabIrs().then(renderCabIrCard);
loadGearModel().then(renderCabIrCard);

// Build one plucked note into `ctx`, at the note's real pitch, through the shared
// cabinet — so it sounds like a guitar playing that note. Without a tone it's a
// clean plucked string; with one, a waveshaper (drive) + brightness filter
// approximate the tone's character before the cabinet.
// `volume` scales what is heard (the Notas slider): before the older
// approximation, after the tone's own chain — whose input keeps `peak`.
function voiceNote(ctx, dest, hz, t0, dur, peak, char, glide = null, volume = 1) {  // dest kept for signature; routed via cabinet
  const src = ctx.createBufferSource();
  // A short note keeps the plucky 0.99 decay (attack emphasised); a held one
  // decays slowly enough to ring for its whole length (karplusDamping).
  src.buffer = karplusBuffer(ctx, hz, dur, karplusDamping(hz, dur));
  // A slide glides to where it lands: the string's pitch moves by `semis`
  // from `from` (a fraction of the note) to its end — the whole note for a
  // pitched slide, the end for a slide out with no target pitch.
  if (glide && glide.semis) {
    const start = t0 + dur * (glide.from || 0);
    src.playbackRate.setValueAtTime(1, start);
    src.playbackRate.linearRampToValueAtTime(Math.pow(2, glide.semis / 12), t0 + dur);
  } else if (glide && glide.curve) {
    // A bend follows its curve: [fraction of the note, half-steps] (issue #21).
    const rate = st => Math.pow(2, st / 12);
    const c = glide.curve;
    src.playbackRate.setValueAtTime(c[0][0] <= 0 ? rate(c[0][1]) : 1, t0);
    for (const [f, st] of c) src.playbackRate.linearRampToValueAtTime(rate(st), t0 + dur * f);
  }
  // The tone's own chain (pedals, amp, cabinet, racks) when the catalogue is
  // here; else the older character approximation below.
  const chain = char && char.tone ? getToneChain(ctx, char.tone) : null;
  const mk = !chain && char && char.drive > 0.03 ? 1 + char.drive * 0.8 : 1;  // makeup: distortion compresses
  const lvl = ctx.createGain(); lvl.gain.value = Math.max(0.0001, peak * mk * (chain ? 1 : volume)) * 0.9;
  if (chain) chain.volume.gain.value = Math.max(0, volume);
  if (!chain && char && char.drive > 0.03) {
    const drv = ctx.createGain(); drv.gain.value = 1 + char.drive * 8;   // push into the shaper
    const ws = ctx.createWaveShaper(); ws.curve = distortionCurve(char.drive); ws.oversample = '2x';
    const bright = ctx.createBiquadFilter(); bright.type = 'lowpass'; bright.Q.value = 0.7;
    bright.frequency.value = Math.min(9000, 1500 + char.bright * 6000);   // tame fizz, follow brightness
    src.connect(drv); drv.connect(ws); ws.connect(bright); bright.connect(lvl);
  } else {
    src.connect(lvl);
  }
  // A selected tone goes through the cabinet (amped colour); "Voz simples" (no
  // tone) is a dry note tick straight out — no cabinet, no distortion.
  lvl.connect(chain ? chain.input : char ? getCabinet(ctx).input : ctx.destination);
  src.start(t0); src.stop(t0 + dur + 0.05);
  return src;
}

// Per-note "tick": a short plucked-string tone AT THE NOTE'S REAL PITCH, shaped
// by the preview tone active at this note's chart time (if any). Gain follows
// the Notas slider (0-200% for the plain voice).
// `sustain` is the note's held time as drawn (seconds); a held note sounds
// for that long instead of as a pick.
// `when` (audio-context time) schedules it ahead; without it, it sounds now.
function playNote(midi, chartTime, sustain = 0, when = null, glide = null) {
  if (!audioCtx || midi == null) return null;
  return voiceNote(audioCtx, audioCtx.destination, midiToHz(midi), when ?? audioCtx.currentTime,
    noteSoundLength(sustain), 0.6, toneCharForNote(chartTime), glide, Math.min(tickGain, TICK_PLAIN_MAX_GAIN));
}

// How a sliding note's pitch moves (voiceNote's `glide`), or null: to the
// landing fret over the whole note, or — a slide out with no target pitch —
// over its last half.
// What a note's pitch does while it sounds: a slide's glide, else its bend's
// curve (GitHub issue #21: a bend used to sound as a plain note).
function noteGlide(a, n) { return slideGlide(a, n) || bendGlide(n); }
function bendGlide(n) {
  const peak = n.bend_semitones || 0;
  if (!(peak > 0)) return null;
  const d = bendDur(n.sustain);
  const curve = (Array.isArray(n.bend_curve) && n.bend_curve.length ? n.bend_curve : [[d, peak]])
    .map(([t, st]) => [Math.min(1, Math.max(0, t / d)), st]);
  return { curve };
}
function slideGlide(a, n) {
  if (!(n.slide_to >= 0) || n.slide_to === n.fret) return null;
  const semis = noteMidi(a, n.string, n.slide_to) - noteMidi(a, n.string, n.fret);
  return { semis, from: n.slide_unpitched ? 0.5 : 0 };
}

// The ticks are scheduled a little AHEAD, each at the exact instant of the
// recording it belongs to. Started "now" when a frame noticed the note had
// passed, every tick sounded up to a frame late (more when a frame was late),
// so chords trailed the music. Scheduled ones not yet started are cancelled
// on pause, seek and any reset of the tick pointer (they are scheduled again).
const TICK_AHEAD_S = 0.12;
let scheduledTicks = [];  // [source, audio-context start time]
function cancelScheduledTicks() {
  const now = audioCtx ? audioCtx.currentTime : 0;
  for (const [src, at] of scheduledTicks) if (at > now) { try { src.stop(); } catch { /* already stopped */ } }
  scheduledTicks = [];
}

// The metronome: a click on every beat of the chart AS DRAWN — its pending tempo and
// corrections included, through the same warp as the notes — the first beat of each bar
// higher. Against the recording it says whether the chart's beat grid sits on the song's
// beat. Scheduled ahead like the ticks (and cancelled with them); a click found more than
// METRO_LATE_S late (a stalled frame) is skipped rather than sounded off the beat.
const METRO_LATE_S = 0.03;
let metroIdx = 0;
const downbeatCache = new WeakMap();
function isDownbeat(a, t) {
  let set = downbeatCache.get(a);
  if (!set) { set = new Set((a.bars || []).map(b => Math.round(b.time * 1000))); downbeatCache.set(a, set); }
  return set.has(Math.round(t * 1000));
}
function playClick(accent, when = null) {
  if (!audioCtx || !(metroGain > 0)) return null;
  const t0 = when ?? audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  osc.type = 'triangle';
  osc.frequency.value = accent ? 1760 : 1320;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.45 * metroGain * (accent ? 1 : 0.7), t0 + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.06);
  osc.connect(g).connect(audioCtx.destination);
  osc.start(t0); osc.stop(t0 + 0.07);
  return osc;
}

// What a note of the chart sounds as in the tick: its MIDI pitch and how long
// it is held as drawn (null for a note the tick does not play).
function tickSound(a, note, warp) {
  if (!(note.string >= 0 && note.string < stringCount(a) && note.fret >= 0)) return null;
  const at = warp(previewScale(note.time));
  const held = note.sustain > 0 ? warp(previewScale(note.time + note.sustain)) - at : 0;
  return { midi: noteMidi(a, note.string, note.fret), held, glide: noteGlide(a, note) };
}
// Hand the worker the notes of the next few seconds, so each is ready when it
// sounds. A cached or requested note costs nothing, so a frame only walks a
// handful of notes.
const PREWARM_AHEAD_S = 3;
function prewarmTicks(a, notes, warp, now) {
  if (!audioCtx || !karplusWorker()) return;
  for (let i = tickIdx, n = 0; i < notes.length && n < 64; i++, n++) {
    if (warp(previewScale(notes[i].time)) > now + PREWARM_AHEAD_S) break;
    const snd = tickSound(a, notes[i], warp);
    if (!snd) continue;
    const hz = midiToHz(snd.midi), dur = noteSoundLength(snd.held);
    prewarmKarplus(audioCtx, hz, dur, karplusDamping(hz, dur));
  }
}

// Render one arrangement's notes to a clean AudioBuffer (offline), placing each
// note at the recording-clock time it currently occupies on screen —
// warp(previewScale(t)) - viewOrigin, parameterized by the arrangement's own
// pending sync so it's correct regardless of which tab is open. Used as a
// selectable "Lead/Rhythm (sintetizada)" audio source: an isolated clean
// reference of just that guitar's part, to check the sync of each arrangement
// against the recording by ear. Reflects the pending sync at the moment it's
// selected (re-pick the source to refresh after more edits).
// The notes the GP lyrics are sung on (GET /jobs/{id}/vocal-line), as of the
// last build, in the lyrics' own clock — offered as "Voz (sintetizada)" so the
// rhythm the words follow can be heard against the recording.
let vocalLine = { notes: [], gp_has_lyrics: false };
const VOICE_SOURCE = 'Voz';
async function loadVocalLine(id) {
  vocalLine = { notes: [], gp_has_lyrics: false };
  try {
    const r = await fetch(`/jobs/${id}/vocal-line`);
    if (r.ok) vocalLine = await r.json();
  } catch { /* then the source is simply not offered */ }
  if (!selectedJob || selectedJob.id !== id) return;
  populateAudioSources();
  document.getElementById('lyricsFromScore').hidden = !(isGpJob() && vocalLine.gp_has_lyrics);
}

// The vocal line as a sung-like tone, not a plucked string: each note held for
// its written length, with a little vibrato. It sits where the lyrics are drawn
// (their clock + the built intro silence), so a word and its note sound
// together. A note with no pitch in the file plays an A4. The samples are
// computed directly, not through audio nodes: a few hundred scheduled
// oscillators took several times longer to render than the whole line needs.
async function synthesizeVoice() {
  const notes = vocalLine.notes || [];
  if (!notes.length) return null;
  const sr = 44100;
  const last = notes.reduce((m, n) => Math.max(m, n.time + n.length), 0);
  const buf = new AudioBuffer({
    length: Math.ceil((last + leadInBuilt + 1) * sr), sampleRate: sr, numberOfChannels: 1,
  });
  const out = buf.getChannelData(0);
  // The vocal line is the score's, so it follows the pending chart corrections.
  const follow = lyricSyncMap();
  for (const n of notes) {
    const hz = midiToHz(n.midi ?? 69);
    const start = follow(n.time);
    const dur = Math.max(0.08, follow(n.time + n.length) - start);
    const i0 = Math.round((start + leadInBuilt) * sr);
    const len = Math.min(Math.round(dur * sr), out.length - i0);
    const attack = 0.02 * sr, release = Math.min(0.06, dur / 3) * sr;
    let phase = 0;
    for (let k = 0; k < len; k++) {
      const t = k / sr;
      const vibrato = 1 + 0.006 * Math.sin(2 * Math.PI * 5.5 * t) * Math.min(1, t / 0.25);
      phase += 2 * Math.PI * hz * vibrato / sr;
      const env = Math.min(1, k / attack, (len - k) / release);
      // A soft vowel: the fundamental with a little of the 2nd and 3rd harmonic.
      out[i0 + k] += 0.3 * env * (Math.sin(phase) + 0.35 * Math.sin(2 * phase) + 0.12 * Math.sin(3 * phase));
    }
  }
  return buf;
}

// The notes of chart `a` as they sound: [{t, chartT, midi, len, glide}], `t`
// from `place(chartTime)` (seconds of the buffer they are played from).
function chartNoteEvents(a, place) {
  const events = [];
  for (const n of soundingNotes(a)) {
    if (n.string < 0 || n.string >= stringCount(a) || n.fret < 0) continue;
    const tRec = place(n.time);
    if (tRec < 0) continue;
    const len = noteSoundLength(n.sustain > 0 ? place(n.time + n.sustain) - tRec : 0);
    events.push({ t: tRec, chartT: n.time, midi: noteMidi(a, n.string, n.fret), len, glide: noteGlide(a, n) });
  }
  return events;
}

async function synthesizeArrangement(kind) {
  if (kind === VOICE_SOURCE) return synthesizeVoice();
  const a = arrangements.find(x => x.kind === kind);
  if (!a || !a.notes) return null;
  synthNotesSig[kind] = JSON.stringify(noteOverridesByKind[kind] || []);
  const sr = 44100;
  const gp = isGpJob();
  const ratio = tempoRatioOf(a);
  const warp = buildTimeWarp(syncAnchorsByKind[kind] || []);
  const pad = livePad();  // previewScale's own shift
  // Same recording-clock position the note is drawn at (see previewScale /
  // timeToX): GP applies tempo/offset/anchor sync; audio-ML notes are already
  // at raw recording time.
  const events = chartNoteEvents(a, t => (gp ? warp((t - scoreShift) * ratio + pad) - viewOrigin : t));
  if (!events.length) return null;
  // With the player's Wwise, the tone is the game's own (each part of the chart
  // in the tone marked there); the notes go in with no tone of ours.
  if (wwiseScoreOn()) {
    try {
      return await wwiseScoreBuffer(kind, events);
    } catch (err) {
      toast(T('O render no Wwise falhou: {msg}', { msg: err.message || String(err) }));
    }
  }
  const maxT = Math.max(...events.map(ev => ev.t + ev.len));
  const dur = maxT + 0.5;
  const OACtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const octx = new OACtx(1, Math.ceil(dur * sr), sr);
  // The synthesized source carries the preview tone too, following the tones
  // marked on the score (per-note) when '__follow__' is selected.
  for (const ev of events)
    voiceNote(octx, octx.destination, midiToHz(ev.midi), ev.t, ev.len, 0.5,
      toneCharForNote(ev.chartT, kind), ev.glide);
  return await octx.startRendering();
}

// ── The score through the game's own effects (the player's Wwise 2013) ──
// The chart's notes are cut into parts by the tone they are played in (the
// tone chosen in "Testar tom", or the one marked at each note when it follows
// the score); each part's notes are rendered with no tone, sent through its
// tone (POST /tone-render, kept by the server under `key`), brought to the
// preview's loudness by that tone's "Ouvir" level and laid at its place —
// a part's tail (a delay, a reverb) rings on over the next, as a mix.
function wwiseScoreOn() { return wwiseRenderAvailable && !!previewToneKey; }
function hashText(str) {  // FNV-1a, 52 bits: a render's key, never a secret
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + (h2 & 0xfffff).toString(16).padStart(5, '0');
}
function scoreToneParts(kind, events) {
  const keyOf = ev => (previewToneKey === '__follow__' ? activeToneKeyAt(ev.chartT, kind) : previewToneKey);
  const parts = [];
  for (const ev of events) {
    const key = keyOf(ev) || null, last = parts[parts.length - 1];
    if (last && last.key === key) last.events.push(ev);
    else parts.push({ key, events: [ev] });
  }
  for (const p of parts) {
    p.tone = p.key ? jobTones.find(t => t.key === p.key) || null : null;
    p.real = guitarVoiceReal;  // the voice this score is rendered with, fixed when the parts are made
    p.bass = kind === 'Bass';
    p.start = Math.max(0, p.events[0].t - 0.02);
    p.end = Math.max(...p.events.map(ev => ev.t + ev.len));
    p.sig = hashText(JSON.stringify(p.events.map(ev => [
      Math.round((ev.t - p.start) * 1000), ev.midi, Math.round(ev.len * 1000), ev.glide || 0])));
  }
  return parts;
}
function scoreTrackSig(parts) {
  return hashText(JSON.stringify(parts.map(p => [p.start.toFixed(3), p.sig, p.tone ? wwiseToneJson(p.tone) : '', p.tone ? p.tone.volume : 0]))) + stereoTag()
    + (parts.length ? voiceTag(parts[0].real, parts[0].bass) : '');
}
// How late the render comes out of the effects (samples): the lag, 0-80 ms,
// that best lines up the attacks (positive changes of a 1 ms peak envelope) of
// `wet` with those of `dry`, over their first 30 s. The game's effects delay
// the sound a little (18 ms measured on a Plexi chain); laid back by that, a
// rendered note sounds where the score draws it.
const WWISE_LAG_MAX_MS = 80;
// `x` is one array, or a list of the channels' arrays (the peak is over all of them)
function attackEnvelope(x, bins, per) {
  const chs = Array.isArray(x) ? x : [x];
  const out = new Float32Array(bins);
  let prev = 0;
  for (let k = 0; k < bins; k++) {
    let m = 0;
    for (const c of chs) for (let i = k * per, e = Math.min(c.length, i + per); i < e; i++) { const v = Math.abs(c[i]); if (v > m) m = v; }
    out[k] = Math.max(0, m - prev); prev = m;
  }
  return out;
}
function renderLagSamples(dry, wet, sr = WWISE_SR) {
  const per = Math.round(sr / 1000);
  const wetLen = Array.isArray(wet) ? wet[0].length : wet.length;
  const bins = Math.floor(Math.min(dry.length, wetLen, 30 * sr) / per) - WWISE_LAG_MAX_MS;
  if (bins < 100) return 0;
  const ed = attackEnvelope(dry, bins + WWISE_LAG_MAX_MS, per), ew = attackEnvelope(wet, bins + WWISE_LAG_MAX_MS, per);
  let best = 0, lag = 0;
  for (let L = 0; L <= WWISE_LAG_MAX_MS; L++) {
    let acc = 0;
    for (let k = 0; k < bins; k++) acc += ed[k] * ew[k + L];
    if (acc > best) { best = acc; lag = L; }
  }
  return lag * per;
}
// The browser's offline render goes through every note of a context for every 128
// samples, sounding or not: a whole song in one took minutes (120 s of notes: 26 s).
// So a part is rendered a few seconds at a time, each window's notes in a context of
// its own that lasts until they fall silent, and added up: the same samples.
const DRY_WINDOW = Math.round(4 * WWISE_SR / 128) * 128;  // whole blocks: where the notes' ramps step
function dryWindows(events, off, start) {  // → [[note indexes], …] by the window each starts in
  const out = [];
  events.forEach((ev, k) => {
    const w = Math.max(0, Math.floor((ev.t - start + off[k]) * WWISE_SR / DRY_WINDOW));
    (out[w] = out[w] || []).push(k);
  });
  return out;
}
async function renderPartDry(p) {
  const all = new Float32Array(Math.ceil((p.end - p.start + WWISE_TAIL_S) * WWISE_SR));
  // "Realista": each note's plan, its place in a strum, and its buffers made ahead in the worker
  let plans = null, off = new Float64Array(p.events.length), got = null;
  if (p.real) {
    plans = p.events.map(ev => diPlanNote(ev.t, ev.midi, ev.len, p.bass, ev.glide));
    off = diStrumOffsets(p.events, plans);
    got = await guitarAhead(WWISE_SR, plans);
  }
  const windows = dryWindows(p.events, off, p.start);
  for (let w = 0; w < windows.length; w++) {
    const here = windows[w];
    if (!here) continue;
    const from = w * DRY_WINDOW, t0 = p.start + from / WWISE_SR;
    // a bent note's buffer may play slower than it was made, but it is stopped at its length
    const until = Math.max(...here.map(k => p.events[k].t + off[k] + p.events[k].len)) + 0.1;
    const octx = new OfflineAudioContext(1, Math.min(all.length - from, Math.ceil((until - t0) * WWISE_SR)), WWISE_SR);
    // Scheduled in slices of ~8 ms, with a breath between them, so the score goes on drawing
    for (let i = 0; i < here.length;) {
      const end = perfSpan('wwise:dry-schedule'), t = performance.now();
      do {
        const k = here[i++], ev = p.events[k], at = ev.t - t0 + off[k];
        if (plans) {
          const pl = plans[k];
          startDiNote(octx, octx.destination, pl, got.get(guitarKey(WWISE_SR, pl)) || guitarBuffer(WWISE_SR, pl), at, 0.5 * 0.9);
        } else voiceNote(octx, octx.destination, midiToHz(ev.midi), at, ev.len, 0.5, null, ev.glide);
      } while (i < here.length && performance.now() - t < 8);
      end();
      if (i < here.length) await yieldToMain();
    }
    const x = (await octx.startRendering()).getChannelData(0);
    for (let i = 0; i < x.length; i++) all[from + i] += x[i];
  }
  return all;
}

// ── The samples of a render, crunched in web/audio-worker.js ──
// The score's render through Wwise is sums over ~10 million samples (the WAV of
// the dry notes, the lag, the mix of the parts): on the page's own thread each
// step froze the playing score for 20-100 ms. A SampleBank holds the arrays of
// one render in the worker and answers with small numbers; arrays cross as copies
// or Transferables. The local bank does the same on the page (the way it was
// before), for when the worker cannot start or dies halfway: a render that loses
// its worker is simply run again on the local bank (the server kept its renders).
let _awWorker;  // undefined: not started; null: unavailable
const _awPending = new Map();
let _awSeq = 0;
function audioWorker() {
  if (_awWorker !== undefined) return _awWorker;
  try {
    _awWorker = new Worker('/audio-worker.js');
    _awWorker.onmessage = e => {
      const p = _awPending.get(e.data.id);
      if (!p) return;
      _awPending.delete(e.data.id);
      if (e.data.error) p.reject(Object.assign(new Error(e.data.error), { bankFailed: true }));
      else p.resolve(e.data);
    };
    _awWorker.onerror = () => {
      _awWorker = null;
      for (const p of _awPending.values()) p.reject(Object.assign(new Error('audio worker failed'), { bankFailed: true }));
      _awPending.clear();
    };
  } catch { _awWorker = null; }
  return _awWorker;
}
function awCall(msg, transfer) {
  const w = audioWorker();
  if (!w) return Promise.reject(Object.assign(new Error('audio worker unavailable'), { bankFailed: true }));
  return new Promise((resolve, reject) => {
    const id = ++_awSeq;
    _awPending.set(id, { resolve, reject });
    w.postMessage({ ...msg, id }, transfer || []);
  });
}
let _bankSeq = 0;
const SAMPLE_CHUNK = 1 << 20;
function workerSampleBank() {
  const tag = `b${++_bankSeq}`, keys = [];
  const mk = () => { const k = `${tag}:${keys.length}`; keys.push(k); return k; };
  return {
    local: false,
    // Sent in pieces of 4 MB (each a copy, transferred): one 40 MB message held the page's
    // thread for ~20 ms, and every answer in between lets the page draw.
    async put(f32) {
      const key = mk();
      await awCall({ op: 'alloc', key, length: f32.length });
      for (let at = 0; at < f32.length; at += SAMPLE_CHUNK) {
        const part = f32.slice(at, at + SAMPLE_CHUNK);
        await awCall({ op: 'fill', key, at, data: part }, [part.buffer]);
      }
      return key;
    },
    async wav16(key) { return (await awCall({ op: 'wav16', key, rate: WWISE_SR })).wav; },
    // The render's WAV bytes (the caller took them: handed over, not copied) → its samples here.
    async wet(data) {
      const key = mk(), r = await awCall({ op: 'wet', key, wav: data, rate: WWISE_SR }, [data]);
      if (r.ok) return { key, length: r.length, channels: r.channels };
      const dec = await decodeWwise(r.wav);  // a format only the browser reads
      const ch = Math.min(2, dec.numberOfChannels), f = ch === 2 ? new Float32Array(dec.length * 2) : dec.getChannelData(0);
      if (ch === 2) {
        const a = dec.getChannelData(0), b = dec.getChannelData(1);
        for (let i = 0; i < dec.length; i++) { f[2 * i] = a[i]; f[2 * i + 1] = b[i]; }
      }
      await awCall({ op: 'put', key, data: f, ch });
      return { key, length: dec.length, channels: ch };
    },
    async piece(src, from, to, tail) { const key = mk(); await awCall({ op: 'piece', key, src, from, to, tail }); return key; },
    async join(srcs) { const key = mk(); await awCall({ op: 'join', key, keys: srcs }); return key; },
    async cut(src, from, n) { const key = mk(); return { key, length: (await awCall({ op: 'cut', key, src, from, n })).length }; },
    async lag(dry, wet) { return (await awCall({ op: 'lag', dry, wet, rate: WWISE_SR })).lag; },
    async rms(key) { return (await awCall({ op: 'rms', key })).db; },
    async mix(parts, len) { const r = await awCall({ op: 'mix', parts, len }); return r.out2 ? [r.out, r.out2] : [r.out]; },
    release() { if (keys.length && _awWorker) _awWorker.postMessage({ op: 'drop', keys: keys.splice(0) }); },
  };
}
function localSampleBank() {
  const m = new Map();  // key → the channels' arrays (1 or 2)
  const mk = chs => { const k = `l${m.size}`; m.set(k, chs); return k; };
  return {
    local: true,
    async put(f32) { return mk([f32]); },
    async wav16(key) { return perfTask('wwise:wav16', () => wav16Bytes(m.get(key)[0], WWISE_SR)); },
    async wet(data) {
      const dec = await decodeWwise(data), channels = Math.min(2, dec.numberOfChannels);
      return { key: mk(Array.from({ length: channels }, (_, c) => dec.getChannelData(c))), length: dec.length, channels };
    },
    async piece(src, from, to, tail) {
      const piece = new Float32Array(to - from + tail);
      perfTask('wwise:piece', () => piece.set(m.get(src)[0].subarray(from, to)));
      return mk([piece]);
    },
    async join(srcs) {
      const parts = srcs.map(k => m.get(k)[0]), all = new Float32Array(parts.reduce((n, x) => n + x.length, 0));
      let at = 0;
      for (const x of parts) { all.set(x, at); at += x.length; }
      return mk([all]);
    },
    async cut(src, from, n) {
      const chs = m.get(src).map(x => x.subarray(from, from + n));
      return { key: mk(chs), length: chs[0].length };
    },
    async lag(dry, wet) {
      const w = m.get(wet);
      return perfTask('wwise:lag', () => renderLagSamples(m.get(dry)[0], w.length === 1 ? w[0] : w));
    },
    async rms(key) { return perfTask('wwise:rms', () => rmsDbOfChannels(m.get(key))); },
    async mix(parts, len) {
      const outs = Array.from({ length: parts.some(p => m.get(p.key).length === 2) ? 2 : 1 }, () => new Float32Array(len));
      perfTask('wwise:mix', () => {
        for (const p of parts) {
          const x = m.get(p.key), n = x[0].length - p.from;
          for (let c = 0; c < outs.length; c++) {
            const src = x[Math.min(c, x.length - 1)], out = outs[c];
            for (let i = 0; i < n; i++) out[p.at + i] += src[p.from + i] * p.gain;
          }
        }
      });
      return outs;
    },
    release() { m.clear(); },
  };
}
// Runs build(bank) on the worker's bank; when the worker is not there (or dies
// halfway) again on the page's own.
async function withSampleBank(build) {
  if (audioWorker()) {
    const bank = workerSampleBank();
    try { return await build(bank); } catch (err) {
      if (!(err && err.bankFailed)) throw err;
    } finally { bank.release(); }
  }
  const local = localSampleBank();
  try { return await build(local); } finally { local.release(); }
}
// An AudioBuffer of the channels the bank mixed (one array, or two), filled in pieces (a 40 MB
// copy in one go froze the score for a frame or two).
async function bufferOfSamples(channels) {
  const length = channels[0].length;
  const out = new AudioBuffer({ length, numberOfChannels: channels.length, sampleRate: WWISE_SR });
  for (let c = 0; c < channels.length; c++) {
    const samples = channels[c];
    for (let at = 0; at < length; at += SAMPLE_CHUNK) {
      out.copyToChannel(samples.subarray(at, at + SAMPLE_CHUNK), c, at);
      if (at + SAMPLE_CHUNK < length || c + 1 < channels.length) await yieldToMain();
    }
  }
  return out;
}
const wwiseTracks = new Map();  // track signature → Promise<AudioBuffer>
// One render per tone, not one per change of tone: Wwise runs once for every two
// effects of a tone and each run takes about a second whatever the length, so the
// notes of all the parts in one tone go in together, one after the other (each with
// room for its tail), behind the "Ouvir" phrase, whose level brings the tone to the
// preview's loudness. The answer is cut back into the parts.
const WWISE_BATCH_S = 450;  // a WAV under the server's 48 MB (a longer score takes another render)
// Splits lengths (samples) into runs no longer than `max` (one that is longer goes alone).
function batchLengths(lengths, max) {
  const out = [];
  let cur = null, sum = 0;
  lengths.forEach((n, i) => {
    if (!cur || sum + n > max) { cur = []; out.push(cur); sum = 0; }
    cur.push(i); sum += n;
  });
  return out;
}
// Says why a render failed, once: the layer over the recording and the wait of
// Play may be after the same one.
let wwiseFailSaid = { msg: '', at: -Infinity };
function wwiseRenderFailed(err) {
  if (err.stale) return;
  const msg = err.message || String(err), now = performance.now(), again = msg === wwiseFailSaid.msg && now - wwiseFailSaid.at < 5000;
  wwiseFailSaid = { msg, at: now };
  if (!again) toast(T('O render no Wwise falhou: {msg}', { msg }));
}
function staleRender() { return Object.assign(new Error('another project'), { stale: true }); }
async function renderToneParts(tone, parts, bank, job, kind, heard) {
  const real = parts[0].real, which = isBassToneDict(tone) ? 'bass' : 'guitar';
  const phrase = await synthPhrase(tone, real);
  const items = [{ sig: `phrase-${which}`, key: await bank.put(phrase), n: phrase.length }];
  for (const p of parts) {
    const dry = await renderPartDry(p);
    items.push({ part: p, sig: p.sig, key: await bank.put(dry), n: dry.length });
  }
  const placed = [], skipped = [];
  let level = null;
  const runs = batchLengths(items.map(x => x.n), WWISE_BATCH_S * WWISE_SR);
  heard.total += runs.length - 1;
  const turn = { first: () => currentKind() === kind, stale: () => staleFor(job) };
  for (const run of runs) {
    const here = run.map(i => items[i]), dry = await bank.join(here.map(x => x.key));
    // named by what is in it: the server keeps the render under this
    const sig = `tone:${here.map(x => x.sig).join(',')}${voiceTag(real, parts[0].bass)}`;
    const got = await wwiseRender(tone, () => bank.wav16(dry), 'custom', sig, true, turn);
    heard.done++;
    updatePlayBtn();
    skipped.push(...got.skipped);
    const wet = await bank.wet(got.data), lag = await bank.lag(dry, wet.key);
    let at = 0;
    for (const x of here) {
      const cut = await bank.cut(wet.key, at + (x.part ? lag : 0), x.n);
      if (x.part) placed.push({ key: cut.key, from: 0, n: cut.length, at: Math.round(x.part.start * WWISE_SR), tone: x.part.tone });
      else level = await bank.rms(cut.key);
      at += x.n;
    }
  }
  return { skipped, placed: placed.map(({ tone: t, ...x }) => ({ ...x, gain: wwiseGainFor(t, level) })) };
}
// The parts of a score, rendered (a tone at a time, side by side) and mixed: all
// the sample work in `bank`.
const chartTones = new Map();  // chart → {done, total}: the tones of its last render
async function wwiseScoreBuild(parts, bank, job, kind) {
  const byTone = new Map(), placed = [];
  for (const p of parts) {
    if (!p.tone) {
      const dry = await renderPartDry(p);
      placed.push({ key: await bank.put(dry), from: 0, n: dry.length, at: Math.round(p.start * WWISE_SR), gain: 1 });
      continue;
    }
    const k = wwiseToneJson(p.tone);
    if (!byTone.has(k)) byTone.set(k, []);
    byTone.get(k).push(p);
  }
  const skippedAll = new Set();
  const heard = { done: 0, total: byTone.size };
  chartTones.set(kind, heard);
  const done = await Promise.all([...byTone.values()].map(ps => renderToneParts(ps[0].tone, ps, bank, job, kind, heard)));
  for (const r of done) { placed.push(...r.placed); r.skipped.forEach(x => skippedAll.add(x)); }
  const len = Math.max(...placed.map(x => x.at + x.n));
  const out = await bufferOfSamples(await bank.mix(placed, len));
  if (skippedAll.size) toast(T('Ficou de fora do render: {list}', { list: [...skippedAll].join('; ') }));
  return out;
}
const WWISE_TRACKS_BYTES = 480 * 1024 * 1024;  // the ready tracks kept (a song in stereo is ~80 MB)
const wwiseTrackBytes = new Map();  // track signature → bytes, once it is ready
function pruneWwiseTracks(keep) {
  let sum = [...wwiseTrackBytes.values()].reduce((a, b) => a + b, 0);
  for (const sig of [...wwiseTracks.keys()]) {  // the one used longest ago first
    if (sum <= WWISE_TRACKS_BYTES) return;
    if (sig === keep || !wwiseTrackBytes.has(sig)) continue;
    sum -= wwiseTrackBytes.get(sig);
    wwiseTrackBytes.delete(sig); wwiseTracks.delete(sig);  // the server still has its renders
  }
}
function wwiseScoreBuffer(kind, events) {
  const parts = scoreToneParts(kind, events);
  const sig = scoreTrackSig(parts);
  const had = wwiseTracks.get(sig);
  console.info(`[wwise] render kind=${kind} parts=${parts.length} sig=${sig} cached=${!!had}`);
  if (had) { wwiseTracks.delete(sig); wwiseTracks.set(sig, had); return had; }  // used now: the last to go
  const project = selectedJob && selectedJob.id;
  const job = withSampleBank(bank => wwiseScoreBuild(parts, bank, project, kind));
  wwiseTracks.set(sig, job);
  job.then(b => {
    wwiseTrackBytes.set(sig, b.length * b.numberOfChannels * 4);
    pruneWwiseTracks(sig);
  }, () => wwiseTracks.delete(sig));
  return job;
}

// ── Every chart's track ahead, and Play waiting for the one on screen ──
// As soon as a project's charts and tones are here (the recording is not needed),
// every chart is rendered, the one on screen first, then the others behind it.
// Play is grey until the chart on screen is ready (another chart, not ready yet:
// it goes first and Play waits for it). That is for opening a project and for
// choosing what is heard (Testar tom, Notas, the stereo, the synthetic guitar),
// never for an edit, after which the plain voice sounds until the new render is
// there. A render that fails counts as ready, so Play always comes back.
let wwiseWait = null;       // {started, ready: the charts (indexes)} while there are charts to render
let wwiseWaitSeq = 0;
let tonesReadyFor = null;   // the project whose tones are loaded
function chartTrackEvents(idx) {
  if (idx === currentArr) return tickTrackEvents();
  const origin = playheadDisplay(0);
  return chartNoteEvents(arrangements[idx], t => arrangementDisplayTime(idx, t) - origin);
}
function stopWwiseWait() { wwiseWaitSeq++; wwiseWait = null; chartTones.clear(); updatePlayBtn(); }
async function renderChartAhead(idx, wait) {
  if (wait.started.has(idx)) return;
  wait.started.add(idx);
  try {
    const events = chartTrackEvents(idx);
    if (events.length) await wwiseScoreBuffer(arrangements[idx].kind, events);
  } catch (err) {
    if (wwiseWait === wait) wwiseRenderFailed(err);
  }
  wait.ready.add(idx);
  if (wwiseWait === wait) updatePlayBtn();
}
function renderChartOnScreen() { if (wwiseWait) renderChartAhead(currentArr, wwiseWait); }
async function renderAllCharts() {
  const seq = ++wwiseWaitSeq, id = selectedJob && selectedJob.id;
  if (!id || tonesReadyFor !== id || !arrangements.length || !wwiseScoreOn()
      || !document.getElementById('syncTick')?.checked) { wwiseWait = null; updatePlayBtn(); return; }
  const wait = wwiseWait = { started: new Set(), ready: new Set() };
  updatePlayBtn();
  const mine = () => seq === wwiseWaitSeq && !staleFor(id);
  while (mine() && wait.ready.size < arrangements.length) {
    const todo = arrangements.map((_, i) => i).filter(i => !wait.started.has(i));
    if (!todo.length) break;  // the ones left were asked for from their tab
    await renderChartAhead(todo.includes(currentArr) ? currentArr : todo[0], wait);
  }
}
function playWaitsForWwise() {
  return !!wwiseWait && !wwiseWait.ready.has(currentArr) && !audioIsPlaying();
}
function wwiseWaitText() {
  const tones = chartTones.get(currentKind()), step = wwiseStep;
  if (!tones || !wwiseWait.started.has(currentArr)) return T('A preparar esta pista no Wwise');
  const part = Math.min(tones.total, tones.done + 1);
  if (!step) return T('A preparar esta pista no Wwise: tom {part} de {parts}', { part, parts: tones.total });
  return T('A preparar esta pista no Wwise: tom {part} de {parts}, passo {step} de {total}', { part, parts: tones.total, ...step });
}
// For what starts the music other than the button: says why it does not, and true.
function refusePlayForWwise() {
  if (!playWaitsForWwise()) return false;
  toast(wwiseWaitText(), 'ok');
  return true;
}

// How loud the score layers (the rendered notes and the player's DI) sit over
// the recording. The tone cards' "Ouvir" level (PREVIEW_LOUDNESS_DB, a dense
// strummed phrase) left a score of sparse notes ~10 dB under a mastered song,
// even with the slider at its end. So at "Notas" = 1 a layer's ACTIVE RMS (the
// blocks above -60 dB) is the recording's active RMS minus SCORE_BUS.belowDb (before the bus);
// with no recording to read, SCORE_FIXED_REF_DB. Applied when the layer starts
// and when its slider moves, never baked into the cached buffer (the cache and
// its signatures stay as they were).
const SCORE_FIXED_REF_DB = -14, ACTIVE_FLOOR_DB = -60, ACTIVE_BLOCK = 2048;
const activeRmsCache = new WeakMap();  // AudioBuffer → dB, or null when nothing sounds
function activeRmsDb(buffer) {
  if (!buffer) return null;
  if (activeRmsCache.has(buffer)) return activeRmsCache.get(buffer);
  // Strided: ~2000 blocks over the whole buffer, every channel's power averaged.
  const n = buffer.length, chs = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) chs.push(buffer.getChannelData(c));
  const blocks = Math.max(1, Math.min(2000, Math.floor(n / ACTIVE_BLOCK)));
  const span = Math.max(0, n - ACTIVE_BLOCK), floor = Math.pow(10, ACTIVE_FLOOR_DB / 10);
  let sum = 0, count = 0;
  for (let b = 0; b < blocks; b++) {
    const from = blocks > 1 ? Math.floor(span * b / (blocks - 1)) : 0, to = Math.min(n, from + ACTIVE_BLOCK);
    let p = 0;
    for (const d of chs) { let q = 0; for (let i = from; i < to; i++) q += d[i] * d[i]; p += q; }
    p /= chs.length * Math.max(1, to - from);
    if (p > floor) { sum += p; count++; }
  }
  const db = count ? 10 * Math.log10(sum / count) : null;
  activeRmsCache.set(buffer, db);
  return db;
}
// The two multipliers (1 = leave it) that bring `layerBuffer` to the reference above, one on
// each side of its compressor: `pre` puts the layer at the same level whatever tone and
// recording it has (so the compressor always works at one operating point), `post` takes that
// to the recording-relative level.
function scoreLayerLevels(layerBuffer) {
  const own = activeRmsDb(layerBuffer);
  if (own == null) return { pre: 1, post: 1 };
  const rec = activeRmsDb(playBuffer);
  const target = rec == null ? SCORE_FIXED_REF_DB : rec - SCORE_BUS.belowDb;
  const k = db => Math.pow(10, Math.max(-40, Math.min(40, db)) / 20);
  return { pre: k(SCORE_BUS.refDb - own), post: k(target - SCORE_BUS.refDb) };
}
function scoreLayerLevel(layerBuffer) {
  const l = scoreLayerLevels(layerBuffer);
  return l.pre * l.post;
}
// How the layers reach the speakers, so the higher "Notas" range keeps raising the loudness
// instead of hitting a wall. The notes' peaks sit ~14 dB over their average, so a layer is
//   source → pre → compressor → post → slider → [shared: soft compressor → limiter → stop]
// the first compressor takes the peaks down BEFORE the slider (so the average can come up with
// it), the shared soft compressor makes the slider's upper range give less and less, the limiter
// holds what is left and the stop (a hard clip at clipDb) catches what a limiter overshoots.
// Every stage's make-up gain is the compressor's own (Chromium adds 0.6 × the reduction it would
// make at full scale), taken back here so `gainDb` alone says how much each stage adds.
// Each DynamicsCompressorNode also adds ~6 ms of look-ahead: SCORE_BUS_LAG_S, the delay of a
// layer's three stages, measured offline with an impulse, is subtracted from where the layers start.
// The settings are one object so the offline measurements run the same chain.
const SCORE_BUS = {
  comp: { threshold: -30, knee: 10, ratio: 4, attack: 0.003, release: 0.15, gainDb: 0 },
  soft: { threshold: -18, knee: 20, ratio: 2.5, attack: 0.005, release: 0.2, gainDb: 0 },
  limit: { threshold: -6, knee: 0, ratio: 20, attack: 0.001, release: 0.1, gainDb: 0 },
  driveDb: 8,  // into the stop: what the limiter holds is pushed this far into it (a little saturation)
  clipDb: -1,
  // the layer's active level going into its compressor, whatever the tone or the recording
  refDb: -20,
  // "Notas" 1: the layer's active level this far under the recording, as it leaves its compressor
  // (measured on the 3.5-min test project with a mastered-loud recording: "Notas" 1 / 2 / 3 / 4 → -4.3 / +0.3 / +2.4 / +3.6 dB
  // against the recording, layer peaks ≤ -1 dBFS)
  belowDb: -4,
  lagS: 0.018,
};
const SCORE_BUS_LAG_S = SCORE_BUS.lagS;
function dynamicsStage(ctx, s) {
  const c = ctx.createDynamicsCompressor(), back = ctx.createGain();
  c.threshold.value = s.threshold; c.knee.value = s.knee; c.ratio.value = s.ratio;
  c.attack.value = s.attack; c.release.value = s.release;
  const autoDb = s.threshold < 0 ? -0.6 * s.threshold * (1 - 1 / s.ratio) : 0;  // Chromium's make-up
  back.gain.value = Math.pow(10, (s.gainDb - autoDb) / 20);
  c.connect(back);
  return { input: c, output: back };
}
// The shared stages on any context (the page's, or an offline one to measure it); returns their input.
function buildScoreBus(ctx, destination) {
  const soft = dynamicsStage(ctx, SCORE_BUS.soft), lim = dynamicsStage(ctx, SCORE_BUS.limit), clip = ctx.createWaveShaper();
  const drive = ctx.createGain();
  drive.gain.value = Math.pow(10, SCORE_BUS.driveDb / 20);
  // inputs past ±1 take the curve's ends: a hard stop at clipDb
  const n = 2049, c = Math.pow(10, SCORE_BUS.clipDb / 20), curve = new Float32Array(n);
  for (let k = 0; k < n; k++) curve[k] = Math.max(-c, Math.min(c, (k / (n - 1)) * 2 - 1));
  clip.curve = curve;
  soft.output.connect(lim.input); lim.output.connect(drive); drive.connect(clip); clip.connect(destination);
  return soft.input;
}
// One layer's path into `busIn`: returns its three gains (before the compressor, after it, the slider).
function connectScoreLayer(ctx, src, busIn) {
  const pre = ctx.createGain(), comp = dynamicsStage(ctx, SCORE_BUS.comp), post = ctx.createGain(), slider = ctx.createGain();
  src.connect(pre); pre.connect(comp.input); comp.output.connect(post); post.connect(slider); slider.connect(busIn);
  return { pre, post, slider };
}
function setScoreLayerLevels(chain, buffer) {
  const l = buffer ? scoreLayerLevels(buffer) : { pre: 1, post: 1 };
  chain.pre.gain.value = l.pre; chain.post.gain.value = l.post;
}
let scoreBusNode = null, scoreBusCtx = null;
function scoreBus() {
  if (scoreBusNode && scoreBusCtx === audioCtx) return scoreBusNode;
  scoreBusNode = buildScoreBus(audioCtx, audioCtx.destination); scoreBusCtx = audioCtx;
  return scoreBusNode;
}

// A layer rendered through the game's tones over the recording: one buffer,
// in the recording's clock, played as a second source beside the music from
// the same instant. `wanted()` says whether it should sound at all;
// `signature()` gives null (nothing to render) or {sig, input}; `build(input)`
// renders the buffer; `gainOf()` its volume; `offsetOf()` the recording second
// where the buffer starts (0 = with the recording); `onStart` runs when it
// begins to sound. While it is not ready — or with a slowed playback that keeps
// the pitch, which a second source cannot follow — nothing of it is heard.
//   refresh()          render if needed, start when playing
//   scheduleRefresh()  refresh() after 1.2 s of quiet
//   start() / stop()   the source alone
//   setGain()          the live volume; src is the playing source (or null)
function makeRenderedLayer({ wanted, signature, build, gainOf, offsetOf = () => 0, onStart = null }) {
  let cur = null;   // {sig, buffer}
  let busy = null;  // the signature being rendered
  let src = null, gain = null, chain = null, timer = null;
  const layer = {
    get src() { return src; },
    get buffer() { return cur ? cur.buffer : null; },
    totalGain() { return cur ? gainOf() * scoreLayerLevel(cur.buffer) : gainOf(); },
    // the live volume is the slider's gain (after the compressor); the level is the layer's own
    setGain() { if (gain) { gain.gain.value = gainOf(); setScoreLayerLevels(chain, cur && cur.buffer); } },
    async refresh() {
      if (!wanted()) { layer.stop(); return; }
      const s = signature();
      if (!s) { layer.stop(); cur = null; return; }
      if (cur && cur.sig === s.sig) { if (playing && !src) layer.start(); return; }
      layer.stop();
      cur = null;
      if (busy === s.sig) return;
      busy = s.sig;
      try {
        const buffer = await build(s.input, s.sig);
        if (busy !== s.sig) return;
        cur = { sig: s.sig, buffer };
        if (playing) layer.start();
      } catch (err) {
        wwiseRenderFailed(err);
      } finally {
        if (busy === s.sig) busy = null;
      }
    },
    scheduleRefresh() {
      clearTimeout(timer);
      timer = setTimeout(layer.refresh, 1200);
    },
    start() {
      layer.stop();
      if (!cur || !playing || !playBuffer || (playSource && playSource.stretched)) return;
      const pos = audioTime(), off = Math.max(0, offsetOf());
      if (pos >= off + cur.buffer.duration) return;
      const s = audioCtx.createBufferSource();
      s.buffer = cur.buffer;
      s.playbackRate.value = playbackRate;
      const ch = connectScoreLayer(audioCtx, s, scoreBus()), g = ch.slider;
      setScoreLayerLevels(ch, cur.buffer);
      g.gain.value = gainOf();
      // the limiter delays by SCORE_BUS_LAG_S: start that much further in
      if (pos < off) {
        const wait = (off - pos) / playbackRate - SCORE_BUS_LAG_S;
        s.start(audioCtx.currentTime + Math.max(0, wait), wait < 0 ? -wait * playbackRate : 0);
      } else s.start(audioCtx.currentTime, pos - off + SCORE_BUS_LAG_S * playbackRate);
      src = s; gain = g; chain = ch;
      if (onStart) onStart();
    },
    stop() {
      if (!src) return;
      try { src.stop(); } catch { /* already stopped */ }
      try { gain.disconnect(); } catch { /* gone */ }
      try { src.disconnect(); } catch { /* gone */ }
      src = null; gain = null; chain = null;
    },
  };
  return layer;
}

// The ticks over the recording, rendered: one track of the chart on screen,
// in the recording's clock (where syncFrame would sound each tick). Until it
// is ready the ticks are the plain voice, never our approximation of the tone.
function tickTrackWanted() {
  return wwiseScoreOn() && !!document.getElementById('syncTick')?.checked
    && !audioSourceName.startsWith('synth:') && !!arrangements[currentArr] && !!playBuffer;
}
function tickTrackEvents() {
  const a = arrangements[currentArr];
  const warp = buildTimeWarp(syncAnchors), origin = playheadDisplay(0);
  return chartNoteEvents(a, t => warp(previewScale(t)) - origin);
}
const tickLayer = makeRenderedLayer({
  wanted: tickTrackWanted,
  signature() {
    const kind = arrangements[currentArr].kind;
    const events = tickTrackEvents();
    if (!events.length) return null;
    return { sig: `${kind}|${scoreTrackSig(scoreToneParts(kind, events))}`, input: { kind, events } };
  },
  build: ({ kind, events }) => wwiseScoreBuffer(kind, events),
  gainOf: () => tickGain,
  onStart: () => cancelScheduledTicks(),  // the plain ticks already scheduled would double it
});
const refreshTickTrack = () => tickLayer.refresh();
const scheduleTickTrackRefresh = () => tickLayer.scheduleRefresh();
const stopTickTrack = () => tickLayer.stop();

// "A minha guitarra (DI) pelo tom": the player's own DI recording of the whole
// song (the chart's instrument), rendered through the tone(s) of the score and
// played over the recording from `diOffset` seconds. The DI is cut where the
// score changes tone, each piece rendered through its own tone.
let diTrackVol = 1, diOffset = 0, diOffsetJob = null;
const diBuffers = new Map();  // layer signature → Promise<AudioBuffer>
function diKind() { return arrangements[currentArr]?.kind === 'Bass' ? 'bass' : 'guitar'; }
function diTrackWanted() {
  return wwiseRenderAvailable && !!document.getElementById('diTrackOn')?.checked
    && !audioSourceName.startsWith('synth:') && !!arrangements[currentArr] && !!playBuffer
    && diRaw.has(diKind());
}
// The score's tone parts (at least one, even for a chart with no note).
function diToneParts(kind) {
  const parts = scoreToneParts(kind, tickTrackEvents());
  if (parts.length) return parts;
  const key = (previewToneKey === '__follow__' ? activeToneKeyAt(0, kind) : previewToneKey) || null;
  return [{ key, tone: key ? jobTones.find(t => t.key === key) || null : null, start: 0 }];
}
// The pieces of the DI: {from, to (samples), tone}.
function diPieces(parts, n) {
  const pieces = [{ from: 0, tone: parts[0].tone }];
  for (const p of parts.slice(1)) {
    const b = Math.round((p.start - diOffset) * WWISE_SR), last = pieces[pieces.length - 1];
    if (b >= n) break;
    if (b <= last.from + 0.05 * WWISE_SR) { last.tone = p.tone; continue; }
    pieces.push({ from: b, tone: p.tone });
  }
  pieces.forEach((x, i) => { x.to = i + 1 < pieces.length ? pieces[i + 1].from : n; });
  return pieces;
}
async function diTrackBuild(inp, bank) {
  const { which, entry, parts } = inp;
  const dry = await diSamples(which, DI_TRACK_MAX_S);
  const tail = Math.round(WWISE_TAIL_S * WWISE_SR), n = dry.length - tail;
  const pieces = diPieces(parts, n);
  const toned = pieces.filter(x => x.tone).length;
  let done = 0;
  const placed = [], skippedAll = new Set();
  const all = await bank.put(dry);
  try {
    for (const x of pieces) {
      const pk = await bank.piece(all, x.from, x.to, tail), size = x.to - x.from + tail;
      if (!x.tone) { placed.push({ key: pk, from: 0, n: size, at: x.from, gain: 1 }); continue; }
      renderPart = { part: done + 1, parts: toned };
      const ms = v => Math.round(v / WWISE_SR * 1000);
      const level = `di:${which}:${entry.name}:${entry.data.byteLength}:${ms(x.from)}:${ms(x.to)}`;
      const { data, skipped } = await wwiseRender(x.tone, () => bank.wav16(pk), 'custom', level, true);
      skipped.forEach(k => skippedAll.add(k));
      const wet = await bank.wet(data), lag = await bank.lag(pk, wet.key);
      placed.push({ key: wet.key, from: lag, n: wet.length - lag, at: x.from, gain: wwiseGainFor(x.tone, await bank.rms(wet.key)) });
      done++;
    }
  } finally { renderPart = null; }
  const len = Math.max(...placed.map(x => x.at + x.n));
  const out = await bufferOfSamples(await bank.mix(placed, len));
  if (skippedAll.size) toast(T('Ficou de fora do render: {list}', { list: [...skippedAll].join('; ') }));
  return out;
}
function diTrackBuffer(inp, sig) {
  console.info(`[wwise] render kind=di parts=${inp.parts.length} sig=${sig} cached=${diBuffers.has(sig)}`);
  if (!diBuffers.has(sig)) {
    const job = withSampleBank(bank => diTrackBuild(inp, bank));
    job.catch(() => diBuffers.delete(sig));
    diBuffers.set(sig, job);
    while (diBuffers.size > 2) diBuffers.delete(diBuffers.keys().next().value);
  }
  return diBuffers.get(sig);
}
const diLayer = makeRenderedLayer({
  wanted: diTrackWanted,
  signature() {
    const which = diKind(), entry = diRaw.get(which), kind = arrangements[currentArr].kind;
    const parts = diToneParts(kind);
    const cuts = parts.slice(1).map(p => Math.round((p.start - diOffset) * 1000));
    const sig = hashText(JSON.stringify([which, entry.name, entry.data.byteLength, cuts,
      parts.map(p => [p.tone ? wwiseToneJson(p.tone) : '', p.tone ? p.tone.volume : 0])])) + stereoTag();
    return { sig, input: { which, entry, parts } };
  },
  build: diTrackBuffer,
  gainOf: () => diTrackVol,
  offsetOf: () => diOffset,
});
const refreshDiTrack = () => diLayer.refresh();
const scheduleDiTrackRefresh = () => diLayer.scheduleRefresh();
const stopDiTrack = () => diLayer.stop();

// The controls in Áudio ▾: on/off and volume are the player's (kept for all
// projects), where the DI starts is the project's.
function saveLocal(key, value) { try { localStorage.setItem(key, value); } catch { /* storage blocked */ } }
function syncDiControls() {
  const on = document.getElementById('diTrackOn'), off = document.getElementById('diOffset');
  if (!on || !off) return;
  const has = diRaw.has(diKind());
  on.disabled = !has;
  const tip = has ? '' : T('Carrega uma gravação DI na página Tons.');
  on.title = tip; on.parentElement.title = tip;
  const id = selectedJob ? selectedJob.id : null;
  if (id !== diOffsetJob) {
    diOffsetJob = id;
    let v = 0;
    try { v = parseFloat(localStorage.getItem(`rf-di-offset:${id}`)) || 0; } catch { /* storage blocked */ }
    diOffset = Math.max(0, v);
    off.value = String(diOffset);
  }
}
function setDiOffset(v) {
  diOffset = Math.max(0, isFinite(v) ? v : 0);
  document.getElementById('diOffset').value = String(Math.round(diOffset * 1000) / 1000);
  if (diOffsetJob) saveLocal(`rf-di-offset:${diOffsetJob}`, String(diOffset));
  diLayer.stop();  // it may be sounding from the old second
  refreshDiTrack();
}
(function initDiControls() {
  const on = document.getElementById('diTrackOn'), vol = document.getElementById('diVolume');
  if (!on || !vol) return;
  try {
    on.checked = localStorage.getItem('rf-di-track') === '1';
    const v = parseFloat(localStorage.getItem('rf-di-volume'));
    if (isFinite(v)) { diTrackVol = Math.min(4, Math.max(0, v)); vol.value = String(diTrackVol); }
  } catch { /* storage blocked */ }
  on.addEventListener('change', () => { saveLocal('rf-di-track', on.checked ? '1' : '0'); refreshDiTrack(); });
  vol.addEventListener('input', () => {
    diTrackVol = parseFloat(vol.value);
    saveLocal('rf-di-volume', String(diTrackVol));
    diLayer.setGain();
  });
  document.getElementById('diOffset').addEventListener('change', e => setDiOffset(parseFloat(e.target.value)));
  document.getElementById('diOffsetCursor').addEventListener('click', () => setDiOffset(heardTime()));
})();

// ---- Fretboard (guitar neck) that lights up each note's (string, fret) as it
// plays, like Guitar Pro's fretboard view. Static neck is drawn once per
// showArr; a small overlay group is refreshed each frame with the active notes.
let fretboardOn = true;
const FB = { frets: 24, fw: 26, sh: 20, x0: 46, y0: 14 };
// "Todas as notas": every note of the chart's tuning named on the neck, and a
// click on one shows where else the same pitch is (the same sound) and the
// same note in another octave. Remembered per browser, like the legend.
let fbAllOn = false, fbNameMode = 'name', fbScope = 'all';
try {
  fbAllOn = localStorage.getItem('rf-fb-all') === '1';
  fbNameMode = localStorage.getItem('rf-fb-names') === 'oct' ? 'oct' : 'name';
  fbScope = ['same', 'natural'].includes(localStorage.getItem('rf-fb-scope')) ? localStorage.getItem('rf-fb-scope') : 'all';
} catch { /* no storage */ }
let fbPick = null;  // {s, f}: the note clicked on the neck (never moves the cursor)
function fretXY(string, fret) {
  const top = stringCount(arrangements[currentArr]) - 1;  // the highest string on top
  const y = FB.y0 + (top - string) * FB.sh;
  const x = fret <= 0 ? FB.x0 - (fbAllOn ? 16 : 6) : FB.x0 + (fret - 0.5) * FB.fw;  // open note at the nut
  return { x, y };
}
function lightColor(hex) {
  const n = parseInt(hex.slice(1), 16);
  const mix = c => Math.round(c + (255 - c) * 0.45);
  return `rgb(${mix(n >> 16)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}
function fbWhere(nStr, str, fret) {
  const n = nStr - str;  // guitarists count from the highest string
  return fret === 0 ? T('{n}.ª corda solta', { n }) : T('{n}.ª corda, traste {f}', { n, f: fret });
}
// Every (string, fret) of the neck with the pitch it sounds — a capo makes the
// open string sound at it and leaves the frets under it unplayable.
function fbCells(a) {
  const nStr = stringCount(a), capo = (a && a.capo) || 0, out = [];
  for (let i = 0; i < nStr; i++) {
    for (let f = 0; f <= FB.frets; f++) {
      if (f > 0 && f <= capo) continue;
      out.push({ s: i, f, midi: noteMidi(a, i, f) });
    }
  }
  return out;
}
function fbAllNotesSvg(a) {
  const nStr = stringCount(a), cells = fbCells(a);
  const pick = fbPick && cells.find(c => c.s === fbPick.s && c.f === fbPick.f);
  const pm = pick ? pick.midi : null;
  const w = fbNameMode === 'oct' ? 30 : 24, h = 16;
  let s = '<g id="fretAll">';
  for (const c of cells) {
    const pc = ((c.midi % 12) + 12) % 12, name = NOTE_NAMES[pc], oct = Math.floor(c.midi / 12) - 1;
    const isPick = pick === c, same = pm !== null && c.midi === pm, octave = pm !== null && !same && pc === ((pm % 12) + 12) % 12;
    const { x, y } = fretXY(c.s, c.f);
    // A note the scope leaves out is not drawn, but its place still picks it.
    // "Only those matching" shows nothing until a note is picked.
    if ((fbScope === 'same' && (pm === null || (!same && !octave)))
        || (fbScope === 'natural' && name.length > 1 && !same && !octave)) {
      s += `<g class="fb-cell" data-s="${c.s}" data-f="${c.f}"><title>${name}${oct} · ${esc(fbWhere(nStr, c.s, c.f))}</title>`
        + `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" fill="transparent"/></g>`;
      continue;
    }
    const col = STRING_COLORS[c.s];
    let fill = col, fillOp = 0.16, stroke = col, strokeOp = 0.38, sw = 1, dash = '', fg = lightColor(col), op = pm !== null ? 0.5 : 1;
    if (isPick || same) { fillOp = 1; stroke = '#fff'; strokeOp = 1; sw = 2; fg = '#14151a'; op = 1; if (!isPick) dash = ' stroke-dasharray="3 2"'; }
    else if (octave) { fillOp = 0.3; stroke = '#e9edf5'; strokeOp = 1; sw = 2; fg = '#fff'; op = 1; }
    const label = fbNameMode === 'oct' ? name + oct : name;
    s += `<g class="fb-cell" data-s="${c.s}" data-f="${c.f}" opacity="${op}"><title>${name}${oct} · ${esc(fbWhere(nStr, c.s, c.f))}</title>`
      + (isPick ? `<rect x="${x - w / 2 - 3}" y="${y - h / 2 - 3}" width="${w + 6}" height="${h + 6}" rx="${h / 2 + 3}" fill="${col}" opacity="0.35"/>` : '')
      + `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="${fill}" fill-opacity="${fillOp}" stroke="${stroke}" stroke-opacity="${strokeOp}" stroke-width="${sw}"${dash}/>`
      + `<text x="${x}" y="${y + 3.5}" fill="${fg}" font-size="${fbNameMode === 'oct' ? 9.5 : 10.5}" font-weight="700" text-anchor="middle">${label}</text></g>`;
  }
  return s + '</g>';
}
// A note clicked on the score: the cursor to its attack (as drawn, a hair in, so
// the fretboard lights it) and, when it is one string of the group, that note
// becomes the fretboard's pick.
function focusNoteOnFretboard(t, single) {
  const disp = buildTimeWarp(syncAnchors)(previewScale(t));
  audioSeek(Math.max(0, disp - playheadDisplay(0) + 0.001));
  const note = single && visibleNoteAt(t, parseInt(single.dataset.string, 10));
  if (note && note.fret >= 0 && note.fret <= FB.frets) {
    fbPick = { s: note.string, f: note.fret };
    if (fretboardOn) drawFretboard();
  }
}
// The strip under the neck: what the clicked note is, where else it sounds,
// and what each mark means.
function renderFbInfo(a) {
  const box = document.getElementById('fbInfo');
  if (!box) return;
  box.hidden = !(fretboardOn && fbAllOn);
  if (box.hidden) return;
  const nStr = stringCount(a), cells = fbCells(a);
  const pick = fbPick && cells.find(c => c.s === fbPick.s && c.f === fbPick.f);
  let what;
  if (pick) {
    const pm = pick.midi, pc = ((pm % 12) + 12) % 12;
    const same = cells.filter(c => c.midi === pm).map(c => fbWhere(nStr, c.s, c.f));
    const octs = cells.filter(c => c.midi !== pm && ((c.midi % 12) + 12) % 12 === pc).length;
    const hz = (440 * Math.pow(2, (pm - 69) / 12)).toFixed(1);
    what = `<div><strong>${NOTE_NAMES[pc]}${Math.floor(pm / 12) - 1}</strong> <span class="fb-dim">${hz} Hz</span></div>`
      + `<div>${esc(same.length === 1 ? T('O mesmo som só aqui: {list}', { list: same[0] }) : T('O mesmo som em {n} sítios: {list}', { n: same.length, list: same.join(' · ') }))}</div>`
      + `<div class="fb-dim">${esc(octs === 1 ? T('A mesma nota noutra oitava: 1 sítio') : T('A mesma nota noutra oitava: {n} sítios', { n: octs }))}</div>`;
  } else if (fbScope === 'same') {
    what = `<div class="fb-dim">${esc(T('Escolhe uma nota: clica numa nota da partitura ou num sítio do braço, e só aparecem as que lhe são equivalentes.'))}</div>`;
  } else {
    what = `<div class="fb-dim">${esc(T('Clica numa nota para ver onde mais ela está no braço.'))}</div>`;
  }
  box.innerHTML = `<div class="fb-what">${what}</div><div class="fb-key">`
    + `<span><i class="sel"></i>${esc(T('Escolhida'))}</span>`
    + `<span><i class="same"></i>${esc(T('O mesmo som'))}</span>`
    + `<span><i class="oct"></i>${esc(T('A mesma nota, outra oitava'))}</span>`
    + `<span><i class="other"></i>${esc(T('Outras'))}</span></div>`;
}
function syncFbControls() {
  const chk = document.getElementById('fbAllNotes');
  if (chk) chk.checked = fbAllOn;
  const lbl = document.getElementById('fbAllNotesLabel');
  if (lbl) lbl.hidden = !fretboardOn;
  for (const [id, v] of [['fbNameMode', fbNameMode], ['fbScope', fbScope]]) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.value = v;
    el.hidden = !(fretboardOn && fbAllOn);
  }
}
// The chords played one string at a time (built chart's and detected ones) whose
// notes still fit the shape: a note edited since the build can undo one.
function arpeggiosOf(a, notes) {
  return ((a && a.arpeggios) || []).filter(ap => (ap.frets || []).some(f => f >= 0)
    && !notes.some(n => n.time >= ap.start - 0.001 && n.time < ap.end - 0.001 && ap.frets[n.string] !== n.fret));
}
// Strings about to be played (within this long, or still sounding) stand out on
// the neck; the others are almost transparent. The highway uses the same time.
const STRING_AHEAD_S = 1.5;
const STRING_FAINT = 0.14;
let _lastFretStrings = null;
let _lastFretHTML = null;  // skip redundant #fretOverlay innerHTML churn (see updateFretboard)
function drawFretboard() {
  const svg = document.getElementById('fretboard');
  if (!svg) return;
  const wrap = document.getElementById('fretboardWrap');
  if (wrap) wrap.style.display = fretboardOn ? '' : 'none';
  syncFbControls();
  if (!fretboardOn) { svg.innerHTML = ''; return; }
  const a = arrangements[currentArr];
  const nStr = stringCount(a);
  if (fbPick && fbPick.s >= nStr) fbPick = null;
  // Note names need room: a wider fret and string spacing while they are shown.
  FB.fw = fbAllOn ? 36 : 26;
  FB.sh = fbAllOn ? 24 : 20;
  const neckH = (nStr - 1) * FB.sh, top = FB.y0, bottom = FB.y0 + neckH;
  const W = FB.x0 + FB.frets * FB.fw + 14, H = bottom + 26;
  svg.setAttribute('width', W); svg.setAttribute('height', H);
  const offs = (a && a.tuning_offsets) || [0, 0, 0, 0, 0, 0];
  let s = `<rect x="${FB.x0}" y="${top}" width="${FB.frets * FB.fw}" height="${neckH}" fill="#3a2e24"/>`;
  const dot = (f, cy) => `<circle cx="${FB.x0 + (f - 0.5) * FB.fw}" cy="${cy}" r="4" fill="#6b5b4a"/>`;
  for (const f of [3, 5, 7, 9, 15, 17, 19, 21]) s += dot(f, top + neckH / 2);
  for (const f of [12, 24]) s += dot(f, top + neckH * 0.3) + dot(f, top + neckH * 0.7);  // octave markers
  for (const f of [3, 5, 7, 9, 12, 15, 17, 19, 21, 24])
    s += `<text x="${FB.x0 + (f - 0.5) * FB.fw}" y="${bottom + 16}" fill="#7d8aa5" font-size="10" text-anchor="middle">${f}</text>`;
  for (let f = 0; f <= FB.frets; f++) {
    const x = FB.x0 + f * FB.fw;
    s += `<line x1="${x}" y1="${top}" x2="${x}" y2="${bottom}" stroke="${f === 0 ? '#e8e8e8' : '#59606d'}" stroke-width="${f === 0 ? 4 : 1.5}"/>`;
  }
  for (let i = 0; i < nStr; i++) {
    const y = FB.y0 + (nStr - 1 - i) * FB.sh;
    s += `<line class="fb-str" data-s="${i}" x1="${FB.x0}" y1="${y}" x2="${FB.x0 + FB.frets * FB.fw}" y2="${y}" stroke="${STRING_COLORS[i]}" stroke-width="${1 + (nStr - 1 - i) * 0.35 + (isBassArr(a) ? 0.8 : 0)}"/>`;
    // With every note named, the open string's own name is its label.
    if (!fbAllOn || (fbScope === 'same' && !fbPick)) s += `<text x="${FB.x0 - 16}" y="${y + 4}" fill="${STRING_COLORS[i]}" font-size="12" font-weight="700" text-anchor="middle">${stringLabel(i, offs)}</text>`;
  }
  if (fbAllOn) s += fbAllNotesSvg(a);
  s += `<g id="fretOverlay"></g>`;
  svg.innerHTML = s;
  _lastFretHTML = null;  // overlay was just recreated empty — force the next fill
  _lastFretStrings = null;
  renderFbInfo(a);
}
// What the neck lights depends on the notes and the pending sync only, not on
// the playhead: worked out once per change (every note through the warp, the
// attacks sorted) instead of on every frame, then each frame looks only at the
// notes around the playhead.
let fretLitCache = null;
function fretLitPlan(notes, warp, nStr) {
  const ratio = tempoScaleLive / builtScale;
  const key = [isGpJob(), tempoScaleLive, builtScale, scoreShift, offsetLive, leadInBuilt, nStr, FB.frets,
    JSON.stringify(syncAnchors)].join('|');
  if (fretLitCache && fretLitCache.notes === notes && fretLitCache.key === key) return fretLitCache;
  const lit = notes.filter(n => n.string >= 0 && n.string < nStr && n.fret >= 0 && n.fret <= FB.frets)
    .map(n => ({ n, on: warp(previewScale(n.time)) }))
    .sort((a, b) => a.on - b.on);
  // Every attack, so a note's short glow stops at the next attack and its lead-in
  // never reaches back past the previous one: a tailless note used to stay lit
  // 0.16 s, so clicking the note right after it lit both.
  const ons = [...new Set(lit.map(o => o.on))];
  const at = new Map(ons.map((t, i) => [t, i]));
  let longest = 0.16;
  for (const o of lit) {
    const k = at.get(o.on);
    const prev = k > 0 ? ons[k - 1] : -Infinity, next = k < ons.length - 1 ? ons[k + 1] : Infinity;
    o.from = Math.max(o.on - 0.03, (prev + o.on) / 2);
    o.to = o.on + Math.max((o.n.sustain || 0) * ratio, Math.min(0.16, next - o.on));
    longest = Math.max(longest, o.to - o.on);
  }
  const arps = arpeggiosOf(arrangements[currentArr], notes).map(ap => ({
    ...ap, from: warp(previewScale(ap.start)), to: warp(previewScale(ap.end)),
  }));
  fretLitCache = { notes, key, lit, longest, arps };
  return fretLitCache;
}
function updateFretboard(vtDisp, warp) {
  if (!fretboardOn) return;
  const ov = document.getElementById('fretOverlay');
  if (!ov) return;
  const nStr = stringCount(arrangements[currentArr]);
  const plan = fretLitPlan(soundingNotes(arrangements[currentArr]),
    warp || buildTimeWarp(syncAnchors), nStr);  // reuse the frame's warp when given
  const { lit } = plan;
  // The first note that can still be lit: nothing starting earlier lasts longer.
  let lo = 0, hi = lit.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (lit[mid].on < vtDisp - plan.longest) lo = mid + 1; else hi = mid; }
  let s = '';
  const active = new Set();
  // The shape of the chord being played apart, almost invisible under its notes,
  // from a moment before the first until the last. One at a time: the current
  // one, else the next.
  const ap = plan.arps.find(x => x.to > vtDisp && x.from <= vtDisp + STRING_AHEAD_S);
  if (ap) {
    const xs = [];
    ap.frets.forEach((f, str) => {
      if (f < 0 || str >= nStr || f > FB.frets) return;
      active.add(str);
      const { x, y } = fretXY(str, f);
      xs.push(x);
      s += `<g class="fb-ghost" opacity=".34"><circle cx="${x}" cy="${y}" r="8.5" fill="#121318" fill-opacity=".6" stroke="${STRING_COLORS[str]}" stroke-width="1.8"/>`
        + `<text x="${x}" y="${y + 3.8}" fill="#fff" font-size="10.5" font-weight="700" text-anchor="middle">${f}</text></g>`;
    });
    if (ap.name && xs.length) s += `<text class="fb-ghost" x="${Math.max(FB.x0, xs.reduce((p, c) => p + c, 0) / xs.length)}" y="${FB.y0 - 4}" fill="#ffd479" opacity=".6" font-size="11" font-style="italic" text-anchor="middle">${esc(ap.name)}</text>`;
  }
  for (let i = lo; i < lit.length && lit[i].on <= vtDisp + STRING_AHEAD_S; i++) {
    const { n, from, to } = lit[i];
    if (vtDisp <= to) active.add(n.string);
    if (vtDisp < from || vtDisp > to) continue;
    const { x, y } = fretXY(n.string, n.fret);
    // A dead note (X) is played muted where the hand sits, not as its fret:
    // drawn grey with an X, as the score and the 3D highway draw it (GitHub
    // issue #30: the fret it carries read as a note to play).
    const dead = (n.techniques || []).includes('mute');
    s += `<circle cx="${x}" cy="${y}" r="9" fill="${dead ? '#8a90a0' : STRING_COLORS[n.string]}" stroke="#fff" stroke-width="1.5"/>`;
    s += `<text x="${x}" y="${y + 4}" fill="#14151a" font-size="11" font-weight="700" text-anchor="middle">${dead ? 'X' : n.fret}</text>`;
  }
  // At 60fps the set of currently-lit notes is unchanged across most frames;
  // only re-parse the overlay's DOM when the markup actually differs.
  if (s !== _lastFretHTML) { ov.innerHTML = s; _lastFretHTML = s; }
  // "Todas as notas" is for reading the whole neck: every string stays there.
  const strings = fbAllOn ? 'all' : [...active].sort().join();
  if (strings !== _lastFretStrings) {
    _lastFretStrings = strings;
    ov.parentNode.querySelectorAll('.fb-str').forEach(el => {
      el.style.opacity = fbAllOn || active.has(Number(el.dataset.s)) ? '1' : String(STRING_FAINT);
    });
  }
}
function redrawFretboard() {
  drawFretboard();
  if (fretboardOn) updateFretboard(playheadDisplay(heardTime()));
}
document.getElementById('showFretboard')?.addEventListener('change', e => {
  fretboardOn = e.target.checked;
  redrawFretboard();
});
document.getElementById('fbAllNotes')?.addEventListener('change', e => {
  fbAllOn = e.target.checked;
  try { localStorage.setItem('rf-fb-all', fbAllOn ? '1' : '0'); } catch { /* no storage */ }
  redrawFretboard();
});
document.getElementById('fbNameMode')?.addEventListener('change', e => {
  fbNameMode = e.target.value === 'oct' ? 'oct' : 'name';
  try { localStorage.setItem('rf-fb-names', fbNameMode); } catch { /* no storage */ }
  redrawFretboard();
});
document.getElementById('fbScope')?.addEventListener('change', e => {
  fbScope = ['same', 'natural'].includes(e.target.value) ? e.target.value : 'all';
  try { localStorage.setItem('rf-fb-scope', fbScope); } catch { /* no storage */ }
  redrawFretboard();
});
// A click on a named note picks it (again: lets it go); it never seeks.
document.getElementById('fretboard')?.addEventListener('click', e => {
  const cell = e.target.closest && e.target.closest('.fb-cell');
  if (!cell) return;
  const s = +cell.dataset.s, f = +cell.dataset.f;
  fbPick = fbPick && fbPick.s === s && fbPick.f === f ? null : { s, f };
  redrawFretboard();
});

// --- Pista 3D (web/highway3d.js, three.js loaded on first use) ---------------------------------
// Same clock as the score: each note at warp(previewScale(t)) — so pending
// tempo/anchor edits move it here too, live — and the playhead at
// playheadDisplay(heardTime()). The highway draws; it knows nothing about sync.
let hw3dOn = false;
try { hw3dOn = localStorage.getItem('rf-hw3d') === '1'; } catch { /* storage blocked: off */ }
let hw3dLastSong = null;
// The camera (degrees around, degrees up, distance) is remembered for the next project.
const HW3D_CAMERA = [['yaw', 'hw3dYaw'], ['pitch', 'hw3dPitch'], ['dist', 'hw3dDist']];
function hw3dCamera() {
  const cam = {};
  for (const [k, id] of HW3D_CAMERA) cam[k] = Number(document.getElementById(id).value);
  return cam;
}
function hw3dShowCamera(cam) {
  for (const [k, id] of HW3D_CAMERA) {
    const el = document.getElementById(id);
    if (Number.isFinite(cam[k])) el.value = cam[k];
    el.title = k === 'dist' ? String(Math.round(Number(el.value) * 10) / 10) : `${Math.round(Number(el.value))}°`;
  }
  try { localStorage.setItem('rf-hw3d-cam', JSON.stringify(hw3dCamera())); } catch { /* not remembered */ }
}
try { hw3dShowCamera(JSON.parse(localStorage.getItem('rf-hw3d-cam') || '{}') || {}); } catch { /* defaults */ }
function hw3dNow() { return { t: playheadDisplay(heardTime()), playing: audioIsPlaying() }; }
// "Gráficos": six looks, each on or off (all off by default: the look from before), remembered
// for the next project.
const HW3D_FX = ['bloom', 'materials', 'vibrate', 'gems', 'stage', 'camera'];
let hw3dFx = Object.fromEntries(HW3D_FX.map(k => [k, false]));
try {
  const saved = JSON.parse(localStorage.getItem('rf-hw3d-fx') || '{}') || {};
  for (const k of HW3D_FX) if (typeof saved[k] === 'boolean') hw3dFx[k] = saved[k];
} catch { /* defaults */ }
function hw3dApplyEffects() {
  document.querySelectorAll('[data-hw3d-fx]').forEach(box => { box.checked = hw3dFx[box.dataset.hw3dFx]; });
  try { localStorage.setItem('rf-hw3d-fx', JSON.stringify(hw3dFx)); } catch { /* not remembered */ }
  const hw = window.Highway3D;
  if (!hw || !hw.ready) return;
  hw.setEffects(hw3dFx);
  // The glow and the reflections need three.js's add-ons: said when they would not load.
  if (!hw.effectsAvailable) {
    for (const k of ['bloom', 'materials']) {
      const box = document.querySelector(`[data-hw3d-fx="${k}"]`);
      box.disabled = true;
      box.closest('label').title = T('Não disponível: os ficheiros do three.js para isto não carregaram.');
    }
  }
}
document.querySelectorAll('[data-hw3d-fx]').forEach(box => box.addEventListener('change', () => {
  hw3dFx[box.dataset.hw3dFx] = box.checked;
  hw3dApplyEffects();
}));
// Câmara and Gráficos open under the bar: one at a time.
document.querySelectorAll('#hw3dWrap details.hw3d-cam').forEach(d => d.addEventListener('toggle', () => {
  if (d.open) document.querySelectorAll('#hw3dWrap details.hw3d-cam').forEach(o => { if (o !== d) o.open = false; });
}));
document.getElementById('hw3dFxAll').addEventListener('click', () => { for (const k of HW3D_FX) hw3dFx[k] = true; hw3dApplyEffects(); });
document.getElementById('hw3dFxNone').addEventListener('click', () => { for (const k of HW3D_FX) hw3dFx[k] = false; hw3dApplyEffects(); });
hw3dApplyEffects();
// A bend's curve in the display clock, as seconds after the note's own displayed attack. A note
// whose bend was edited and not rebuilt has no curve of its own (or one of another bend): the
// highway then draws a plain bend, rising to its peak at the note's end.
function hw3dBendCurve(n, t, at) {
  if (!(n.bend_semitones > 0)) return [];
  const curve = Array.isArray(n.bend_curve) ? n.bend_curve : [];
  if (!curve.length || Math.round(Math.max(...curve.map(p => p[1]))) !== n.bend_semitones) return [];
  return curve.map(([dt, step]) => [Math.max(0, at(n.time + dt) - t), step]);
}
// "O que vai para o jogo": the chart as the built .sng holds it (/sng-preview), one difficulty
// level at a time, each phrase at min(level, its own ceiling) — what a player set to that level
// sees. Built times are the display clock with nothing pending, so no warp: pending edits are
// not in the .sng until "Aplicar e reconstruir".
let hw3dSource = 'score';
try { if (localStorage.getItem('rf-hw3d-source') === 'sng') hw3dSource = 'sng'; } catch { /* score */ }
let hw3dSngLevel = null;           // null = the hardest
const hw3dSngCache = new Map();    // `${job}|${kind}|${level}` → the endpoint's answer, or {error}
let hw3dSngWanted = '';
function hw3dSngInfo(text) { document.getElementById('hw3dLevelInfo').textContent = text; }
async function hw3dShowSng(a) {
  if (!selectedJob) return;
  const job = selectedJob.id, kind = a.kind;
  const key = `${job}|${kind}|${hw3dSngLevel ?? 'top'}`;
  hw3dSngWanted = key;
  let data = hw3dSngCache.get(key);
  if (!data) {
    hw3dSngInfo(T('A ler o .sng…'));
    try {
      const q = new URLSearchParams({ arrangement: kind });
      if (hw3dSngLevel !== null) q.set('level', String(hw3dSngLevel));
      data = await getJSON(`/jobs/${job}/sng-preview?${q}`);
    } catch (err) {
      data = { error: (err && err.message) || String(err) };
    }
    hw3dSngCache.set(key, data);
  }
  if (hw3dSngWanted !== key || hw3dSource !== 'sng' || !window.Highway3D || !window.Highway3D.ready) return;
  const range = document.getElementById('hw3dLevel');
  if (data.error) {
    range.max = '0'; range.value = '0'; range.disabled = true;
    hw3dSngInfo(T('Sem .sng: {msg}', { msg: data.error }));
    hw3dShowDiff(null);
    window.Highway3D.setSong({ notes: [], bars: [], beats: [], sections: [], fhps: [], tuning: a.tuning_offsets || [0, 0, 0, 0, 0, 0], strings: stringCount(a) });
    hw3dLastSong = null;
    return;
  }
  range.disabled = false;
  range.max = String(data.levels - 1);
  range.value = String(data.level);
  hw3dSngInfo(T('{d} de {max} · {k} de {n} frases chegam a este nível', {
    d: data.level, max: data.levels - 1, k: data.phrases_at_level, n: data.phrases.length,
  }));
  const song = {
    notes: data.notes.map(n => ({
      t: n.time, sustain: n.sustain, string: n.string, fret: n.fret, techniques: n.techniques,
      bend: n.bend, bendCurve: n.bend_curve, slideTo: n.slide_to, chordName: n.chord_name,
    })),
    bars: data.bars.map(b => ({ t: b.time, measure: b.measure })),
    beats: data.beats,
    // each phrase line says the level it plays at here, and its ceiling
    arpeggios: data.arpeggios.map(ap => ({ t: ap.start, end: ap.end, frets: ap.frets, name: ap.name })),
    sections: data.phrases.map(ph => ({ t: ph.start, name: `${ph.name} · ${Math.min(data.level, ph.max_difficulty)}/${ph.max_difficulty}` })),
    fhps: data.anchors.map(h => ({ t: h.time, fret: h.fret, width: h.width })),
    tuning: data.tuning.length >= 6 ? data.tuning.slice(0, 6) : (a.tuning_offsets || [0, 0, 0, 0, 0, 0]),
    strings: stringCount(a),
  };
  hw3dShowDiff(data);
  const songKey = 'sng|' + key;
  if (songKey === hw3dLastSong) return;
  hw3dLastSong = songKey;
  window.Highway3D.setSong(song);
}
function setHw3dSource(source) {
  hw3dSource = source === 'sng' ? 'sng' : 'score';
  try { localStorage.setItem('rf-hw3d-source', hw3dSource); } catch { /* not remembered */ }
  document.getElementById('hw3dSource').value = hw3dSource;
  document.getElementById('hw3dLevelRow').hidden = hw3dSource !== 'sng';
  if (hw3dSource !== 'sng') hw3dShowDiff(null);
  hw3dLastSong = null;
  if (arrangements.length) showArr(currentArr);
}
document.getElementById('hw3dSource').value = hw3dSource;
document.getElementById('hw3dLevelRow').hidden = hw3dSource !== 'sng';
document.getElementById('hw3dSource').addEventListener('change', e => setHw3dSource(e.target.value));
document.getElementById('hw3dLevel').addEventListener('input', e => {
  hw3dSngLevel = Number(e.target.value);
  const a = arrangements[currentArr];
  if (a && hw3dSource === 'sng') hw3dShowSng(a);
});
// A new version (a rebuild) has another .sng: forget what was read for the last one.
// "Dificuldade de cada frase": under the highway while it shows the .sng, every phrase
// iteration of the song as a bar as tall as its ceiling (Riff Repeater's difficulty graph), the
// level chosen as a line — blue the phrases that reach it, grey those played at their own ceiling —
// and where the music is. A click goes to that phrase's start. Times: the built chart's, which is
// the display clock the highway's .sng uses (no pending edits there).
let hw3dDiff = null;  // {phrases, levels, level, start, end, at}
function hw3dShowDiff(data) {
  const box = document.getElementById('hw3dDiff');
  const wrap = document.getElementById('hw3dWrap');
  const phrases = data && data.phrases ? data.phrases.filter(ph => ph.end > ph.start) : [];
  if (!phrases.length) {
    hw3dDiff = null;
    if (box) box.hidden = true;
    wrap?.classList.remove('has-diff');
    return;
  }
  const start = phrases[0].start, end = phrases[phrases.length - 1].end;
  hw3dDiff = { phrases, levels: Math.max(1, data.levels), level: data.level, start, end, at: -2 };
  box.hidden = false;
  wrap.classList.add('has-diff');
  const top = Math.max(1, hw3dDiff.levels - 1), H = 40, W = 1000, span = end - start || 1;
  const x = t => (t - start) / span * W;
  let s = '';
  phrases.forEach((ph, i) => {
    const plays = Math.min(data.level, ph.max_difficulty);
    const h = ph.max_difficulty > 0 ? Math.max(2, ph.max_difficulty / top * (H - 2)) : 1.5;
    const reach = ph.max_difficulty >= data.level && ph.max_difficulty > 0;
    const tip = ph.max_difficulty > 0
      ? T('{name}: até ao nível {max} · neste nível toca no {lv}', { name: ph.name, max: ph.max_difficulty, lv: plays })
      : T('{name}: sem notas', { name: ph.name });
    s += `<rect data-i="${i}" x="${x(ph.start) + 0.6}" y="${H - h}" width="${Math.max(1, x(ph.end) - x(ph.start) - 1.2)}" height="${h}" fill="${reach ? '#5aa0ff' : '#4a5470'}"><title>${esc(tip)}</title></rect>`;
  });
  const ly = H - data.level / top * (H - 2);
  s += `<line x1="0" x2="${W}" y1="${ly}" y2="${ly}" stroke="#ffb43a" stroke-width="1.5" stroke-dasharray="6,4" vector-effect="non-scaling-stroke"/>`;
  document.getElementById('hw3dDiffBars').innerHTML = s;
  hw3dDiffCursor(hw3dNow().t, true);
}
function hw3dDiffCursor(t, force = false) {
  const d = hw3dDiff;
  if (!d || !hw3dOn || hw3dSource !== 'sng') return;
  const cur = document.getElementById('hw3dDiffCursor');
  cur.style.left = `${Math.max(0, Math.min(100, (t - d.start) / (d.end - d.start || 1) * 100))}%`;
  let i = d.phrases.findIndex(ph => t >= ph.start && t < ph.end);
  if (i < 0 && t >= d.end) i = d.phrases.length - 1;
  if (i === d.at && !force) return;
  d.at = i;
  document.querySelectorAll('#hw3dDiffBars rect.now').forEach(r => r.classList.remove('now'));
  const info = document.getElementById('hw3dDiffInfo');
  if (i < 0) { info.textContent = ''; return; }
  document.querySelector(`#hw3dDiffBars rect[data-i="${i}"]`)?.classList.add('now');
  const ph = d.phrases[i];
  info.textContent = ph.max_difficulty > 0
    ? T('Agora: {name} · toca no nível {lv} (máx. {max})', { name: ph.name, lv: Math.min(d.level, ph.max_difficulty), max: ph.max_difficulty })
    : T('Agora: {name} · sem notas', { name: ph.name });
}
document.getElementById('hw3dDiffBars').addEventListener('click', e => {
  const d = hw3dDiff;
  const r = e.target.closest('rect[data-i]');
  if (!d || !r) return;
  const ph = d.phrases[Number(r.dataset.i)];
  audioSeek(Math.max(0, ph.start - playheadDisplay(0)));
  hw3dDiffCursor(ph.start, true);
});

function hw3dForgetSng() { hw3dSngCache.clear(); hw3dSngLevel = null; }

function hw3dRefresh(a, notes) {
  if (!hw3dOn || !window.Highway3D || !window.Highway3D.ready || !a) return;
  if (hw3dSource === 'sng') { hw3dShowSng(a); return; }
  const warp = buildTimeWarp(syncAnchors);
  const at = t => warp(previewScale(t));
  const data = {
    notes: notes.map(n => {
      const t = at(n.time);
      return {
        t, sustain: n.sustain > 0 ? Math.max(0, at(n.time + n.sustain) - t) : 0,
        string: n.string, fret: n.fret, techniques: n.techniques || [],
        bend: n.bend_semitones || 0, bendCurve: hw3dBendCurve(n, t, at),
        slideTo: n.slide_to ?? -1, chordName: n.chord_name || '',
      };
    }),
    bars: (a.bars || []).map(b => ({ t: at(b.time), measure: b.measure })),
    beats: (a.beats || []).map(at),
    sections: songSections.map(sec => ({ t: at(sec.time), name: sec.name })),
    fhps: fhpList(a).map(h => ({ t: at(h.time), fret: h.fret, width: h.width })),
    arpeggios: arpeggiosOf(a, notes).map(ap => ({ t: at(ap.start), end: at(ap.end), frets: ap.frets, name: ap.name })),
    tuning: a.tuning_offsets || [0, 0, 0, 0, 0, 0],
    strings: stringCount(a),
  };
  // showArr runs on every pending edit; rebuilding the lane only when something changed.
  const key = JSON.stringify(data);
  if (key === hw3dLastSong) return;
  hw3dLastSong = key;
  window.Highway3D.setSong(data);
}
async function setHw3d(on) {
  hw3dOn = on;
  try { localStorage.setItem('rf-hw3d', on ? '1' : '0'); } catch { /* not remembered */ }
  const wrap = document.getElementById('hw3dWrap');
  const msg = document.getElementById('hw3dMsg');
  document.getElementById('show3d').checked = on;
  wrap.hidden = !on;
  if (!window.Highway3D) return;
  if (!on) { window.Highway3D.close(); return; }
  msg.hidden = true;
  try {
    await window.Highway3D.open(wrap, hw3dNow, hw3dShowCamera);
    window.Highway3D.setOptions({ numbers: document.getElementById('hw3dNumbers').checked, ...hw3dCamera() });
    hw3dApplyEffects();
    hw3dLastSong = null;
    if (arrangements.length) showArr(currentArr);
    renderPracticeStats();  // the streak over the highway, when playing along
  } catch (err) {
    msg.textContent = err && err.message && err.message.includes('WebGL')
      ? err.message
      : T('Não consegui abrir a pista 3D: {msg}', { msg: (err && err.message) || err });
    msg.hidden = false;
  }
}
document.getElementById('show3d').addEventListener('change', e => setHw3d(e.target.checked));

// ---- Practice mode ("Tocar"): play along with the guitar plugged in --------
// The guitar comes in through the browser (a Real Tone Cable or a sound card),
// practice-worklet.js reads its pitch and attacks on the audio thread, and
// each single note of the chart is judged right, wrong or missed when the
// playback passes it (practice-core.js holds the rules, tested under Node).
// Everything is in the score's clock: a reading stamped T in the AudioContext
// was played at T − latency, and that instant of the playback is
// playStartOffset + (T − latency − playStartCtx) · rate seconds of the buffer —
// so the pending tempo/sync edits move the targets exactly as they move the
// notes on screen. A chord is judged from the spectra after its attack:
// which of its strings sound (practice-core.js judgeChord).
const PRACTICE_KEEP_S = 4;            // readings kept for the judge
const PRACTICE_JUDGE_DELAY_S = 0.06;  // a note is judged this long after its window closes
const PRACTICE_CHORD_DELAY_S = 0.32;  // a chord waits for the spectra after its attack
const PRACTICE_GOOD_S = 0.05;         // in time: green; more: yellow, with the ms
const PRACTICE_CLICKS = 8, PRACTICE_CLICK_GAP_S = 0.7;
let practiceOn = false;
let practice = null;      // {stream, src, node, monitor, pitchLag, frames}
let practiceTargetsCache = null;
let practiceIdx = 0;
let practiceResults = new Map();   // note key → {result, dt, heard}
let practiceCalib = null;          // {clicks, onsets, until}
let practiceLatency = (() => {
  try { const v = parseFloat(localStorage.getItem('rf-practice-latency')); return Number.isFinite(v) ? v : null; } catch { return null; }
})();

function practiceDefaultLatency() {
  const out = audioCtx ? (audioCtx.outputLatency || 0) + (audioCtx.baseLatency || 0) : 0;
  const track = practice && practice.stream.getAudioTracks()[0];
  const inp = track && track.getSettings ? track.getSettings().latency : null;
  return out + (Number.isFinite(inp) ? inp : 0.01);
}
function practiceLatencyNow() { return practiceLatency ?? practiceDefaultLatency(); }

// The lowest pitch the chart's tuning can sound, a little lower: the tracker
// looks no lower than that (a lower floor costs more work and invites octave slips).
function practiceMinHz(a) {
  if (!a) return 55;
  let low = Infinity;
  for (let s = 0; s < stringCount(a); s++) low = Math.min(low, openMidi(a, s));
  const hz = 440 * 2 ** ((low - 69) / 12);
  return Math.max(26, hz * 0.85);
}

// How far the recording sits from A440, in cents, as a chart carries it: a bass
// built at A220 (every string +12, CentOffset -1200) is the same pitch, so the
// -1200 is the chart's writing, not the recording's.
function recordingCents(a) {
  const c = a.cent_offset || 0;
  return c + (isBassArr(a) && c <= -1100 ? 1200 : 0);
}

function practiceTargets() {
  const a = arrangements[currentArr];
  if (!a) return { targets: [], skipped: 0 };
  if (practiceTargetsCache && practiceTargetsCache.a === a) return practiceTargetsCache;
  const warp = buildTimeWarp(syncAnchors);
  const cents = recordingCents(a);
  const notes = soundingNotes(a).map(n => ({ ...n, key: `${a.kind}|${n.time.toFixed(4)}:${n.string}`, time: warp(previewScale(n.time)) }));
  practiceTargetsCache = { a, ...PracticeCore.practiceTargets(notes, n => noteMidi(a, n.string, n.fret) + cents / 100) };
  return practiceTargetsCache;
}
// showArr calls this: the notes, their timing or the chart may have changed.
function practiceInvalidate() {
  practiceTargetsCache = null;
  practiceChartChanged();
  if (practiceOn) renderPracticeStats();
}

// After a seek, a loop's return or a redraw. A jump in time drops the readings
// (they belong to another passage — on a loop, to the same notes' last pass)
// and lets the notes there be judged again; a redraw in place keeps both.
function practiceResetPointer(vt) {
  if (!practiceOn || !practice) return;
  const fr = practice.frames;
  if (fr.length && Math.abs(fr[fr.length - 1].t - vt) > 0.3) {
    practice.frames = [];
    practice.spectra = [];
    practice.used = new Set();
    practice.judged = new Set();
  }
  const { targets } = practiceTargets();
  practiceIdx = targets.findIndex(t => t.time - t.early >= vt - 0.5);
  if (practiceIdx < 0) practiceIdx = targets.length;
}

// A reading's AudioContext time → display time of the score, or null when the
// playback is not running (or the reading was played before it started).
function practiceDisplayAt(ctxT) {
  if (!playing || !playBuffer || !audioCtx) return null;
  const played = ctxT - practiceLatencyNow();
  if (played < playStartCtx - 0.02) return null;
  return playheadDisplay(playStartOffset + (played - playStartCtx) * playbackRate);
}

function practiceOnFrames(batch, spectra, df) {
  if (!practice) return;
  if (df) practice.df = df;
  for (const [ctxT, mag] of spectra || []) {
    const t = practiceDisplayAt(ctxT);
    if (t != null) practice.spectra.push({ t, mag });
  }
  let last = null;
  for (const [ctxT, midi, rms, onT] of batch) {
    last = { midi, rms };
    if (practiceCalib && onT != null) practiceCalib.onsets.push(onT);
    const t = practiceDisplayAt(ctxT);
    if (t == null) continue;
    const onsetT = onT != null ? practiceDisplayAt(onT) : null;
    practice.frames.push({ t, midi, onset: onsetT != null, onsetT });
  }
  if (last) practiceShowLevel(last.midi, last.rms);
  const fr = practice.frames;
  if (!fr.length) return;
  const now = fr[fr.length - 1].t;
  while (fr.length && fr[0].t < now - PRACTICE_KEEP_S) fr.shift();
  const sp = practice.spectra;
  while (sp.length && sp[0].t < now - PRACTICE_KEEP_S) sp.shift();
  practiceJudgeReady(now, false);
}

// Judges every note whose window has closed by `now` (the newest reading). Normally a note waits a
// little more (PRACTICE_*_DELAY_S) for the readings after it; `flush` judges with what there is —
// the A–B loop is about to jump back, and the readings go with the jump.
function practiceJudgeReady(now, flush) {
  const fr = practice.frames, sp = practice.spectra;
  if (!fr.length) return;
  const { targets } = practiceTargets();
  let judged = false;
  const ready = tg => tg.time + tg.late + (flush ? 0 : tg.chord ? PRACTICE_CHORD_DELAY_S : PRACTICE_JUDGE_DELAY_S) < now;
  while (practiceIdx < targets.length && ready(targets[practiceIdx])) {
    const tg = targets[practiceIdx++];
    if (practice.judged.has(tg.key)) continue;
    if (tg.time < fr[0].t) continue;  // played before the readings began (connected mid-song)
    practice.judged.add(tg.key);
    const r = tg.chord
      ? PracticeCore.judgeChord(tg, fr, sp, practice.df, practice.used)
      : PracticeCore.judgeTarget(tg, fr, practice.used, practice.pitchLag);
    practiceResults.set(tg.key, r);
    practiceDrawMark(tg, r);
    hw3dJudge(tg, r);
    if (riff.on && loopOn) riff.results.push(r);
    judged = true;
  }
  if (judged) renderPracticeStats();
}

function practiceShowLevel(midi, rms) {
  const db = rms > 0 ? 20 * Math.log10(rms) : -100;
  const lvl = document.getElementById('practiceLevel');
  if (lvl) lvl.style.width = `${Math.max(0, Math.min(100, (db + 60) * 100 / 60))}%`;
  const tun = document.getElementById('practiceTuner');
  if (!tun) return;
  if (!Number.isFinite(midi) || db < -50) { tun.textContent = '—'; tun.className = 'practice-tuner'; return; }
  const c = Math.round((midi - Math.round(midi)) * 100);
  tun.textContent = `${PracticeCore.midiName(midi)} ${c > 0 ? '+' : ''}${c}¢`;
  tun.className = 'practice-tuner' + (Math.abs(c) <= 10 ? ' ok' : '');
}

// The marks on the score, for a note or chord judged. Drawn into #practiceMarks
// at once (no redraw); showArr draws them all again from practiceResults.
// A chord gets a frame (its timing, or red when wrong); only its strings with
// a problem get a mark of their own.
function practiceMarkSvg(tg, r, ROW) {
  if (tg.chord) return practiceChordSvg(tg, r, ROW);
  const x = timeToX(tg.time), y = STAFF_SB - tg.string * ROW, R = NOTE_R + 4;
  if (r.result === 'hit') {
    const good = Math.abs(r.dt) <= PRACTICE_GOOD_S, ms = Math.round(r.dt * 1000);
    const tip = good ? T('Certa, a tempo ({ms} ms)', { ms }) : ms < 0 ? T('Certa, {ms} ms cedo', { ms: -ms }) : T('Certa, {ms} ms tarde', { ms });
    let s = `<circle cx="${x}" cy="${y}" r="${R}" fill="none" stroke="${good ? '#3fdc8a' : '#ffd479'}" stroke-width="3"><title>${esc(tip)}</title></circle>`;
    if (!good) s += `<text x="${x}" y="${y - R - 3}" fill="#ffd479" font-size="11" font-weight="700" text-anchor="middle">${ms > 0 ? '+' : ''}${ms}</text>`;
    return s;
  }
  if (r.result === 'wrong') {
    const heard = PracticeCore.midiName(r.heard);
    return `<circle cx="${x}" cy="${y}" r="${R}" fill="none" stroke="#ff5a5f" stroke-width="3"><title>${esc(T('Nota errada: ouvi {nota}', { nota: heard }))}</title></circle>`
      + `<text x="${x}" y="${y - R - 3}" fill="#ff5a5f" font-size="11" font-weight="700" text-anchor="middle">${esc(heard)}</text>`;
  }
  const tip = r.reason === 'no_attack' ? T('Falhada: a nota já estava a soar, faltou tocá-la outra vez') : T('Falhada: não ouvi esta nota');
  return `<circle cx="${x}" cy="${y}" r="${R}" fill="none" stroke="#ff5a5f" stroke-width="2.5" stroke-dasharray="4,3"><title>${esc(tip)}</title></circle>`;
}
function practiceChordSvg(tg, r, ROW) {
  const x = timeToX(tg.time), ys = tg.notes.map(n => STAFF_SB - n.string * ROW);
  const top = Math.min(...ys) - NOTE_R - 8, bot = Math.max(...ys) + NOTE_R + 8, hw = NOTE_R + 9;
  let color = '#ff5a5f', tip, label = '';
  if (r.result === 'hit') {
    const ms = Math.round(r.dt * 1000), good = Math.abs(r.dt) <= PRACTICE_GOOD_S;
    color = good ? '#3fdc8a' : '#ffd479';
    tip = good ? T('Acorde certo, a tempo ({ms} ms)', { ms }) : ms < 0 ? T('Acorde certo, {ms} ms cedo', { ms: -ms }) : T('Acorde certo, {ms} ms tarde', { ms });
    if (!good) label = `${ms > 0 ? '+' : ''}${ms}`;
  } else tip = r.result === 'wrong' ? T('Acorde errado') : T('Acorde falhado: não ouvi o ataque');
  let s = `<rect x="${x - hw}" y="${top}" width="${2 * hw}" height="${bot - top}" rx="9" fill="none" stroke="${color}" stroke-width="${r.result === 'miss' ? 2.5 : 3}"${r.result === 'miss' ? ' stroke-dasharray="5,4"' : ''}><title>${esc(tip)}</title></rect>`;
  if (label) s += `<text x="${x}" y="${top - 5}" fill="${color}" font-size="11" font-weight="700" text-anchor="middle">${label}</text>`;
  if (r.result === 'miss') return s;
  const R = NOTE_R + 3;
  r.notes.forEach((n, i) => {
    if (n.status === 'ok') return;
    const tn = tg.notes[i], y = ys[i];
    if (n.status === 'wrong') {
      const fret = tn.fret + (n.heard - Math.round(tn.midi));
      const what = fret >= 0 ? String(fret) : PracticeCore.midiName(n.heard);
      s += `<rect x="${x - R}" y="${y - R}" width="${2 * R}" height="${2 * R}" rx="6" fill="none" stroke="#ff5a5f" stroke-width="3"><title>${esc(T('Traste errado: ouvi o {traste} ({nota})', { traste: what, nota: PracticeCore.midiName(n.heard) }))}</title></rect>`
        + `<text x="${x - R - 3}" y="${y + 4}" fill="#ff5a5f" font-size="11" font-weight="700" text-anchor="end" paint-order="stroke" stroke="#0f1116" stroke-width="3">${esc(what)}?</text>`;
    } else {
      s += `<rect x="${x - R}" y="${y - R}" width="${2 * R}" height="${2 * R}" rx="6" fill="none" stroke="#ff5a5f" stroke-width="2.5" stroke-dasharray="4,3"><title>${esc(T('Esta corda não se ouviu'))}</title></rect>`;
    }
  });
  return s;
}
// The same verdict on the 3D highway: a ring around each note on the strings, in the colours of
// the score's marks, with the ms off (early/late), the note heard (wrong) or the fret heard on a
// chord's string — the label of a chord's timing on its top note.
function hw3dPracticeMarks(tg, r) {
  const timing = res => {
    if (res.result !== 'hit') return null;
    const ms = Math.round(res.dt * 1000);
    return Math.abs(res.dt) <= PRACTICE_GOOD_S ? { kind: 'good', label: '' } : { kind: 'off', label: `${ms > 0 ? '+' : ''}${ms}` };
  };
  if (!tg.chord) {
    const hit = timing(r);
    if (hit) return [{ string: tg.string, fret: tg.fret, ...hit }];
    if (r.result === 'wrong') return [{ string: tg.string, fret: tg.fret, kind: 'bad', label: PracticeCore.midiName(r.heard) }];
    return [{ string: tg.string, fret: tg.fret, kind: 'miss', label: '' }];
  }
  if (r.result === 'miss') return tg.notes.map(n => ({ string: n.string, fret: n.fret, kind: 'miss', label: '' }));
  const ms = Math.round(r.dt * 1000);
  const on = Math.abs(r.dt) <= PRACTICE_GOOD_S ? 'good' : 'off';
  const top = Math.min(...tg.notes.map(n => n.string));
  return tg.notes.map((n, i) => {
    const st = r.notes[i] || { status: 'ok' };
    if (st.status === 'wrong') {
      const fret = n.fret + (st.heard - Math.round(n.midi));
      return { string: n.string, fret: n.fret, kind: 'bad', label: fret >= 0 ? `${fret}?` : PracticeCore.midiName(st.heard) };
    }
    if (st.status === 'missing') return { string: n.string, fret: n.fret, kind: 'miss', label: '' };
    // a string played right, in a chord that was not: right in time, the problem is on the others
    return { string: n.string, fret: n.fret, kind: on, label: n.string === top && on === 'off' ? `${ms > 0 ? '+' : ''}${ms}` : '' };
  });
}
function hw3dJudge(tg, r) {
  if (!hw3dOn || !window.Highway3D || !window.Highway3D.ready) return;
  window.Highway3D.judge({ t: tg.time, marks: hw3dPracticeMarks(tg, r) });
}

// Over the highway while playing along: the notes right in a row (the streak), how many are right,
// and a word at 10, 25, 50, 100 and every 100 after.
let hw3dStreakShown = 0;
function renderHw3dHud(st) {
  const hud = document.getElementById('hw3dHud');
  if (!hud) return;
  const show = hw3dOn && practiceOn && (!!practice || st.judged > 0);
  hud.hidden = !show;
  if (!show) { hw3dStreakShown = st.streak; return; }
  const num = document.getElementById('hw3dStreak');
  num.textContent = String(st.streak);
  document.getElementById('hw3dHudPct').textContent = st.judged
    ? T('Acerto: {pct}% · melhor sequência {best}', { pct: st.percent, best: st.best })
    : T('Toca com a música: as notas certas seguidas contam aqui.');
  const before = hw3dStreakShown;
  hw3dStreakShown = st.streak;
  const flash = cls => { num.classList.remove('up', 'broke'); void num.offsetWidth; num.classList.add(cls); };
  if (st.streak > before) {
    flash('up');
    const crossed = [10, 25, 50, 100].find(m => before < m && st.streak >= m)
      || (st.streak >= 200 && Math.floor(st.streak / 100) > Math.floor(before / 100) ? Math.floor(st.streak / 100) * 100 : 0);
    if (crossed) {
      const ms = document.getElementById('hw3dMilestone');
      ms.textContent = T('{n} seguidas!', { n: crossed });
      ms.hidden = false;
      ms.classList.remove('go'); void ms.offsetWidth; ms.classList.add('go');
    }
  } else if (st.streak === 0 && before >= 5) flash('broke');
}

function practiceDrawMark(tg, r) {
  const g = document.getElementById('practiceMarks');
  if (g) g.insertAdjacentHTML('beforeend', practiceMarkSvg(tg, r, staffRow(arrangements[currentArr])));
}
function practiceSvg(ROW) {
  if (!practiceOn) return '';
  let s = '<g id="practiceMarks">';
  if (practiceResults.size) {
    for (const tg of practiceTargets().targets) {
      const r = practiceResults.get(tg.key);
      if (r) s += practiceMarkSvg(tg, r, ROW);
    }
  }
  return s + '</g>';
}

function renderPracticeStats() {
  const el = document.getElementById('practiceStats');
  if (!el) return;
  const { targets, skipped } = practiceTargets();
  const st = PracticeCore.practiceStats(targets.filter(t => practiceResults.has(t.key)).map(t => practiceResults.get(t.key)));
  const parts = [];
  if (st.judged) {
    parts.push(T('Certas: {n} de {total} ({pct}%)', { n: st.hits, total: st.judged, pct: st.percent }));
    if (st.wrong) parts.push(T('erradas: {n}', { n: st.wrong }));
    if (st.miss) parts.push(T('falhadas: {n}', { n: st.miss }));
    parts.push(T('seguidas: {n} (melhor {best})', { n: st.streak, best: st.best }));
    if (st.meanDt != null) {
      const ms = Math.round(st.meanDt * 1000);
      parts.push(Math.abs(ms) <= 10 ? T('em média a tempo') : ms < 0 ? T('em média {ms} ms cedo', { ms: -ms }) : T('em média {ms} ms tarde', { ms }));
    }
  } else {
    const chords = targets.filter(t => t.chord).length;
    parts.push(T('{n} notas e {c} acordes para tocar nesta pista.', { n: targets.length - chords, c: chords }));
  }
  if (skipped) parts.push(T('{n} notas abafadas ou harmónicos não avaliados', { n: skipped }));
  el.textContent = parts.join(' · ');
  renderHw3dHud(st);
}

function renderPracticeLatency() {
  const f = document.getElementById('practiceLatency');
  if (f && document.activeElement !== f) f.value = Math.round(practiceLatencyNow() * 1000);
  const info = document.getElementById('practiceLatencyInfo');
  if (info) info.textContent = practiceLatency == null ? T('Atraso estimado (ainda não calibrado):') : T('Atraso calibrado:');
}

function practiceMsg(text) {
  const m = document.getElementById('practiceMsg');
  if (!m) return;
  m.textContent = text || '';
  m.hidden = !text;
}

async function practiceListInputs() {
  const sel = document.getElementById('practiceInput');
  if (!sel || !navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
  const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput');
  const cur = sel.value || (() => { try { return localStorage.getItem('rf-practice-input') || ''; } catch { return ''; } })();
  sel.innerHTML = '';
  devs.forEach((d, i) => {
    const o = document.createElement('option');
    o.value = d.deviceId;
    o.textContent = d.label || T('Entrada {n}', { n: i + 1 });
    sel.appendChild(o);
  });
  // The Real Tone Cable names itself "Rocksmith Guitar Adapter": picked first when nothing was chosen.
  const rtc = devs.find(d => /rocksmith|guitar/i.test(d.label));  // i18n-skip
  if (devs.some(d => d.deviceId === cur)) sel.value = cur;
  else if (rtc) sel.value = rtc.deviceId;
}

async function practiceConnect() {
  if (practice) { practiceDisconnect(); return; }
  if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    practiceMsg(T('O browser só deixa ouvir a guitarra numa página segura: abre o RockForge em http://localhost:8000 (ou com https).'));
    return;
  }
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') await audioCtx.resume();
  const sel = document.getElementById('practiceInput');
  const deviceId = sel && sel.value;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1,
    } });
  } catch (err) {
    practiceMsg(err && err.name === 'NotAllowedError'
      ? T('Sem autorização para usar a entrada de áudio. Autoriza o microfone para esta página nas definições do browser.')
      : T('Não consegui abrir a entrada de áudio: {msg}', { msg: (err && err.message) || err }));
    return;
  }
  try {
    if (!audioCtx.__practiceModules) {
      await audioCtx.audioWorklet.addModule('/practice-core.js');
      await audioCtx.audioWorklet.addModule('/practice-worklet.js');
      audioCtx.__practiceModules = true;
    }
    const a = arrangements[currentArr];
    const node = new AudioWorkletNode(audioCtx, 'rockforge-practice', {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
      processorOptions: { minHz: practiceMinHz(a) },
    });
    const src = audioCtx.createMediaStreamSource(stream);
    const monitor = audioCtx.createGain();
    monitor.gain.value = document.getElementById('practiceMonitor').checked ? 1 : 0;
    src.connect(node);
    node.connect(audioCtx.destination);  // it outputs silence; connected so it keeps running
    src.connect(monitor).connect(audioCtx.destination);
    practice = {
      stream, src, node, monitor, pitchLag: 0.015, frames: [], spectra: [], df: 0,
      used: new Set(), judged: new Set(), minHz: practiceMinHz(a),
    };
    node.port.onmessage = e => {
      const m = e.data || {};
      if (m.type === 'ready') { if (practice) practice.pitchLag = m.pitchLag; }
      else if (m.type === 'frames') practiceOnFrames(m.frames, m.spectra, m.df);
    };
  } catch (err) {
    stream.getTracks().forEach(t => t.stop());
    practiceMsg(T('Não consegui abrir a entrada de áudio: {msg}', { msg: (err && err.message) || err }));
    return;
  }
  try { if (deviceId) localStorage.setItem('rf-practice-input', deviceId); } catch { /* not remembered */ }
  await practiceListInputs();  // the names only show once the browser was allowed in
  practiceMsg('');
  practiceResetPointer(playheadDisplay(audioTime()));
  renderPracticeUi();
}

function practiceDisconnect() {
  if (!practice) return;
  try { practice.src.disconnect(); practice.node.disconnect(); practice.monitor.disconnect(); } catch { /* already gone */ }
  practice.node.port.onmessage = null;
  practice.stream.getTracks().forEach(t => t.stop());
  practice = null;
  practiceCalib = null;
  practiceShowLevel(NaN, 0);
  renderPracticeUi();
}

// A different chart may sit lower (a bass): the tracker is told how low to look.
function practiceChartChanged() {
  if (!practice) return;
  const hz = practiceMinHz(arrangements[currentArr]);
  if (Math.abs(hz - practice.minHz) > 1) { practice.minHz = hz; practice.node.port.postMessage({ type: 'range', minHz: hz }); }
}

function renderPracticeUi() {
  const btn = document.getElementById('practiceMic');
  if (btn) btn.textContent = practice ? T('Desligar a guitarra') : T('Ligar a guitarra');
  const cal = document.getElementById('practiceCalib');
  if (cal) { cal.disabled = !practice || !!practiceCalib; cal.textContent = practiceCalib ? T('A calibrar…') : T('Calibrar o atraso'); }
  renderPracticeLatency();
  renderPracticeStats();
}

// The round trip from the speakers to the guitar input: clicks are played and
// the player picks a string on each one; the median of attack − click is the
// latency every reading is moved back by.
async function practiceCalibrate() {
  if (!practice || practiceCalib) return;
  if (audioIsPlaying()) audioPause();
  if (audioCtx.state === 'suspended') await audioCtx.resume();
  const start = audioCtx.currentTime + 1.2;
  const clicks = Array.from({ length: PRACTICE_CLICKS }, (_, i) => start + i * PRACTICE_CLICK_GAP_S);
  for (const c of clicks) {
    const osc = audioCtx.createOscillator(), g = audioCtx.createGain();
    osc.type = 'triangle'; osc.frequency.value = 1500;
    g.gain.setValueAtTime(0.0001, c);
    g.gain.exponentialRampToValueAtTime(0.5, c + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, c + 0.06);
    osc.connect(g).connect(audioCtx.destination);
    osc.start(c); osc.stop(c + 0.07);
  }
  practiceCalib = { clicks, onsets: [] };
  practiceMsg(T('Toca uma corda solta em cada clique ({n} cliques), sem abafar entre eles.', { n: PRACTICE_CLICKS }));
  renderPracticeUi();
  const end = clicks[clicks.length - 1] + 0.6;
  await new Promise(res => setTimeout(res, (end - audioCtx.currentTime) * 1000));
  const r = PracticeCore.calibrate(clicks, practiceCalib ? practiceCalib.onsets : []);
  practiceCalib = null;
  if (!r) practiceMsg(T('Não ouvi ataques suficientes: toca uma corda em cada clique e tenta outra vez.'));
  else {
    practiceLatency = r.latency;
    try { localStorage.setItem('rf-practice-latency', String(r.latency)); } catch { /* not remembered */ }
    practiceMsg(r.spread > 0.04
      ? T('Atraso medido: {ms} ms (os ataques variaram {spread} ms — repete para confirmar).', { ms: Math.round(r.latency * 1000), spread: Math.round(r.spread * 1000) })
      : T('Atraso medido: {ms} ms.', { ms: Math.round(r.latency * 1000) }));
  }
  renderPracticeUi();
}

function setPractice(on) {
  practiceOn = on;
  try { localStorage.setItem('rf-practice', on ? '1' : '0'); } catch { /* not remembered */ }
  document.getElementById('showPractice').checked = on;
  document.getElementById('practiceWrap').hidden = !on;
  if (!on) { practiceDisconnect(); riffStop(); }
  else { practiceListInputs().catch(() => {}); renderPracticeUi(); }
  if (arrangements.length) showArr(currentArr);
  renderPracticeStats();  // the streak over the highway goes or comes with it
}
document.getElementById('showPractice').addEventListener('change', e => setPractice(e.target.checked));

// ---- Training a passage faster ("Subir a velocidade no trecho A–B") ---------
// Rocksmith's Riff Repeater, from what RockForge already has: the A–B loop repeats the passage,
// playback slows down without lowering the pitch, and "Tocar" judges each pass. When a pass ends
// (the loop reaches B), the notes still waiting are judged and PracticeCore.nextLoopSpeed says the
// speed for the next: a step up when enough were right, or every N passes without a guitar.
const riff = { on: false, pass: 0, results: [], reached: false };
const RIFF_DEFAULTS = { from: 0.6, to: 1, step: 0.05, mode: 'score', need: 90 };
let riffCfg = { ...RIFF_DEFAULTS };
try {
  const saved = JSON.parse(localStorage.getItem('rf-riff') || '{}') || {};
  for (const k of Object.keys(RIFF_DEFAULTS)) if (saved[k] != null && typeof saved[k] === typeof RIFF_DEFAULTS[k]) riffCfg[k] = saved[k];
} catch { /* defaults */ }
const pctLabel = v => `${Math.round(v * 100)}%`;
function riffFillSelects() {
  const speeds = [];
  for (let v = 50; v <= 100; v += 5) speeds.push(v / 100);
  const fill = (id, list, label, value) => {
    const sel = document.getElementById(id);
    sel.replaceChildren(...list.map(v => makeOption(label(v), String(v))));
    sel.value = String(value);
  };
  fill('riffFrom', speeds.filter(v => v < 1), pctLabel, riffCfg.from);
  fill('riffTo', speeds.filter(v => v > 0.5), pctLabel, riffCfg.to);
  fill('riffStep', [0.05, 0.1], v => `+${Math.round(v * 100)}%`, riffCfg.step);
  fill('riffNeed', [70, 80, 90, 100], v => T('com {pct}% certas', { pct: v }), riffCfg.need);
  const mode = document.getElementById('riffMode');
  mode.replaceChildren(
    makeOption(T('quando acertas'), 'score'),
    makeOption(T('a cada passagem'), '1'),
    makeOption(T('a cada 2 passagens'), '2'),
    makeOption(T('a cada 3 passagens'), '3'));
  mode.value = riffCfg.mode;
  document.getElementById('riffNeed').hidden = riffCfg.mode !== 'score';
}
function riffReadCfg() {
  const num = id => parseFloat(document.getElementById(id).value);
  riffCfg = { from: num('riffFrom'), to: num('riffTo'), step: num('riffStep'), mode: document.getElementById('riffMode').value, need: num('riffNeed') };
  if (riffCfg.to <= riffCfg.from) { riffCfg.to = Math.min(1, Math.round((riffCfg.from + riffCfg.step) * 100) / 100); document.getElementById('riffTo').value = String(riffCfg.to); }
  document.getElementById('riffNeed').hidden = riffCfg.mode !== 'score';
  try { localStorage.setItem('rf-riff', JSON.stringify(riffCfg)); } catch { /* not remembered */ }
}
function riffStatus(text) {
  const el = document.getElementById('riffStatus');
  if (el) el.textContent = text;
}
function riffStart() {
  if (loopA == null || loopB == null) {
    toast(T('Marca primeiro o início (A) e o fim (B) do trecho, no cursor.'));
    document.getElementById('riffOn').checked = false;
    return;
  }
  riffReadCfg();
  riff.on = true; riff.pass = 0; riff.results = []; riff.reached = false;
  if (!loopOn) { loopOn = true; updateLoopUi(); redrawScore(); }
  setPlaybackRate(riffCfg.from);
  if (audioIsPlaying()) keepInsideLoop();
  riffStatus(T('A {rate}. Toca o trecho: a velocidade sobe sozinha até {to}.', { rate: pctLabel(riffCfg.from), to: pctLabel(riffCfg.to) }));
}
function riffStop() {
  if (!riff.on) return;
  riff.on = false; riff.results = [];
  const box = document.getElementById('riffOn');
  if (box) box.checked = false;
  riffStatus('');
}
function riffPassEnded() {
  if (practice && practice.frames.length) practiceJudgeReady(practice.frames[practice.frames.length - 1].t, true);
  if (!riff.on) return;
  riff.pass += 1;
  const judged = riff.results.length, hits = riff.results.filter(r => r.result === 'hit').length;
  riff.results = [];
  const v = PracticeCore.nextLoopSpeed({ rate: playbackRate, ...riffCfg, pass: riff.pass, judged, hits });
  const n = riff.pass, rate = pctLabel(v.rate);
  const score = v.pct != null ? T('{hits} de {judged} certas ({pct}%)', { hits, judged, pct: v.pct }) : '';
  let text;
  if (v.reason === 'raised') text = score ? T('Passagem {n}: {score} — sobe para {rate}.', { n, score, rate }) : T('Passagem {n} — sobe para {rate}.', { n, rate });
  else if (v.reason === 'below') text = T('Passagem {n}: {score} — {need}% para subir, fica a {rate}.', { n, score, need: riffCfg.need, rate });
  else if (v.reason === 'none') text = T('Passagem {n}: nenhuma nota avaliada — liga a guitarra, ou escolhe subir a cada passagem.', { n });
  else if (v.reason === 'wait') text = T('Passagem {n} — fica a {rate}.', { n, rate });
  else text = score ? T('Passagem {n}: {score}, a {rate} — o alvo.', { n, score, rate }) : T('Passagem {n}, a {rate} — o alvo.', { n, rate });
  riffStatus(text);
  if (v.raised) {
    setPlaybackRate(v.rate, false);  // the loop's jump back to A starts the source at it
    if (v.rate >= Math.min(1, riffCfg.to) - 1e-9 && !riff.reached) { riff.reached = true; toast(T('Chegaste aos {rate}!', { rate })); }
  }
}
riffFillSelects();
document.getElementById('riffOn').addEventListener('change', e => { if (e.target.checked) riffStart(); else riffStop(); });
['riffFrom', 'riffTo', 'riffStep', 'riffMode', 'riffNeed'].forEach(id => document.getElementById(id).addEventListener('change', () => {
  riffReadCfg();
  if (riff.on && id === 'riffFrom') { riff.pass = 0; setPlaybackRate(riffCfg.from); }
}));
document.getElementById('practiceMic').addEventListener('click', () => { practiceConnect(); });
document.getElementById('practiceCalib').addEventListener('click', () => { practiceCalibrate(); });
document.getElementById('practiceClear').addEventListener('click', () => {
  practiceResults = new Map();
  if (arrangements.length) showArr(currentArr);
  renderPracticeStats();
});
document.getElementById('practiceMonitor').addEventListener('change', e => {
  if (practice) practice.monitor.gain.value = e.target.checked ? 1 : 0;
});
document.getElementById('practiceInput').addEventListener('change', () => {
  if (practice) { practiceDisconnect(); practiceConnect(); }
});
document.getElementById('practiceLatency').addEventListener('change', e => {
  const v = parseFloat(e.target.value);
  if (!Number.isFinite(v) || v < 0 || v > 1000) { renderPracticeLatency(); return; }
  practiceLatency = v / 1000;
  try { localStorage.setItem('rf-practice-latency', String(practiceLatency)); } catch { /* not remembered */ }
  renderPracticeLatency();
});
try { if (localStorage.getItem('rf-practice') === '1') setPractice(true); } catch { /* not remembered */ }
document.getElementById('showLegend').addEventListener('change', e => setLegend(e.target.checked));
setLegend(legendOn);
document.getElementById('showLevels').addEventListener('change', e => {
  if (e.target.checked && needsStemsQuestion()) { turnOnLevelsAsking(); return; }
  setLevels(e.target.checked);
});
document.getElementById('levelsKind').addEventListener('change', e => setLevelsKind(e.target.value));
document.getElementById('levelsSource').addEventListener('change', e => {
  levelsSource = e.target.value;
  if (arrangements.length) showArr(currentArr);
});
// The alignment line follows the pointer over the bars and the score while the
// bars are on; Ctrl + wheel zooms there, keeping the time under the pointer.
document.getElementById('tabwrap').addEventListener('pointermove', e => {
  if (levelsOn && e.pointerType !== 'touch') showAlignAt(e.clientX); else hideAlign();
});
document.getElementById('tabwrap').addEventListener('pointerleave', hideAlign);
document.getElementById('tabwrap').addEventListener('wheel', e => {
  if (!e.ctrlKey || !arrangements.length) return;
  e.preventDefault();  // not the browser's page zoom
  setZoom(zoomLevel * (e.deltaY < 0 ? 1.25 : 0.8), e.clientX);
  if (levelsOn) showAlignAt(e.clientX);
}, { passive: false });
// A click on the bars moves the cursor there, like a click on empty staff.
document.getElementById('levelsSvg').addEventListener('pointerdown', e => {
  const rect = e.currentTarget.getBoundingClientRect();
  audioSeek(Math.max(0, (e.clientX - rect.left - 30) / tabPx));
});
populateLevelsSources();
setLevels(levelsOn);
document.getElementById('hw3dNumbers').addEventListener('change', e => window.Highway3D?.setOptions({ numbers: e.target.checked }));
for (const [, id] of HW3D_CAMERA) {
  document.getElementById(id).addEventListener('input', () => {
    hw3dShowCamera({});
    window.Highway3D?.setOptions(hw3dCamera());
  });
}
document.getElementById('hw3dCamReset').addEventListener('click', () => {
  const cam = window.Highway3D ? window.Highway3D.cameraDefault : { yaw: 0, pitch: 15, dist: 15 };
  hw3dShowCamera(cam);
  window.Highway3D?.setOptions(cam);
});
document.getElementById('hw3dFull').addEventListener('click', () => window.Highway3D?.fullscreen());

// Live BPM readout: the tempo of the measure under the playhead, measured on the
// beat spacing AS DISPLAYED — the built spacing (so it shows the score's real
// 93/186, switching exactly at the tempo-change bars) run through the pending
// tempo_scale and anchors, so it reads what you actually hear right now. Taking
// the raw interval instead made the label ignore every pending correction, and
// fed the re-tempo tool a reference tempo the chart was no longer playing at.
function liveInfoAtTime(vtDisp, warp) {
  const a = arrangements[currentArr];
  if (!a || !a.beats || a.beats.length < 2) return null;
  warp = warp || buildTimeWarp(syncAnchors);
  let idx = 0;
  for (let i = 0; i < a.beats.length - 1; i++) {
    if (warp(previewScale(a.beats[i])) <= vtDisp) idx = i; else break;
  }
  const iv = warp(previewScale(a.beats[idx + 1])) - warp(previewScale(a.beats[idx]));
  const bpm = iv > 0.01 ? 60 / iv : null;
  let measure = null;
  for (const b of (a.bars || [])) { if (b.time <= a.beats[idx] + 1e-6) measure = b.measure; else break; }
  return { bpm, measure };
}
function updateLiveBpm(vtDisp, warp) {
  const el = document.getElementById('liveBpm');
  if (!el) return;
  const info = liveInfoAtTime(vtDisp, warp);
  const txt = info && info.bpm ? `♩ = ${Math.round(info.bpm)}${info.measure ? ` · ${T('c.{n}', { n: info.measure })}` : ''}` : '';
  if (el.textContent !== txt) el.textContent = txt;  // the same text is not rewritten 60 times a second
  updateLiveTone(vtDisp, warp);
}

// The tone key active at a display-time position, following the tones marked on
// the score (change markers are in chart time → warped to display like notes).
function activeToneKeyAtDisplay(vtDisp, warp) {
  warp = warp || buildTimeWarp(syncAnchors);
  let key = toneBase || toneNames[0] || (jobTones[0] && jobTones[0].key) || null;
  for (const c of toneChanges) {  // already time-sorted (see loadTones)
    if (warp(previewScale(c.time)) <= vtDisp) key = c.name; else break;
  }
  return key;
}

// The live "tom atual" label: which created tone plays at the playhead. Shown
// only when the song actually has tones assigned (a base or a change).
// Runs on every frame of playback, so the label is only written when it says
// something else (rewriting the same markup 60 times a second re-parsed it).
function updateLiveTone(vtDisp, warp) {
  const el = document.getElementById('liveTone');
  if (!el) return;
  let html = '';
  if (!jobTones.length) {
    html = `${icon('wave')}${esc(T('Tom standard: {tone}', { tone: standardToneFor(currentKind()) }))}`;
  } else if (toneBase || toneChanges.length) {
    const key = activeToneKeyAtDisplay(vtDisp, warp);
    const name = key ? ((jobTones.find(t => t.key === key) || {}).name || key) : null;
    html = name ? `${icon('wave')}${esc(name)}` : '';
  }
  if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
}

// ---- "Só as notas": the chart on screen alone, without the recording. From the
// cursor (the first note at or after it, at once: a song's silent intro read as
// a button that did nothing), the notes where the score draws them, the cursor
// moving with them. Scheduled a little ahead, like the ticks. ----
const PREVIEW_AHEAD_S = 0.6;
let arrPreview = null;  // {t0, from, back, notes, i, srcs, timer, raf}

function previewClock(p) {  // display time sounding now
  const late = (audioCtx.outputLatency || 0) + (audioCtx.baseLatency || 0);
  return p.from + Math.max(0, audioCtx.currentTime - late - p.t0) * p.rate;
}
function stopArrangementPreview(atEnd = false) {
  const p = arrPreview;
  if (!p) return;
  arrPreview = null;
  clearInterval(p.timer);
  cancelAnimationFrame(p.raf);
  for (const src of p.srcs) { try { src.stop(); } catch { /* already stopped */ } }
  // The transport carries on from where the preview was stopped; one that ran to
  // the end puts the cursor back where it began.
  const t = Math.max(0, (atEnd === true ? p.back : previewClock(p)) - playheadDisplay(0));
  if (playBuffer) pausedAt = Math.min(t, playBuffer.duration);
  else { const au = document.getElementById('syncAudio'); if (au) au.currentTime = t; }
  seekPreview(t);
  updateTransportUI();
  renderPreviewButton();
}
function renderPreviewButton() {
  const btn = document.getElementById('previewArr');
  if (btn) btn.innerHTML = arrPreview ? `■ ${esc(T('Parar as notas'))}` : `${icon('play')}${esc(T('Só as notas'))}`;
}

function playArrangementPreview() {
  if (arrPreview) { stopArrangementPreview(); return; }
  const a = arrangements[currentArr];
  const warp = buildTimeWarp(syncAnchors);
  const notes = soundingNotes(a)
    .map(n => ({ at: warp(previewScale(n.time)), snd: tickSound(a, n, warp) }))
    .filter(n => n.snd).sort((x, y) => x.at - y.at);
  if (!notes.length) { toast(T('Esta pista não tem notas para tocar.'), 'err'); return; }
  if (audioIsPlaying()) audioPause();
  ensureAudioGraph();
  audioCtx.resume();
  const cursor = playheadDisplay(audioTime());
  let i = notes.findIndex(n => n.at >= cursor - 0.02);
  if (i < 0) i = 0;  // the cursor is past the last note: from the start
  const p = { t0: audioCtx.currentTime + 0.1, from: notes[i].at, back: cursor, rate: playbackRate, notes, i, srcs: new Set() };
  arrPreview = p;
  const end = Math.max(...notes.map(n => n.at + n.snd.held)) + 0.6;
  const volume = tickGain > 0 ? Math.min(tickGain, TICK_PLAIN_MAX_GAIN) : 1;  // the notes are all there is to hear
  const schedule = () => {
    const upto = p.from + (audioCtx.currentTime + PREVIEW_AHEAD_S - p.t0) * p.rate;
    while (p.i < p.notes.length && p.notes[p.i].at <= upto) {
      const { at, snd } = p.notes[p.i++];
      const src = voiceNote(audioCtx, audioCtx.destination, midiToHz(snd.midi),
        Math.max(audioCtx.currentTime, p.t0 + (at - p.from) / p.rate), noteSoundLength(snd.held / p.rate), 0.6, null, snd.glide, volume);
      if (src) { p.srcs.add(src); src.addEventListener('ended', () => p.srcs.delete(src)); }
    }
    if (previewClock(p) >= end) stopArrangementPreview(true);
  };
  const follow = () => {
    if (arrPreview !== p) return;
    const vt = previewClock(p);
    seekPreview(vt - playheadDisplay(0));
    centreScoreOn(vt);
    p.raf = requestAnimationFrame(follow);
  };
  schedule();
  p.timer = setInterval(schedule, 150);
  p.raf = requestAnimationFrame(follow);
  renderPreviewButton();
}
document.getElementById('previewArr').addEventListener('click', playArrangementPreview);


// Preview where a chart time (already shifted to the built timeline, optionally
// sync-warped) would land on rebuild with the current live offset and tempo:
// the musical part (time past the built lead-in) is rescaled by
// tempoScaleLive/builtScale, then re-anchored to the new lead-in
// (max(offset_s, MIN_LEAD_S) — see gp_pipeline). The waveform stays fixed
// (it's the audio reference), so notes slide over it as these change.
// GP jobs sync the chart to the recording (offset/tempo/lead-in); audio-ML jobs
// have notes transcribed FROM the recording, so their times ARE recording time
// — no shifting, the viewer just draws/plays them straight.
function isGpJob() { return !!selectedJob && selectedJob.source_type === 'gp'; }

// Mirror of the backend's score shift: parse-time tempo_scale + the shift the
// build applies (max(offset, MIN_LEAD) + lead_in). Both halves must match
// gp_pipeline exactly, or the preview and the rebuild disagree by a constant.
// lead_in_s has no live control (commit-on-rebuild), so the built value is the
// live value.
function previewScale(t) {
  if (!isGpJob()) return t;  // audio-ML: raw recording-time positions
  const ratio = tempoScaleLive / builtScale;
  return (t - scoreShift) * ratio + livePad();
}
// The second half of that mirror: where the build would put the score's start
// with the live offset (max(offset, MIN_LEAD) + lead_in).
function livePad() { return Math.max(offsetLive, MIN_LEAD) + leadInBuilt; }
// Chart `a`'s pending tempo against the tempo it was built with (1 = unchanged),
// whichever tab is on screen.
function tempoRatioOf(a) {
  const built = a.tempo_scale || 1;
  return ((a.kind in tempoScaleByKind) ? tempoScaleByKind[a.kind] : built) / built;
}

// Audio→display mapping for the playhead: audio time s appears after the
// prepended silence (pad = max(0, MIN_LEAD - offset)); independent of tempo
// since the recording itself is the fixed reference.
function playheadDisplay(s) {
  if (!isGpJob()) return s;  // audio-ML: playhead is straight recording time
  return s + Math.max(0, MIN_LEAD - offsetLive);
}
// Display time of second `s` of the recording FILE (what the server measures):
// the decoded buffer starts with the build's intro silence (decodeWaveform).
function recordingDisplay(s) { return playheadDisplay(s + leadInBuilt); }

// The x-axis is drawn in *recording* time (0s at the far left), while all the
// time math (previewScale, anchors, backend) stays in bundle time. viewOrigin
// is the bundle time that sits at the left edge — the lead-in silence — so the
// playhead starts at 0 instead of jumping in at the first note.
let viewOrigin = 0;
function timeToX(t) { return 30 + (t - viewOrigin) * tabPx; }
function xToTime(x) { return (x - 30) / tabPx + viewOrigin; }

// --- Web Audio transport (sample-accurate; <audio> element is the fallback) ---
function audioDuration() {
  if (playBuffer) return playBuffer.duration;
  const au = document.getElementById('syncAudio');
  return au && isFinite(au.duration) ? au.duration : (waveDuration || 0);
}

// Current recording time in seconds (0-based, un-padded) — the exact analogue
// of the old <audio>.currentTime, consumed by syncFrame/syncResetPointer.
function audioTime() {
  if (playBuffer)
    return playing
      ? playStartOffset + (audioCtx.currentTime - playStartCtx) * playbackRate
      : pausedAt;
  const au = document.getElementById('syncAudio');
  return au ? au.currentTime : 0;
}

// Where the listener IS while playing: the sound the engine is rendering now
// reaches the speakers after the output latency, so the cursor, the lit notes
// and the 3D highway drawn on audioTime() ran that much ahead of what was heard
// (BUG-0351). The ticks stay on audioTime(): they go through the same output.
function heardTime() {
  const t = audioTime();
  return playBuffer && playing ? Math.max(playStartOffset, t - tapLatency()) : t;
}

function audioIsPlaying() {
  if (playBuffer) return playing;
  const au = document.getElementById('syncAudio');
  return !!au && !au.paused && !au.ended;
}

function startSyncLoop() {
  if (!syncRaf) syncRaf = requestAnimationFrame(syncFrame);
}

function onSourceEnded() {
  // Natural end only — manual stop()s clear onended first, so this never fires
  // for pause/seek. Park the transport at the end.
  stopTickTrack();
  stopDiTrack();
  playing = false;
  playSource = null;
  playFade = null;
  pausedAt = audioDuration();
  updatePlayBtn();
  updateTransportUI();
}

// Stop the current music source WITHOUT a click: fade its gain to 0 over
// AUDIO_FADE_S, then stop it just after the ramp (a hard stop() mid-waveform
// pops). onended is cleared first so this manual stop never triggers the
// natural-end handler. Detaches playSource/playFade immediately so callers can
// start a fresh source right away (the tails overlap into a clean crossfade).
function stopMusicSource() {
  if (!playSource) return;
  const src = playSource, fade = playFade;
  src.onended = null;
  const now = audioCtx ? audioCtx.currentTime : 0;
  if (fade && audioCtx) {
    try {
      fade.gain.cancelScheduledValues(now);
      fade.gain.setValueAtTime(fade.gain.value, now);
      fade.gain.linearRampToValueAtTime(0, now + AUDIO_FADE_S);
    } catch {}
    try { src.stop(now + AUDIO_FADE_S + 0.01); } catch {}
  } else {
    try { src.stop(); } catch {}
  }
  playSource = null;
  playFade = null;
  stopTickTrack();
  stopDiTrack();
}

// The audio context and the music's gain, made once. Opening the device is not
// free (tens of ms on some machines), so it is done when the project opens
// (warmPlayback), not on the first Play, right before the first note.
function ensureAudioGraph() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (!playGain) {
    playGain = audioCtx.createGain();
    const vol = parseFloat(document.getElementById('musicVolume')?.value || '1');
    playGain.gain.value = vol;
    routeMusic();
  }
}
// In the page's idle time after a project opens: the audio device, the workers (the
// plucked-string one and the render's) and the buffers of the first notes are made
// now, so the first Play has nothing left to start up. The context stays suspended
// until Play resumes it.
let _warmedFor = null;
function scheduleWarmup() {
  if (!selectedJob || _warmedFor === selectedJob.id) return;
  _warmedFor = selectedJob.id;
  const run = () => {
    if (!selectedJob || audioIsPlaying()) return;
    perfTask('warm', () => {
      ensureAudioGraph();
      audioWorker();
      const a = arrangements[currentArr];
      if (a && document.getElementById('syncTick')?.checked) {
        const notes = soundingNotes(a), warp = buildTimeWarp(syncAnchors);
        prewarmTicks(a, notes, warp, playheadDisplay(audioTime()));
      }
    });
  };
  if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 3000 });
  else setTimeout(run, 500);
}

function audioPlay() {
  stopArrangementPreview();
  // With the loop on, playing from outside it starts at A.
  if (loopOn && loopA != null && loopB != null) {
    const t = audioTime();
    if (t < loopA || t >= loopB) {
      if (playBuffer) pausedAt = loopA;
      else { const au = document.getElementById('syncAudio'); if (au) au.currentTime = loopA; }
    }
  }
  perfTask('audio:init', () => { ensureAudioGraph(); audioCtx.resume(); });
  if (playBuffer) {
    if (playing) return;
    if (wantStretch()) {
      if (stretchReadyNow()) { playStretched(); startSyncLoop(); updatePlayBtn(); return; }
      // Not loaded yet: play as before, and move to the stretched sound once it is.
      prepareStretch().then(ok => {
        if (ok && playing && playSource && !playSource.stretched && wantStretch()) audioSeek(audioTime());
      });
    }
    playSource = audioCtx.createBufferSource();
    playSource.buffer = playBuffer;
    playSource.playbackRate.value = playbackRate;
    // Route through a per-source fade gain and ramp it up, so the attack at the
    // seek offset doesn't click (see AUDIO_FADE_S).
    playFade = audioCtx.createGain();
    const t0 = audioCtx.currentTime;
    playFade.gain.setValueAtTime(0, t0);
    playFade.gain.linearRampToValueAtTime(1, t0 + AUDIO_FADE_S);
    playSource.connect(playFade);
    playFade.connect(playGain);
    playStartOffset = Math.min(Math.max(0, pausedAt), playBuffer.duration);
    playStartCtx = t0;
    playSource.onended = onSourceEnded;
    playSource.start(0, playStartOffset);
    playing = true;
    if (tickTrackWanted()) refreshTickTrack();  // starts the rendered ticks with it, or renders them
    if (diTrackWanted()) refreshDiTrack();      // the same for the player's DI
  } else {
    const au = document.getElementById('syncAudio');
    if (au && au.src) { au.playbackRate = playbackRate; au.play(); }
  }
  startSyncLoop();
  updatePlayBtn();
}

// ── Slowed playback that keeps the pitch ────────────────────────────────────
function wantStretch() {
  return keepPitch && playbackRate !== 1 && !!playBuffer && !!audioCtx && !!audioCtx.audioWorklet;
}

function stretchReadyNow() {
  return !!stretch && stretch.ok && stretch.ctx === audioCtx && stretch.buf === playBuffer;
}

// Loads the worklet once per AudioContext and hands it the decoded recording
// once per buffer (a copy, transferred). Resolves false where it cannot run.
async function prepareStretch() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (!audioCtx.audioWorklet) return false;
  if (!stretch || stretch.ctx !== audioCtx) {
    const st = { ctx: audioCtx, ok: false, failed: false, keeper: null, buf: null, id: 0 };
    stretch = st;
    st.loading = audioCtx.audioWorklet.addModule('/stretch-worklet.js').then(() => {
      // The keeper holds the recordings for the nodes of each play; connected
      // (silent) so it keeps running.
      const keeper = new AudioWorkletNode(st.ctx, 'rf-stretch', {
        numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { keeper: true },
      });
      const mute = st.ctx.createGain(); mute.gain.value = 0;
      keeper.connect(mute).connect(st.ctx.destination);
      st.keeper = keeper;
      st.ok = true;
    }).catch(err => { st.failed = true; console.warn('stretch worklet', err); });
  }
  const st = stretch;
  await st.loading;
  if (!st.ok || !playBuffer) return false;
  if (st.buf !== playBuffer) {
    if (st.id) st.keeper.port.postMessage({ type: 'free', id: st.id });
    const chans = [];
    for (let c = 0; c < Math.min(2, playBuffer.numberOfChannels); c++) chans.push(playBuffer.getChannelData(c).slice());
    st.id = ++stretchSeq;
    st.keeper.port.postMessage({ type: 'data', id: st.id, channels: chans }, chans.map(a => a.buffer));
    st.buf = playBuffer;
  }
  return true;
}

// Starts the stretched music at pausedAt: a node of its own per play, like the
// buffer source (so a seek crossfades), on the AudioContext's clock — it starts
// at `when`, which is playStartCtx, so audioTime() and every tick stay right.
function playStretched() {
  const when = audioCtx.currentTime + 0.03;
  playStartOffset = Math.min(Math.max(0, pausedAt), playBuffer.duration);
  const node = new AudioWorkletNode(audioCtx, 'rf-stretch', {
    numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2],
    processorOptions: { id: stretch.id, pos: playStartOffset, rate: playbackRate, when },
  });
  const src = {
    stretched: true,
    onended: null,
    stop(at) {
      node.port.postMessage({ type: 'stop', at: at ?? audioCtx.currentTime });
      setTimeout(() => { try { node.disconnect(); } catch { /* gone */ } }, 200);
    },
  };
  node.port.onmessage = e => { if (e.data && e.data.type === 'ended' && src.onended) src.onended(); };
  playFade = audioCtx.createGain();
  playFade.gain.setValueAtTime(0, when);
  playFade.gain.linearRampToValueAtTime(1, when + AUDIO_FADE_S);
  node.connect(playFade);
  playFade.connect(playGain);
  playStartCtx = when;
  src.onended = onSourceEnded;
  playSource = src;
  playing = true;
}

// ── Frequency filter on the music ───────────────────────────────────────────
function routeMusic() {
  if (!playGain || !audioCtx) return;
  try { playGain.disconnect(); } catch { /* not connected */ }
  playFilterNodes.forEach(f => { try { f.disconnect(); } catch { /* not connected */ } });
  playFilterNodes = [];
  if (!playFilterType) { playGain.connect(audioCtx.destination); return; }
  let prev = playGain;
  for (let i = 0; i < 2; i++) {
    const f = audioCtx.createBiquadFilter();
    f.type = playFilterType;
    f.frequency.value = playFilterHz;
    f.Q.value = playFilterType === 'bandpass' ? 0.9 : 0.707;
    prev.connect(f);
    prev = f;
    playFilterNodes.push(f);
  }
  prev.connect(audioCtx.destination);
}

const filterHzFromSlider = v => FILTER_MIN_HZ * Math.pow(FILTER_MAX_HZ / FILTER_MIN_HZ, v);
const filterSliderFromHz = hz => Math.log(hz / FILTER_MIN_HZ) / Math.log(FILTER_MAX_HZ / FILTER_MIN_HZ);

function showFilterHz() {
  const lab = document.getElementById('playFilterHz');
  if (lab) lab.textContent = playFilterHz >= 1000 ? `${(playFilterHz / 1000).toFixed(1)} kHz` : `${Math.round(playFilterHz)} Hz`;
}

(function wireListenHelp() {
  const keep = document.getElementById('keepPitch');
  if (keep) {
    keep.checked = keepPitch;
    keep.addEventListener('change', () => {
      keepPitch = keep.checked;
      try { localStorage.setItem('rf-keep-pitch', keepPitch ? '1' : '0'); } catch { /* storage blocked */ }
      if (keepPitch && playbackRate !== 1) prepareStretch();
      if (audioIsPlaying() && playBuffer) audioSeek(audioTime());   // restart the music the other way
    });
  }
  const sel = document.getElementById('playFilter');
  const freq = document.getElementById('playFilterFreq');
  const row = document.getElementById('playFilterFreqRow');
  sel?.addEventListener('change', () => {
    playFilterType = sel.value;
    if (row) row.hidden = !playFilterType;
    if (playFilterType) {
      playFilterHz = FILTER_DEFAULT_HZ[playFilterType];
      if (freq) freq.value = String(filterSliderFromHz(playFilterHz));
      showFilterHz();
    }
    routeMusic();
  });
  freq?.addEventListener('input', () => {
    playFilterHz = filterHzFromSlider(parseFloat(freq.value));
    playFilterNodes.forEach(f => f.frequency.setTargetAtTime(playFilterHz, audioCtx.currentTime, 0.02));
    showFilterHz();
  });
})();

function audioPause() {
  if (playBuffer) {
    if (!playing) return;
    pausedAt = heardTime();   // stop where it was heard, before fading/stopping the source
    stopMusicSource();
    cancelScheduledTicks();
    playing = false;
  } else {
    const au = document.getElementById('syncAudio');
    if (au) au.pause();
  }
  updatePlayBtn();
}

function audioToggle() {
  if (audioIsPlaying()) audioPause(); else if (!refusePlayForWwise()) audioPlay();
}

// SPACE = play/pause, like a media player. Ignored while typing (inputs,
// selects, editable text) so it doesn't hijack a real space character, and
// only when a job viewer with playback is open.
// Tab-viewer keyboard shortcuts (only while the sync panel is open and no text
// field is focused): Space play/pause, ←/→ scrub (Shift = bigger step), Home to
// the start, +/- zoom. Seeks go through audioSeek in recording-time, so they
// move the playhead visually even while paused.
document.addEventListener('keydown', e => {
  if (typingInField()) return;
  if (!selectedJob) return;
  const panel = document.getElementById('syncPanel');
  if (!panel || panel.style.display === 'none') return;
  // The Partitura page only, with nothing on top of it: Backspace deleted the
  // selected notes, Ctrl+C/V took the page's own copy and Space toggled the
  // music from the Tons page, Definições or a dialog (BUG-0379).
  if (!onScorePage()) return;
  if (e.code === 'Space' || e.key === ' ') {
    e.preventDefault();               // stop the page from scrolling on space
    const el = document.activeElement;
    if (el && el.tagName === 'BUTTON') el.blur();  // don't let a focused button also fire on space
    audioToggle();
  } else if (e.key === 'ArrowRight') {
    e.preventDefault(); audioSeek(currentPlayheadT + (e.shiftKey ? 5 : 1));
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault(); audioSeek(Math.max(0, currentPlayheadT - (e.shiftKey ? 5 : 1)));
  } else if (e.key === 'Home') {
    e.preventDefault(); audioSeek(0);
  } else if (e.key >= '0' && e.key <= '9' && !e.ctrlKey && !e.metaKey && !e.altKey && isGpJob()) {
    const entry = SYNC_MODE_BUTTONS[e.key === '0' ? 9 : Number(e.key) - 1];
    const btn = entry && document.getElementById(entry[0]);
    if (btn && !btn.disabled && !btn.hidden && modeOffered(entry[0])) {
      e.preventDefault();
      setSyncMode(syncMode === entry[1] ? null : entry[1]);
    }
  } else if (e.key === '[' && !e.ctrlKey && !e.metaKey) {
    e.preventDefault(); setLoopPoint('a');
  } else if (e.key === ']' && !e.ctrlKey && !e.metaKey) {
    e.preventDefault(); setLoopPoint('b');
  } else if ((e.key === 'l' || e.key === 'L') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault(); toggleLoop();
  } else if (e.key === '+' || e.key === '=') {
    e.preventDefault(); setZoom(zoomLevel * 1.5);
  } else if (e.key === '-' || e.key === '_') {
    e.preventDefault(); setZoom(zoomLevel / 1.5);
  } else if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C') && isGpJob()) {
    e.preventDefault(); copySelectedNotes();
  } else if ((e.ctrlKey || e.metaKey) && (e.key === 'v' || e.key === 'V') && isGpJob()) {
    e.preventDefault(); pasteNotesAtCursor();
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && isGpJob() && selectedTimes.size) {
    e.preventDefault(); deleteSelectedNotes();
  } else if (e.key === 'End' && e.shiftKey && !e.ctrlKey && !e.metaKey && isGpJob()) {
    e.preventDefault(); selectFromCursor();
  }
});

// ── A–B loop ─────────────────────────────────────────────────────────────────
// Practising or checking a passage: A and B are set at the cursor (recording
// time, the playhead's own clock), and while the loop is on playback stays
// inside them — reaching B goes back to A, and playing from outside starts at
// A. Paused, the cursor still moves freely. Belongs to the project open now.
let loopA = null, loopB = null, loopOn = false;
function setLoopPoint(which) {
  const t = Math.max(0, currentPlayheadT);
  const prev = which === 'a' ? loopA : loopB;
  if (which === 'a') loopA = t; else loopB = t;
  if (loopA != null && loopB != null) {
    if (loopB < loopA) [loopA, loopB] = [loopB, loopA];
    if (loopB - loopA < 0.2) {
      if (which === 'a') loopA = prev; else loopB = prev;
      toast(T('A e B têm de estar pelo menos 0,2 s afastados.'));
    } else if (prev == null) {
      loopOn = true;  // the second point placed: repeat it straight away
    }
  }
  updateLoopUi();
  redrawScore();
}
function toggleLoop() {
  if (loopA == null || loopB == null) { toast(T('Marca primeiro o início (A) e o fim (B) do trecho, no cursor.')); return; }
  loopOn = !loopOn;
  if (loopOn && audioIsPlaying()) keepInsideLoop();
  updateLoopUi();
  redrawScore();
}
function clearLoop(redraw = true) {
  riffStop();
  loopA = loopB = null;
  loopOn = false;
  updateLoopUi();
  if (redraw) redrawScore();
}
// While the loop is on: back to A from outside it. True when it moved.
function keepInsideLoop() {
  if (!loopOn || loopA == null || loopB == null) return false;
  const t = audioTime();
  if (t >= loopA && t < loopB) return false;
  audioSeek(loopA);
  return true;
}
function updateLoopUi() {
  const a = document.getElementById('loopA'), b = document.getElementById('loopB');
  if (!a) return;
  a.classList.toggle('set', loopA != null);
  b.classList.toggle('set', loopB != null);
  a.title = loopA != null ? T('Início do trecho: {t} — clica para o mover para o cursor ([)', { t: fmtClockTenths(loopA) })
    : T('Início do trecho a repetir = cursor ([)');
  b.title = loopB != null ? T('Fim do trecho: {t} — clica para o mover para o cursor (])', { t: fmtClockTenths(loopB) })
    : T('Fim do trecho a repetir = cursor (])');
  document.getElementById('loopToggle').setAttribute('aria-pressed', loopOn ? 'true' : 'false');
  document.getElementById('loopClear').hidden = loopA == null && loopB == null;
}
// The loop on the score: a band from A to B, brighter while it repeats.
function loopBandSvg(H) {
  if (loopA == null && loopB == null) return '';
  const x = t => 30 + t * tabPx;
  let s = '';
  if (loopA != null && loopB != null)
    s += `<rect x="${x(loopA)}" y="0" width="${(loopB - loopA) * tabPx}" height="${H}" fill="#7c5cff" opacity="${loopOn ? 0.16 : 0.07}" pointer-events="none"/>`;
  for (const [t, label] of [[loopA, 'A'], [loopB, 'B']]) {
    if (t == null) continue;
    s += `<line x1="${x(t)}" y1="0" x2="${x(t)}" y2="${H}" stroke="#a98bff" stroke-width="1.5" stroke-dasharray="4,3" pointer-events="none"/>`;
    s += `<text x="${x(t) + 4}" y="14" fill="#c9b3ff" font-size="12" font-weight="700" pointer-events="none">${label}</text>`;
  }
  return s;
}
document.getElementById('loopA').addEventListener('click', () => setLoopPoint('a'));
document.getElementById('loopB').addEventListener('click', () => setLoopPoint('b'));
document.getElementById('loopToggle').addEventListener('click', toggleLoop);
document.getElementById('loopClear').addEventListener('click', () => clearLoop());

// Hard stop used on job switch / detail close — no UI resume implied.
function stopPlayback() {
  stopArrangementPreview();
  stopMusicSource();
  cancelScheduledTicks();
  playing = false;
  const au = document.getElementById('syncAudio');
  if (au) { try { au.pause(); } catch {} }
  if (syncRaf) { cancelAnimationFrame(syncRaf); syncRaf = null; }
  runDeferredShowArr();
}

function audioSeek(t) {
  stopArrangementPreview();
  t = Math.max(0, Math.min(t, audioDuration() || t));
  if (playBuffer) {
    const was = playing;
    if (playing) stopMusicSource();  // fade the outgoing source out (no seek click)
    playing = false;
    pausedAt = t;
    if (was) audioPlay();            // new source fades in → clean crossfade
  } else {
    const au = document.getElementById('syncAudio');
    if (au) au.currentTime = t;
  }
  seekPreview(t);
  syncResetPointer();
  updateTransportUI();
}

// Move the playhead + tick pointer to recording time t without touching audio
// transport — used both by audioSeek and live while dragging the seek bar.
function seekPreview(t) {
  const vt = playheadDisplay(t);
  currentPlayheadT = vt - viewOrigin;
  movePlayheads(timeToX(vt));
  updateFretboard(vt);  // scrubbing/pausing lights the neck at the cursor too
  updateLiveBpm(vt);
  if (hw3dDiff) hw3dDiffCursor(vt);
}

// Scroll the score so display time vt is in the middle (the ends stay at the ends).
function centreScoreOn(vt) {
  _tabwrapEl.scrollLeft = Math.max(0, timeToX(vt) - (_wrapHalf || _tabwrapEl.clientWidth / 2));
}

// The played part of the seek bar is drawn by its CSS from --p.
function paintSeekBar(bar) {
  const max = parseFloat(bar.max) || 0;
  bar.style.setProperty('--p', max ? (parseFloat(bar.value) / max).toFixed(4) : '0');
}

// m:ss, whole seconds cut (a player's clock). The ONE way a length reads: the
// LRCLIB cards rounded, so a 196.9 s recording read 3:17 there and 3:16 under
// the score.
function fmtClock(s) {
  if (!isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return `${m}:${sec < 10 ? '0' : ''}${sec}`;
}

function updatePlayBtn() {
  const b = document.getElementById('playBtn');
  if (b) {
    const key = audioIsPlaying() ? 'pause' : 'play';
    if (b.dataset.icon !== key) { b.innerHTML = icon(key); b.dataset.icon = key; }
    const waits = playWaitsForWwise();
    if (b.disabled !== waits) b.disabled = waits;
    const tip = waits ? wwiseWaitText() : '';
    if (b.title !== tip) b.title = tip;
  }
  runDeferredShowArr();  // what was held back while the music played
}

// Written only when it changes: from the frame loop the clock text changes once a
// second and the seek bar's value is set at most 10 times a second (each write
// dirties the transport's layout).
function updateTransportUI(fromFrame = false) {
  const bar = document.getElementById('seekBar'), lbl = document.getElementById('timeLabel');
  const dur = audioDuration(), t = heardTime();
  if (bar) {
    const max = dur || 0;
    if (max !== _barMax) { bar.max = max; _barMax = max; }
    const now = performance.now();
    if (!seekDragging && (!fromFrame || now - _barWriteAt >= 100)) { bar.value = Math.min(t, dur || t); paintSeekBar(bar); _barWriteAt = now; }
  }
  if (lbl) {
    const txt = `${fmtClock(t)} / ${fmtClock(dur)}`;
    if (lbl.textContent !== txt) lbl.textContent = txt;
  }
}

// Lyric-word highlight targets, resolved ONCE per score redraw instead of on
// every animation frame (showArr replaces the whole SVG, so the cache is
// invalidated there). `active` memoises the last state so a frame that changes
// nothing writes no attributes at all.
let _lyricWords = null;
function invalidateLyricWords() { _lyricWords = null; }
function lyricWordCache() {
  if (_lyricWords) return _lyricWords;
  _lyricWords = Array.from(document.querySelectorAll('.lyric-word'), lw => ({
    li: parseInt(lw.dataset.li, 10),
    txt: lw.querySelector('text'),
    ln: lw.querySelector('line'),
    active: null,
  }));
  return _lyricWords;
}

// The notes a chart sounds: as built, with its pending note edits — the same
// list the score draws.
let shownNotes = null, shownNotesArr = null;
const synthNotesSig = {};
let synthRefreshTimer = null;
function soundingNotes(a) {
  if (!a) return [];
  if (a === shownNotesArr && shownNotes) return shownNotes;
  const ov = noteOverridesByKind[a.kind] || [];
  return ov.length ? mergeNoteOverrides(a.notes, ov) : a.notes;
}
// Called by showArr with the notes it draws: the tick follows them at once,
// and a synthesized source of this chart is rendered again when they change.
function noteSoundChanged(a, notes, ov) {
  syncDiControls();
  if (wwiseScoreOn()) scheduleTickTrackRefresh();  // anything drawn anew may move a tick
  if (diTrackWanted()) scheduleDiTrackRefresh();   // ...or a change of tone
  if (a !== shownNotesArr && shownNotesArr) {  // another chart: its track is ready, or goes first now
    tickLayer.refresh();
    renderChartOnScreen();
    updatePlayBtn();
  }
  const changed = a !== shownNotesArr || notes !== shownNotes;
  shownNotes = notes; shownNotesArr = a;
  if (changed && audioIsPlaying()) syncResetPointer();
  if (audioSourceName === `synth:${a.kind}` && a.kind in synthNotesSig
      && JSON.stringify(ov) !== synthNotesSig[a.kind]) {
    clearTimeout(synthRefreshTimer);
    synthRefreshTimer = setTimeout(async () => {
      if (!selectedJob || audioSourceName !== `synth:${a.kind}`) return;
      const at = currentPlayheadT, wasPlaying = audioIsPlaying();
      stopPlayback();
      await decodeWaveform(selectedJob.id);
      audioSeek(at);
      if (wasPlaying) audioPlay();
    }, 500);
  }
}

function syncResetPointer() {
  // Compare in display coordinates so the ticks follow the live preview
  // (tempo/offset/anchors), making alignment audible without a rebuild.
  const vt = playheadDisplay(audioTime());
  const notes = soundingNotes(arrangements[currentArr]);
  const warp = buildTimeWarp(syncAnchors);
  cancelScheduledTicks();
  tickIdx = notes.findIndex(n => warp(previewScale(n.time)) >= vt);
  if (tickIdx < 0) tickIdx = notes.length;
  const beats = arrangements[currentArr]?.beats || [];
  metroIdx = beats.findIndex(t => warp(previewScale(t)) >= vt);
  if (metroIdx < 0) metroIdx = beats.length;
  // A seek (or the cursor placed before Play) starts making the notes there.
  if (document.getElementById('syncTick')?.checked) prewarmTicks(arrangements[currentArr], notes, warp, vt);
  practiceResetPointer(vt);
}

function syncFrame(ts) {
  if (!document.getElementById('tabsvg').firstChild) { syncRaf = null; return; }
  if (ts === undefined) ts = performance.now();
  // The cap on frames per second (Definições): a frame the cap does not want is skipped
  // by its timestamp, never by a timer, so the loop stays on the display's rhythm.
  if (!frameDue(_syncGate, ts)) {
    if (audioIsPlaying()) syncRaf = requestAnimationFrame(syncFrame);
    else { syncRaf = null; updatePlayBtn(); }
    return;
  }
  perfFrame(ts);
  const endFrameSpan = perfSpan('syncFrame');
  if (loopOn && audioIsPlaying() && loopB != null && audioTime() >= loopB) {
    riffPassEnded();  // a pass of the A–B loop: the notes up to B judged, the speed for the next
    keepInsideLoop();
  }
  // Playhead tracks the audio (and thus the waveform). It stays in audio
  // coordinates; tempo preview moves the notes over it, not the other way.
  const vtDisp = playheadDisplay(heardTime());  // bundle time, as heard (cursor, lit notes)
  const vtAudio = playheadDisplay(audioTime());  // as rendered: a tick sounds through the same output
  currentPlayheadT = vtDisp - viewOrigin;  // recording-time offset; used by showArr + tap-sync
  if (hw3dDiff) hw3dDiffCursor(vtDisp);
  const x = timeToX(vtDisp);  // recording-time x — cursor sits at 0 when audio is at 0
  // Keep the view aligned with the music while playing — the waveform/notes
  // scroll under a centered playhead. syncFrame only runs while playing, so
  // when paused the view stays put and the user can scroll/inspect freely.
  // The width is cached (a ResizeObserver keeps it): reading clientWidth after a
  // write forced a synchronous relayout of a SVG tens of thousands of px wide.
  const wrap = _tabwrapEl;
  if (!_wrapHalf) _wrapHalf = wrap.clientWidth / 2;
  movePlayheads(x);
  wrap.scrollLeft = Math.max(0, x - _wrapHalf);
  updateTransportUI(true);
  const notes = soundingNotes(arrangements[currentArr]);
  const tickOn = document.getElementById('syncTick').checked;
  const warp = buildTimeWarp(syncAnchors);
  // Fire each note's tick when the playhead reaches its *previewed* display
  // position, so live tempo/offset/anchor edits are immediately audible.
  const arrNow = arrangements[currentArr];
  // Cap how many overdue ticks one frame may sound. playNote schedules at
  // audioCtx.currentTime ("now"), so if the main thread stalled (a redraw, GC),
  // draining the whole backlog started every missed note at the SAME sample
  // instant — a dozen summed voices clip the output as an audible burst of
  // noise. Past the cap the notes are skipped (tickIdx still advances) so the
  // tick stays in sync instead of machine-gunning the backlog.
  // The cap counts ATTACKS, not notes: the strings of one chord are one tick
  // (counting notes, a six-string chord sounded only its first three strings).
  // It only limits notes already OVERDUE; a note still ahead gets its own
  // instant, so it is always scheduled.
  const ahead = playBuffer && playing ? TICK_AHEAD_S * playbackRate : 0;
  const ctxNow = audioCtx ? audioCtx.currentTime : 0;
  if (scheduledTicks.length) scheduledTicks = scheduledTicks.filter(([, at]) => at > ctxNow);
  let sounded = 0, groupAt = null;
  while (tickIdx < notes.length && warp(previewScale(notes[tickIdx].time)) <= vtAudio + ahead) {
    const note = notes[tickIdx];
    const at = warp(previewScale(note.time));
    const overdue = at <= vtAudio;
    const inGroup = groupAt != null && Math.abs(note.time - groupAt) <= CHORD_TICK_S;
    if (tickOn && !tickLayer.src && (!overdue || inGroup || sounded < MAX_TICKS_PER_FRAME)) {
      const snd = tickSound(arrNow, note, warp);
      if (snd) {
        const when = overdue ? null : ctxNow + (at - vtAudio) / playbackRate;
        const src = perfTask('tick:note', () => playNote(snd.midi, note.time, snd.held, when, snd.glide));
        if (src && when != null) scheduledTicks.push([src, when]);
        if (overdue && !inGroup) { sounded++; groupAt = note.time; }
      }
    }
    tickIdx++;
  }
  if (tickOn) perfTask('prewarm', () => prewarmTicks(arrNow, notes, warp, vtAudio));
  if (document.getElementById('syncMetro')?.checked) {
    const beats = arrNow.beats || [];
    while (metroIdx < beats.length) {
      const at = warp(previewScale(beats[metroIdx]));
      if (at > vtAudio + ahead) break;
      if (at > vtAudio - METRO_LATE_S) {
        const when = at > vtAudio ? ctxNow + (at - vtAudio) / playbackRate : null;
        const src = playClick(isDownbeat(arrNow, beats[metroIdx]), when);
        if (src && when != null) scheduledTicks.push([src, when]);
      }
      metroIdx++;
    }
  }
  updateFretboard(vtDisp, warp);  // light up the notes sounding right now on the neck
  updateLiveBpm(vtDisp, warp);    // real-time BPM of the current measure
  // Highlight the lyric word under the playhead without redrawing the full SVG.
  // currentPlayheadT is the padded display time; lyric times are un-padded, so
  // shift them by leadInBuilt to compare in the same timeline.
  const recT = currentPlayheadT;
  // Cached per redraw (see showArr): re-running querySelectorAll + two
  // querySelector per word EVERY frame was ~1500 DOM queries per 16 ms on a
  // 500-word song. Also skipped entirely when the song has no lyrics.
  for (const w of lyricWordCache()) {
    const ev = lyricsEvents[w.li];
    if (!ev) continue;
    const active = recT >= ev.time + leadInBuilt && recT <= ev.time + ev.length + leadInBuilt;
    if (w.active === active) continue;  // only touch the DOM on a real change
    w.active = active;
    if (w.txt) {
      w.txt.setAttribute('fill', active ? '#ff7a45' : '#9aa0ad');
      w.txt.setAttribute('font-weight', active ? '700' : '400');
    }
    if (w.ln) w.ln.setAttribute('stroke', active ? '#ff7a45' : '#454852');
  }
  endFrameSpan();
  if (audioIsPlaying()) syncRaf = requestAnimationFrame(syncFrame);
  else { syncRaf = null; updatePlayBtn(); }
}

// rAF-coalesced full-score redraw: the live-preview sliders (tempo/offset) fire
// 'input' faster than the display refreshes, and each showArr() is a full SVG
// rebuild — so dragging them repaints many times per frame. Collapsing the
// edits within one frame into a single redraw removes the jank without changing
// the final drawn state (mirrors the note-drag path, which defers showArr to
// pointerup).
let _showArrRaf = null;
function requestShowArr() {
  if (_showArrRaf != null) return;
  _showArrRaf = requestAnimationFrame(() => {
    _showArrRaf = null;
    if (arrangements.length) showArr(currentArr);
  });
}

function setOffsetLive(v) {
  // Not clamped at 0: the job's offset_s may be negative (the GP's bar 1 before
  // the recording). Clamping it made the preview pad the audio by 2 s instead of
  // the built MIN_LEAD - offset_s, so the music ran ahead of the notes, and
  // "Aplicar e reconstruir" sent offset_s 0, losing the file's sync.
  offsetLive = Math.max(MIN_OFFSET, v || 0);
  writeOffsetField(offsetLive);
  document.getElementById('syncOffsetRange').value = Math.max(0, offsetLive);
  syncResetPointer();
  if (arrangements.length) showArr(currentArr);
  updatePendingChangesInfo();
}

function initSync(j) {
  const panel = document.getElementById('syncPanel');
  const isGp = j.source_type === 'gp';
  document.getElementById('detectTuningRow').style.display = isGp ? '' : 'none';
  document.getElementById('gpSyncControls').style.display = isGp ? '' : 'none';
  // The panel (playback + waveform) is shown for ALL job types; only the GP
  // sync controls (offset/tempo/anchors) are hidden for audio-ML jobs, whose
  // notes are already aligned to the recording they were transcribed from.
  panel.style.display = '';
  if (isGp) {
    // The offset (and thus the audio lead-in) is shared by all arrangements.
    // scoreShift must be the FULL built score shift the backend used —
    // max(offset_s, MIN_LEAD) + lead_in_s (gp_pipeline: score_shift = offset_s +
    // pad_start_s). Omitting lead_in_s here made previewScale un-shift by less
    // than the build shifted by, so any tempo change desynced the rebuild from
    // the preview by lead_in_s*(ratio-1) — a constant, in-game-only offset.
    leadInBuilt = j.lead_in_s || 0;
    scoreShift = Math.max(j.offset_s || 0, MIN_LEAD) + leadInBuilt;
    lyricPadBuilt = Math.max(0, MIN_LEAD - (j.offset_s || 0)) + leadInBuilt;
    loadArrSync(0);  // tempo/anchors are per-arrangement; load the first tab's
  } else {
    // audio-ML: neutral sync so notes draw at their raw recording times.
    offsetLive = 0; leadInBuilt = 0; scoreShift = 0;
    tempoScaleLive = 1; builtScale = 1; syncAnchors = [];
  }
  // Reset the transport; decodeWaveform fills playBuffer for sample-accurate
  // playback (and falls back to the <audio> element if decode fails).
  stopPlayback();
  playBuffer = null; pausedAt = 0;
  document.getElementById('syncAudio').removeAttribute('src');
  currentPlayheadT = 0;
  if (isGp) {
    setOffsetLive(j.offset_s || 0);
    document.getElementById('leadInS').value = leadInBuilt.toFixed(3);
    document.getElementById('songEndS').value = j.song_end_s ? Number(j.song_end_s).toFixed(3) : '';
  }
  updatePlayBtn();
  updateTransportUI();
  // Reset the audio-source selection to the full mix SYNCHRONOUSLY, before
  // firing the two async calls below. decodeWaveform() and loadStems() both
  // run concurrently (neither is awaited) and loadStems() ALSO resets
  // audioSourceName once its own fetch resolves — without this, a stale
  // audioSourceName left over from a PREVIOUS job (e.g. "synth:Lead") could
  // still be set when decodeWaveform() reads it, so it decodes a synthesized
  // buffer; loadStems() then resets the dropdown back to "Mistura completa"
  // without re-decoding, leaving the synth buffer silently playing under a
  // selector that reads the full mix. Setting it here first closes that race.
  audioSourceName = '';
  const audioSourceSel = document.getElementById('audioSource');
  if (audioSourceSel) audioSourceSel.value = '';
  syncMain = (j.sync_main && arrangements.some(a => a.kind === j.sync_main)) ? j.sync_main : null;
  resetMainFollow();
  decodeWaveform(j.id);
  loadStems(j.id);
  loadVocalLine(j.id);
}

// Swap the per-arrangement sync state (tempo scale + pending drift anchors)
// into the live globals when the active tab changes. Does NOT redraw — the
// caller (showArr) renders right after.
function loadArrSync(i) {
  // Save the current arrangement's pending tempo before switching away.
  const prev = arrangements[currentArr];
  if (prev && Math.abs(tempoScaleLive - (prev.tempo_scale || 1)) > 0.0001) {
    tempoScaleByKind[prev.kind] = tempoScaleLive;
  }
  const a = arrangements[i];
  if (!a) return;
  builtScale = a.tempo_scale || 1;
  gpBpm = a.average_bpm ? a.average_bpm * builtScale : 0;
  tempoScaleLive = (a.kind in tempoScaleByKind) ? tempoScaleByKind[a.kind] : builtScale;
  syncAnchors = syncAnchorsByKind[a.kind] || (syncAnchorsByKind[a.kind] = []);
  updateTempoControls();
}

// Reflect tempoScaleLive in the BPM / % / range controls (no redraw).
function updateTempoControls() {
  const bpmEl = document.getElementById('tempoBpm');
  const rangeEl = document.getElementById('tempoRange');
  const pctEl = document.getElementById('tempoPct');
  if (gpBpm > 0) {
    const bpm = gpBpm / tempoScaleLive;
    bpmEl.value = bpm.toFixed(1);
    rangeEl.value = bpm;
  }
  // % of the GP's authored tempo (100% = unchanged; <100% = slower/stretched)
  pctEl.textContent = T('{pct}% do andamento do GP', { pct: Math.round(100 / tempoScaleLive) });
}

// Set the previewed tempo scale for the CURRENT arrangement and redraw.
function setTempoLive(scale) {
  tempoScaleLive = Math.min(4, Math.max(0.25, scale || 1));
  const kind = currentKind();
  if (kind) tempoScaleByKind[kind] = tempoScaleLive;
  updateTempoControls();
  // Slider-driven: coalesce the expensive redraw to one per frame (the numeric
  // readouts above stay synchronous). syncResetPointer must run now so the tick
  // pointer is correct before the next frame's draw.
  if (arrangements.length) { syncResetPointer(); requestShowArr(); }
  updatePendingChangesInfo();
}

(function wireTempoControls() {
  const bpmEl = document.getElementById('tempoBpm');
  const rangeEl = document.getElementById('tempoRange');
  if (!bpmEl) return;
  const fromBpm = b => { if (gpBpm > 0 && b > 0) setTempoLive(gpBpm / b); };
  bpmEl.addEventListener('input', e => fromBpm(parseFloat(e.target.value)));
  rangeEl.addEventListener('input', e => fromBpm(parseFloat(e.target.value)));
  document.getElementById('tempoReset').addEventListener('click', () => setTempoLive(1));
})();

// Pin the CURRENT arrangement's first note to a target recording second as a
// pending anchor (a single anchor = a uniform shift for that arrangement's
// whole chart — see ArrangementSync in gp_pipeline.py). This is what Step 1
// ("Início da música") now writes for every edit — never the job-level
// offsetLive — so the start is independent per track. origT is the UNwarped
// previewScale position (like 'drag' mode, not 'tap' mode) so repeated calls
// from the slider/number field update the same anchor instead of compounding.
// With other pending anchors (an auto-sync, taps, a bar alignment) the first
// note's anchor is only one point of a piecewise warp, so moving it alone
// stretched just the stretch up to the next anchor — "it only adjusts the
// first section". The start then moves the WHOLE chart: every anchor shifts by
// the same amount, with the chart's ends pinned so the warp (identity outside
// its range) still covers every note.
function planStartShift(anchors, warp, origT, target, span) {
  const EPS = 0.05;
  // None or one (a uniform shift wherever it sits): the start is one anchor.
  if (anchors.length <= 1) return [[origT, target]];
  const d = target - warp(origT);
  const out = anchors.map(([o, n]) => [o, n + d]);
  if (!out.some(([o]) => Math.abs(o - origT) < EPS)) out.push([origT, target]);
  if (out.length > 1 && span) {
    const [startO, endO] = span;
    if (!out.some(([o]) => o <= startO + EPS)) out.push([startO, warp(startO) + d]);
    if (!out.some(([o]) => o >= endO - EPS)) out.push([endO, warp(endO) + d]);
  }
  out.sort((x, y) => x[0] - y[0]);
  return out;
}
function shiftTrackStart(origT, target) {
  const plan = planStartShift(syncAnchors, buildTimeWarp(syncAnchors), origT, target, chartSpan(currentArr));
  syncAnchors.splice(0, syncAnchors.length, ...plan);
  placedByHand(origT);
}
function setTrackStart(v) {
  const chartT = currentArrFirstNoteTime();
  if (chartT == null) return;
  shiftTrackStart(previewScale(chartT), Math.max(0, v) + viewOrigin);
  renderAnchorsList();
  updatePendingChangesInfo();
  requestShowArr();  // slider-driven: coalesce the redraw to one per frame
}

// Precisely place the CURRENT arrangement's first note. audioTime() is the
// sample-accurate, un-padded recording clock, so "Início = cursor" turns the
// live playhead into this track's start: scrub/click the waveform (zoom in
// for precision) or play to the first attack, then lock it. For a fine
// nudge, the "Segundo" number field steps by 0.01; or let onset detection
// propose a whole-job value via "✨ Sincronização automática" (Step 2).
(function wireFirstNoteTools() {
  const fromCursor = document.getElementById('offsetFromCursor');
  const detect = document.getElementById('detectFirstNote');
  const info = document.getElementById('firstNoteInfo');
  if (!fromCursor) return;

  fromCursor.addEventListener('click', () => {
    if (!isGpJob()) return;
    const t = heardTime();
    setTrackStart(t);
    info.textContent = T('Início desta pista fixado na posição do cursor: {s}s.', { s: t.toFixed(2) });
    toast(T('Início = posição do cursor'), 'ok');
  });
  // (Fine ±0.01 nudges removed — the "Segundo" number field already steps by 0.01.)

  // Guided 3-click alignment: arm → click the waveform where the 1st note
  // sounds → click the 1st note to shift it (and all notes) there.
  detect.addEventListener('click', () => startFirstNoteFlow());
})();

// The recording's deviation from A440, edited in "Opções da construção" or
// filled by "Detetar afinação"; sent on every rebuild (±50, the API's bound).
function setCentOffsetLive(cents) {
  const v = Number.isFinite(cents) ? Math.max(-50, Math.min(50, cents)) : 0;
  centOffsetLive = Math.round(v * 10) / 10;
  document.getElementById('centOffsetInput').value = centOffsetLive.toFixed(1);
  updatePendingChangesInfo();
}
document.getElementById('centOffsetInput').addEventListener('change', e =>
  setCentOffsetLive(parseFloat(e.target.value)));

(function wireDetectTuning() {
  const btn = document.getElementById('detectTuning');
  const info = document.getElementById('detectTuningInfo');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    if (!selectedJob) return;
    btn.disabled = true;
    info.textContent = T('A analisar a gravação…');
    try {
      const r = await fetch(`/jobs/${selectedJob.id}/detect-tuning`, { method: 'POST' });
      const b = await r.json();
      if (!r.ok) { info.textContent = ''; toast(b.detail || T('erro'), 'err'); return; }
      setCentOffsetLive(b.suggested_cent_offset);
      info.textContent =
        T('Desvio detetado: {cents} cents. Aplica-se em "Aplicar e reconstruir". A afinação das cordas (drop/open) não é detetada — vem do ficheiro GP.',
          { cents: b.suggested_cent_offset.toFixed(1) });
      toast(T('Afinação proposta — revê e aplica'), 'ok');
    } catch {
      info.textContent = '';
      toast(T('falha na análise'), 'err');
    } finally {
      btn.disabled = false;
    }
  });
})();

// Peak bins of decoded audio: max |amplitude| per 1/WAVE_HZ s, normalized to the
// loudest peak so quiet recordings are still visible.
function peakBins(audio) {
  const ch = audio.getChannelData(0);
  const bins = Math.ceil(audio.duration * WAVE_HZ);
  const peaks = new Float32Array(bins);
  const per = audio.sampleRate / WAVE_HZ;
  for (let b = 0; b < bins; b++) {
    const start = Math.floor(b * per), end = Math.min(ch.length, Math.floor((b + 1) * per));
    let max = 0;
    for (let i = start; i < end; i++) { const v = Math.abs(ch[i]); if (v > max) max = v; }
    peaks[b] = max;
  }
  let gmax = 0;
  for (const p of peaks) if (p > gmax) gmax = p;
  if (gmax > 0) for (let b = 0; b < bins; b++) peaks[b] /= gmax;
  return peaks;
}

// Fetch + decode the recording into peak bins so the tab viewer can draw a
// waveform under the notes for visual alignment.
let waveToken = 0;  // the newest decode: a slow stem must not land over a later pick
async function decodeWaveform(id) {
  const token = ++waveToken;
  const outdated = () => token !== waveToken || staleFor(id);
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    let audio;
    if (audioSourceName.startsWith('synth:')) {
      // A synthesized reference of one arrangement's notes (Lead/Rhythm),
      // rendered at the notes' current on-screen positions — no recording, so
      // no lead-in padding (the lead-in is already baked into the note times).
      audio = await synthesizeArrangement(audioSourceName.slice(6));
      if (outdated()) return;
      if (!audio) {
        wavePeaks = null; playBuffer = null; waveDuration = 0;
        updateTransportUI();
        if (arrangements.length) showArr(currentArr);
        return;
      }
    } else {
      // The audio-source selector can swap the full mix for an isolated Demucs
      // stem (guitar/bass/…) so the user hears the notes more clearly while
      // fine-tuning sync. Stems share the recording clock, so the notes line up.
      const url = audioSourceName
        ? `/jobs/${id}/stem/${encodeURIComponent(audioSourceName)}`
        : `/jobs/${id}/source-audio`;
      const buf = await (await fetch(url)).arrayBuffer();
      if (outdated()) return;
      audio = await audioCtx.decodeAudioData(buf);
      if (outdated()) return;
      // Reflect the user's intro silence (lead_in_s) the bundle was built with:
      // prepend that much silence to the decoded buffer so the waveform shows it,
      // the notes sit after it, and playback runs through the silence first.
      if (leadInBuilt > 0) {
        const sr = audio.sampleRate, pad = Math.round(leadInBuilt * sr);
        const padded = audioCtx.createBuffer(audio.numberOfChannels, pad + audio.length, sr);
        for (let c = 0; c < audio.numberOfChannels; c++)
          padded.getChannelData(c).set(audio.getChannelData(c), pad);
        audio = padded;
      }
    }
    wavePeaks = peakBins(audio); waveDuration = audio.duration;
    playBuffer = audio;  // reuse the decoded buffer for sample-accurate playback
    updateTransportUI();
    if (arrangements.length) showArr(currentArr);
    refreshTickTrack();  // rendered while there was no recording to play it over
  } catch {
    // Unsupported codec etc.: skip the waveform and fall back to the <audio>
    // element for playback (seeking is then codec-imprecise, but it still plays).
    // A synthesized source has no URL, so there's nothing to fall back to.
    wavePeaks = null; playBuffer = null; waveDuration = 0;
    if (audioSourceName.startsWith('synth:')) { updateTransportUI(); return; }
    const au = document.getElementById('syncAudio');
    if (au) {
      au.preload = 'metadata';
      au.src = audioSourceName
        ? `/jobs/${id}/stem/${encodeURIComponent(audioSourceName)}`
        : `/jobs/${id}/source-audio`;
      au.onloadedmetadata = updateTransportUI;
    }
  }
}

// ── "Barras de áudio": the recording's level and the notes' sound as bars ──
// Two lanes over the score, on its own time axis (they scroll with it): the
// level of an audio source — what is playing, the full mix or a separated
// instrument — and the sound the chart's notes make, as drawn (pending edits,
// tempo and anchors included). Where an attack in the recording has no bar of
// notes under it, or the other way round, the score is out of sync there.
// (state and colours: next to the legend's, near the top — the legend draws them)

function setLevels(on) {
  levelsOn = on;
  try { localStorage.setItem('rf-levels', on ? '1' : '0'); } catch { /* no storage */ }
  const chk = document.getElementById('showLevels');
  if (chk) chk.checked = on;
  const sel = document.getElementById('levelsSource');
  if (sel) sel.hidden = !on;
  const kind = document.getElementById('levelsKind');
  if (kind) { kind.hidden = !on; kind.value = levelsKind; }
  if (arrangements.length) showArr(currentArr);
  else renderLevels(null);
}

// Turned on with nothing separated yet: the bars can only show the full mix,
// where the drums and the voice stand up as much as the guitar — so the user
// is asked whether to separate now (once per project), never left to find out.
function needsStemsQuestion() {
  const job = selectedJob && selectedJob.id;
  return !!job && isGpJob() && !stemsBusy && levelStemsFor === job && !levelsStemsAsked.has(job)
    && !availableStems.length && !levelStems.length;
}

// Asked BEFORE the bars are drawn: drawing them in "Ataques" measures the mix
// on the server, which then ran behind the question and on after "Cancelar" —
// work the user had just declined ("mesmo que o cancele, extrai na mesma").
// Either answer shows the mix's VOLUME, read from the audio already in the
// browser, until the separation is done; "Ataques" stays one pick away.
async function turnOnLevelsAsking() {
  const job = selectedJob.id;
  levelsStemsAsked.add(job);
  const separate = await confirmModal(T(
    'Ainda não há instrumentos separados, por isso as barras mostram a mistura completa: a bateria e a voz aparecem tanto como a guitarra. Separar os instrumentos agora? Demora alguns minutos e só se faz uma vez; depois as barras passam para o instrumento da pista e podes escolher também a bateria. "Cancelar" mostra o volume da mistura, sem separar nem analisar nada.'),
  T('Separar instrumentos'));
  if (!selectedJob || selectedJob.id !== job) return;
  levelsKind = 'volume';  // for now, not remembered: the user's own choice stays theirs
  setLevels(true);
  if (separate && !stemsBusy) {
    levelsWantStems = job;
    separateStems();
  }
}

function setLevelsKind(kind) {
  levelsKind = kind === 'volume' ? 'volume' : 'onset';
  try { localStorage.setItem('rf-levels-kind', levelsKind); } catch { /* no storage */ }
  populateLevelsSources();
  if (arrangements.length) showArr(currentArr);
}

// The sources the audio lane can show: what is playing, the mix, each stem —
// for the attack bars every instrument a separation left, the drums included
// (the clearest beat to check bar lines against; no playback source).
function populateLevelsSources() {
  const sel = document.getElementById('levelsSource');
  if (!sel) return;
  const stems = levelsKind === 'onset' && !levelsOnsetMissing
    ? [...new Set([...availableStems, ...levelStems])].sort() : availableStems;
  const values = ['', 'mix', ...stems.map(n => `stem:${n}`)];
  sel.innerHTML = `<option value="">${T('Barras: o que está a tocar')}</option>`
    + `<option value="mix">${T('Barras: mistura completa')}</option>`
    + stems.map(n => `<option value="${esc(`stem:${n}`)}">${esc(T('Barras: {stem}', { stem: STEM_LABELS[n] || n }))}</option>`).join('');
  if (!values.includes(levelsSource)) levelsSource = '';
  sel.value = levelsSource;
  sel.hidden = !levelsOn;
}

// The peaks the audio lane reads, and how far into the display clock they
// start: the playing buffer already carries the build's lead-in, a source
// decoded here does not. Null while that source is still being decoded.
function levelsPeaks() {
  const playing = audioSourceName;
  const want = levelsSource === 'mix' ? '' : levelsSource.startsWith('stem:') ? levelsSource.slice(5) : null;
  if (want === null || want === playing) {
    const style = audioSourceStyle();
    return wavePeaks ? { peaks: wavePeaks, offset: 0, label: style.label, color: playing && !playing.startsWith('synth:') ? LEVELS_AUDIO_COLOR.stem : playing ? style.color : LEVELS_AUDIO_COLOR[''] } : null;
  }
  const key = `${selectedJob ? selectedJob.id : ''}:${want}`;
  const label = want ? (STEM_LABELS[want] || want) : T('Mistura completa');
  const color = want ? LEVELS_AUDIO_COLOR.stem : LEVELS_AUDIO_COLOR[''];
  if (levelsAudio && levelsAudio.key === key) return { peaks: levelsAudio.peaks, offset: leadInBuilt, label, color };
  if (levelsLoading !== key && selectedJob) loadLevelsAudio(key, want);
  return { peaks: null, offset: 0, label, color };
}

// The attack strength the audio lane reads (onset mode), as levelsPeaks'
// answer plus {values, hop}: the source's onset envelope from the server, in the
// recording's clock (so it starts leadInBuilt into the display clock, like a
// source decoded here). Null when the attack bars cannot show this source —
// a synthesized one is drawn from its notes, so its volume says the same — or
// could not be measured: the caller then shows the volume.
function levelsOnsetData() {
  if (levelsKind !== 'onset' || levelsOnsetMissing || !selectedJob) return null;
  const playing = audioSourceName;
  let name;
  if (levelsSource === 'mix') name = 'mix';
  else if (levelsSource.startsWith('stem:')) name = levelsSource.slice(5);
  else if (playing.startsWith('synth:')) return null;
  else name = playing || 'mix';
  const key = `${selectedJob.id}:${name}`;
  if (levelsOnsetFailed[key]) return null;
  const label = name === 'mix' ? T('Mistura completa') : (STEM_LABELS[name] || name);
  const color = name === 'mix' ? LEVELS_AUDIO_COLOR[''] : LEVELS_AUDIO_COLOR.stem;
  if (levelsOnset && levelsOnset.key === key) return { values: levelsOnset.values, hop: levelsOnset.hop, offset: leadInBuilt, label, color };
  if (levelsOnsetLoading !== key) loadLevelsOnset(key, name);
  return { values: null, hop: 0, offset: 0, label, color };
}

async function loadLevelsOnset(key, name) {
  levelsOnsetLoading = key;
  const job = selectedJob.id;
  try {
    const r = await fetch(`/jobs/${job}/onset-levels?source=${encodeURIComponent(name)}`);
    if (r.status === 503) {
      levelsOnsetMissing = true;
      toast(T('Os ataques precisam da análise de áudio (componentes extra) — as barras mostram o volume.'), 'err');
      populateLevelsSources();
    } else if (!r.ok) {
      const err = new Error(String(r.status));
      if (r.status === 507) {  // out of memory: the server's own (translated) words
        try { err.detail = (await r.json()).detail; } catch { /* not JSON: the generic text */ }
      }
      throw err;
    } else {
      const d = await r.json();
      if (levelsOnsetLoading === key) levelsOnset = { key, values: d.values || [], hop: d.hop || 0.01 };
    }
  } catch (err) {
    levelsOnsetFailed[key] = true;
    if (levelsOnsetLoading === key) {
      const why = typeof err.detail === 'string' && err.detail ? err.detail : '';
      toast(why || T('Não foi possível medir os ataques desse áudio — as barras mostram o volume.'), 'err');
    }
    if (name !== 'mix' && !availableStems.includes(name)) {  // no volume to fall back to
      levelsSource = '';
      populateLevelsSources();
    }
  } finally {
    if (levelsOnsetLoading === key) levelsOnsetLoading = '';
  }
  if (arrangements.length && selectedJob && selectedJob.id === job) showArr(currentArr);
}

async function loadLevelsAudio(key, stem) {
  levelsLoading = key;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const url = stem ? `/jobs/${selectedJob.id}/stem/${encodeURIComponent(stem)}` : `/jobs/${selectedJob.id}/source-audio`;
    const r = await fetch(url);
    if (!r.ok) throw new Error(String(r.status));
    const audio = await audioCtx.decodeAudioData(await r.arrayBuffer());
    if (levelsLoading !== key) return;
    levelsAudio = { key, peaks: peakBins(audio) };
  } catch {
    if (levelsLoading === key) toast(T('Não foi possível ler esse áudio para as barras.'), 'err');
    levelsSource = '';
    populateLevelsSources();
  } finally {
    if (levelsLoading === key) levelsLoading = '';
  }
  if (arrangements.length) showArr(currentArr);
}

// The sound the chart's notes make, at WAVE_HZ on the display clock (index =
// seconds from the left edge): each note struck at its drawn time and ringing
// for its drawn sustain, the way the preview plays it (noteSoundLength; about a
// quarter of the level left at the end), a chord the sum of its strings.
function notesEnvelope(a, warp, seconds) {
  const env = new Float32Array(Math.max(1, Math.ceil(seconds * WAVE_HZ) + 1));
  for (const n of soundingNotes(a)) {
    if (n.string < 0 || n.string >= stringCount(a) || n.fret < 0) continue;
    const at = warp(previewScale(n.time));
    const held = n.sustain > 0 ? warp(previewScale(n.time + n.sustain)) - at : 0;
    const len = noteSoundLength(held), tau = len / Math.log(4);
    const peak = (n.techniques || []).includes('mute') ? 0.5 : 1;
    const t0 = at - viewOrigin, b0 = Math.max(0, Math.floor(t0 * WAVE_HZ));
    const b1 = Math.min(env.length - 1, Math.ceil((t0 + len + 0.12) * WAVE_HZ));
    for (let b = b0; b <= b1; b++) {
      const dt = b / WAVE_HZ - t0;
      if (dt < 0) continue;
      let v = peak * Math.exp(-dt / tau);
      if (dt > len) v *= Math.exp(-(dt - len) / 0.03);  // released
      env[b] += v;
    }
  }
  return env;
}

// One lane of bars as a single path: a bar every `pitch` px, each the loudest
// value under it (0-1), standing on the lane's baseline.
function levelBarsPath(values, W, px, top, valueAt) {
  const base = top + LEVELS_LANE_H - 3, room = LEVELS_LANE_H - 8;
  const pitch = Math.max(3, px / WAVE_HZ), bar = Math.max(2, pitch - 1);
  let d = '';
  for (let x = 30; x < W - 10; x += pitch) {
    const b0 = Math.floor((x - 30) / px * WAVE_HZ), b1 = Math.max(b0 + 1, Math.floor((x + pitch - 30) / px * WAVE_HZ));
    let v = 0;
    for (let b = b0; b < b1; b++) { const u = valueAt(values, b); if (u > v) v = u; }
    const h = Math.round(v * room);
    if (h > 0) d += `M${x.toFixed(1)} ${base}h${bar}v${-h}h${-bar}z`;
  }
  return d;
}

function levelsLane(top, path, color, label) {
  const lw = label.length * 6.5 + 22;
  return `<rect x="30" y="${top}" width="100%" height="${LEVELS_LANE_H}" fill="#16181e"/>`
    + `<path d="${path}" fill="${color}" opacity=".85"/>`
    + `<rect x="34" y="${top + 3}" width="${lw.toFixed(0)}" height="16" rx="4" fill="#14151a" opacity=".8"/>`
    + `<circle cx="43" cy="${top + 11}" r="4" fill="${color}"/>`
    + `<text x="51" y="${top + 15}" fill="#c4c6cd" font-size="11" font-weight="600">${esc(label)}</text>`;
}

// Draws the two lanes into #levelsSvg (or hides it). Called from showArr with
// its width, scale and warp, so the bars sit exactly under the score's notes.
function renderLevels(a, W, px, warp) {
  const svg = document.getElementById('levelsSvg');
  if (!svg) return;
  // an <svg> has no .hidden property: the attribute is what [hidden] styles
  svg.toggleAttribute('hidden', !levelsOn || !a);
  if (!levelsOn || !a) { svg.innerHTML = ''; return; }
  const metroOnNow = !!document.getElementById('syncMetro')?.checked;
  const top1 = LEVELS_PAD, topM = LEVELS_PAD * 2 + LEVELS_LANE_H;
  const top2 = metroOnNow ? topM + METRO_LANE_H + LEVELS_PAD : topM;
  const H = top2 + LEVELS_LANE_H + LEVELS_PAD;
  svg.setAttribute('width', W);
  svg.setAttribute('height', H);
  const onset = levelsOnsetData();
  const src = onset ? null : levelsPeaks();
  let audioPath = '', audioBin = null;
  if (onset && onset.values) {
    const per0 = 1 / (WAVE_HZ * onset.hop), shift0 = onset.offset * WAVE_HZ, vals = onset.values;
    audioBin = b => {
      const i0 = Math.floor((b - shift0) * per0), i1 = Math.max(i0 + 1, Math.floor((b + 1 - shift0) * per0));
      let m = 0;
      for (let i = Math.max(0, i0); i < i1 && i < vals.length; i++) if (vals[i] > m) m = vals[i];
      return m / 100;
    };
    const key = ['onset', W, px, viewOrigin, onset.offset, onset.label].join('|');
    if (levelsCache.audio && levelsCache.audio.key === key && levelsCache.audio.peaks === onset.values) audioPath = levelsCache.audio.path;
    else {
      const per = 1 / (WAVE_HZ * onset.hop);
      const shift = onset.offset * WAVE_HZ;
      audioPath = levelBarsPath(onset.values, W, px, top1, (v, b) => {
        const i0 = Math.floor((b - shift) * per), i1 = Math.max(i0 + 1, Math.floor((b + 1 - shift) * per));
        let m = 0;
        for (let i = Math.max(0, i0); i < i1 && i < v.length; i++) if (v[i] > m) m = v[i];
        return m / 100;
      });
      levelsCache.audio = { key, peaks: onset.values, path: audioPath };
    }
  } else if (src && src.peaks) {
    const shift0 = Math.round(src.offset * WAVE_HZ), pks = src.peaks;
    audioBin = b => { const p = pks[b - shift0] || 0; return p > 0 ? Math.max(0, 1 + 20 * Math.log10(p) / LEVELS_DB) : 0; };
    const key = [W, px, viewOrigin, src.offset, src.label].join('|');
    if (levelsCache.audio && levelsCache.audio.key === key && levelsCache.audio.peaks === src.peaks) audioPath = levelsCache.audio.path;
    else {
      const shift = Math.round(src.offset * WAVE_HZ);
      audioPath = levelBarsPath(src.peaks, W, px, top1, (pk, b) => {
        const p = pk[b - shift] || 0;
        return p > 0 ? Math.max(0, 1 + 20 * Math.log10(p) / LEVELS_DB) : 0;
      });
      levelsCache.audio = { key, peaks: src.peaks, path: audioPath };
    }
  }
  const seconds = (W - 30) / px;
  const notes = soundingNotes(a);
  const nkey = [a.kind, W, px, viewOrigin, JSON.stringify(syncAnchors), tempoScaleLive, leadInBuilt].join('|');
  let notesPath;
  if (levelsCache.notes && levelsCache.notes.key === nkey && levelsCache.notes.notes === notes) notesPath = levelsCache.notes.path;
  else {
    const env = notesEnvelope(a, warp, seconds);
    notesPath = levelBarsPath(env, W, px, top2, (e, b) => 1 - Math.exp(-1.2 * (e[b] || 0)));
    levelsCache.notes = { key: nkey, notes, path: notesPath };
  }
  const audioLabel = onset
    ? (onset.values ? T('Ataques · {source}', { source: onset.label }) : T('Ataques · {source} (a medir…)', { source: onset.label }))
    : src ? (src.peaks ? T('Volume · {source}', { source: src.label }) : T('Volume · {source} (a ler…)', { source: src.label })) : T('Áudio · sem gravação');
  const laneColor = onset ? onset.color : src ? src.color : LEVELS_AUDIO_COLOR[''];
  const metro = metroOnNow ? metroMatches(a, warp, audioBin) : null;
  levelsHover = {
    audioBin, onset: !!onset, top1, top2, H, beats: metro ? metro.beats : null,
    notes: [...new Set(notes.filter(n => n.string >= 0 && n.fret >= 0)
      .map(n => Math.round(warp(previewScale(n.time)) * 1000)))].sort((x, y) => x - y).map(ms => ms / 1000),
  };
  svg.innerHTML = levelsLane(top1, audioPath, laneColor, audioLabel)
    + (metro ? metroLane(topM, W, metro) : '')
    + levelsLane(top2, notesPath, LEVELS_NOTES_COLOR, T('Notas · {track}', { track: arrLabel(a.kind) }))
    + `<g id="levelsHover" visibility="hidden" pointer-events="none">
        <line id="lhAttack" y1="${top1}" y2="${top1 + LEVELS_LANE_H}" stroke="#ffffff" stroke-width="2"/>
        <line id="lhNote" y1="${top2}" y2="${top2 + LEVELS_LANE_H}" stroke="#ffffff" stroke-width="2"/>
        <line id="lhJoin" y1="${top1 + LEVELS_LANE_H}" y2="${top2}" stroke="#ffffff" stroke-width="1.5" stroke-dasharray="3 2"/>
        <rect id="lhBox" y="${top2 + 3}" height="18" rx="4" fill="#0d0e12" stroke="#3a3d48"/>
        <text id="lhText" y="${top2 + 16}" fill="#f2f3f6" font-size="11.5" font-weight="600"></text>
      </g>`;
}

// The alignment aid ("Barras de áudio"): with the pointer over the bars or the
// score, a line runs down both lanes and the score at the pointer, and the bars
// say how far the nearest note is from the strongest attack near it — the
// question the two lanes are there to answer, which by eye was hard at a few
// pixels apart. Measured on what is drawn: the attack lane's own values and the
// notes as shown (pending edits, tempo and anchors included).
let levelsHover = null;
const ALIGN_SEARCH_S = 0.15, ALIGN_OK_MS = 15;
function levelsAlignAt(t) {
  const h = levelsHover;
  if (!h) return null;
  let note = null;
  for (const n of h.notes) if (Math.abs(n - t) <= ALIGN_SEARCH_S && (note === null || Math.abs(n - t) < Math.abs(note - t))) note = n;
  const attack = h.audioBin ? attackNear(h.audioBin, note ?? t, ALIGN_SEARCH_S) : null;
  let beat = null;
  for (const b of h.beats || []) if (Math.abs(b.t - t) <= ALIGN_SEARCH_S && (beat === null || Math.abs(b.t - t) < Math.abs(beat.t - t))) beat = b;
  return { note, attack, beat };
}
// Around `center` (display time): of the clear attack peaks of the audio lane (local maxima
// at least half the strongest within `radius`), the one NEAREST the center — in a fast riff
// the strongest peak in the window is often the next note's. Null when there is none.
function attackNear(audioBin, center, radius) {
  const c = center - viewOrigin;
  // A peak must also rise clear of the 50 ms before it, so the ripple of a
  // ringing note on the Volume view is not taken for a strike.
  const PRE = 5, b0 = Math.max(PRE, Math.floor((c - radius) * WAVE_HZ));
  const b1 = Math.ceil((c + radius) * WAVE_HZ);
  if (b1 < b0) return null;
  const v = [];
  for (let b = b0 - PRE; b <= b1 + 1; b++) v.push(audioBin(b));
  const top = Math.max(...v.slice(PRE));
  let attack = null;
  if (top >= 0.2) {
    let bestD = Infinity;
    for (let i = PRE; i < v.length - 1; i++) {
      if (v[i] < top * 0.5 || v[i] < v[i - 1] || v[i] < v[i + 1]) continue;
      if (v[i] - Math.min(...v.slice(i - PRE, i)) < top * 0.3) continue;
      const at = (b0 - PRE + i + 0.5) / WAVE_HZ + viewOrigin, d = Math.abs(at - center);
      if (d < bestD) { bestD = d; attack = at; }
    }
  }
  return attack;
}

// Each beat of the chart as drawn against the audio lane: the nearest clear attack within
// a little under half a beat (never the next beat's), the picked attack's measured lag
// (ATTACK_LAG_S, as "Acertar pelos ataques" uses it) taken off. `d` = beat − strike in ms
// (positive: the beat comes after the sound), null with no attack near.
function metroMatches(a, warp, audioBin) {
  const beats = (a.beats || []).map(t => ({ t: warp(previewScale(t)), down: isDownbeat(a, t), d: null }));
  for (let i = 0; i < beats.length; i++) {
    const gap = Math.min(i > 0 ? beats[i].t - beats[i - 1].t : Infinity, i + 1 < beats.length ? beats[i + 1].t - beats[i].t : Infinity);
    const radius = Math.min(ALIGN_SEARCH_S, Number.isFinite(gap) ? gap * 0.45 : ALIGN_SEARCH_S);
    const at = audioBin ? attackNear(audioBin, beats[i].t, radius) : null;
    if (at !== null) beats[i].d = Math.round((beats[i].t - (at - ATTACK_LAG_S)) * 1000);
  }
  const found = beats.filter(b => b.d !== null).map(b => b.d).sort((x, y) => x - y);
  const hit = found.filter(d => Math.abs(d) <= ALIGN_OK_MS).length;
  const median = found.length ? found[Math.floor(found.length / 2)] : null;
  return { beats, hit, found: found.length, median };
}
function metroLane(top, W, m) {
  const paths = { hit: '', off: '', none: '' }, base = top + METRO_LANE_H - 3, room = METRO_LANE_H - 8;
  for (const b of m.beats) {
    const x = timeToX(b.t);
    if (x < 30 || x > W) continue;
    const kind = b.d === null ? 'none' : Math.abs(b.d) <= ALIGN_OK_MS ? 'hit' : 'off';
    const h = Math.round(b.down ? room : room * 0.55), w = b.down ? 3 : 2;
    paths[kind] += `M${(x - w / 2).toFixed(1)} ${base}h${w}v${-h}h${-w}z`;
  }
  let label = T('Metrónomo · {hit} de {total} tempos batem com um ataque', { hit: m.hit, total: m.beats.length });
  if (m.found >= 4 && m.median !== null) {
    label += ' · ' + (Math.abs(m.median) <= ALIGN_OK_MS ? T('grelha no tempo ({ms} ms)', { ms: (m.median > 0 ? '+' : '') + m.median })
      : m.median > 0 ? T('grelha {ms} ms depois do som', { ms: m.median }) : T('grelha {ms} ms antes do som', { ms: -m.median }));
  }
  const lw = label.length * 6.5 + 22;
  return `<rect x="30" y="${top}" width="100%" height="${METRO_LANE_H}" fill="#16181e"/>`
    + Object.entries(paths).map(([k, d]) => d ? `<path d="${d}" fill="${METRO_COLOR[k]}" opacity=".9"/>` : '').join('')
    + `<rect x="34" y="${top + 2}" width="${lw.toFixed(0)}" height="15" rx="4" fill="#14151a" opacity=".8"/>`
    + `<text x="42" y="${top + 13}" fill="#c4c6cd" font-size="11" font-weight="600">${esc(label)}</text>`;
}
function alignText(r) {
  const own = noteAlignText(r);
  if (!r.beat) return own;
  const d = r.beat.d;
  const beat = d === null ? T('tempo sem ataque perto')
    : Math.abs(d) <= ALIGN_OK_MS ? T('tempo com o ataque ({ms} ms)', { ms: (d > 0 ? '+' : '') + d })
    : d > 0 ? T('tempo {ms} ms depois do ataque', { ms: d }) : T('tempo {ms} ms antes do ataque', { ms: -d });
  return `${own} · ${beat}`;
}
function noteAlignText(r) {
  if (r.note === null) return T('Sem nota perto');
  if (r.attack === null) return T('Sem ataque forte perto desta nota');
  const ms = Math.round((r.note - r.attack) * 1000);
  if (Math.abs(ms) <= ALIGN_OK_MS) return T('Alinhada com o ataque ({ms} ms)', { ms: (ms > 0 ? '+' : '') + ms });
  return ms > 0 ? T('Nota {ms} ms depois do ataque', { ms }) : T('Nota {ms} ms antes do ataque', { ms: -ms });
}
function showAlignAt(clientX) {
  const wrap = document.getElementById('tabwrap'), line = document.getElementById('alignLine');
  const g = document.getElementById('levelsHover');
  if (!levelsOn || !g || !line) return;
  const x = clientX - wrap.getBoundingClientRect().left + wrap.scrollLeft - wrap.clientLeft;
  const r = levelsAlignAt(xToTime(x));
  line.style.left = `${x}px`;
  line.hidden = false;
  if (!r) return;
  const set = (id, attrs) => { const el = document.getElementById(id); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); };
  const ax = r.attack !== null ? timeToX(r.attack) : null, nx = r.note !== null ? timeToX(r.note) : null;
  const ok = ax !== null && nx !== null && Math.abs(r.note - r.attack) * 1000 <= ALIGN_OK_MS;
  const col = ax === null || nx === null ? '#9aa0ad' : ok ? '#5fd38d' : '#ffb454';
  document.getElementById('lhAttack').setAttribute('visibility', ax === null ? 'hidden' : 'visible');
  document.getElementById('lhNote').setAttribute('visibility', nx === null ? 'hidden' : 'visible');
  document.getElementById('lhJoin').setAttribute('visibility', ax === null || nx === null ? 'hidden' : 'visible');
  if (ax !== null) set('lhAttack', { x1: ax, x2: ax, stroke: col });
  if (nx !== null) set('lhNote', { x1: nx, x2: nx, stroke: col });
  if (ax !== null && nx !== null) set('lhJoin', { x1: ax, x2: nx, stroke: col });
  const text = document.getElementById('lhText');
  text.textContent = alignText(r);
  // beside the line, on whichever side keeps it on screen
  const w = text.textContent.length * 6.6 + 14, right = wrap.scrollLeft + wrap.clientWidth;
  const bx = x + 10 + w <= right - 4 ? x + 10 : Math.max(wrap.scrollLeft + 34, x - 10 - w);
  set('lhBox', { x: bx, width: w.toFixed(0), stroke: col });
  set('lhText', { x: bx + 7 });
  g.setAttribute('visibility', 'visible');
}
function hideAlign() {
  const line = document.getElementById('alignLine'), g = document.getElementById('levelsHover');
  if (line) line.hidden = true;
  if (g) g.setAttribute('visibility', 'hidden');
}

// The three playheads (the score's, the bars', the second chart's) are divs over
// their svgs, moved with a transform: no layout, no repaint of the svgs. Each
// sits at its svg's top and height (layoutPlayheads, after the svgs are drawn).
const PLAYHEADS = [['playhead', 'tabsvg'], ['levelsPlayhead', 'levelsSvg'], ['pairPlayhead', 'pairSvg']]
  .map(([id, svgId]) => ({ el: document.getElementById(id), svg: document.getElementById(svgId) }));
const _tabwrapEl = document.getElementById('tabwrap');
function movePlayheads(x) {
  if (x === _playheadX) return;
  _playheadX = x;
  const t = `translate3d(${x}px,0,0)`;
  for (const p of PLAYHEADS) p.el.style.transform = t;
}
function layoutPlayheads() {
  const wrap = _tabwrapEl, wr = wrap.getBoundingClientRect();
  for (const p of PLAYHEADS) {
    const shown = !p.svg.hasAttribute('hidden') && p.svg.childNodes.length > 0;
    p.el.hidden = !shown;
    if (!shown) continue;
    const r = p.svg.getBoundingClientRect();  // an svg has no offsetTop: where it sits in the wrap's content
    p.el.style.top = `${r.top - wr.top - wrap.clientTop + wrap.scrollTop}px`;
    p.el.style.height = `${r.height}px`;
  }
  _playheadX = NaN;
  movePlayheads(timeToX(currentPlayheadT + viewOrigin));
}
// The score's visible width is read again only when its box (or one of its svgs) changes
// size, and the playheads are laid out then too: a page that was hidden when the score was
// drawn had no sizes yet.
const _wrapObserver = new ResizeObserver(() => { _wrapHalf = _tabwrapEl.clientWidth / 2; layoutPlayheads(); });
_wrapObserver.observe(_tabwrapEl);
for (const p of PLAYHEADS) _wrapObserver.observe(p.svg);

// ── "Duas pistas": another chart under the score, notes passed between them ──
// "mostrar duas pistas uma em cima e outra em baixo e poder selecionar as notas
// (individuais ou em box), e passá-las para a outra pista, exatamente na mesma
// posição". The chart on screen is the score itself; the one below is drawn on
// the same time axis (it scrolls and zooms with it) with its own pending sync
// and note edits, and its own per-note selection. Passing notes is ordinary
// pending note edits on both charts — a delete on one, an insert on the other —
// at the time where the SOURCE chart shows them now, taken back through the
// destination chart's own pending map, so a note lands exactly where it was
// drawn even when the two charts carry different corrections. One undo step.
const PAIR_ROW = 26, PAIR_TOP = 30, PAIR_R = 10;
function pairKey(t, s) { return `${t}|${s}`; }
function pairShown() { return pairOn && arrangements.length > 1 && isGpJob(); }
function pairIdx() {
  if (!pairShown()) return -1;
  let i = arrangements.findIndex(a => a.kind === pairKind);
  if (i < 0 || i === currentArr) i = arrangements.findIndex((_, k) => k !== currentArr);
  return i;
}
function chartNotesOf(idx) {
  const a = arrangements[idx];
  const ov = noteOverridesByKind[a.kind] || [];
  return ov.length ? mergeNoteOverrides(a.notes, ov) : a.notes;
}

function renderPair(W) {
  const svg = document.getElementById('pairSvg');
  const bar = document.getElementById('pairBar');
  const lbl = document.getElementById('showPairLabel');
  if (lbl) lbl.hidden = !(arrangements.length > 1 && isGpJob());
  const idx = pairIdx();
  if (!svg || idx < 0) {
    if (svg) { svg.toggleAttribute('hidden', true); svg.innerHTML = ''; }
    if (bar) bar.hidden = true;
    return;
  }
  const b = arrangements[idx];
  if (b.kind !== pairKind) { pairKind = b.kind; pairSel = new Set(); pairAnchor = null; }
  const n = stringCount(b), SB = PAIR_TOP + (n - 1) * PAIR_ROW, H = SB + 22;
  svg.setAttribute('width', W);
  svg.setAttribute('height', H);
  svg.toggleAttribute('hidden', false);
  const disp = t => chartDisplayTime(idx, t);
  let s = `<rect x="0" y="0" width="${W}" height="${H}" fill="#101116"/>`
    + `<line x1="0" y1="0.5" x2="${W}" y2="0.5" stroke="#3a3c45"/>`;
  for (let str = 0; str < n; str++) {
    const y = SB - str * PAIR_ROW;
    s += `<line x1="30" y1="${y}" x2="${W - 10}" y2="${y}" stroke="#30323a"/>`
      + `<text x="6" y="${y + 4}" fill="${STRING_COLORS[str]}" font-size="11" font-weight="700">${stringLabel(str, b.tuning_offsets)}</text>`;
  }
  for (const bb of b.bars || []) {
    const x = timeToX(disp(bb.time));
    if (x < 24 || x > W - 4) continue;
    s += `<line x1="${x}" y1="${PAIR_TOP - 8}" x2="${x}" y2="${SB}" stroke="#5a6a8a" opacity=".5"/>`
      + `<text x="${x + 3}" y="${PAIR_TOP - 10}" fill="#7d8aa5" font-size="10" font-weight="700">${bb.measure}</text>`;
  }
  const notes = chartNotesOf(idx);
  const byTime = new Map();
  for (const m of notes) {
    const k = Math.round(m.time * 1000);
    if (!byTime.has(k)) byTime.set(k, []);
    byTime.get(k).push(m);
  }
  for (const grp of byTime.values()) {
    if (grp.length < 2) continue;
    const x = timeToX(disp(grp[0].time));
    const ys = grp.map(m => SB - m.string * PAIR_ROW);
    s += `<line x1="${x}" y1="${Math.min(...ys)}" x2="${x}" y2="${Math.max(...ys)}" stroke="#7a808d" stroke-width="2"/>`;
  }
  for (const m of notes) {
    if (m.string >= n) continue;
    const x = timeToX(disp(m.time)), y = SB - m.string * PAIR_ROW;
    if (x < 20 || x > W) continue;
    const sel = pairSel.has(pairKey(m.time, m.string));
    const w = Math.max(0, (disp(m.time + (m.sustain || 0)) - disp(m.time)) * tabPx);
    s += `<g class="pair-note${sel ? ' selected' : ''}" data-t="${m.time}" data-s="${m.string}">`;
    if (w > PAIR_R) s += `<rect x="${x}" y="${y - 3}" width="${w}" height="6" rx="3" fill="${STRING_COLORS[m.string]}" opacity=".35"/>`;
    s += `<circle cx="${x}" cy="${y}" r="${PAIR_R}" fill="${STRING_COLORS[m.string]}" stroke="${sel ? '#fff' : '#101116'}" stroke-width="${sel ? 3 : 1.5}"/>`
      + `<text x="${x}" y="${y + 4}" fill="#101116" font-size="11" font-weight="800" text-anchor="middle">${m.fret}</text></g>`;
  }
  s += `<text x="34" y="13" fill="#c9ced8" font-size="11" font-weight="700">▼ ${esc(arrLabel(b.kind))} · ${esc(T('pista de baixo'))}</text>`;
  svg.innerHTML = s;
  updatePairBar();
}

function updatePairBar() {
  const bar = document.getElementById('pairBar');
  const idx = pairIdx();
  if (!bar) return;
  bar.hidden = idx < 0;
  if (idx < 0) return;
  const sel = document.getElementById('pairChart');
  const opts = arrangements.map((a, k) => ({ a, k })).filter(o => o.k !== currentArr);
  const want = opts.map(o => `${o.a.kind}`).join('|');
  if (sel.dataset.opts !== want) {
    sel.innerHTML = opts.map(o => `<option value="${esc(o.a.kind)}">${esc(arrLabel(o.a.kind))}</option>`).join('');
    sel.dataset.opts = want;
  }
  sel.value = arrangements[idx].kind;
  const up = selectedTimes.size ? selectedChordNotes().length : 0;
  document.getElementById('pairInfo').textContent = T('Selecionadas: {up} em cima ({a}) · {down} em baixo ({b})', {
    up, down: pairSel.size, a: arrLabel(currentKind()), b: arrLabel(arrangements[idx].kind),
  });
  document.getElementById('pairDown').disabled = !up;
  document.getElementById('pairUp').disabled = !pairSel.size;
}

// The notes `notes` of chart `from` go to chart `to` where `from` shows them
// now. The same string; the same sound when the two are tuned alike, else the
// fret that keeps the note (to the nearest octave — a bass and a guitar keep
// the same fret). Refused one by one: a string the other chart does not have,
// a fret off the neck, a time outside its beat grid. A different note already
// in that place refuses everything; the same note there is simply kept.
function planPairTransfer(from, to, notes) {
  const A = arrangements[from], B = arrangements[to];
  const toDisp = x => chartDisplayTime(to, x);
  const beats = B.beats || [];
  const end = beats.length ? beats[beats.length - 1] : Infinity;
  const there = chartNotesOf(to);
  const out = [], skipped = { string: 0, fret: 0, time: 0 };
  let same = 0;
  for (const m of notes) {
    if (m.string >= stringCount(B)) { skipped.string++; continue; }
    let d = noteMidi(A, m.string, m.fret) - noteMidi(B, m.string, m.fret);
    d = (((d % 12) + 18) % 12) - 6;
    const fret = m.fret + d;
    if (fret < 0 || fret > 24 || (B.capo && fret > 0 && fret < B.capo)) { skipped.fret++; continue; }
    const D = chartDisplayTime(from, m.time);
    const t = Math.round(invertIncreasing(toDisp, D) * 1e6) / 1e6;
    if (t < 0 || t > end) { skipped.time++; continue; }
    const tEnd = invertIncreasing(toDisp, chartDisplayTime(from, m.time + (m.sustain || 0)));
    const ov = noteAsOverride(m, t, m.string, fret);
    ov.sustain = Math.max(0, Math.round((tEnd - t) * 1e6) / 1e6);
    if (ov.slide_to_fret != null) ov.slide_to_fret = Math.max(0, Math.min(24, ov.slide_to_fret + d));
    const hit = there.find(x => x.string === m.string && Math.abs(x.time - t) < 0.03);
    if (hit && hit.fret === fret) { same++; out.push({ m, ov, keep: true }); continue; }
    if (hit) return { clash: true };
    out.push({ m, ov, keep: false });
  }
  return { moves: out, skipped, same };
}

function passPairNotes(down) {
  const idx = pairIdx();
  if (idx < 0) return;
  const copy = document.getElementById('pairCopy').checked;
  const from = down ? currentArr : idx, to = down ? idx : currentArr;
  const notes = down ? selectedChordNotes()
    : chartNotesOf(idx).filter(m => pairSel.has(pairKey(m.time, m.string)));
  if (!notes.length) return;
  const plan = planPairTransfer(from, to, notes);
  if (plan.clash) {
    toast(T('Já há outra nota nessa corda nesse tempo na pista de destino — nada foi passado.'), 'err');
    return;
  }
  if (!plan.moves.length) {
    toast(T('Nenhuma nota pôde ser passada: {why}', { why: pairSkipText(plan.skipped) }), 'err');
    return;
  }
  const toKind = arrangements[to].kind;
  for (const mv of plan.moves) {
    if (!copy) deleteNoteOf(from, mv.m.time, mv.m.string);
    if (!mv.keep) upsertNoteOverrideOf(toKind, mv.ov);
  }
  // The selection follows the notes to where they went.
  if (down) {
    if (!copy) { selectedTimes.clear(); selectionAnchor = null; }
    pairSel = new Set(plan.moves.map(mv => pairKey(mv.ov.time, mv.ov.string)));
  } else {
    if (!copy) pairSel = new Set();
    selectedTimes.clear();
    for (const mv of plan.moves) selectedTimes.add(mv.ov.time);
  }
  pairAnchor = null;
  updateSelectionInfo();
  showArr(currentArr);
  updatePendingChangesInfo();
  const added = plan.moves.length - plan.same;
  let msg = copy && !added
    ? T('Essas notas já estão iguais em {name} — nada a copiar.', { name: arrLabel(toKind) })
    : (copy
      ? T('{n} nota(s) copiada(s) para {name}.', { n: added, name: arrLabel(toKind) })
      : T('{n} nota(s) passada(s) para {name}.', { n: plan.moves.length, name: arrLabel(toKind) }))
      + ' ' + T('Fica pendente até "Aplicar e reconstruir" (Ctrl+Z desfaz).');
  if (plan.same && added) msg += ' ' + T('{n} já lá estavam iguais.', { n: plan.same });
  const left = plan.skipped.string + plan.skipped.fret + plan.skipped.time;
  if (left) msg += ' ' + T('{n} ficaram de fora: {why}', { n: left, why: pairSkipText(plan.skipped) });
  toast(msg, left ? 'err' : 'ok');
}
function pairSkipText(sk) {
  const parts = [];
  if (sk.string) parts.push(T('{n} numa corda que a outra pista não tem', { n: sk.string }));
  if (sk.fret) parts.push(T('{n} fora do braço com a afinação da outra pista', { n: sk.fret }));
  if (sk.time) parts.push(T('{n} fora da música da outra pista', { n: sk.time }));
  return parts.join(', ') + '.';
}

function setPair(on) {
  pairOn = on;
  try { localStorage.setItem('rf-pair', on ? '1' : '0'); } catch { /* no storage */ }
  const chk = document.getElementById('showPair');
  if (chk) chk.checked = on;
  if (!on) { pairSel = new Set(); pairAnchor = null; }
  if (arrangements.length) showArr(currentArr);
}

(function wirePair() {
  const svg = document.getElementById('pairSvg');
  if (!svg) return;
  document.getElementById('showPair').checked = pairOn;
  document.getElementById('showPair').addEventListener('change', e => setPair(e.target.checked));
  document.getElementById('pairChart').addEventListener('change', e => {
    pairKind = e.target.value; pairSel = new Set(); pairAnchor = null;
    showArr(currentArr);
  });
  document.getElementById('pairDown').addEventListener('click', () => passPairNotes(true));
  document.getElementById('pairUp').addEventListener('click', () => passPairNotes(false));
  document.getElementById('pairClear').addEventListener('click', () => {
    pairSel = new Set(); pairAnchor = null;
    if (selectedTimes.size) { selectedTimes.clear(); selectionAnchor = null; updateSelectionInfo(); }
    showArr(currentArr);
  });
  let box = null;
  const local = e => { const r = svg.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  svg.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault();
    const g = e.target.closest('.pair-note');
    if (g) {
      const t = parseFloat(g.dataset.t), str = parseInt(g.dataset.s, 10), k = pairKey(t, str);
      if (e.shiftKey && pairAnchor != null) {
        const lo = Math.min(pairAnchor, t) - 1e-6, hi = Math.max(pairAnchor, t) + 1e-6;
        if (!(e.ctrlKey || e.metaKey)) pairSel = new Set();
        for (const m of chartNotesOf(pairIdx())) if (m.time >= lo && m.time <= hi) pairSel.add(pairKey(m.time, m.string));
      } else if (e.ctrlKey || e.metaKey) {
        if (pairSel.has(k)) pairSel.delete(k); else pairSel.add(k);
        pairAnchor = t;
      } else {
        pairSel = new Set([k]); pairAnchor = t;
      }
      showArr(currentArr);
      return;
    }
    const [x, y] = local(e);
    box = { x0: x, y0: y, add: e.ctrlKey || e.metaKey, moved: false, clientX: e.clientX };
    svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener('pointermove', e => {
    if (!box) return;
    const [x, y] = local(e);
    if (!box.moved && Math.hypot(x - box.x0, y - box.y0) <= 4) return;
    box.moved = true;
    let r = document.getElementById('pairBox');
    if (!r) {
      r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      r.id = 'pairBox';
      svg.appendChild(r);
    }
    r.setAttribute('x', Math.min(box.x0, x)); r.setAttribute('y', Math.min(box.y0, y));
    r.setAttribute('width', Math.abs(x - box.x0)); r.setAttribute('height', Math.abs(y - box.y0));
  });
  const end = e => {
    if (!box) return;
    const b = box;
    box = null;
    document.getElementById('pairBox')?.remove();
    if (!b.moved) {  // a plain click on empty staff: clear and move the cursor
      pairSel = new Set(); pairAnchor = null;
      audioSeek(Math.max(0, (b.x0 - 30) / tabPx));
      showArr(currentArr);
      return;
    }
    const [x, y] = local(e);
    const x1 = Math.min(b.x0, x), x2 = Math.max(b.x0, x), y1 = Math.min(b.y0, y), y2 = Math.max(b.y0, y);
    if (!b.add) pairSel = new Set();
    for (const g of svg.querySelectorAll('.pair-note')) {
      const c = g.querySelector('circle');
      const cx = parseFloat(c.getAttribute('cx')), cy = parseFloat(c.getAttribute('cy'));
      if (cx >= x1 - PAIR_R && cx <= x2 + PAIR_R && cy >= y1 - PAIR_R && cy <= y2 + PAIR_R)
        pairSel.add(pairKey(parseFloat(g.dataset.t), parseInt(g.dataset.s, 10)));
    }
    showArr(currentArr);
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', () => { box = null; document.getElementById('pairBox')?.remove(); });
})();

// Build the waveform path data. The x-axis is recording time (0s at the left),
// so audio sample at display time s is just wavePeaks[s] — notes (placed by
// previewScale, mapped through timeToX) line up onto it as offset/tempo change.
function waveformPathData(W, px, H) {
  if (!wavePeaks) return '';
  const top = 14, bot = H - 59, mid = (top + bot) / 2, amp = (bot - top) / 2 * 0.92;
  let up = '', down = '';
  for (let x = 30; x <= W; x += 2) {
    const s = (x - 30) / px;  // recording time at this x
    let p = 0;
    if (s >= 0 && s < waveDuration) p = wavePeaks[Math.floor(s * WAVE_HZ)] || 0;
    up += `${x === 30 ? 'M' : 'L'}${x},${(mid - p * amp).toFixed(1)} `;
    down = `L${x},${(mid + p * amp).toFixed(1)} ` + down;
  }
  return up + down + 'Z';
}

// Colour + label the waveform by which audio source is playing, so it's obvious
// at a glance what you're hearing — the full mix, a separated stem, or a
// synthesized reference (a distinct colour per arrangement, so switching between
// "Lead (sintetizada)" and "Rhythm (sintetizada)" visibly changes the wave even
// though both are uniform-loudness blip forests).
function audioSourceStyle() {
  const n = audioSourceName;
  if (n.startsWith('synth:')) {
    const kind = n.slice(6);
    const palette = {
      Lead: '#a97bff', Rhythm: '#3fa7ff', Combo: '#ff8a5c',
      Combined: '#ff8a5c', Bass: '#5cc24a', [VOICE_SOURCE]: '#ff5fa2',
    };
    const label = kind === VOICE_SOURCE ? T('Voz (sintetizada)') : T('{name} (sintetizada)', { name: arrLabel(kind) });
    return { color: palette[kind] || '#a97bff', label };
  }
  if (n) return { color: '#3fb27f', label: STEM_LABELS[n] || n };
  return { color: '#2a6f97', label: T('Mistura completa') };
}

function waveformSvg(W, H, px) {
  if (!wavePeaks) return '';
  const st = audioSourceStyle();
  // A pill label near the top-left corner (time ~0) names the active source.
  const lw = st.label.length * 6.5 + 14;
  return (
    `<path id="wavepath" d="${waveformPathData(W, px, H)}" fill="${st.color}" opacity=".3"/>` +
    `<rect x="30" y="16" width="${lw.toFixed(0)}" height="17" rx="4" fill="#14151a" opacity=".72"/>` +
    `<circle cx="40" cy="24.5" r="4" fill="${st.color}"/>` +
    `<text x="48" y="28" fill="${st.color}" font-size="11" font-weight="700">${esc(st.label)}</text>`
  );
}


(function wireOffsetField() {
  const el = document.getElementById('syncOffset');
  const shown = () => parseSeconds(el.dataset.shown);
  const commit = () => {
    const v = parseSeconds(el.value);
    if (!Number.isFinite(v)) {
      toast(T('Valor inválido: escreve os segundos, por exemplo 1,25.'));
      el.value = el.dataset.shown || '0.000';
      return;
    }
    const start = Math.max(0, v);
    setTrackStart(start);
    el.value = el.dataset.shown = start.toFixed(3);
  };
  el.addEventListener('focus', () => { el.dataset.shown = el.value; el.select(); });
  el.addEventListener('change', commit);
  el.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); commit(); el.select(); }
    else if (e.key === 'Escape') { e.preventDefault(); el.value = el.dataset.shown || el.value; el.blur(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const step = e.altKey ? 0.001 : e.shiftKey ? 0.1 : 0.01;
      const base = Number.isFinite(parseSeconds(el.value)) ? parseSeconds(el.value) : shown();
      el.value = String((Number.isFinite(base) ? base : 0) + (e.key === 'ArrowUp' ? step : -step));
      commit();
    }
  });
  el.addEventListener('blur', () => updateSyncOffsetDisplay());
  // −/+ beside it: the fine adjustment the number field's own arrows gave
  // before it became a text field. 1 ms a click (Shift 10 ms, Alt 100 ms);
  // held down, it repeats.
  const nudge = (sign, e) => {
    const step = e.altKey ? 0.1 : e.shiftKey ? 0.01 : 0.001;
    const base = parseSeconds(el.value);
    el.value = String((Number.isFinite(base) ? base : 0) + sign * step);
    commit();
  };
  for (const [id, sign] of [['syncOffsetDown', -1], ['syncOffsetUp', 1]]) {
    const btn = document.getElementById(id);
    let delay = null, rep = null;
    const stop = () => { clearTimeout(delay); clearInterval(rep); delay = rep = null; };
    btn.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault();
      stop();
      nudge(sign, e);
      const mods = { altKey: e.altKey, shiftKey: e.shiftKey };
      delay = setTimeout(() => { rep = setInterval(() => nudge(sign, mods), 60); }, 400);
    });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(ev, stop);
    btn.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); nudge(sign, e); } });
  }
})();
document.getElementById('syncOffsetRange').addEventListener('input', e => setTrackStart(parseFloat(e.target.value) || 0));

// Seek bar: pause while scrubbing (so syncFrame doesn't fight the drag), preview
// the playhead live, and commit the seek + resume on release.
document.getElementById('seekBar').addEventListener('input', e => {
  if (!seekDragging) { seekDragging = true; seekWasPlaying = audioIsPlaying(); if (seekWasPlaying) audioPause(); }
  const t = parseFloat(e.target.value) || 0;
  pausedAt = t;
  seekPreview(t);
  centreScoreOn(playheadDisplay(t));  // the score follows: the cursor may have left the view
  paintSeekBar(e.target);
  const lbl = document.getElementById('timeLabel');
  if (lbl) lbl.textContent = `${fmtClock(t)} / ${fmtClock(audioDuration())}`;
});
document.getElementById('seekBar').addEventListener('change', e => {
  seekDragging = false;
  const t = parseFloat(e.target.value) || 0;
  audioSeek(t);
  centreScoreOn(playheadDisplay(t));
  if (seekWasPlaying) audioPlay();
  seekWasPlaying = false;
});

// The tuning form no longer submits on its own — the single "Aplicar e
// reconstruir" button (applyAll) commits everything together.
document.getElementById('rebuildForm').addEventListener('submit', e => e.preventDefault());

let gpToken = null;

// A PDF or a picture of the tab (one per track, in order) goes to PDF-to-GP5's
// converter on the server, which answers like /gp/inspect.
const PDF_IMPORT_EXT = /\.(pdf|png|jpe?g|webp)$/i;
document.getElementById('gpInspectForm').addEventListener('submit', async e => {
  e.preventDefault();
  const files = [...e.target.querySelector('input[name=file]').files];
  if (files.length && files.every(f => PDF_IMPORT_EXT.test(f.name))) { importPdfTab(files); return; }
  if (files.length > 1) {
    toast(T('Escolhe só um ficheiro Guitar Pro. Vários ficheiros só para PDFs ou imagens da tab (um por pista).'));
    return;
  }
  const b = await fetchOrToast('/gp/inspect', { method: 'POST', body: new FormData(e.target) });
  if (!b) return;
  if (songsterrImported) forgetSongsterrForNewFile();
  songsterrImported = false;
  applyInspectResult(b);
});

// "Juntar duas pistas num só arranjo": a GP track whose notes are folded into
// one of the charts (GpJobSpec.merge_tracks, keyed by the chart's name). The
// wizard and "Editar info" build the same two pickers; `slotTrack(slot)` says
// which track a slot holds, so a track cannot be merged into its own chart.
const MERGE_SLOTS = [['lead', 'Lead'], ['rhythm', 'Rhythm'], ['combo', 'Combined'],
  ['alt_lead', 'Alternate Lead'], ['alt_rhythm', 'Alternate Rhythm'], ['bass', 'Bass']];
function mergeSlotLabel(slot) {
  return { lead: 'Lead', rhythm: 'Rhythm', combo: 'Combo', bass: 'Bass',
    alt_lead: T('Lead alternativo'), alt_rhythm: T('Rhythm alternativo') }[slot];
}
// `opts.barsUrl` answers the notes of every track per bar (/gp/bars,
// /jobs/{id}/gp-bars): the strip under the pickers lets the user pick the bars
// whose notes come in, and by default only those the chart leaves empty.
function renderMergePickers(box, tracks, current, opts = {}) {
  const usable = (tracks || []).filter(t => !t.is_percussion);
  const [kind, entry] = Object.entries(current || {})[0] || ['Lead', null];
  const idx = entry !== null && typeof entry === 'object' ? entry.track : entry;
  box.innerHTML = `<div class="field"><label>${T('Juntar a pista')}</label>
      <select data-merge="track"><option value="">${T('— nenhuma —')}</option>${usable
        .map(t => `<option value="${t.index}">${t.index}: ${esc(t.name)}</option>`).join('')}</select></div>
    <div class="field"><label>${T('ao arranjo')}</label>
      <select data-merge="into">${MERGE_SLOTS.map(([slot, k]) =>
        `<option value="${k}">${esc(mergeSlotLabel(slot))}</option>`).join('')}</select></div>
    <div class="merge-bars" hidden>
      <label class="check"><input type="checkbox" data-merge="empty"> ${T('Só nos compassos onde o arranjo não tem notas')}</label>
      <div class="mb-head"><span>${T('Compassos a juntar')}</span>
        <button type="button" class="pv-btn pv-btn-sm" data-mb="all">${T('Todos')}</button>
        <button type="button" class="pv-btn pv-btn-sm" data-mb="none">${T('Nenhum')}</button>
        <span class="mb-sum" aria-live="polite"></span></div>
      <div class="mb-grid" role="group"></div>
      <div class="mb-legend"><span><i class="mb-cell sel"></i>${T('entra no arranjo')}</span>
        <span><i class="mb-cell out"></i>${T('a outra pista tem notas, não entra')}</span>
        <span><i class="mb-cell own"></i>${T('o arranjo já toca aqui')}</span>
        <span><i class="mb-cell off"></i>${T('a outra pista não tem notas')}</span></div>
      <div class="mb-hint">${T('Clica num compasso para o incluir ou tirar; arrasta para vários, Shift+clique para um intervalo.')}</div>
    </div>`;
  box.querySelector('[data-merge=into]').value = kind;
  if (idx !== null && idx !== undefined) box.querySelector('[data-merge=track]').value = String(idx);
  box.querySelector('[data-merge=empty]').checked = entry && typeof entry === 'object' ? !!entry.only_empty : true;
  box._merge = { map: null, url: opts.barsUrl || null, slotTrack: opts.slotTrack || null,
    bars: entry && typeof entry === 'object' && Array.isArray(entry.bars) ? new Set(entry.bars) : null,
    last: null };
  const scope = box.closest('form') || document;
  if (!scope._mergeWired) {
    scope._mergeWired = true;
    scope.addEventListener('change', e => {
      const b = scope.querySelector('[data-merge-box]');
      if (b && e.target.matches('select[name$=_track], select[data-slot]')) drawMergeBars(b);
    });
  }
  box.dataset.mergeBox = '1';
  box.querySelector('[data-mb=all]').onclick = () => setMergeBars(box, true);
  box.querySelector('[data-mb=none]').onclick = () => setMergeBars(box, false);
  if (!box._mergeWired) {  // the box stays, its content is redrawn: wire it once
    box._mergeWired = true;
    box.addEventListener('change', e => { if (e.target.matches('[data-merge]')) drawMergeBars(box); });
    wireMergeGrid(box);
  }
  drawMergeBars(box);
}
// The chosen bars as the strip shows them: those the other track has notes
// in, not locked by "only empty bars", and in the user's set (all, untouched).
function mergeBarStates(box) {
  const m = box._merge, sel = box.querySelector('[data-merge=track]').value;
  if (!m.map || sel === '') return null;
  const kind = box.querySelector('[data-merge=into]').value;
  const slot = MERGE_SLOTS.find(([, k]) => k === kind)[0];
  const own = m.slotTrack ? m.slotTrack(slot) : '';
  const extra = m.map.tracks[sel] || [];
  const mine = (own !== '' && m.map.tracks[own]) || [];
  const onlyEmpty = box.querySelector('[data-merge=empty]').checked;
  const out = [];
  for (let b = 1; b <= m.map.bars; b++) {
    const e = extra[b - 1] || 0, p = mine[b - 1] || 0;
    const state = !e ? 'off' : (onlyEmpty && p ? 'own' : (m.bars === null || m.bars.has(b) ? 'sel' : 'out'));
    out.push({ bar: b, state, notes: e, own: p });
  }
  return out;
}
async function drawMergeBars(box) {
  const m = box._merge, wrap = box.querySelector('.merge-bars');
  const chosen = box.querySelector('[data-merge=track]').value !== '';
  wrap.hidden = !chosen || !m.url;
  if (wrap.hidden) return;
  if (!m.map) {
    try { m.map = await getJSON(m.url); } catch { wrap.hidden = true; return; }
  }
  const states = mergeBarStates(box) || [];
  box.querySelector('.mb-grid').innerHTML = states.map(s =>
    `<button type="button" class="mb-cell ${s.state}" data-bar="${s.bar}" ${s.state === 'off' || s.state === 'own' ? 'disabled' : ''}
      title="${esc(T('Compasso {bar}: {n} notas na outra pista, {own} no arranjo', { bar: s.bar, n: s.notes, own: s.own }))}">${s.bar}</button>`).join('');
  const sel = states.filter(s => s.state === 'sel');
  const notes = sel.reduce((a, s) => a + s.notes, 0);
  box.querySelector('.mb-sum').textContent = sel.length === 1
    ? T('1 compasso, {notes} notas', { notes }) : T('{bars} compassos, {notes} notas', { bars: sel.length, notes });
}
function setMergeBars(box, on) {
  box._merge.bars = on ? null : new Set();
  drawMergeBars(box);
  box.dispatchEvent(new Event('change', { bubbles: true }));
}
// Wired once on the BOX (its grid is redrawn with the rest of the card), by
// delegation from the bar cells.
function wireMergeGrid(box) {
  let paint = null;
  const apply = (bar, on) => {
    const m = box._merge;
    if (m.bars === null) m.bars = new Set((mergeBarStates(box) || []).filter(s => s.state === 'sel').map(s => s.bar));
    if (on) m.bars.add(bar); else m.bars.delete(bar);
  };
  const cellOf = e => e.target.closest('.mb-cell[data-bar]:not([disabled])');
  box.addEventListener('pointerdown', e => {
    const c = cellOf(e);
    if (!c) return;
    e.preventDefault();
    const bar = +c.dataset.bar, on = !c.classList.contains('sel'), m = box._merge;
    if (e.shiftKey && m.last !== null) {
      const [a, b] = [Math.min(m.last, bar), Math.max(m.last, bar)];
      for (const s of mergeBarStates(box) || []) if (s.bar >= a && s.bar <= b && s.state !== 'off' && s.state !== 'own') apply(s.bar, on);
    } else {
      apply(bar, on);
      paint = on;
    }
    m.last = bar;
    drawMergeBars(box);
  });
  box.addEventListener('pointerover', e => {
    if (paint === null || !(e.buttons & 1)) return;
    const c = cellOf(e);
    if (!c || c.classList.contains('sel') === paint) return;
    apply(+c.dataset.bar, paint);
    drawMergeBars(box);
  });
  const end = () => {
    if (paint === null) return;
    paint = null;
    box.dispatchEvent(new Event('change', { bubbles: true }));
  };
  document.addEventListener('pointerup', end);
  box.addEventListener('pointerup', e => {
    if (paint === null && cellOf(e)) box.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
// What the merge card holds, as a string — for "Editar info"'s unsaved-changes count.
function mergeStateKey(box) {
  const m = box._merge;
  return JSON.stringify([box.querySelector('[data-merge=empty]')?.checked,
    m && m.bars ? [...m.bars].sort((a, b) => a - b) : null]);
}
// {chart: {track, bars, only_empty}} from the pickers, {} for none — or a
// sentence when the choice cannot work (no track in that chart yet, or the
// chart's own track, or no bar left to take).
function readMergePickers(box, slotTrack) {
  const t = box.querySelector('[data-merge=track]');
  if (!t || t.value === '') return {};
  const kind = box.querySelector('[data-merge=into]').value;
  const slot = MERGE_SLOTS.find(([, k]) => k === kind)[0];
  const own = slotTrack(slot);
  if (own === '') return T('Para juntar, escolhe primeiro a pista do arranjo {arr}.', { arr: mergeSlotLabel(slot) });
  if (own === t.value) return T('A pista a juntar já é a do arranjo {arr}.', { arr: mergeSlotLabel(slot) });
  const m = box._merge || { bars: null };
  const states = mergeBarStates(box);
  if (states && !states.some(s => s.state === 'sel'))
    return T('Nenhum compasso escolhido para juntar ao arranjo {arr}.', { arr: mergeSlotLabel(slot) });
  return { [kind]: { track: parseInt(t.value, 10),
    bars: m.bars === null ? null : [...m.bars].sort((a, b) => a - b),
    only_empty: !!box.querySelector('[data-merge=empty]')?.checked } };
}

// Step 1's answer — from an uploaded file (/gp/inspect) or a tab built from
// Songsterr (/songsterr/import), which answers in the same shape.
function applyInspectResult(b) {
  gpToken = b.gp_token;
  wzGpHasLyrics = !!b.has_lyrics;
  wzEstimatedBars = b.estimated_bars || {};
  const form = document.getElementById('gpJobForm');
  document.getElementById('gpMeta').textContent =
    T('{title} — {artist} · {tempo} BPM · letra no GP: {lyrics}', {
      title: b.title || T('(sem título)'), artist: b.artist || T('(sem banda)'),
      tempo: b.tempo, lyrics: b.has_lyrics ? T('sim') : T('não'),
    });
  for (const name of ['lead_track', 'rhythm_track', 'combo_track', 'alt_lead_track', 'alt_rhythm_track']) {
    const sel = form.querySelector(`select[name=${name}]`);
    sel.innerHTML = '<option value="">—</option>' + b.tracks
      .filter(t => !t.is_percussion && t.string_count === 6)
      .map(t => `<option value="${t.index}">${t.index}: ${esc(t.name)}</option>`).join('');
  }
  // A Bass chart is made from a 4- or 5-string track (a 5-string folds onto 4).
  const bassTracks = (b.tracks || []).filter(t => !t.is_percussion && isBassTrackStrings(t.string_count));
  const bassSel = form.querySelector('select[name=bass_track]');
  bassSel.innerHTML = '<option value="">—</option>' + bassTracks
    .map(t => `<option value="${t.index}">${t.index}: ${esc(t.name)}</option>`).join('');
  // Auto-assign the first eligible track to Lead so step 2 has a sensible default,
  // and the bass the way the server would pick it (named "bass", else the only one).
  const firstTrack = (b.tracks || []).find(t => !t.is_percussion && t.string_count === 6);
  if (firstTrack) form.querySelector('select[name=lead_track]').value = String(firstTrack.index);
  const bassPick = bassTracks.find(t => /bass|baixo/i.test(t.name)) || (bassTracks.length === 1 ? bassTracks[0] : null);
  if (bassPick) bassSel.value = String(bassPick.index);
  renderMergePickers(document.getElementById('wzMerge'), b.tracks, {},
    { barsUrl: `/gp/bars?gp_token=${encodeURIComponent(b.gp_token)}`, slotTrack: wizardSlotTrack });
  if (b.title) form.querySelector('input[name=title]').value = b.title;
  if (b.artist) form.querySelector('input[name=artist]').value = b.artist;
  if (b.album) form.querySelector('input[name=album]').value = b.album;
  // Where the file came from when RockForge made it, and what that could not carry.
  const note = document.getElementById('gpImportNote');
  const noteParts = [];
  if (b.pdf_files && b.pdf_files.length) {
    noteParts.push(T('Convertido para Guitar Pro a partir de: {files}. Confere as notas e o ritmo na partitura.',
      { files: b.pdf_files.join(', ') }));
  }
  if (b.import_warnings && b.import_warnings.length) {
    noteParts.push(T('Avisos da conversão: {warnings}', { warnings: b.import_warnings.join('; ') }));
  }
  if (b.pdf_files && b.pdf_files.length) {
    // A tab that does not print its tuning is read as standard (GitHub issue #13).
    const tunings = (b.tracks || []).filter(t => !t.is_percussion && t.tuning_midi && t.tuning_midi.length)
      .map(t => `${t.name}: ${t.tuning_midi.map(m => NOTE_NAMES[m % 12]).join(' ')}`);
    if (tunings.length) {
      noteParts.push(T('Afinação lida: {tunings}. Se não for a da música, muda-a em Editar info depois de criar o projeto (há afinações abertas e uma personalizada).',
        { tunings: tunings.join(' · ') }));
    }
  }
  note.textContent = noteParts.join(' ');
  note.hidden = !noteParts.length;
  // Synced to an audio track in Guitar Pro 8: the file itself says where bar 1
  // is in that audio, so offer the exact value instead of asking for a guess.
  const embeddedRow = document.getElementById('gpEmbeddedAudioRow');
  embeddedRow.hidden = !b.embedded_audio;
  document.getElementById('useEmbeddedAudio').checked = !!b.embedded_audio;
  document.getElementById('gpEmbeddedAudioInfo').textContent = b.embedded_audio
    ? `(${b.embedded_audio.name}, ${(b.embedded_audio.size_bytes / 1048576).toFixed(1)} MB)` : '';
  applyEmbeddedAudioChoice();
  // The audio GP8 was synced to, when it is not inside the file: a YouTube
  // video (fetched like a Songsterr video) or a file elsewhere on the disk.
  if (b.backing_youtube_url && !b.embedded_audio) {
    document.getElementById('ytLink').value = b.backing_youtube_url;
    document.getElementById('ytBlock').open = true;
    downloadYtAudio();
  }
  const syncHint = document.getElementById('gpSyncHint');
  const where = b.embedded_audio
    ? (b.backing_disabled ? ' ' + T('A faixa de áudio está desligada no Guitar Pro, mas é o áudio com que o ficheiro foi sincronizado, por isso é usado.') : '')
    : b.backing_youtube_url
      ? ' ' + T('No Guitar Pro o áudio é o deste vídeo do YouTube ({url}) — estou a descarregá-lo em "Não tens o áudio?".', { url: b.backing_youtube_url })
      : b.backing_external_path
        ? ' ' + T('O áudio não vem dentro do ficheiro: o Guitar Pro usa «{path}». Carrega esse ficheiro abaixo.', { path: b.backing_external_path })
        : '';
  if (b.sync_start_s != null) {
    form.querySelector('input[name=offset_s]').value = b.sync_start_s.toFixed(3);
    const bar1 = b.sync_start_s >= 0
      ? T('começa em {s} s desse áudio', { s: b.sync_start_s.toFixed(3) })
      : T('começa {s} s antes de esse áudio começar', { s: (-b.sync_start_s).toFixed(3) });
    syncHint.textContent = T('Este ficheiro foi sincronizado com o áudio no Guitar Pro 8 — o compasso 1 {bar1}.', { bar1 }) + ' ' +
      (b.embedded_audio
        ? T('Com o áudio do ficheiro GP (acima) o valor já está certo e as notas seguem o tempo variável do GP.')
        : T('Se a gravação que carregas é esse mesmo ficheiro de áudio, o valor já está certo e as notas seguem o tempo variável do GP.')) +
      where;
    syncHint.hidden = false;
  } else {
    syncHint.textContent = where.trim();
    syncHint.hidden = !where;
  }
  setWizardStep(2);  // advance the wizard now that inspection succeeded
}

// "… ou importa a tab do Songsterr": the tab is rebuilt as a GP5 on the server
// and the wizard continues exactly as with an uploaded file. The same link
// then feeds step 3's Songsterr bar times — the tab and the times come from the
// same song, which is what makes measure N the same in both.
let songsterrImported = false;
// When Songsterr asks for its "are you a person" check, the server opens a
// Songsterr window and waits there (infrastructure/songsterr_browser.py); a
// request still running after a few seconds says so.
function songsterrCheckHint(info) {
  return setTimeout(() => {
    info.textContent += ' ' + T('Se o Songsterr pedir uma verificação de que és uma pessoa, abre-se uma janela do Songsterr: faz a verificação lá e isto continua sozinho.');
  }, 4000);
}
async function importSongsterrTab() {
  const link = document.getElementById('songsterrImportLink').value.trim();
  const info = document.getElementById('songsterrImportInfo');
  const btn = document.getElementById('songsterrImportBtn');
  if (!link) { toast(T('Cola o link da música no Songsterr.')); return; }
  btn.disabled = true;
  info.textContent = T('A descarregar a tab do Songsterr e a criar o ficheiro Guitar Pro…');
  const hint = songsterrCheckHint(info);
  let b;
  try {
    b = await getJSON('/songsterr/import', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ song: link }),
    });
  } catch (err) {
    info.textContent = T('Não consegui importar: {msg}', { msg: err.message });
    return;
  } finally {
    btn.disabled = false;
    clearTimeout(hint);
  }
  info.textContent = b.import_warnings && b.import_warnings.length
    ? T('Importada, com avisos: {warnings}.', { warnings: b.import_warnings.join('; ') }) : T('Tab importada.');
  songsterrImported = true;
  applyInspectResult(b);
  setSongsterrTab(b);
  // Step 3: the same song's per-measure times, ready to pick a video.
  document.getElementById('songsterrLink').value = link;
  document.getElementById('songsterrBlock').open = true;
  const found = await fetchSongsterrVideos();
  if (songsterrTab) {
    // The user's last choice; the video's audio is fetched only for that one,
    // so the whole song comes from one link. A failed fetch is not "no
    // videos": the block stays open with the error and the retry button.
    songsterrVideosFailed = !found;
    songsterrSyncMode = '';
    setSongsterrSyncMode(readSongsterrSyncPref());
  } else if (found) downloadYtAudio();
}
document.getElementById('songsterrImportBtn').addEventListener('click', importSongsterrTab);

async function importPdfTab(files) {
  const info = document.getElementById('pdfImportInfo');
  const next = document.getElementById('wizardNext');
  info.textContent = T('A converter em Guitar Pro (pode demorar, sobretudo com imagens)…');
  next.disabled = true;
  const body = new FormData();
  files.forEach(f => body.append('files', f));
  let b;
  try {
    b = await getJSON('/pdf/import', { method: 'POST', body });
  } catch (err) {
    info.textContent = T('Não consegui converter: {msg}', { msg: err.message });
    return;
  } finally {
    next.disabled = false;
  }
  info.textContent = T('Convertido.');
  if (songsterrImported) forgetSongsterrForNewFile();
  songsterrImported = false;
  applyInspectResult(b);
}
document.getElementById('songsterrImportLink').addEventListener('keydown', e => {
  // Inside step 1's form, Enter would submit the file inspect instead.
  if (e.key === 'Enter') { e.preventDefault(); importSongsterrTab(); }
});

document.getElementById('gpJobForm').addEventListener('submit', async e => {
  e.preventDefault();
  // Enter on an earlier step submits the shared form — treat it as "Seguinte"
  // so the job is only created from the final step.
  if (wizardStep < WIZARD_MAX) {
    if (validateWizardStep()) setWizardStep(wizardStep + 1);
    return;
  }
  // The form is `novalidate` because the browser's own check is silent here:
  // it refuses a bad field on an EARLIER (hidden) step without showing it, so
  // "Criar CDLC" just did nothing — a start time pre-filled with 3 decimals
  // against step="0.01" did exactly that. Take the user to the field instead.
  const bad = e.target.querySelector(':invalid');
  if (bad) {
    const pane = bad.closest('.wizard-pane');
    if (pane) setWizardStep(Number(pane.dataset.step));
    bad.reportValidity();
    return;
  }
  const f = new FormData(e.target);
  f.append('gp_token', gpToken);
  if (usingEmbeddedAudio()) { f.set('use_embedded_audio', 'true'); f.delete('audio'); }
  else {
    f.set('use_embedded_audio', 'false');
    if (ytAudio) { f.set('audio_token', ytAudio.token); f.delete('audio'); }
  }
  f.delete('songsterr_sync');
  const barTimes = wizardBarTimes();
  if (barTimes) {
    f.set('bar_times', JSON.stringify(barTimes.times));
    f.set('bar_times_source', barTimes.source);
    // A video's marks only (the tab's own tempo map is exact): GitHub issue #26.
    if (barTimes.source.startsWith('songsterr:') && document.getElementById('songsterrSmooth').checked)
      f.set('smooth_bar_times', 'true');
  }
  // Unchecked checkboxes are not sent; set the value explicitly so "off" sticks.
  f.set('import_mutes', e.target.querySelector('input[name=import_mutes]').checked);
  if (Object.keys(wzEstimatedBars).length) f.set('estimated_bars', JSON.stringify(wzEstimatedBars));
  const merge = readMergePickers(document.getElementById('wzMerge'), wizardSlotTrack);
  if (typeof merge === 'string') { setWizardStep(2); toast(merge); return; }
  if (Object.keys(merge).length) f.set('merge_tracks', JSON.stringify(merge));
  // The picked card's image never loaded: its cover is not there to download.
  const picked = wzAlbumCandidates[wzAlbumPick];
  if (picked && picked.cover_broken) f.delete('cover_url');
  const video = wizardYoutubeVideo();
  if (video) f.set('youtube_video', video);
  const b = await fetchOrToast('/jobs/gp', { method: 'POST', body: f });
  if (!b) return;
  // The cover is downloaded while the job is created; a failure there must
  // not lose the project, so it is reported here instead.
  if (f.get('cover_url') && !b.cover_art)
    toast(T('Projeto criado, mas não consegui descarregar a capa — escolhe outra na página Capa.'));
  else toast(T('Projeto criado.'), 'ok');
  document.getElementById('newJobOverlay').hidden = true;  // created: nothing to lose
  selectJob(b.id);
});

refreshJobs();
setInterval(refreshJobs, 5000);

// Local single-user setups (start.bat): tell the API this tab is still open so
// it can shut itself (and the worker/Redis it launched) down once the tab is
// CLOSED. A backgrounded/minimised tab has its timers throttled/frozen, so we
// mark it hidden (Page Visibility) — the server then suspends the idle-kill and
// only a real close (/closing beacon) stops it. No-op if idle_shutdown_s unset.
function ping(hidden) {
  const url = '/heartbeat' + (hidden ? '?hidden=1' : '');
  // A hidden tab may be frozen mid-fetch — sendBeacon is delivered reliably.
  if (hidden) { try { if (navigator.sendBeacon(url)) return; } catch {} }
  fetch(url, { method: 'POST' }).catch(() => {});
}
setInterval(() => ping(document.hidden), 4000);
ping(false);
// Fire immediately on tab hide/show and on wake/bfcache-restore, so the server
// learns the tab's state right away instead of waiting for the next interval.
document.addEventListener('visibilitychange', () => ping(document.hidden));
addEventListener('pageshow', () => ping(false));
// On tab close/navigate, beacon /closing so the server shuts down in ~3s
// instead of waiting the full idle window. A refresh reloads and sends the
// heartbeat above within the grace, which cancels the pending shutdown.
addEventListener('pagehide', () => { try { navigator.sendBeacon('/closing'); } catch {} });

