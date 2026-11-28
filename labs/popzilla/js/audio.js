/**
 * The Audio & Haptics Bucket System
 * - 5-bus Web Audio mixing graph -> masterGain -> DynamicsCompressorNode -> destination
 * - Silent 1-sample buffer priming on user gesture (fixes Android Chrome first-play delay)
 * - 6 sound buckets (Pop, Ball Voices, Master Ball, Mistake/Swarm, Split Event, UI/Feedback)
 * - Ducking on Master Ball lines (popGain -40%)
 * - Android haptic vocabulary with feature detection, user toggle, and high-combo throttling
 */

const HAPTIC_PATTERNS = {
  tap: [8],
  double: [6, 20, 6],
  heavy: [25],
  rumble: [15, 30, 15, 30, 15],
  shatter: [10, 10, 10, 10, 10, 10, 10],
  error: [40, 20, 40],
  success: [10, 30, 10, 30, 20],
  swarm: [5, 15, 5, 15, 5, 15, 5],
};

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.compressor = null;
    this.masterGain = null;
    this.buses = {};
    this.buffers = {};
    this.muted = false;
    this.hapticsEnabled = true;
    this.canVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
    this.initialized = false;
    this.initPromise = null;
    this.popHapticCount = 0;
    this.duckTimeout = null;
  }

  async init() {
    if (this.initPromise) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.initPromise;
    }

    this.initPromise = (async () => {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      this.ctx.resume().catch(() => {});

      // Prime with a silent 1-sample buffer (fixes Android Chrome's first-play delay)
      try {
        const primeBuf = this.ctx.createBuffer(1, 1, 22050);
        const primeSrc = this.ctx.createBufferSource();
        primeSrc.buffer = primeBuf;
        primeSrc.connect(this.ctx.destination);
        primeSrc.start(0);
      } catch {
        // ignore
      }

      // DynamicsCompressorNode prevents clipping when 10 pops fire during swarm collapse
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -18;
      this.compressor.knee.value = 12;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.15;
      this.compressor.connect(this.ctx.destination);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.82;
      this.masterGain.connect(this.compressor);

      // 5 mixing buses
      this.buses.pop = this._makeBus(1.0);
      this.buses.voice = this._makeBus(0.3); // quiet texture for ball vocalizations
      this.buses.mb = this._makeBus(1.05);
      this.buses.swarm = this._makeBus(0.92);
      this.buses.ui = this._makeBus(0.78);

      await this._prerenderBuffers();
      this.initialized = true;
    })();

    return this.initPromise;
  }

  _makeBus(gainVal) {
    const g = this.ctx.createGain();
    g.gain.value = gainVal;
    g.connect(this.masterGain);
    return g;
  }

  onHide() {
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
    if (this.canVibrate) {
      try {
        navigator.vibrate(0);
      } catch {
        // ignore
      }
    }
  }

  onShow() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(mute) {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.82, this.ctx.currentTime, 0.015);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setHapticsEnabled(enabled) {
    this.hapticsEnabled = enabled;
    if (!enabled && this.canVibrate) {
      try {
        navigator.vibrate(0);
      } catch {
        // ignore
      }
    }
  }

  toggleHaptics() {
    this.setHapticsEnabled(!this.hapticsEnabled);
    return this.hapticsEnabled;
  }

  haptic(keyOrPattern = 'tap') {
    if (!this.hapticsEnabled || !this.canVibrate) return;
    const pattern = typeof keyOrPattern === 'string' ? HAPTIC_PATTERNS[keyOrPattern] || [8] : keyOrPattern;
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore on unsupported browsers
    }
  }

  popHaptic(combo = 0) {
    this.popHapticCount += 1;
    // Throttle at high combo so rapid popping doesn't become a continuous buzz
    if (combo < 10 || this.popHapticCount % 3 === 0) {
      this.haptic(combo < 5 ? 'tap' : 'double');
    }
  }

  duckForTaunt(durationMs = 1800) {
    if (!this.ctx || !this.buses.pop) return;
    const now = this.ctx.currentTime;
    this.buses.pop.gain.setTargetAtTime(0.6, now, 0.05);
    if (this.buses.mb) this.buses.mb.gain.setTargetAtTime(1.25, now, 0.05);
    if (this.duckTimeout) clearTimeout(this.duckTimeout);
    this.duckTimeout = setTimeout(() => {
      if (this.ctx && this.buses.pop) {
        this.buses.pop.gain.setTargetAtTime(1.0, this.ctx.currentTime, 0.1);
      }
      if (this.ctx && this.buses.mb) {
        this.buses.mb.gain.setTargetAtTime(1.05, this.ctx.currentTime, 0.1);
      }
    }, durationMs);
  }

  async _prerenderBuffers() {
    const sr = this.ctx.sampleRate;

    // --- BUCKET A: THE POP ---
    this.buffers.popTransient = await this._render(0.022, sr, (off, dest) => {
      this._addNoiseBurst(off, dest, 0.014, 2500, 0.5);
    });

    // pop_soft (combo 0-4): low, round, gentle bloop
    this.buffers.popSoft = await this._render(0.11, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(200, 0);
      osc.frequency.exponentialRampToValueAtTime(540, 0.032);
      osc.frequency.exponentialRampToValueAtTime(170, 0.098);
      g.gain.setValueAtTime(0.01, 0);
      g.gain.linearRampToValueAtTime(0.76, 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, 0.1);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.105);
    });

    // pop_crisp (combo 5-14): brighter, shorter, snappier
    this.buffers.popCrisp = await this._render(0.085, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(290, 0);
      osc.frequency.exponentialRampToValueAtTime(860, 0.022);
      osc.frequency.exponentialRampToValueAtTime(240, 0.075);
      g.gain.setValueAtTime(0.01, 0);
      g.gain.linearRampToValueAtTime(0.72, 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, 0.078);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.08);
    });

    // pop_bright (combo 15+): high, tight, almost a "tick"
    this.buffers.popBright = await this._render(0.065, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(480, 0);
      osc.frequency.exponentialRampToValueAtTime(1280, 0.015);
      osc.frequency.exponentialRampToValueAtTime(380, 0.055);
      g.gain.setValueAtTime(0.01, 0);
      g.gain.linearRampToValueAtTime(0.7, 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, 0.058);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.06);
    });

    this.buffers.popTail = await this._render(0.24, sr, (off, dest) => {
      this._addNoiseBurst(off, dest, 0.22, 950, 0.12);
    });

    this.buffers.popSwarm = await this._render(0.055, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(680, 0);
      osc.frequency.exponentialRampToValueAtTime(1320, 0.042);
      g.gain.setValueAtTime(0.26, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.05);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.052);
    });

    this.buffers.squash = await this._render(0.055, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(195, 0);
      osc.frequency.exponentialRampToValueAtTime(125, 0.05);
      g.gain.setValueAtTime(0.22, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.052);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.054);
    });

    this.buffers.golden = await this._render(0.32, sr, (off, dest) => {
      [587.33, 880, 1174.66].forEach((freq, idx) => {
        const osc = off.createOscillator();
        const g = off.createGain();
        const t = idx * 0.032;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.34, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.25);
      });
    });

    // --- BUCKET B: BALL VOCALIZATIONS (low-passed at 4kHz) ---
    this.buffers.ballSpawn = await this._render(0.1, sr, (off, dest) => {
      const osc = off.createOscillator();
      const filter = off.createBiquadFilter();
      const lp = off.createBiquadFilter();
      const g = off.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, 0);
      osc.frequency.exponentialRampToValueAtTime(490, 0.065);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100, 0);
      filter.Q.value = 3;
      lp.type = 'lowpass';
      lp.frequency.value = 4000;
      g.gain.setValueAtTime(0.001, 0);
      g.gain.linearRampToValueAtTime(0.45, 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, 0.095);
      osc.connect(filter);
      filter.connect(lp);
      lp.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.098);
    });

    this.buffers.ballEep = await this._render(0.085, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(580, 0);
      osc.frequency.exponentialRampToValueAtTime(980, 0.045);
      osc.frequency.exponentialRampToValueAtTime(760, 0.075);
      g.gain.setValueAtTime(0.001, 0);
      g.gain.linearRampToValueAtTime(0.42, 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, 0.08);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.082);
    });

    this.buffers.ballGiggle = await this._render(0.14, sr, (off, dest) => {
      [0, 0.055].forEach((t, idx) => {
        const osc = off.createOscillator();
        const g = off.createGain();
        osc.type = 'triangle';
        const f = idx === 0 ? 520 : 620;
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.exponentialRampToValueAtTime(f * 1.25, t + 0.04);
        g.gain.setValueAtTime(0.36, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.054);
      });
    });

    this.buffers.ballIdle = await this._render(0.065, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(300, 0);
      osc.frequency.exponentialRampToValueAtTime(360, 0.03);
      osc.frequency.exponentialRampToValueAtTime(290, 0.06);
      g.gain.setValueAtTime(0.2, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.062);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.064);
    });

    // ball_flee: panicked "no no no" 150ms blip before expiring (4kHz low-pass)
    this.buffers.ballFlee = await this._render(0.155, sr, (off, dest) => {
      const lp = off.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 4000;
      lp.connect(dest);
      [0, 0.048, 0.096].forEach((t, i) => {
        const osc = off.createOscillator();
        const g = off.createGain();
        osc.type = 'triangle';
        const f = 620 + i * 95;
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.exponentialRampToValueAtTime(f * 0.78, t + 0.04);
        g.gain.setValueAtTime(0.32, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.044);
        osc.connect(g);
        g.connect(lp);
        osc.start(t);
        osc.stop(t + 0.046);
      });
    });

    this.buffers.ballPlop = await this._render(0.14, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, 0);
      osc.frequency.exponentialRampToValueAtTime(190, 0.05);
      osc.frequency.exponentialRampToValueAtTime(520, 0.11);
      g.gain.setValueAtTime(0.34, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.13);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.135);
    });

    // --- BUCKET C: MASTER BALL VOICE ---
    this.buffers.curtainBass = await this._render(0.95, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(82, 0);
      osc.frequency.exponentialRampToValueAtTime(56, 0.9);
      g.gain.setValueAtTime(0.01, 0);
      g.gain.linearRampToValueAtTime(0.42, 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, 0.92);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.94);
    });

    this.buffers.curtainRoll = await this._render(0.7, sr, (off, dest) => {
      this._addNoiseBurst(off, dest, 0.65, 240, 0.16);
    });

    this.buffers.gruntSmug = await this._render(0.24, sr, (off, dest) => {
      const shaper = off.createWaveShaper();
      shaper.curve = this._makeGritCurve(14);
      shaper.connect(dest);
      [0, 0.11].forEach((t, i) => {
        const osc = off.createOscillator();
        const g = off.createGain();
        osc.type = 'sawtooth';
        const filter = off.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 720;
        const f = i === 0 ? 210 : 165;
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.exponentialRampToValueAtTime(f * 0.85, t + 0.08);
        g.gain.setValueAtTime(0.24, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        osc.connect(filter);
        filter.connect(g);
        g.connect(shaper);
        osc.start(t);
        osc.stop(t + 0.095);
      });
    });

    this.buffers.mbLaugh = await this._render(0.4, sr, (off, dest) => {
      const shaper = off.createWaveShaper();
      shaper.curve = this._makeGritCurve(16);
      shaper.connect(dest);
      [0, 0.11, 0.22].forEach((t, i) => {
        const osc = off.createOscillator();
        const filter = off.createBiquadFilter();
        const g = off.createGain();
        osc.type = 'sawtooth';
        filter.type = 'bandpass';
        filter.frequency.value = 680;
        filter.Q.value = 2;
        const base = 240 - i * 18;
        osc.frequency.setValueAtTime(base, t);
        osc.frequency.exponentialRampToValueAtTime(base * 1.25, t + 0.04);
        osc.frequency.exponentialRampToValueAtTime(base * 0.82, t + 0.09);
        g.gain.setValueAtTime(0.25, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
        osc.connect(filter);
        filter.connect(g);
        g.connect(shaper);
        osc.start(t);
        osc.stop(t + 0.1);
      });
    });

    this.buffers.gruntTsk = await this._render(0.09, sr, (off, dest) => {
      this._addNoiseBurst(off, dest, 0.05, 4200, 0.36);
    });

    this.buffers.gruntPanic = await this._render(0.22, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, 0);
      osc.frequency.exponentialRampToValueAtTime(520, 0.19);
      g.gain.setValueAtTime(0.26, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.21);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.215);
    });

    this.buffers.gruntUhOh = await this._render(0.32, sr, (off, dest) => {
      [0, 0.14].forEach((t, i) => {
        const osc = off.createOscillator();
        const g = off.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(i === 0 ? 220 : 155, t);
        osc.frequency.exponentialRampToValueAtTime(i === 0 ? 205 : 132, t + 0.12);
        g.gain.setValueAtTime(0.3, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.15);
      });
    });

    this.buffers.gruntDefeat = await this._render(0.65, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sawtooth';
      const filter = off.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, 0);
      filter.frequency.exponentialRampToValueAtTime(220, 0.6);
      osc.frequency.setValueAtTime(320, 0);
      osc.frequency.exponentialRampToValueAtTime(85, 0.62);
      g.gain.setValueAtTime(0.28, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.63);
      osc.connect(filter);
      filter.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.64);
    });

    // --- BUCKET D & E: MISTAKE, SWARM & SPLIT ---
    this.buffers.boingFail = await this._render(0.42, sr, (off, dest) => {
      const osc = off.createOscillator();
      const lfo = off.createOscillator();
      const lfoGain = off.createGain();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280, 0);
      osc.frequency.exponentialRampToValueAtTime(110, 0.38);
      lfo.frequency.value = 26;
      lfoGain.gain.value = 48;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      g.gain.setValueAtTime(0.44, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.4);
      osc.connect(g);
      g.connect(dest);
      lfo.start(0);
      osc.start(0);
      lfo.stop(0.41);
      osc.stop(0.41);
    });

    this.buffers.laugh = await this._render(0.55, sr, (off, dest) => {
      [0, 0.12, 0.24, 0.36].forEach((t, i) => {
        const osc = off.createOscillator();
        const filter = off.createBiquadFilter();
        const g = off.createGain();
        osc.type = 'sawtooth';
        filter.type = 'bandpass';
        filter.frequency.value = 1250;
        filter.Q.value = 2.4;
        const base = 480 - i * 32;
        osc.frequency.setValueAtTime(base, t);
        osc.frequency.exponentialRampToValueAtTime(base * 1.38, t + 0.045);
        osc.frequency.exponentialRampToValueAtTime(base * 0.82, t + 0.095);
        g.gain.setValueAtTime(0.28, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
        osc.connect(filter);
        filter.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.105);
      });
    });

    this.buffers.swarmDropBoing = await this._render(0.18, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, 0);
      osc.frequency.exponentialRampToValueAtTime(280, 0.06);
      osc.frequency.exponentialRampToValueAtTime(420, 0.14);
      g.gain.setValueAtTime(0.32, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.17);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.175);
    });

    this.buffers.swarmHa = await this._render(0.14, sr, (off, dest) => {
      const osc = off.createOscillator();
      const filter = off.createBiquadFilter();
      const g = off.createGain();
      osc.type = 'sawtooth';
      filter.type = 'bandpass';
      filter.frequency.value = 1350;
      filter.Q.value = 2.5;
      osc.frequency.setValueAtTime(420, 0);
      osc.frequency.exponentialRampToValueAtTime(560, 0.045);
      osc.frequency.exponentialRampToValueAtTime(360, 0.11);
      g.gain.setValueAtTime(0.28, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.13);
      osc.connect(filter);
      filter.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.135);
    });

    this.buffers.typewriterClick = await this._render(0.018, sr, (off, dest) => {
      this._addNoiseBurst(off, dest, 0.014, 3400, 0.24);
    });

    this.buffers.bannerSlide = await this._render(0.16, sr, (off, dest) => {
      this._addNoiseBurst(off, dest, 0.14, 1400, 0.22);
    });

    this.buffers.childDeflate = await this._render(0.28, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sawtooth';
      const filter = off.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 950;
      osc.frequency.setValueAtTime(440, 0);
      osc.frequency.exponentialRampToValueAtTime(110, 0.26);
      g.gain.setValueAtTime(0.24, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.27);
      osc.connect(filter);
      filter.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.275);
    });

    this.buffers.sadSelfPop = await this._render(0.36, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320, 0);
      osc.frequency.exponentialRampToValueAtTime(130, 0.34);
      g.gain.setValueAtTime(0.26, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.35);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.355);
    });

    this.buffers.restraint = await this._render(0.26, sr, (off, dest) => {
      [659.25, 987.77].forEach((freq, i) => {
        const osc = off.createOscillator();
        const g = off.createGain();
        const t = i * 0.055;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.24, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.19);
      });
    });

    this.buffers.crack = await this._render(0.24, sr, (off, dest) => {
      this._addNoiseBurst(off, dest, 0.09, 2800, 0.68);
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(540, 0);
      osc.frequency.exponentialRampToValueAtTime(125, 0.2);
      g.gain.setValueAtTime(0.36, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.22);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.23);
    });

    this.buffers.release = await this._render(0.3, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, 0);
      osc.frequency.exponentialRampToValueAtTime(880, 0.18);
      g.gain.setValueAtTime(0.45, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.28);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.29);
    });

    this.buffers.silenceCue = await this._render(0.34, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(784, 0);
      osc.frequency.exponentialRampToValueAtTime(1174.66, 0.14);
      g.gain.setValueAtTime(0.42, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.32);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.33);
    });

    this.buffers.bossHit = await this._render(0.22, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(160, 0);
      osc.frequency.exponentialRampToValueAtTime(72, 0.18);
      g.gain.setValueAtTime(0.65, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.2);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.21);
      this._addNoiseBurst(off, dest, 0.06, 2600, 0.45);
    });

    this.buffers.bossDefeat = await this._render(1.1, sr, (off, dest) => {
      [261.63, 329.63, 392.0, 523.25].forEach((freq) => {
        const osc = off.createOscillator();
        const g = off.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, 0);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.5, 0.5);
        g.gain.setValueAtTime(0.01, 0);
        g.gain.linearRampToValueAtTime(0.24, 0.15);
        g.gain.exponentialRampToValueAtTime(0.001, 1.05);
        osc.connect(g);
        g.connect(dest);
        osc.start(0);
        osc.stop(1.08);
      });
    });

    this.buffers.splitRumble = await this._render(0.45, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sawtooth';
      const filter = off.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 180;
      osc.frequency.setValueAtTime(52, 0);
      osc.frequency.exponentialRampToValueAtTime(98, 0.42);
      g.gain.setValueAtTime(0.02, 0);
      g.gain.linearRampToValueAtTime(0.42, 0.28);
      g.gain.exponentialRampToValueAtTime(0.001, 0.44);
      osc.connect(filter);
      filter.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.445);
    });

    this.buffers.splitBlorp = await this._render(0.26, sr, (off, dest) => {
      const osc = off.createOscillator();
      const filter = off.createBiquadFilter();
      const g = off.createGain();
      osc.type = 'triangle';
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(320, 0);
      filter.frequency.exponentialRampToValueAtTime(1100, 0.14);
      filter.Q.value = 4;
      osc.frequency.setValueAtTime(140, 0);
      osc.frequency.exponentialRampToValueAtTime(390, 0.08);
      osc.frequency.exponentialRampToValueAtTime(110, 0.22);
      g.gain.setValueAtTime(0.5, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.25);
      osc.connect(filter);
      filter.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.255);
    });

    this.buffers.splitPip = await this._render(0.06, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(640, 0);
      osc.frequency.exponentialRampToValueAtTime(1240, 0.045);
      g.gain.setValueAtTime(0.22, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.055);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.058);
    });

    this.buffers.splitWhoosh = await this._render(0.42, sr, (off, dest) => {
      this._addNoiseBurst(off, dest, 0.38, 420, 0.32);
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(130, 0);
      osc.frequency.linearRampToValueAtTime(75, 0.36);
      g.gain.setValueAtTime(0.18, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.38);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.4);
    });

    this.buffers.splitClack = await this._render(0.16, sr, (off, dest) => {
      this._addNoiseBurst(off, dest, 0.04, 2100, 0.68);
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(280, 0);
      osc.frequency.exponentialRampToValueAtTime(85, 0.11);
      g.gain.setValueAtTime(0.58, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.14);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.15);
    });

    // --- BUCKET F: UI & FEEDBACK ---
    this.buffers.uiTap = await this._render(0.025, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(880, 0);
      osc.frequency.exponentialRampToValueAtTime(520, 0.02);
      g.gain.setValueAtTime(0.18, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.022);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.024);
    });

    this.buffers.scoreTick = await this._render(0.025, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1250, 0);
      g.gain.setValueAtTime(0.11, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.02);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.022);
    });

    this.buffers.milestone = await this._render(0.28, sr, (off, dest) => {
      [523.25, 659.25].forEach((freq, i) => {
        const osc = off.createOscillator();
        const g = off.createGain();
        const t = i * 0.05;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.24, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.21);
      });
    });

    this.buffers.phaseWhoosh = await this._render(0.4, sr, (off, dest) => {
      this._addNoiseBurst(off, dest, 0.34, 720, 0.24);
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(135, 0.06);
      osc.frequency.exponentialRampToValueAtTime(58, 0.36);
      g.gain.setValueAtTime(0.32, 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, 0.38);
      osc.connect(g);
      g.connect(dest);
      osc.start(0.06);
      osc.stop(0.39);
    });

    this.buffers.personalBest = await this._render(0.55, sr, (off, dest) => {
      [587.33, 783.99, 987.77, 1174.66].forEach((freq, i) => {
        const osc = off.createOscillator();
        const g = off.createGain();
        const t = i * 0.07;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.26, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.3);
      });
    });

    this.buffers.uiPause = await this._render(0.14, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(180, 0);
      osc.frequency.exponentialRampToValueAtTime(85, 0.12);
      g.gain.setValueAtTime(0.26, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.13);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.135);
    });

    this.buffers.uiResume = await this._render(0.12, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280, 0);
      osc.frequency.exponentialRampToValueAtTime(520, 0.09);
      g.gain.setValueAtTime(0.24, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.11);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.115);
    });

    // --- PHASE 1: TELL & RHYTHM GHOST ---
    this.buffers.tellCue = await this._render(0.095, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      const lp = off.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3400;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, 0);
      osc.frequency.exponentialRampToValueAtTime(760, 0.082);
      g.gain.setValueAtTime(0.005, 0);
      g.gain.linearRampToValueAtTime(0.18, 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, 0.09);
      osc.connect(lp);
      lp.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.092);
    });

    this.buffers.rhythmPulse = await this._render(0.12, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(60, 0);
      osc.frequency.exponentialRampToValueAtTime(42, 0.1);
      g.gain.setValueAtTime(0.004, 0);
      g.gain.linearRampToValueAtTime(0.16, 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, 0.11);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.115);
    });

    // --- PHASE 2: DECEPTIVE BALL FAMILIES ---
    this.buffers.splitPop = await this._render(0.18, sr, (off, dest) => {
      [
        { t: 0, f0: 420, f1: 760 },
        { t: 0.045, f0: 560, f1: 980 },
      ].forEach((n) => {
        const osc = off.createOscillator();
        const g = off.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n.f0, n.t);
        osc.frequency.exponentialRampToValueAtTime(n.f1, n.t + 0.09);
        g.gain.setValueAtTime(0.32, n.t);
        g.gain.exponentialRampToValueAtTime(0.001, n.t + 0.11);
        osc.connect(g);
        g.connect(dest);
        osc.start(n.t);
        osc.stop(n.t + 0.115);
      });
    });

    this.buffers.feintSwell = await this._render(0.18, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      const lp = off.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3200;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, 0);
      osc.frequency.exponentialRampToValueAtTime(610, 0.08);
      osc.frequency.exponentialRampToValueAtTime(280, 0.16);
      g.gain.setValueAtTime(0.01, 0);
      g.gain.linearRampToValueAtTime(0.24, 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, 0.17);
      osc.connect(lp);
      lp.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.175);
    });

    this.buffers.fuseTick = await this._render(0.075, sr, (off, dest) => {
      this._addNoiseBurst(off, dest, 0.055, 2400, 0.24);
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(980, 0);
      osc.frequency.exponentialRampToValueAtTime(480, 0.05);
      g.gain.setValueAtTime(0.22, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.06);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.065);
    });

    this.buffers.fuseDefuse = await this._render(0.28, sr, (off, dest) => {
      [587.3, 784.0, 1046.5].forEach((freq, i) => {
        const t = i * 0.042;
        const osc = off.createOscillator();
        const g = off.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.22, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.17);
      });
    });

    this.buffers.fuseBoom = await this._render(0.32, sr, (off, dest) => {
      this._addNoiseBurst(off, dest, 0.24, 520, 0.44);
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, 0);
      osc.frequency.exponentialRampToValueAtTime(42, 0.26);
      g.gain.setValueAtTime(0.45, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.29);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.3);
    });

    // --- PHASE 3: SPATIAL / POSITIONAL MIND GAMES ---
    this.buffers.wellSpawn = await this._render(0.24, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(160, 0);
      osc.frequency.exponentialRampToValueAtTime(320, 0.11);
      osc.frequency.exponentialRampToValueAtTime(210, 0.22);
      g.gain.setValueAtTime(0.01, 0);
      g.gain.linearRampToValueAtTime(0.22, 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, 0.23);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.235);
    });

    this.buffers.ratCornered = await this._render(0.13, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(680, 0);
      osc.frequency.exponentialRampToValueAtTime(1060, 0.05);
      osc.frequency.exponentialRampToValueAtTime(840, 0.11);
      g.gain.setValueAtTime(0.24, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.12);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.125);
    });

    // --- PHASE 4: BOSS & THREAT MULTIPLIERS ---
    this.buffers.echoChime = await this._render(0.24, sr, (off, dest) => {
      [523.25, 783.99, 1046.5].forEach((freq, i) => {
        const t = i * 0.036;
        const osc = off.createOscillator();
        const g = off.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.2, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.17);
      });
    });

    this.buffers.parasiteLatch = await this._render(0.16, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sawtooth';
      const lp = off.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1400;
      osc.frequency.setValueAtTime(240, 0);
      osc.frequency.exponentialRampToValueAtTime(140, 0.07);
      osc.frequency.exponentialRampToValueAtTime(320, 0.14);
      g.gain.setValueAtTime(0.2, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.15);
      osc.connect(lp);
      lp.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.155);
    });

    this.buffers.parasiteDrain = await this._render(0.13, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(210, 0);
      osc.frequency.exponentialRampToValueAtTime(92, 0.11);
      g.gain.setValueAtTime(0.22, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.12);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.125);
    });

    this.buffers.masterGlance = await this._render(0.08, sr, (off, dest) => {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(860, 0);
      osc.frequency.exponentialRampToValueAtTime(620, 0.065);
      g.gain.setValueAtTime(0.14, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.075);
      osc.connect(g);
      g.connect(dest);
      osc.start(0);
      osc.stop(0.078);
    });
  }

  async _render(duration, sampleRate, builder) {
    const length = Math.ceil(duration * sampleRate);
    const off = new OfflineAudioContext(1, length, sampleRate);
    builder(off, off.destination);
    return off.startRendering();
  }

  _makeGritCurve(amount = 14) {
    const n = 256;
    const curve = new Float32Array(n);
    const k = amount;
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
    }
    return curve;
  }

  _addNoiseBurst(off, dest, duration, cutoff, volume) {
    const bufferSize = Math.ceil(duration * off.sampleRate);
    const noiseBuf = off.createBuffer(1, bufferSize, off.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const src = off.createBufferSource();
    src.buffer = noiseBuf;
    const filter = off.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = cutoff;
    const gain = off.createGain();
    gain.gain.setValueAtTime(volume, 0);
    gain.gain.exponentialRampToValueAtTime(0.001, duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(0);
  }

  _play(name, busName = 'pop', playbackRate = 1, gainMul = 1) {
    if (!this.ctx || !this.buffers[name] || this.muted) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    const targetBus = this.buses[busName] || this.masterGain;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers[name];
    src.playbackRate.value = playbackRate;
    if (gainMul !== 1) {
      const g = this.ctx.createGain();
      g.gain.value = gainMul;
      src.connect(g);
      g.connect(targetBus);
    } else {
      src.connect(targetBus);
    }
    src.start(0);
  }

  // --- Bucket A: The Pop ---
  playPop(combo = 1) {
    const semitones = Math.min(Math.max(0, combo), 12);
    const jitter = 0.97 + Math.random() * 0.06; // ±3% non-negotiable jitter
    const bodyRate = Math.pow(2, semitones / 12) * jitter;
    const variant = combo < 5 ? 'popSoft' : combo < 15 ? 'popCrisp' : 'popBright';

    this._play('popTransient', 'pop', 1, 0.95);
    this._play(variant, 'pop', bodyRate, 1);
    this._play('popTail', 'pop', 0.95 + Math.random() * 0.1, 0.65);
  }

  playSwarmChildPop(pitchRate = 1) {
    this._play('popSwarm', 'swarm', pitchRate, 0.85);
  }

  playSquash() {
    this._play('squash', 'pop', 0.95 + Math.random() * 0.1, 0.55);
  }

  playGolden(combo = 1) {
    this.playPop(combo);
    this._play('golden', 'pop', 1, 0.95);
  }

  // --- Bucket B: Ball Vocalizations ---
  playTellCue(voicePitch = 1) {
    this._play('tellCue', 'voice', voicePitch, 0.72);
  }

  playRhythmPulse(gainMul = 0.55) {
    this._play('rhythmPulse', 'voice', 1, gainMul);
  }

  playBallSpawn(voicePitch = 1) {
    this._play('ballSpawn', 'voice', voicePitch, 0.9);
  }

  playBallApproach(isDanger, voicePitch = 1) {
    if (isDanger) {
      this._play('ballGiggle', 'voice', voicePitch, 0.95);
    } else {
      this._play('ballEep', 'voice', voicePitch, 0.95);
    }
  }

  playBallIdle(voicePitch = 1) {
    this._play('ballIdle', 'voice', voicePitch, 0.75);
  }

  playBallFlee(voicePitch = 1) {
    this._play('ballFlee', 'voice', voicePitch, 0.95);
  }

  playBallPlop() {
    this._play('ballPlop', 'pop', 1, 0.85);
  }

  // --- Bucket C: Master Ball Voice ---
  playCurtainBass() {
    this._play('curtainBass', 'mb', 1, 0.95);
  }

  playCurtainRoll() {
    this._play('curtainRoll', 'mb', 1, 0.75);
  }

  playTauntCue(soundType, durationMs = 1800) {
    this.duckForTaunt(durationMs);
    if (soundType === 'smug_chirp' || soundType === 'roast_snap') {
      this._play('gruntSmug', 'mb', 0.96 + Math.random() * 0.08, 0.9);
    } else if (soundType === 'low_hum' || soundType === 'yawn_sigh') {
      this._play('gruntTsk', 'mb', 0.92 + Math.random() * 0.16, 0.85);
    } else if (soundType === 'panic_tremolo' || soundType === 'nervous_squeak') {
      this._play('gruntPanic', 'mb', 0.96 + Math.random() * 0.1, 0.9);
    } else if (soundType === 'defeat_sigh') {
      this._play('gruntDefeat', 'mb', 1, 0.95);
    } else {
      this._play('gruntSmug', 'mb', 0.85, 0.75);
    }
  }

  playMasterUhOh() {
    this.duckForTaunt(1600);
    this._play('gruntUhOh', 'mb', 1, 0.92);
  }

  playMasterLaugh() {
    this.duckForTaunt(1600);
    this._play('mbLaugh', 'mb', 0.96 + Math.random() * 0.08, 0.95);
  }

  // --- Bucket D & E: Mistake, Swarm & Split ---
  playForbidden() {
    this._play('boingFail', 'swarm', 1, 1);
  }

  playLaugh() {
    this._play('laugh', 'swarm', 0.95 + Math.random() * 0.12, 0.88);
  }

  playSwarmDropBoing(index = 0) {
    const rates = [1.0, 0.84, 0.667];
    this._play('swarmDropBoing', 'swarm', rates[index % rates.length], 0.88);
  }

  playSwarmHa(pitch = 1) {
    this._play('swarmHa', 'swarm', pitch, 0.82);
  }

  playTypewriterClick() {
    this._play('typewriterClick', 'swarm', 0.94 + Math.random() * 0.14, 0.5);
  }

  playBannerSlide() {
    this._play('bannerSlide', 'swarm', 1, 0.72);
  }

  playChildDeflate(pitch = 1) {
    this._play('childDeflate', 'swarm', pitch, 0.8);
  }

  playSadSelfPop() {
    this._play('sadSelfPop', 'swarm', 1, 0.75);
  }

  playRestraint() {
    this._play('restraint', 'ui', 1, 0.85);
  }

  playCrack() {
    this._play('crack', 'swarm', 0.95 + Math.random() * 0.12, 0.95);
  }

  playRelease() {
    this._play('release', 'pop', 1, 0.95);
  }

  playSilenceCue() {
    this._play('silenceCue', 'ui', 1, 1);
  }

  playBossHit() {
    this._play('bossHit', 'mb', 0.95 + Math.random() * 0.12, 1);
  }

  playBossDefeat() {
    this._play('gruntDefeat', 'mb', 1, 0.95);
    this._play('bossDefeat', 'mb', 1, 1);
  }

  playSplitRumble() {
    this._play('splitRumble', 'mb', 1, 0.95);
  }

  playSplitBlorp() {
    this._play('splitBlorp', 'swarm', 1, 0.95);
  }

  playSplitPip(index = 0) {
    this._play('splitPip', 'swarm', 0.85 + index * 0.055, 0.72);
  }

  playSplitWhoosh() {
    this._play('splitWhoosh', 'swarm', 1, 0.92);
  }

  playSplitClack() {
    this._play('splitClack', 'swarm', 1, 1);
  }

  // --- Bucket F: UI & Feedback ---
  playUiTap() {
    this._play('uiTap', 'ui', 1, 0.85);
  }

  playScoreTick() {
    this._play('scoreTick', 'ui', 0.96 + Math.random() * 0.08, 0.75);
  }

  playComboMilestone(milestone) {
    // C5 -> E5 -> G5 -> C6
    const rate =
      milestone >= 30 ? 2.0 : milestone >= 20 ? 1.5 : milestone >= 10 ? 1.26 : 1.0;
    this._play('milestone', 'ui', rate, 0.9);
  }

  playPhaseTransition() {
    this._play('phaseWhoosh', 'ui', 1, 0.9);
  }

  playPersonalBest() {
    this._play('personalBest', 'ui', 1, 0.95);
  }

  playPause() {
    this._play('uiPause', 'ui', 1, 0.85);
  }

  playResume() {
    this._play('uiResume', 'ui', 1, 0.85);
  }

  // --- Phase 2: Deceptive Ball Families ---
  playSplitPop() {
    this._play('splitPop', 'pop', 0.96 + Math.random() * 0.08, 0.95);
  }

  playFeintSwell(pitch = 1) {
    this._play('feintSwell', 'voice', pitch, 0.88);
  }

  playFuseTick(step = 0) {
    this._play('fuseTick', 'ui', 1 + step * 0.12, 0.78);
  }

  playFuseDefuse() {
    this._play('fuseDefuse', 'ui', 1, 0.9);
  }

  playFuseBoom() {
    this._play('fuseBoom', 'swarm', 1, 0.95);
  }

  // --- Phase 3: Spatial / Positional Mind Games ---
  playWellSpawn() {
    this._play('wellSpawn', 'ui', 1, 0.72);
  }

  playRatCornered(pitch = 1) {
    this._play('ratCornered', 'voice', pitch, 0.9);
  }

  // --- Phase 4: Boss & Threat Multipliers ---
  playEchoChime() {
    this._play('echoChime', 'ui', 1, 0.92);
  }

  playParasiteLatch() {
    this._play('parasiteLatch', 'swarm', 1, 0.78);
  }

  playParasiteDrain() {
    this._play('parasiteDrain', 'swarm', 1, 0.68);
  }

  playMasterGlance() {
    this._play('masterGlance', 'mb', 1, 0.55);
  }
}

export const sound = new SoundEngine();
