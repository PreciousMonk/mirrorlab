export function renderRadarChart(axes, compareAxes = null, size = 340) {
  const cx = size / 2;
  const cy = size / 2;
  const maxR = size * 0.34;
  const count = axes.length;

  function pointFor(index, valuePct) {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / count;
    const r = (Math.max(0, Math.min(100, valuePct)) / 100) * maxR;
    return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r];
  }

  const rings = [25, 50, 75, 100].map((level) => {
    const pts = axes.map((_, i) => pointFor(i, level).map((n) => n.toFixed(1)).join(',')).join(' ');
    return `<polygon points="${pts}" fill="none" stroke="${level === 100 ? '#334155' : '#1e2636'}" stroke-width="1"/>`;
  }).join('');

  const spokes = axes.map((ax, i) => {
    const [x, y] = pointFor(i, 100);
    const [lx, ly] = pointFor(i, 124);
    const anchor = lx < cx - 10 ? 'end' : lx > cx + 10 ? 'start' : 'middle';
    const shortLabel = ax.label.length > 14 ? ax.label.replace('Cooperative ', '') : ax.label;
    return `
      <line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#1e2636" stroke-width="1"/>
      <text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="${anchor}" fill="#cbd5e1" font-size="11" font-family="system-ui, sans-serif" font-weight="600">${shortLabel}</text>`;
  }).join('');

  let comparePoly = '';
  if (compareAxes && compareAxes.length === count) {
    const cPts = compareAxes.map((ax, i) => pointFor(i, ax.score).map((n) => n.toFixed(1)).join(',')).join(' ');
    comparePoly = `<polygon points="${cPts}" fill="rgba(245,158,11,0.10)" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5 4"/>`;
  }

  const currPtsArr = axes.map((ax, i) => pointFor(i, ax.score));
  const currPts = currPtsArr.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const dots = currPtsArr.map(([x, y], i) => `
    <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="${axes[i].measured ? '#2dd4bf' : '#64748b'}" stroke="#0c0f14" stroke-width="1.5"/>`).join('');

  return `
    <svg class="radar-svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="6-axis decision profile radar chart">
      ${rings}
      ${spokes}
      ${comparePoly}
      <polygon points="${currPts}" fill="rgba(45,212,191,0.20)" stroke="#2dd4bf" stroke-width="2.4" stroke-linejoin="round"/>
      ${dots}
    </svg>`;
}

export function renderAxisSpectrum(axis, compareAxis = null) {
  const pct = Math.max(0, Math.min(100, axis.score));
  const delta = compareAxis ? axis.score - compareAxis.score : null;
  const deltaHtml = delta !== null && delta !== 0
    ? `<span class="axis-delta ${delta > 0 ? 'up' : 'down'}">${delta > 0 ? '+' : ''}${delta}</span>`
    : '';
  const compareMarker = compareAxis
    ? `<span class="spectrum-compare-dot" style="left:${Math.max(0, Math.min(100, compareAxis.score))}%" title="Previous session: ${compareAxis.score}"></span>`
    : '';

  return `
    <div class="spectrum-row">
      <div class="spectrum-head">
        <span class="spectrum-title">${axis.label} ${axis.measured ? '' : '<em class="unmeasured">(unmeasured)</em>'}</span>
        <span class="spectrum-score">${axis.score}/100 ${deltaHtml}</span>
      </div>
      <div class="spectrum-track">
        <div class="spectrum-mid"></div>
        ${compareMarker}
        <div class="spectrum-dot" style="left:${pct}%"></div>
      </div>
      <div class="spectrum-poles">
        <span>${axis.lowPole}</span>
        <span class="spectrum-summary">${axis.summary}</span>
        <span>${axis.highPole}</span>
      </div>
    </div>`;
}

export function renderExperimentGlyph(expId) {
  if (expId === 'balloon') {
    return `<svg viewBox="0 0 36 36" width="28" height="28" fill="none" aria-hidden="true">
      <ellipse cx="18" cy="14" rx="9" ry="11" stroke="currentColor" stroke-width="2"/>
      <path d="M18 25L16 28H20L18 25Z" fill="currentColor"/>
      <path d="M18 28C18 31 15 32 16 34" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
    </svg>`;
  }
  if (expId === 'bandit') {
    return `<svg viewBox="0 0 36 36" width="28" height="28" fill="none" aria-hidden="true">
      <rect x="4" y="9" width="12" height="18" rx="3" stroke="currentColor" stroke-width="2"/>
      <rect x="20" y="9" width="12" height="18" rx="3" stroke="currentColor" stroke-width="2"/>
      <circle cx="10" cy="18" r="2.2" fill="currentColor"/>
      <path d="M23 18H29M26 15V21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    </svg>`;
  }
  if (expId === 'sunkcost') {
    return `<svg viewBox="0 0 36 36" width="28" height="28" fill="none" aria-hidden="true">
      <path d="M5 27L13 18L20 22L31 10" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M25 10H31V16" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
  }
  if (expId === 'trust') {
    return `<svg viewBox="0 0 36 36" width="28" height="28" fill="none" aria-hidden="true">
      <circle cx="12" cy="13" r="4.5" stroke="currentColor" stroke-width="2"/>
      <circle cx="24" cy="13" r="4.5" stroke="currentColor" stroke-width="2"/>
      <path d="M6 26C6 22 9 20 12 20M30 26C30 22 27 20 24 20M12 24H24" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    </svg>`;
  }
  if (expId === 'signal') {
    return `<svg viewBox="0 0 36 36" width="28" height="28" fill="none" aria-hidden="true">
      <circle cx="18" cy="18" r="12" stroke="currentColor" stroke-width="2"/>
      <circle cx="18" cy="18" r="4.5" fill="currentColor"/>
      <path d="M18 2V6M18 30V34M2 18H6M30 18H34" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 36 36" width="28" height="28" fill="none" aria-hidden="true">
    <path d="M10 6H26M10 30H26M12 6C12 14 24 14 24 30M24 6C24 14 12 14 12 30" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
  </svg>`;
}
