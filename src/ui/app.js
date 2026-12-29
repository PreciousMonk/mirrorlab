import { EXPERIMENTS, MOOD_TAGS } from '../engine/experiments.js';
import { buildBlueprint, formatBlueprintMarkdown } from '../engine/profiler.js';
import { SoundLab } from '../audio/synth.js';
import { renderRadarChart, renderAxisSpectrum, renderExperimentGlyph } from './charts.js';
import { mountExperiment } from './experimentsUi.js';
import { mlIsNativeAndroid, mlShareOrDownload } from './nativeBridge.js';

const ML_STORAGE_KEY = 'mirrorlab_sessions_v1';

function loadLabStore() {
  try {
    const raw = localStorage.getItem(ML_STORAGE_KEY);
    if (!raw) return { muted: false, sessions: [] };
    const parsed = JSON.parse(raw);
    return {
      muted: Boolean(parsed.muted),
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
    };
  } catch {
    return { muted: false, sessions: [] };
  }
}

function saveLabStore(store) {
  try {
    localStorage.setItem(ML_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore quota or private-mode errors
  }
}

export function initMirrorLab() {
  const store = loadLabStore();
  const sound = new SoundLab();
  sound.setMuted(store.muted);

  const root = document.getElementById('app-root');
  let view = 'HOME'; // 'HOME' | 'EXPERIMENT' | 'BLUEPRINT' | 'HISTORY'
  let fullRunMode = false;
  let moodTag = 'Calm';
  let activeExpId = null;
  let sessionData = {};
  let activeBlueprint = null;
  let activeSessionId = null;
  let compareSessionId = '';
  let expCleanup = null;
  let lastToastTimer = null;

  function showToast(message) {
    let el = document.getElementById('ml-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ml-toast';
      el.className = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.remove('hidden');
    if (lastToastTimer) clearTimeout(lastToastTimer);
    lastToastTimer = window.setTimeout(() => el.classList.add('hidden'), 2400);
  }

  function unmountActiveExp() {
    if (typeof expCleanup === 'function') {
      expCleanup();
      expCleanup = null;
    }
  }

  function navigate(nextView) {
    unmountActiveExp();
    view = nextView;
    render();
  }

  window.__mirrorLabHandleBack = () => {
    if (view !== 'HOME') {
      navigate('HOME');
      return true;
    }
    return false;
  };

  function startExperiment(expId, isFullRun = false) {
    sound.init();
    sound.playClick();
    fullRunMode = isFullRun;
    activeExpId = expId;
    navigate('EXPERIMENT');
  }

  function startFullLab() {
    sessionData = {};
    activeBlueprint = null;
    activeSessionId = null;
    compareSessionId = '';
    startExperiment(EXPERIMENTS[0].id, true);
  }

  function finalizeBlueprint(autoSave = true) {
    const bp = buildBlueprint(sessionData, moodTag);
    const nowIso = new Date().toISOString();
    activeBlueprint = bp;
    if (autoSave) {
      const record = {
        id: `s-${Date.now()}`,
        timestamp: nowIso,
        moodTag,
        blueprint: bp,
      };
      activeSessionId = record.id;
      store.sessions.unshift(record);
      store.sessions = store.sessions.slice(0, 30);
      saveLabStore(store);
    }
    compareSessionId = '';
    navigate('BLUEPRINT');
  }

  function renderHeader() {
    const completedCount = Object.keys(sessionData).length;
    return `
      <header class="topbar">
        <button class="brand-btn" id="nav-home" type="button">
          <span class="brand-dot">ML</span>
          <span>
            <div class="brand-name">MIRRORLAB</div>
            <div class="brand-tag">100% Offline Behavioral Lab</div>
          </span>
        </button>
        <div class="nav-actions">
          <button class="nav-pill ${view === 'HOME' ? 'active' : ''}" id="nav-lab" type="button">Lab (${completedCount}/6)</button>
          ${completedCount > 0 || activeBlueprint
            ? `<button class="nav-pill ${view === 'BLUEPRINT' ? 'active' : ''}" id="nav-bp" type="button">Blueprint</button>`
            : ''}
          <button class="nav-pill ${view === 'HISTORY' ? 'active' : ''}" id="nav-hist" type="button">History (${store.sessions.length})</button>
          <button class="nav-pill ${!store.muted ? 'active' : ''}" id="btn-mute" type="button">${store.muted ? 'Audio: Off' : 'Audio: On'}</button>
        </div>
      </header>`;
  }

  function wireHeader() {
    root.querySelector('#nav-home')?.addEventListener('click', () => navigate('HOME'));
    root.querySelector('#nav-lab')?.addEventListener('click', () => navigate('HOME'));
    root.querySelector('#nav-bp')?.addEventListener('click', () => {
      if (!activeBlueprint && Object.keys(sessionData).length > 0) {
        activeBlueprint = buildBlueprint(sessionData, moodTag);
      }
      navigate('BLUEPRINT');
    });
    root.querySelector('#nav-hist')?.addEventListener('click', () => navigate('HISTORY'));
    root.querySelector('#btn-mute')?.addEventListener('click', () => {
      store.muted = !store.muted;
      sound.setMuted(store.muted);
      saveLabStore(store);
      render();
    });
  }

  function renderHome() {
    const doneKeys = Object.keys(sessionData);
    const moodHtml = MOOD_TAGS.map((m) => `
      <button class="mood-chip ${moodTag === m ? 'selected' : ''}" data-mood="${m}" type="button">${m}</button>`).join('');

    const cardsHtml = EXPERIMENTS.map((exp) => {
      const done = Boolean(sessionData[exp.id]);
      return `
        <button class="exp-hub-card ${done ? 'done' : ''}" data-exp="${exp.id}" type="button">
          <div class="exp-hub-top">
            ${renderExperimentGlyph(exp.id)}
            <span class="${done ? 'exp-done-dot' : 'exp-num'}">${done ? 'DONE ✓' : `${exp.num} · ${exp.duration}`}</span>
          </div>
          <h3 class="exp-hub-title">${exp.title}</h3>
          <p class="exp-hub-sub">${exp.subtitle}</p>
        </button>`;
    }).join('');

    root.innerHTML = `
      ${renderHeader()}
      <section class="hero-card">
        <div class="hero-kicker">No questionnaires · Real behavior only</div>
        <h1 class="hero-title">See how you actually decide when money, odds, and seconds are on the line.</h1>
        <p class="hero-sub">Six short, grounded behavioral experiments inspired by cognitive science — risk pumping, shifting rewards, sunk-cost traps, repeated trust, impulse braking, and real-time waiting. Everything runs locally on your machine with zero tracking.</p>
        <div class="mood-row">
          <span class="mood-label">Current state:</span>
          ${moodHtml}
        </div>
        <div class="hero-ctas">
          <button class="btn-primary" id="btn-start-full" type="button">Start Full 6-Experiment Lab (~5 min)</button>
          ${doneKeys.length > 0
            ? `<button class="btn-secondary" id="btn-view-current" type="button">Build Blueprint (${doneKeys.length}/6 done)</button>`
            : ''}
          ${store.sessions.length > 0
            ? `<button class="btn-secondary" id="btn-open-history" type="button">Past Sessions (${store.sessions.length})</button>`
            : ''}
        </div>
      </section>
      <section class="exp-grid" aria-label="Experiments">${cardsHtml}</section>`;

    wireHeader();
    root.querySelectorAll('.mood-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        moodTag = btn.dataset.mood;
        sound.playClick();
        render();
      });
    });
    root.querySelector('#btn-start-full')?.addEventListener('click', startFullLab);
    root.querySelector('#btn-view-current')?.addEventListener('click', () => finalizeBlueprint(doneKeys.length >= 6));
    root.querySelector('#btn-open-history')?.addEventListener('click', () => navigate('HISTORY'));
    root.querySelectorAll('.exp-hub-card').forEach((btn) => {
      btn.addEventListener('click', () => startExperiment(btn.dataset.exp, false));
    });
  }

  function renderExperiment() {
    const expIdx = EXPERIMENTS.findIndex((e) => e.id === activeExpId);
    const exp = EXPERIMENTS[expIdx] || EXPERIMENTS[0];
    const segs = EXPERIMENTS.map((e, i) => {
      const cls = i === expIdx ? 'current' : sessionData[e.id] ? 'done' : '';
      return `<div class="step-seg ${cls}" title="${e.title}"></div>`;
    }).join('');

    root.innerHTML = `
      ${renderHeader()}
      <div class="stage-shell">
        <div class="stepper" aria-label="Progress">${segs}</div>
        <section class="stage-card">
          <div class="stage-head">
            <div>
              <div class="hero-kicker">Experiment ${exp.num} / 06 · ${exp.duration}</div>
              <h2 class="stage-title">${exp.title}</h2>
              <p class="stage-brief">${exp.briefing}</p>
            </div>
            <button class="nav-pill" id="btn-exit-exp" type="button">Exit to Hub</button>
          </div>
          <div id="exp-mount"></div>
        </section>
      </div>`;

    wireHeader();
    root.querySelector('#btn-exit-exp')?.addEventListener('click', () => navigate('HOME'));

    const mountEl = root.querySelector('#exp-mount');
    expCleanup = mountExperiment(exp.id, mountEl, {
      sound,
      onComplete: (payload) => {
        sessionData[exp.id] = payload;
        unmountActiveExp();

        if (fullRunMode && expIdx + 1 < EXPERIMENTS.length) {
          activeExpId = EXPERIMENTS[expIdx + 1].id;
          render();
        } else if (fullRunMode) {
          finalizeBlueprint(true);
        } else {
          const allDone = Object.keys(sessionData).length === EXPERIMENTS.length;
          finalizeBlueprint(allDone);
        }
      },
    });
  }

  function renderBlueprint() {
    const bp = activeBlueprint || buildBlueprint(sessionData, moodTag);
    const compareCandidates = store.sessions.filter((s) => s.id !== activeSessionId);
    const comparedRecord = compareCandidates.find((s) => s.id === compareSessionId) || null;
    const compareAxes = comparedRecord ? comparedRecord.blueprint.axes : null;

    const optionsHtml = compareCandidates.map((s) => {
      const label = `${s.timestamp.slice(0, 10)} · ${s.moodTag} · ${s.blueprint.archetype.title}`;
      return `<option value="${s.id}" ${s.id === compareSessionId ? 'selected' : ''}>${label}</option>`;
    }).join('');

    const spectrumHtml = bp.axes.map((ax, i) => renderAxisSpectrum(ax, compareAxes ? compareAxes[i] : null)).join('');
    const obsHtml = bp.observations.map((o) => `<div class="obs-item"><strong>${o.title}:</strong> ${o.text}</div>`).join('');
    const strHtml = bp.strengths.map((s) => `<li>${s}</li>`).join('');
    const blindHtml = bp.blindspots.map((b) => `<li>${b}</li>`).join('');
    const refHtml = bp.reflections.map((r) => `<div class="reflect-item">${r}</div>`).join('');

    root.innerHTML = `
      ${renderHeader()}
      <section class="blueprint-hero">
        <div style="display:flex;flex-direction:column;gap:12px">
          <div class="hero-kicker">Decision Blueprint · ${bp.completedCount}/6 Experiments · Mood: ${bp.moodTag}</div>
          <h1 class="hero-title">${bp.archetype.title}</h1>
          <p class="hero-sub">${bp.archetype.tagline}</p>
          <div class="hero-ctas" style="margin-top:6px">
            <button class="btn-primary" id="bp-copy-md" type="button">${mlIsNativeAndroid() ? 'Share Blueprint' : 'Copy Markdown'}</button>
            <button class="btn-secondary" id="bp-dl-json" type="button">${mlIsNativeAndroid() ? 'Share JSON' : 'Download JSON'}</button>
            <button class="btn-secondary" id="bp-home" type="button">${bp.completedCount < 6 ? 'Finish Remaining' : 'Run Again'}</button>
          </div>
          ${compareCandidates.length > 0
            ? `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:4px">
                 <label for="compare-picker" class="mood-label">Compare vs:</label>
                 <select id="compare-picker" class="compare-select">
                   <option value="">None</option>
                   ${optionsHtml}
                 </select>
               </div>`
            : ''}
        </div>
        <div class="radar-wrap">
          ${renderRadarChart(bp.axes, compareAxes, 340)}
          <div class="radar-legend">
            <span><i class="legend-swatch" style="background:#2dd4bf"></i>This session</span>
            ${compareAxes ? `<span><i class="legend-swatch" style="background:#f59e0b"></i>${comparedRecord.timestamp.slice(0, 10)} (${comparedRecord.moodTag})</span>` : ''}
          </div>
        </div>
      </section>

      <section class="panel-card">
        <h2 class="panel-title">6-Axis Behavioral Spectrum</h2>
        <div class="spectrum-list">${spectrumHtml}</div>
      </section>

      <div class="two-col">
        <section class="panel-card">
          <h2 class="panel-title">Strengths Observed</h2>
          <ul class="clean-list">${strHtml}</ul>
        </section>
        <section class="panel-card">
          <h2 class="panel-title" style="color:var(--amber)">Honest Watch-Outs</h2>
          <ul class="clean-list">${blindHtml}</ul>
        </section>
      </div>

      <section class="panel-card">
        <h2 class="panel-title">Evidence From Your Actions</h2>
        <div style="display:flex;flex-direction:column;gap:8px">${obsHtml || '<div class="muted-small">Complete experiments to populate observations.</div>'}</div>
      </section>

      <section class="panel-card">
        <h2 class="panel-title" style="color:var(--violet)">Questions Worth Sitting With</h2>
        <div style="display:flex;flex-direction:column;gap:8px">${refHtml}</div>
      </section>`;

    wireHeader();
    root.querySelector('#bp-home')?.addEventListener('click', () => navigate('HOME'));
    root.querySelector('#compare-picker')?.addEventListener('change', (e) => {
      compareSessionId = e.target.value;
      render();
    });
    root.querySelector('#bp-copy-md')?.addEventListener('click', async () => {
      const md = formatBlueprintMarkdown(bp, new Date().toISOString(), bp.moodTag);
      if (mlIsNativeAndroid()) {
        const mode = mlShareOrDownload('MIRRORLAB Decision Blueprint', md, `mirrorlab-blueprint-${new Date().toISOString().slice(0, 10)}.md`, 'text/markdown');
        showToast(mode === 'shared' ? 'Opened Android Share Sheet.' : 'Saved Markdown blueprint.');
        return;
      }
      try {
        await navigator.clipboard.writeText(md);
        showToast('Copied Markdown blueprint to clipboard.');
      } catch {
        const ta = document.createElement('textarea');
        ta.value = md;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        showToast('Copied Markdown blueprint.');
      }
    });
    root.querySelector('#bp-dl-json')?.addEventListener('click', () => {
      const payload = JSON.stringify({ exportedAt: new Date().toISOString(), blueprint: bp }, null, 2);
      const mode = mlShareOrDownload(
        'MIRRORLAB JSON Export',
        payload,
        `mirrorlab-blueprint-${new Date().toISOString().slice(0, 10)}.json`,
        'application/json',
      );
      showToast(mode === 'shared' ? 'Opened Android Share Sheet.' : 'Downloaded JSON blueprint.');
    });
  }

  function renderHistory() {
    const rowsHtml = store.sessions.map((s) => `
      <div class="history-row">
        <div>
          <div style="font-weight:800">${s.blueprint.archetype.title} <span class="muted-small">· ${s.moodTag}</span></div>
          <div class="muted-small">${s.timestamp.replace('T', ' ').slice(0, 16)} · ${s.blueprint.completedCount}/6 experiments</div>
        </div>
        <div style="display:flex;gap:8px">
          <button class="btn-secondary" data-open="${s.id}" type="button">View</button>
          <button class="btn-danger" data-del="${s.id}" type="button">Delete</button>
        </div>
      </div>`).join('');

    root.innerHTML = `
      ${renderHeader()}
      <section class="panel-card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
          <h2 class="panel-title">Saved Sessions (Local Only)</h2>
          <button class="btn-primary" id="hist-new" type="button">New Full Lab</button>
        </div>
        <div class="history-list">
          ${rowsHtml || '<p class="hero-sub">No completed sessions saved yet. Complete a full 6-experiment lab to store a snapshot and compare over time.</p>'}
        </div>
      </section>`;

    wireHeader();
    root.querySelector('#hist-new')?.addEventListener('click', startFullLab);
    root.querySelectorAll('button[data-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rec = store.sessions.find((s) => s.id === btn.dataset.open);
        if (!rec) return;
        activeBlueprint = rec.blueprint;
        activeSessionId = rec.id;
        compareSessionId = '';
        navigate('BLUEPRINT');
      });
    });
    root.querySelectorAll('button[data-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        store.sessions = store.sessions.filter((s) => s.id !== btn.dataset.del);
        saveLabStore(store);
        if (activeSessionId === btn.dataset.del) {
          activeSessionId = null;
          activeBlueprint = null;
        }
        render();
      });
    });
  }

  function render() {
    if (view === 'HOME') renderHome();
    else if (view === 'EXPERIMENT') renderExperiment();
    else if (view === 'BLUEPRINT') renderBlueprint();
    else renderHistory();
  }

  render();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initMirrorLab);
} else {
  initMirrorLab();
}
