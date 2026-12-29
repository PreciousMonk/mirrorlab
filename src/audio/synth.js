export class SoundLab {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuffer = null;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    const len = Math.floor(this.ctx.sampleRate * 0.35);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
  }

  setMuted(bool) {
    this.muted = Boolean(bool);
  }

  _ready() {
    if (this.muted) return false;
    if (!this.ctx) this.init();
    if (!this.ctx) return false;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  _tone({ type = 'sine', freq = 440, endFreq = null, duration = 0.12, gain = 0.08, delay = 0 }) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), now + duration);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  _noise({ duration = 0.14, gain = 0.1, freq = 1400, q = 1.0, delay = 0 }) {
    if (!this._ready() || !this.noiseBuffer) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  playClick() {
    this._tone({ type: 'triangle', freq: 520, endFreq: 420, duration: 0.045, gain: 0.04 });
  }

  playBalloonPump(pumpCount = 1) {
    const base = 190 + Math.min(pumpCount, 15) * 32;
    this._tone({ type: 'sine', freq: base, endFreq: base * 1.25, duration: 0.09, gain: 0.07 });
    this._noise({ duration: 0.06, gain: 0.025, freq: 900 + pumpCount * 120, q: 2.0 });
  }

  playBalloonPop() {
    this._noise({ duration: 0.22, gain: 0.18, freq: 650, q: 0.6 });
    this._tone({ type: 'sawtooth', freq: 180, endFreq: 40, duration: 0.18, gain: 0.12 });
  }

  playCashOut() {
    this._tone({ type: 'triangle', freq: 523.25, duration: 0.11, gain: 0.08 });
    this._tone({ type: 'triangle', freq: 659.25, duration: 0.14, gain: 0.08, delay: 0.06 });
    this._tone({ type: 'sine', freq: 783.99, duration: 0.18, gain: 0.07, delay: 0.12 });
  }

  playVaultOpen(highPayout = false) {
    if (highPayout) {
      this._tone({ type: 'triangle', freq: 440, endFreq: 660, duration: 0.12, gain: 0.07 });
      this._tone({ type: 'sine', freq: 880, duration: 0.16, gain: 0.06, delay: 0.05 });
    } else {
      this._tone({ type: 'triangle', freq: 310, endFreq: 240, duration: 0.13, gain: 0.06 });
    }
  }

  playStageFund() {
    this._tone({ type: 'sine', freq: 380, endFreq: 510, duration: 0.11, gain: 0.06 });
  }

  playWarning() {
    this._tone({ type: 'square', freq: 240, endFreq: 190, duration: 0.12, gain: 0.045 });
  }

  playSignalGo() {
    this._tone({ type: 'sine', freq: 660, endFreq: 760, duration: 0.07, gain: 0.06 });
  }

  playSignalError() {
    this._tone({ type: 'sawtooth', freq: 190, endFreq: 130, duration: 0.18, gain: 0.075 });
  }

  playTick() {
    this._tone({ type: 'sine', freq: 920, duration: 0.03, gain: 0.025 });
  }

  playComplete() {
    const chord = [392.0, 493.88, 587.33, 783.99];
    chord.forEach((f, i) => {
      this._tone({ type: 'triangle', freq: f, duration: 0.36, gain: 0.06, delay: i * 0.07 });
    });
  }
}
