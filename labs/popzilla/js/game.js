import { sound } from './audio.js?v=20261127f';
import { TauntDirector } from './taunts.js?v=20261127f';
import { MasterBall, drawBannerFace } from './masterBall.js?v=20261127f';
import {
  TargetBall,
  ChildBall,
  CHILD_VARIANTS,
  Particle,
  FloatingText,
  BossShard,
  SpawnTell,
  GravityWell,
} from './entities.js?v=20261127f';
import {
  loadStatsLocal,
  saveStatsLocal,
  syncRemoteStats,
  pushRemoteStats,
} from './storage.js?v=20261127f';

const SESSION_DURATION = 90; // 90-second Gauntlet
const COMBO_DECAY_WINDOW = 1.25; // seconds without a pop before combo decays by 1

const MODE_CONFIGS = [
  {
    id: 'gauntlet',
    title: 'GAUNTLET',
    quote: '"90 seconds. Try to impress me."',
    unlockPts: 0,
    lockedText: '',
  },
  {
    id: 'endurance',
    title: 'ENDURANCE',
    quote: '"You\'ll break. They always do."',
    unlockPts: 1000,
    lockedText: '1000 PTS',
    unlockLine: '"So you want to see how long you last? Masochist."',
  },
  {
    id: 'duel',
    title: 'DUEL',
    quote: '"Three rounds. No excuses."',
    unlockPts: 2000,
    lockedText: '2000 PTS',
    unlockLine: '"Fine. You\'ve earned the right to lose properly."',
  },
  {
    id: 'zen',
    title: 'ZEN',
    quote: '"...fine. If you need a break."',
    unlockPts: 0,
    lockedText: 'OPEN',
  },
];

const ENTER_CTAS = [
  'ENTER THE ARENA',
  "LET'S GET THIS OVER WITH",
  'TRY NOT TO EMBARRASS YOURSELF',
];

const PAUSE_LINES = [
  '"Taking a break? How disappointing."',
  '"Running away already?"',
  '"Go ahead. Catch your breath."',
];

const RESUME_LINES = [
  'Back so soon?',
  'I was starting to think you gave up.',
  'Ready to lose again?',
];

const BANNER_BANK = [
  { line: 'There it is.', mood: 'smug' }, // 1
  { line: 'Again? Bold.', mood: 'smug' }, // 2
  { line: 'Three times. THREE.', mood: 'smug' }, // 3
  { line: 'Are you even trying?', mood: 'smug' }, // 4
  { line: 'My grandmother is faster.', mood: 'smug' }, // 5
  { line: "I'm embarrassed for you.", mood: 'wince' }, // 6
  { line: 'This is painful to watch.', mood: 'smug' }, // 7
  { line: 'Should we call someone?', mood: 'smug' }, // 8
  { line: "I've seen enough.", mood: 'smug' }, // 9
  { line: 'Okay. This is a choice.', mood: 'wince' }, // 10+
];

const SPLIT_LINES = [
  'I made you a present.',
  'You looked bored.',
  'This is for your own good.',
  "Don't thank me.",
];

const SPLIT_GASLIGHT_LINES = ['Anyway.', 'Where were we?', 'You were saying?'];

class Game {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.shell = document.getElementById('game-shell');

    // HUD & Overlays
    this.scoreEl = document.getElementById('score-value');
    this.bestEl = document.getElementById('best-value');
    this.phasePillEl = document.getElementById('phase-pill');
    this.timerBarEl = document.getElementById('timer-bar');
    this.clockEl = document.getElementById('session-clock');
    this.modePipsEl = document.getElementById('mode-pips');
    this.comboWrapEl = document.getElementById('combo-wrap');
    this.comboEl = document.getElementById('combo-value');
    this.comboDecayBarEl = document.getElementById('combo-decay-bar');
    this.hapticBtn = document.getElementById('haptic-btn');
    this.muteBtn = document.getElementById('mute-btn');
    this.pauseBtn = document.getElementById('pause-btn');

    // Left-Center Vertical Score & Momentum Battery
    this.sideBatteryEl = document.getElementById('side-battery');
    this.sideBatteryFillEl = document.getElementById('side-battery-fill');
    this.sideBatteryDeltaEl = document.getElementById('side-battery-delta');
    this.sideScoreEl = document.getElementById('side-score-value');
    this.batteryLevel = 18;
    this.batteryDeltaTimer = 0;
    this.batteryCrashTimer = 0;
    this.gravityWell = null;
    this.wellCooldown = 8;
    this.pointerIdleTimer = 0;

    this.tauntBubbleEl = document.getElementById('taunt-bubble');
    this.tauntTextEl = document.getElementById('taunt-text');
    this.mockeryBannerEl = document.getElementById('mockery-banner');
    this.bannerFaceCanvas = document.getElementById('banner-face');
    this.bannerFaceCtx = this.bannerFaceCanvas.getContext('2d');
    this.bannerTextEl = document.getElementById('banner-text');
    this.bannerCountEl = document.getElementById('banner-count');
    this.swarmEscapePillEl = document.getElementById('swarm-escape-pill');
    this.swarmEscapeLeftEl = document.getElementById('swarm-escape-left');
    this.freezeOverlayEl = document.getElementById('freeze-overlay');
    this.freezeCountdownEl = document.getElementById('freeze-countdown');
    this.freezeSubEl = document.getElementById('freeze-sub');
    this.firstTapHintEl = document.getElementById('first-tap-hint');

    // Title & Mode Select
    this.titleOverlayEl = document.getElementById('title-overlay');
    this.modeCardsEl = document.getElementById('mode-cards');
    this.helpCardEl = document.getElementById('help-card');
    this.enterArenaBtn = document.getElementById('enter-arena-btn');
    this.titleBestEl = document.getElementById('title-best');
    this.titleStreakEl = document.getElementById('title-streak');
    this.titleHapticBtn = document.getElementById('title-haptic-btn');
    this.titleMuteBtn = document.getElementById('title-mute-btn');
    this.titleHelpBtn = document.getElementById('title-help-btn');

    // Pause Overlay
    this.pauseOverlayEl = document.getElementById('pause-overlay');
    this.pauseLineEl = document.getElementById('pause-line');
    this.resumeBtn = document.getElementById('resume-btn');
    this.quitBtn = document.getElementById('quit-btn');

    // Game Over Overlay
    this.gameoverEl = document.getElementById('gameover-overlay');
    this.endVerdictEl = document.getElementById('end-verdict');
    this.endBossLineEl = document.getElementById('end-boss-line');
    this.endScoreLabelEl = document.getElementById('end-score-label');
    this.endScoreEl = document.getElementById('end-score');
    this.endDeltaEl = document.getElementById('end-delta');
    this.endComboEl = document.getElementById('end-combo');
    this.endReactionEl = document.getElementById('end-reaction');
    this.endStreakEl = document.getElementById('end-streak');
    this.endComparisonEl = document.getElementById('end-comparison');
    this.retryBtn = document.getElementById('retry-btn');
    this.changeModeBtn = document.getElementById('change-mode-btn');

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = 400;
    this.height = 760;

    this.taunts = new TauntDirector();
    this.master = new MasterBall(this.width, this.height);

    this.pointer = { x: 200, y: 500, active: false };
    this.stats = this._loadStats();
    this.selectedMode = 'gauntlet';
    this.prePauseMode = 'playing';
    this.ctaIndex = 0;

    this._syncToggleButtons();
    this._bindEvents();
    this.resize();
    this.enterTitleScreen(true);

    // Non-blocking remote record sync (reconciles per-client server DB with instant localStorage cache)
    syncRemoteStats(this.stats, (merged) => {
      this.stats = merged;
      this._syncToggleButtons();
      if (this.mode === 'title') {
        this.titleBestEl.textContent = String(this.stats.gauntletBest || 0);
        this.titleStreakEl.textContent = `${this.stats.streakDays} DAY${this.stats.streakDays > 1 ? 'S' : ''}`;
        this._renderModeCards();
      }
    });

    this.lastFrameTime = performance.now();
    requestAnimationFrame((t) => this._loop(t));
  }

  _loadStats() {
    return loadStatsLocal();
  }

  _saveStats(keepalive = false) {
    this.stats = saveStatsLocal(this.stats);
    pushRemoteStats(this.stats, keepalive);
  }

  _syncToggleButtons() {
    const hapticsOn = this.stats.hapticsEnabled !== false;
    sound.setHapticsEnabled(hapticsOn);
    this.hapticBtn.classList.toggle('off', !hapticsOn);
    this.titleHapticBtn.classList.toggle('off', !hapticsOn);

    const muted = sound.muted;
    this.muteBtn.textContent = muted ? '🔇' : '🔊';
    this.titleMuteBtn.textContent = muted ? '🔇' : '🔊';
    this.muteBtn.classList.toggle('off', muted);
    this.titleMuteBtn.classList.toggle('off', muted);
  }

  _isModeUnlocked(modeId) {
    if (modeId === 'gauntlet' || modeId === 'zen') return true;
    if (modeId === 'endurance') return (this.stats.gauntletBest || 0) >= 1000;
    if (modeId === 'duel') return (this.stats.gauntletBest || 0) >= 2000;
    return true;
  }

  _formatDuration(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = String(Math.floor(s / 60)).padStart(2, '0');
    const r = String(s % 60).padStart(2, '0');
    return `${m}:${r}`;
  }

  _renderModeCards() {
    this.modeCardsEl.innerHTML = '';
    for (const cfg of MODE_CONFIGS) {
      const unlocked = this._isModeUnlocked(cfg.id);
      if (!unlocked && this.selectedMode === cfg.id) {
        this.selectedMode = 'gauntlet';
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mode-card ${this.selectedMode === cfg.id ? 'selected' : ''} ${
        unlocked ? '' : 'locked'
      }`.trim();

      let badge = '';
      if (!unlocked) {
        badge = `🔒 ${cfg.lockedText}`;
      } else if (cfg.id === 'gauntlet') {
        badge = `BEST: ${this.stats.gauntletBest || 0}`;
      } else if (cfg.id === 'endurance') {
        badge = `BEST: ${this._formatDuration(this.stats.enduranceBestSec || 0)}`;
      } else if (cfg.id === 'duel') {
        badge = `WINS: ${this.stats.duelWins || 0}`;
      } else {
        badge = 'ALWAYS OPEN';
      }

      btn.innerHTML = `
        <div class="mode-card-main">
          <span class="mode-card-title">${cfg.title}</span>
          <span class="mode-card-quote">${cfg.quote}</span>
        </div>
        <span class="mode-card-badge">${badge}</span>
      `;

      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        sound.init();
        if (!unlocked) {
          sound.playTauntCue('low_hum', 1200);
          sound.haptic('error');
          this._deliverTaunt(
            { line: `Not yet. Reach ${cfg.unlockPts} in Gauntlet.`, behavior: 'turn_away', tone: 'roast' },
            2.2
          );
          return;
        }
        sound.playUiTap();
        sound.haptic('tap');
        this.selectedMode = cfg.id;
        this._renderModeCards();
        const plain = cfg.quote.replace(/^"|"$/g, '');
        this._deliverTaunt(
          {
            line: plain,
            behavior: cfg.id === 'zen' ? 'slow_blink' : 'smug_bounce',
            sound: cfg.id === 'zen' ? 'soft_hum' : 'smug_chirp',
            tone: 'neutral',
          },
          2.4
        );
      });

      this.modeCardsEl.appendChild(btn);
    }
  }

  _bindEvents() {
    window.addEventListener('resize', () => this.resize());

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this._autoPauseIfActive();
        sound.onHide();
      } else {
        sound.onShow();
        this.lastFrameTime = performance.now();
      }
    });

    window.addEventListener('blur', () => {
      this._autoPauseIfActive();
    });

    const unlock = () => {
      sound.init();
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });

    const toggleHaptics = (e) => {
      e.stopPropagation();
      sound.init();
      sound.playUiTap();
      const enabled = sound.toggleHaptics();
      this.stats.hapticsEnabled = enabled;
      if (enabled) sound.haptic('tap');
      this._syncToggleButtons();
      this._saveStats(true);
    };

    const toggleMute = (e) => {
      e.stopPropagation();
      sound.init();
      const muted = sound.toggleMute();
      this._syncToggleButtons();
      if (!muted) sound.playUiTap();
    };

    this.hapticBtn.addEventListener('click', toggleHaptics);
    this.titleHapticBtn.addEventListener('click', toggleHaptics);
    this.muteBtn.addEventListener('click', toggleMute);
    this.titleMuteBtn.addEventListener('click', toggleMute);

    this.titleHelpBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      sound.init();
      sound.playUiTap();
      this.helpCardEl.classList.toggle('hidden');
    });

    this.pauseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      sound.init();
      sound.playUiTap();
      this.pauseGame(false);
    });

    this.resumeBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      sound.init();
      sound.playUiTap();
      this.resumeGame();
    });

    this.quitBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      sound.init();
      sound.playUiTap();
      this.enterTitleScreen(false);
    });

    this.enterArenaBtn.addEventListener('pointerdown', async (e) => {
      e.preventDefault();
      await sound.init();
      sound.playUiTap();
      sound.haptic('tap');
      sound.playRelease();
      this.startNewSession();
    });

    this.canvas.addEventListener(
      'pointerdown',
      (e) => {
        e.preventDefault();
        sound.init();
        const rect = this.canvas.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        this.pointer.x = px;
        this.pointer.y = py;
        this.pointer.active = true;
        this.pointerIdleTimer = 0.65;
        this._handleTap(px, py);
      },
      { passive: false }
    );

    this.canvas.addEventListener('pointermove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.x = e.clientX - rect.left;
      this.pointer.y = e.clientY - rect.top;
      this.pointer.active = true;
      this.pointerIdleTimer = 0.65;
    });

    this.canvas.addEventListener('pointerleave', () => {
      this.pointer.active = false;
    });

    this.retryBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      sound.init();
      sound.playUiTap();
      sound.haptic('tap');
      sound.playRelease();
      this.startNewSession();
    });

    this.changeModeBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      sound.init();
      sound.playUiTap();
      this.enterTitleScreen(false);
    });
  }

  _autoPauseIfActive() {
    if (this.mode === 'playing' || this.mode === 'freeze' || this.mode === 'silence') {
      this.pauseGame(true);
    }
  }

  pauseGame(isAuto = false) {
    if (this.mode === 'paused' || this.mode === 'title' || this.mode === 'gameover' || this.mode === 'cascade') {
      return;
    }
    this.prePauseMode = this.mode;
    this.mode = 'paused';
    this.paused = false; // keep rendering loop alive for dim backdrop & sleeping Master Ball!
    sound.playPause();
    this.pauseLineEl.textContent = isAuto
      ? '"Tabbing out? Typical."'
      : PAUSE_LINES[Math.floor(Math.random() * PAUSE_LINES.length)];
    this.pauseOverlayEl.classList.remove('hidden');
  }

  resumeGame() {
    if (this.mode !== 'paused') return;
    this.pauseOverlayEl.classList.add('hidden');
    sound.onShow();
    sound.playResume();
    this.lastFrameTime = performance.now();
    this.mode = this.prePauseMode || 'playing';
    if (this.selectedMode !== 'zen') {
      const line = RESUME_LINES[Math.floor(Math.random() * RESUME_LINES.length)];
      this._deliverTaunt({ line, behavior: 'smug_bounce', sound: 'smug_chirp', tone: 'neutral' }, 2.1);
    }
  }

  enterTitleScreen(withIntroCurtain = false) {
    this.paused = false;
    this.mode = 'title';
    // Split state is created in startNewSession(); the title screen can be entered
    // before any session exists, so seed a safe default here.
    if (!this.split) {
      this.split = { active: false, gap: 0, timer: 0, stage: 0, tiltDeg: 0, fallY: 0, children: [] };
    }
    this.split.active = false;
    this.split.gap = 0;
    this.balls = [];
    this.tells = [];
    this.splitPairs = new Map();
    this.fuseChains = new Map();
    this.gravityWell = null;
    this.rhythmBeatPhase = 0;
    this.rhythmPulseAlpha = 0;
    this.beatSyncedSpawnPending = false;
    this.swarmChildren = [];
    this.persistentChildren = [];
    this.particles = [];
    this.floatingTexts = [];
    this.shards = [];

    this.shell.classList.add('in-title');
    this.shell.classList.remove('silence-mode');
    this.gameoverEl.classList.add('hidden');
    this.pauseOverlayEl.classList.add('hidden');
    this.freezeOverlayEl.classList.add('hidden');
    this.mockeryBannerEl.classList.add('hidden');
    this.swarmEscapePillEl.classList.add('hidden');
    this.firstTapHintEl.classList.add('hidden');
    this.helpCardEl.classList.add('hidden');
    this.sideBatteryEl.classList.add('hidden');

    this.titleBestEl.textContent = String(this.stats.gauntletBest || 0);
    this.titleStreakEl.textContent = `${this.stats.streakDays} DAY${this.stats.streakDays > 1 ? 'S' : ''}`;
    this.enterArenaBtn.textContent = ENTER_CTAS[this.ctaIndex % ENTER_CTAS.length];
    this.ctaIndex += 1;
    this._renderModeCards();

    this.master.reset();
    this.titleTimer = 0;
    this.titleStage = withIntroCurtain ? 0 : 3;

    if (withIntroCurtain) {
      this.curtainDarkness = 0.92;
      this.titleOverlayEl.classList.add('hidden');
      this.tauntBubbleEl.classList.add('hidden');
    } else {
      this.curtainDarkness = 0;
      this.master.state = 'immune';
      this.master.x = this.master.homeX;
      this.master.y = this.master.homeY;
      this.titleOverlayEl.classList.remove('hidden');

      // Show thematic unlock taunt if newly unlocked!
      if (this._isModeUnlocked('duel') && !this.stats.unlockedDuelNotified) {
        this.stats.unlockedDuelNotified = true;
        this._saveStats(true);
        this._deliverTaunt({ line: "Fine. You've earned the right to lose properly.", behavior: 'lean_in', tone: 'panic' }, 3.2);
      } else if (this._isModeUnlocked('endurance') && !this.stats.unlockedEnduranceNotified) {
        this.stats.unlockedEnduranceNotified = true;
        this._saveStats(true);
        this._deliverTaunt({ line: 'So you want to see how long you last? Masochist.', behavior: 'smug_bounce', tone: 'neutral' }, 3.2);
      } else {
        this._deliverTaunt({ line: 'Pick your poison.', behavior: 'slow_blink', tone: 'neutral' }, 2.6);
      }
    }
  }

  _updateTitle(dt) {
    this.titleTimer += dt;

    if (this.titleStage === 0 && this.titleTimer >= 0.45) {
      this.titleStage = 1;
      this.master.beginEntrance();
      sound.playCurtainRoll();
    }
    if (this.titleStage === 1 && this.titleTimer >= 1.35) {
      this.titleStage = 2;
      this._deliverTaunt(this.taunts.pickTaunt({ nowSec: 0, event: 'entrance' }), 3.2);
    }
    if (this.titleStage === 2 && this.titleTimer >= 2.2) {
      this.titleStage = 3;
      this.titleOverlayEl.classList.remove('hidden');
    }

    const dimTarget = this.titleStage >= 1 ? 0 : 0.92;
    this.curtainDarkness += (dimTarget - this.curtainDarkness) * Math.min(1, dt * 4.5);
    this.master.update(dt, this.pointer, false, false);
  }

  resize() {
    const rect = this.shell.getBoundingClientRect();
    this.width = rect.width || 400;
    this.height = rect.height || 760;
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.thumbBounds = {
      left: 54,
      right: this.width - 16,
      top: Math.max(198, this.height * 0.34),
      bottom: this.height - 32,
    };

    this.master.resize(this.width, this.height);
    this._generateCrackPoints();
  }

  _generateCrackPoints() {
    const pts = [];
    const steps = 16;
    const cx = this.width * 0.5;
    for (let i = 0; i <= steps; i++) {
      const y = (i / steps) * this.height;
      const jitter = i === 0 || i === steps ? 0 : (Math.random() - 0.5) * 24;
      pts.push({ x: cx + jitter, y });
    }
    this.crackPoints = pts;
  }

  _renderModePips() {
    if (this.selectedMode === 'endurance') {
      this.modePipsEl.classList.remove('hidden');
      this.modePipsEl.innerHTML = '';
      for (let i = 0; i < 3; i++) {
        const pip = document.createElement('span');
        pip.className = `mode-pip ${i < this.lives ? 'alive' : ''}`.trim();
        this.modePipsEl.appendChild(pip);
      }
    } else if (this.selectedMode === 'duel') {
      this.modePipsEl.classList.remove('hidden');
      this.modePipsEl.innerHTML = '';
      for (let i = 1; i <= 3; i++) {
        const pip = document.createElement('span');
        pip.className = `mode-pip ${i < this.duelRound ? 'won' : i === this.duelRound ? 'alive' : ''}`.trim();
        this.modePipsEl.appendChild(pip);
      }
    } else {
      this.modePipsEl.classList.add('hidden');
      this.modePipsEl.innerHTML = '';
    }
  }

  startNewSession() {
    this.paused = false;
    this.mode = 'playing';
    this.shell.classList.remove('in-title', 'silence-mode');
    this.titleOverlayEl.classList.add('hidden');
    this.pauseOverlayEl.classList.add('hidden');

    this.sessionTime = 0;
    this.lastPhase = 'HONEYMOON';
    this.lastCountdownSec = null;
    this.hasFirstPop = false;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.comboDecayTimer = 0;
    this.popsCount = 0;
    this.reactionSamples = [];
    this.debtQueue = 0;

    // Mode-specific state
    this.lives = 3; // Endurance composure
    this.enduranceCheating = false;
    this.duelRound = 1; // Duel 1..3
    this.duelRoundTimer = 0;

    // Set 1: Mistake Counter & Swarm State
    this.mistakes = 0;
    this.swarmChildren = [];
    this.persistentChildren = [];
    this.persistentSwarmClearLeft = 0;
    this.swarmSequenceEvents = [];

    // Set 2: The Split (Gauntlet & Endurance only, never twice in a row, 40-70s)
    this.splitAllowed =
      (this.selectedMode === 'gauntlet' || this.selectedMode === 'endurance') &&
      !this.stats.lastSessionHadSplit;
    this.splitTriggerTime = 41 + Math.random() * 25;
    this.splitTriggeredThisRun = false;
    this.split = {
      active: false,
      timer: 0,
      stage: 0,
      gap: 0,
      tiltDeg: 0,
      fallY: 0,
      fractureProgress: 0,
      healProgress: 0,
      seamFlash: 0,
      laughLoopTimer: 0,
      children: [],
      collapsePopIndex: 0,
      collapsePopTimer: 0,
    };
    this._generateCrackPoints();

    this.balls = [];
    this.particles = [];
    this.floatingTexts = [];
    this.shards = [];
    this.multiPairs = new Map();
    this.splitPairs = new Map();
    this.fuseChains = new Map();

    // Feel & Juice
    this.hitstopTimer = 0;
    this.shakeMag = 0;
    this.flashAlpha = 0;
    this.flashColor = '#ffffff';
    this.curtainDarkness = 0;

    // Frustration / Freeze
    this.freezeTimer = 0;
    this.freezeDuration = 0;
    this.tauntingBall = null;
    this.hadHighComboBreak = false;
    this.diegeticForbiddenSpawned = false;
    this.silenceUsed = false;

    // Banner typewriter state
    this.bannerTimer = 0;
    this.bannerMood = 'smug';
    this.bannerTargetText = '';
    this.bannerTypedIndex = 0;
    this.bannerTypeTimer = 0;

    // Spawner & Phase 1-3 State
    this.spawnTimer = 0.25;
    this.tells = [];
    this.gravityWell = null;
    this.wellCooldown = 8.5;
    this.batteryLevel = 18;
    this.batteryDeltaTimer = 0;
    this.batteryCrashTimer = 0;
    this.rhythmBeatPhase = 0;
    this.rhythmPulseAlpha = 0;
    this.beatSyncedSpawnPending = false;
    this.tauntHideTimer = 0;

    this.taunts.reset();
    this.master.reset();
    this.master.x = this.master.homeX;
    this.master.y = this.master.homeY;

    if (this.selectedMode === 'duel') {
      this.master.setRoundConfig({ maxShield: 15, hp: 3, duelMoveAmp: 0, isZen: false });
    } else if (this.selectedMode === 'zen') {
      this.master.setRoundConfig({ maxShield: 9999, hp: 99, duelMoveAmp: 0, isZen: true });
    } else {
      this.master.setRoundConfig({ maxShield: 30, hp: 5, duelMoveAmp: 0, isZen: false });
    }

    // UI resets
    this.scoreEl.textContent = '0';
    this.bestEl.textContent =
      this.selectedMode === 'endurance'
        ? this._formatDuration(this.stats.enduranceBestSec || 0)
        : this.selectedMode === 'duel'
          ? `${this.stats.duelWins || 0}W`
          : this.selectedMode === 'zen'
            ? '∞'
            : String(this.stats.gauntletBest || 0);

    this.comboEl.textContent = 'x1';
    this.comboDecayBarEl.style.width = '0%';
    this.comboWrapEl.classList.remove('hot', 'shatter');
    this.phasePillEl.textContent =
      this.selectedMode === 'zen'
        ? 'ZEN'
        : this.selectedMode === 'duel'
          ? 'ROUND 1/3'
          : this.selectedMode === 'endurance'
            ? 'SURVIVAL'
            : 'HONEYMOON';
    this.phasePillEl.className = 'phase-pill';
    this.timerBarEl.style.width = '0%';
    this.clockEl.textContent =
      this.selectedMode === 'gauntlet' ? '01:30' : this.selectedMode === 'zen' ? '∞' : '00:00';
    this._renderModePips();

    this.gameoverEl.classList.add('hidden');
    this.freezeOverlayEl.classList.add('hidden');
    this.freezeOverlayEl.classList.remove('silence');
    this.tauntBubbleEl.classList.add('hidden');
    this.mockeryBannerEl.classList.add('hidden');
    this.mockeryBannerEl.classList.remove('split-straddle');
    this.swarmEscapePillEl.classList.add('hidden');
    this.sideBatteryEl.classList.remove('hidden', 'overcharge', 'dipping', 'crashed');
    this.sideScoreEl.textContent = '0';
    this.sideBatteryFillEl.style.height = '18%';
    this.sideBatteryDeltaEl.className = 'side-battery-delta';
    this.sideBatteryDeltaEl.textContent = '';

    // Drop the first inviting ball immediately after player presses ENTER THE ARENA!
    this._spawnFirstIntroBall();
    sound.playBallPlop();
    if (!this.stats.hasSeenTapHint) {
      this.firstTapHintEl.classList.remove('hidden');
    } else {
      this.firstTapHintEl.classList.add('hidden');
    }

    if (this.selectedMode !== 'zen') {
      const opener =
        this.selectedMode === 'duel'
          ? 'Round 1. Come at me.'
          : this.selectedMode === 'endurance'
            ? "Don't blink."
            : 'Show me.';
      this._deliverTaunt({ line: opener, behavior: 'lean_in', sound: 'smug_chirp', tone: 'neutral' }, 2.0);
    }
  }

  _spawnFirstIntroBall() {
    const cx = (this.thumbBounds.left + this.thumbBounds.right) * 0.5;
    const cy = (this.thumbBounds.top + this.thumbBounds.bottom) * 0.56;
    this.balls.push(
      new TargetBall({
        kind: 'normal',
        x: cx,
        y: cy,
        color: '#ff2e88',
        radius: 28,
        ttl: 99,
        isFirstIntro: true,
        dropOffsetY: 180,
      })
    );
  }

  _getPhase() {
    if (this.selectedMode === 'zen') return 'HONEYMOON';
    if (this.selectedMode === 'duel') {
      return this.duelRound === 1 ? 'TESTING' : this.duelRound === 2 ? 'PRESSURE' : 'CLIMAX';
    }
    if (this.sessionTime < 20) return 'HONEYMOON';
    if (this.sessionTime < 36) return 'INTRO';
    if (this.sessionTime < 60) return 'TESTING';
    if (this.sessionTime < 80) return 'PRESSURE';
    return 'CLIMAX';
  }

  _getSpawnInterval() {
    if (this.selectedMode === 'zen') return 0.78;
    const t = this.selectedMode === 'duel' ? this.duelRound * 26 : this.sessionTime;
    const minInterval = 0.37;
    const startInterval = 0.72;
    const progress = Math.min(1, t / 76);
    return startInterval - (startInterval - minInterval) * (1 - Math.pow(1 - progress, 1.65));
  }

  _randomThumbPos(radius = 24) {
    // During active Split (Beat 3), squeeze balls into Left (0..25%) or Right (75..100%) strips!
    if (this.split.active && this.split.gap > 8) {
      const isLeft = Math.random() < 0.5;
      const stripW = this.width * 0.24;
      const pad = radius + 6;
      const minX = isLeft ? this.thumbBounds.left + pad : this.width - stripW + pad;
      const maxX = isLeft ? stripW - pad : this.thumbBounds.right - pad;
      const minY = this.thumbBounds.top + pad;
      const maxY = this.thumbBounds.bottom - pad;
      return {
        x: minX + Math.random() * Math.max(10, maxX - minX),
        y: minY + Math.random() * Math.max(20, maxY - minY),
        splitSide: isLeft ? 'left' : 'right',
      };
    }

    const pad = radius + 14;
    const minX = this.thumbBounds.left + pad;
    const maxX = this.thumbBounds.right - pad;
    // Endurance >60s cheats by sneaking occasional balls behind/under the top UI & banner!
    const cheating = this.selectedMode === 'endurance' && this.enduranceCheating && Math.random() < 0.35;
    const minY = cheating ? 115 : this.thumbBounds.top + pad;
    const maxY = cheating ? this.thumbBounds.top + 40 : this.thumbBounds.bottom - pad;

    const rx = Math.random() * 0.7 + Math.random() * 0.3;
    const ry = Math.random() * 0.65 + Math.random() * 0.35;
    return {
      x: minX + rx * (maxX - minX),
      y: minY + ry * (maxY - minY),
    };
  }

  _tellColorForOpts(opts) {
    if (opts.kind === 'forbidden') return '#ff3b30';
    if (opts.kind === 'golden') return '#ffd13b';
    if (opts.kind === 'debt') return '#ff9f0a';
    if (opts.kind === 'splitter' || opts.kind === 'mini') return '#9b5de5';
    if (opts.kind === 'fuse') return '#ff6b35';
    if (opts.kind === 'rat') return '#00f5d4';
    if (opts.kind === 'echo' || opts.kind === 'echo_ghost') return '#38bdf8';
    if (opts.kind === 'parasite') return '#e11d48';
    // Note: bait balls disguise as normal until 220ms after spawning, so keep the normal tell hue.
    return opts.color || '#ff2e88';
  }

  _queueTell(ballOpts, leadTime = null, pitchMul = 1) {
    const tell = new SpawnTell({
      x: ballOpts.x,
      y: ballOpts.y,
      radius: ballOpts.radius || (ballOpts.kind === 'golden' ? 21 : 24),
      color: this._tellColorForOpts(ballOpts),
      leadTime,
      ballOpts,
    });
    this.tells.push(tell);
    const cuePitch = (ballOpts.kind === 'forbidden' ? 0.84 : 0.96 + Math.random() * 0.12) * pitchMul;
    sound.playTellCue(cuePitch);

    // Phase 4 System 10: Master Ball Eye Tracking predictive glance toward upcoming threat/special spawn
    if (
      this.selectedMode !== 'zen' &&
      (ballOpts.kind === 'forbidden' ||
        ballOpts.kind === 'bait' ||
        ballOpts.kind === 'parasite' ||
        ballOpts.kind === 'fuse' ||
        ballOpts.kind === 'rat')
    ) {
      this.master.setGlanceTarget(ballOpts.x, ballOpts.y, 0.58);
      sound.playMasterGlance();
    }
    return tell;
  }

  _getRhythmBpm() {
    if (this.selectedMode === 'zen') return 108;
    if (this.selectedMode === 'endurance') {
      return 115 + Math.min(15, this.sessionTime * 0.2);
    }
    if (this.selectedMode === 'duel') {
      return this.duelRound === 1 ? 116 : this.duelRound === 2 ? 122 : 128;
    }
    const phase = this._getPhase();
    if (phase === 'CLIMAX') return 128;
    if (phase === 'PRESSURE') return 124;
    if (phase === 'TESTING') return 120;
    return 115;
  }

  _spawnNextWave() {
    if (!this.hasFirstPop) return;
    const phase = this._getPhase();
    const maxAlive = phase === 'PRESSURE' || phase === 'CLIMAX' ? 6 : 5;
    const activeCount = this.balls.filter((b) => b.state === 'alive').length + this.tells.length;
    if (activeCount >= maxAlive) return;

    const squeezed = this.split.active && this.split.gap > 8;
    const defaultRadius = squeezed ? 19 : 24;

    // Zen Mode: zero traps, zero debt, pure tactile popping + playful splitters, rats & echoes
    if (this.selectedMode === 'zen') {
      const pos = this._randomThumbPos(defaultRadius);
      const roll = Math.random();
      const kind =
        roll < 0.14
          ? 'golden'
          : roll < 0.26
            ? 'splitter'
            : roll < 0.36
              ? 'rat'
              : roll < 0.46
                ? 'echo'
                : 'normal';
      const accent = Math.random() < 0.68 ? '#ff2e88' : '#b8ff2e';
      this._queueTell({
        kind,
        x: pos.x,
        y: pos.y,
        radius: kind === 'golden' || kind === 'rat' ? 22 : 25,
        vx: (Math.random() - 0.5) * 40,
        vy: (Math.random() - 0.5) * 32,
        color: accent,
        ttl: 2.35,
      });
      return;
    }

    // Diegetic intro forbidden ball
    if (phase === 'INTRO' && !this.diegeticForbiddenSpawned) {
      this.diegeticForbiddenSpawned = true;
      const pos = this._randomThumbPos(25);
      this._queueTell(
        {
          kind: 'forbidden',
          x: pos.x,
          y: pos.y,
          radius: 25,
          ttl: 1.85,
          isDiegeticIntro: true,
        },
        0.24,
        0.82
      );
      return;
    }

    if (this.debtQueue > 0 && Math.random() < 0.45) {
      this.debtQueue -= 1;
      const pos = this._randomThumbPos(defaultRadius);
      this._queueTell({
        kind: 'debt',
        x: pos.x,
        y: pos.y,
        radius: defaultRadius,
        vx: (Math.random() - 0.5) * 85,
        vy: (Math.random() - 0.5) * 65,
        ttl: 1.75,
        splitZone: pos.splitSide || null,
      });
      return;
    }

    // Phase 2 System 4: Chain Fuse connected sequence (Pressure / Climax)
    if (
      !squeezed &&
      (phase === 'PRESSURE' || phase === 'CLIMAX') &&
      Math.random() < 0.2 &&
      activeCount <= 3
    ) {
      const chainLen = phase === 'CLIMAX' && Math.random() < 0.55 ? 3 : 2;
      const fuseChainId = Math.floor(Math.random() * 1000000) + 1;
      const ttlPerLink = phase === 'CLIMAX' ? 1.28 : 1.42;
      const pts = [];
      for (let i = 0; i < chainLen; i++) {
        let candidate = this._randomThumbPos(23);
        // Keep links readable (~80px apart when possible)
        for (let attempt = 0; attempt < 5 && i > 0; attempt++) {
          const prev = pts[i - 1];
          const dist = Math.hypot(candidate.x - prev.x, candidate.y - prev.y);
          if (dist >= 78 && dist <= 190) break;
          candidate = this._randomThumbPos(23);
        }
        pts.push(candidate);
      }
      this.fuseChains.set(fuseChainId, {
        length: chainLen,
        nextIndex: 0,
        defusedCount: 0,
        severed: false,
        ttlPerLink,
      });
      const sharedLead = 0.16 + Math.random() * 0.08;
      pts.forEach((pt, idx) => {
        this._queueTell(
          {
            kind: 'fuse',
            x: pt.x,
            y: pt.y,
            radius: 23,
            color: '#ff6b35',
            ttl: ttlPerLink,
            fuseChainId,
            fuseIndex: idx,
            fuseLit: idx === 0,
          },
          sharedLead,
          1 + idx * 0.08
        );
      });
      return;
    }

    if (
      !squeezed &&
      (phase === 'TESTING' || phase === 'PRESSURE' || phase === 'CLIMAX') &&
      Math.random() < 0.16 &&
      activeCount <= 3
    ) {
      const pairId = Math.floor(Math.random() * 100000);
      const p1 = this._randomThumbPos(23);
      const p2 = this._randomThumbPos(23);
      this.multiPairs.set(pairId, { firstPopTime: null, count: 0 });
      const sharedLead = 0.14 + Math.random() * 0.12;
      this._queueTell({ kind: 'multi', x: p1.x, y: p1.y, radius: 23, color: '#b8ff2e', ttl: 1.55, pairId }, sharedLead);
      this._queueTell({ kind: 'multi', x: p2.x, y: p2.y, radius: 23, color: '#b8ff2e', ttl: 1.55, pairId }, sharedLead);
      return;
    }

    const r = Math.random();
    let kind = 'normal';
    if (r < 0.09) {
      kind = 'golden';
    } else if (phase === 'TESTING') {
      if (r < 0.21) kind = 'forbidden';
      else if (r < 0.33) kind = 'feint';
      else if (r < 0.45) kind = 'splitter';
      else if (r < 0.57) kind = 'echo';
      else if (!squeezed && r < 0.68) kind = 'rat';
    } else if (phase === 'PRESSURE') {
      if (r < 0.2) kind = 'forbidden';
      else if (r < 0.31) kind = 'bait';
      else if (r < 0.42) kind = 'feint';
      else if (r < 0.53) kind = 'splitter';
      else if (r < 0.64) kind = 'echo';
      else if (r < 0.74) kind = 'parasite';
      else if (!squeezed && r < 0.84) kind = 'rat';
    } else if (phase === 'CLIMAX') {
      if (r < 0.2) kind = 'forbidden';
      else if (r < 0.31) kind = 'bait';
      else if (r < 0.42) kind = 'feint';
      else if (r < 0.54) kind = 'splitter';
      else if (r < 0.65) kind = 'echo';
      else if (r < 0.76) kind = 'parasite';
      else if (!squeezed && r < 0.86) kind = 'rat';
    }

    const pos = this._randomThumbPos(defaultRadius);
    const moveSpeed =
      phase === 'HONEYMOON'
        ? 15
        : phase === 'INTRO'
          ? 40
          : phase === 'TESTING'
            ? 85
            : squeezed
              ? 140
              : 125;
    const vx = (Math.random() - 0.5) * moveSpeed * 2;
    const vy = (Math.random() - 0.5) * moveSpeed * 1.4;
    const ttl = Math.max(1.05, 1.72 - (this.sessionTime / SESSION_DURATION) * 0.68);
    const accent = Math.random() < 0.68 ? '#ff2e88' : '#b8ff2e';

    this._queueTell({
      kind,
      x: pos.x,
      y: pos.y,
      radius: kind === 'golden' ? Math.min(21, defaultRadius) : defaultRadius,
      vx,
      vy,
      color: accent,
      ttl,
      splitZone: pos.splitSide || null,
    });
  }

  /**
   * Unproject screen tap coordinates into the shifted/tilted left or right split half
   * so balls in the squeezed side strips remain accurately tappable during The Split.
   */
  _unprojectSplitTap(px, py) {
    if (!this.split.active || this.split.gap <= 1) return { x: px, y: py };
    const halfW = this.width * 0.5;
    const isLeft = px < halfW;
    const shiftX = (isLeft ? -1 : 1) * (this.split.gap * 0.5);
    const shiftY = this.split.fallY || 0;
    const angle = ((isLeft ? -1 : 1) * this.split.tiltDeg * Math.PI) / 180;
    const pivX = isLeft ? halfW * 0.5 : halfW * 1.5;
    const pivY = this.height * 0.5;

    const dx = px - shiftX - pivX;
    const dy = py - shiftY - pivY;
    const cos = Math.cos(-angle);
    const sin = Math.sin(-angle);
    return {
      x: pivX + dx * cos - dy * sin,
      y: pivY + dx * sin + dy * cos,
    };
  }

  _handleTap(px, py) {
    if (this.mode === 'title') {
      if (this.titleStage < 3) {
        this.titleStage = 3;
        this.curtainDarkness = 0;
        this.master.state = 'immune';
        this.master.x = this.master.homeX;
        this.master.y = this.master.homeY;
        this.titleOverlayEl.classList.remove('hidden');
        this._deliverTaunt(this.taunts.pickTaunt({ nowSec: 0, event: 'entrance' }), 3.0);
      }
      return;
    }

    if (this.mode === 'paused' || this.mode === 'gameover' || this.mode === 'cascade') {
      return;
    }

    if (this.mode === 'freeze' || this.mode === 'silence') {
      this._spawnParticles(px, py, 'rgba(255,59,48,0.6)', 4, 0.5);
      return;
    }

    this.taunts.recordTap(this.sessionTime);

    // During The Split, tapping center void children does nothing (just laughs harder!)
    if (this.split.active && this.split.gap > 8) {
      const gapLeft = this.width * 0.5 - this.split.gap * 0.5;
      const gapRight = this.width * 0.5 + this.split.gap * 0.5;
      if (px >= gapLeft && px <= gapRight && py > this.thumbBounds.top - 40) {
        this.split.children.forEach((c) => c.poke());
        sound.playSwarmHa(1.2 + Math.random() * 0.25);
        return;
      }
    }

    const hitPos = this._unprojectSplitTap(px, py);

    // 1. Check target balls first
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const ball = this.balls[i];
      if (!ball.hitTest(hitPos.x, hitPos.y)) continue;

      if (ball.isCurrentlyForbidden()) {
        this._triggerForbiddenPenalty(ball, px, py);
        return;
      }

      if (ball.kind === 'debt' && ball.hitsLeft > 1) {
        ball.hitsLeft -= 1;
        ball.triggerSquish(1.15);
        sound.playSquash();
        sound.haptic('tap');
        this.shakeMag = Math.max(this.shakeMag, 2.5);
        this._spawnParticles(ball.x, ball.y, '#ff9f0a', 6, 0.7);
        this.floatingTexts.push(new FloatingText(ball.x, ball.y - 20, '1 MORE!', '#ff9f0a', 14));
        return;
      }

      sound.playSquash();
      ball.beginPopWindup();
      return;
    }

    // 2. Check Master Ball direct tap (not interactive in Zen)
    if (this.selectedMode !== 'zen' && this.master.hitTest(px, py)) {
      const res = this.master.onDirectTap();
      if (res.result === 'blocked') {
        sound.playMasterLaugh();
        sound.haptic('tap');
        this._spawnParticles(px, py, '#82afff', 7, 0.8);
        this.floatingTexts.push(
          new FloatingText(this.master.x, this.master.y + 42, 'SHIELDED', '#82afff', 13)
        );
      } else if (res.result === 'damaged') {
        sound.playBossHit();
        sound.haptic('heavy');
        this.hitstopTimer = 0.04;
        this.shakeMag = Math.max(this.shakeMag, 5.5);
        this._spawnParticles(this.master.x, this.master.y, '#ff2e88', 12, 1.3);
        this.floatingTexts.push(
          new FloatingText(this.master.x, this.master.y - 36, `${res.hpLeft} LEFT!`, '#ffd13b', 16)
        );
      } else if (res.result === 'defeated') {
        if (this.selectedMode === 'duel' && this.duelRound < 3) {
          this._advanceDuelRound();
        } else {
          this._triggerBossDefeat();
        }
      }
      return;
    }

    // 3. Missed tap -> soft combo break + battery dip
    if (this.combo > 0) {
      this._breakCombo(false);
      this.taunts.recordMistake();
      this.floatingTexts.push(new FloatingText(px, py - 10, 'MISS', '#8b92a8', 13));
    } else {
      this._crashBattery(10, 'MISS');
    }
  }

  _completeBallPop(ball) {
    if (!this.hasFirstPop) {
      this.hasFirstPop = true;
      this.firstTapHintEl.classList.add('hidden');
      if (!this.stats.hasSeenTapHint) {
        this.stats.hasSeenTapHint = true;
        this._saveStats(true);
      }
    }

    if (!ball.isFirstIntro && ball.kind !== 'cascade') {
      const rx = Math.round(performance.now() - ball.spawnTimeMs);
      if (rx >= 120 && rx <= 2200) {
        this.reactionSamples.push(rx);
      }
    }

    // Set 1: Slow mistake decay (1 good pop forgives 1 mistake) + Persistent Swarm escape!
    this.mistakes = Math.max(0, this.mistakes - 1);
    if (this.persistentSwarmClearLeft > 0) {
      this.persistentSwarmClearLeft -= 1;
      this.swarmEscapeLeftEl.textContent = String(this.persistentSwarmClearLeft);
      if (this.persistentSwarmClearLeft === 0) {
        this._dismissPersistentSwarm();
      }
    }

    this.popsCount += 1;
    this.combo += 1;
    this.comboDecayTimer = COMBO_DECAY_WINDOW;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.taunts.decayMistakes();

    if (this.combo === 5 || this.combo === 10 || this.combo === 20 || this.combo === 30) {
      sound.playComboMilestone(this.combo);
    }

    const multiplier = 1 + Math.floor(this.combo / 5) * 0.5;
    let basePts = 10;
    let label = null;
    let labelColor = '#ffffff';
    let shieldDmg = this.combo >= 8 ? 1.5 : 0.95;
    let particleColor = ball.color;
    let particleCount = 10;
    let shake = 2.8;

    if (ball.kind === 'golden') {
      basePts = 50;
      label = `5x GOLDEN +${Math.round(basePts * multiplier)}`;
      labelColor = '#ffd13b';
      particleColor = '#ffd13b';
      particleCount = 14;
      shieldDmg = 3.2;
      shake = 4.6;
      this.hitstopTimer = 0.042;
      sound.playGolden(this.combo);
      sound.haptic('double');
    } else if (ball.kind === 'debt') {
      basePts = 35;
      label = 'DEBT CLEARED!';
      labelColor = '#ff9f0a';
      particleColor = '#ff9f0a';
      particleCount = 14;
      shieldDmg = 3.0;
      shake = 4.2;
      this.hitstopTimer = 0.036;
      sound.playRestraint();
      sound.playPop(this.combo);
      sound.haptic('double');
    } else if (ball.kind === 'redeem') {
      basePts = 30;
      label = 'REDEEMED!';
      labelColor = '#2de2e6';
      particleColor = '#2de2e6';
      particleCount = 14;
      shieldDmg = 2.5;
      shake = 4.0;
      this.hitstopTimer = 0.035;
      sound.playRelease();
      sound.haptic('double');
    } else if (ball.kind === 'multi') {
      const pair = this.multiPairs.get(ball.pairId);
      if (pair) {
        pair.count += 1;
        if (pair.count === 1) {
          pair.firstPopTime = performance.now();
        } else if (pair.count === 2 && performance.now() - pair.firstPopTime <= 900) {
          basePts = 40;
          label = 'SYNC x2!';
          labelColor = '#b8ff2e';
          shieldDmg = 2.5;
        }
      }
      sound.playPop(this.combo);
      sound.popHaptic(this.combo);
      this.hitstopTimer = 0.028;
    } else if (ball.kind === 'splitter') {
      basePts = 18;
      label = 'SPLIT!';
      labelColor = '#d6b4ff';
      particleColor = '#9b5de5';
      particleCount = 13;
      shieldDmg = 1.4;
      shake = 3.8;
      this.hitstopTimer = 0.032;
      sound.playSplitPop();
      sound.haptic('double');

      const splitPairId = ball.id;
      this.splitPairs.set(splitPairId, { popped: 0 });
      const baseAngle = Math.random() * Math.PI * 2;
      const miniR = Math.max(15, Math.round(ball.radius * 0.68));
      [-1, 1].forEach((dir) => {
        const ang = baseAngle + (dir === 1 ? 0 : Math.PI);
        const offsetDist = 30;
        const clampedX = Math.max(
          this.thumbBounds.left + miniR + 8,
          Math.min(this.thumbBounds.right - miniR - 8, ball.x + Math.cos(ang) * offsetDist)
        );
        const clampedY = Math.max(
          this.thumbBounds.top + miniR + 8,
          Math.min(this.thumbBounds.bottom - miniR - 8, ball.y + Math.sin(ang) * offsetDist)
        );
        this._queueTell(
          {
            kind: 'mini',
            x: clampedX,
            y: clampedY,
            radius: miniR,
            vx: Math.cos(ang) * 145,
            vy: Math.sin(ang) * 135,
            color: '#9b5de5',
            ttl: 1.55,
            splitPairId,
            splitZone: ball.splitZone || null,
          },
          0.14,
          1.12
        );
      });
    } else if (ball.kind === 'mini') {
      basePts = 18;
      particleColor = '#9b5de5';
      const pair = ball.splitPairId ? this.splitPairs.get(ball.splitPairId) : null;
      if (pair) {
        pair.popped += 1;
        if (pair.popped >= 2) {
          basePts = 45;
          label = 'DOUBLE SPLIT!';
          labelColor = '#d6b4ff';
          shieldDmg = 2.2;
          sound.playRelease();
          this.splitPairs.delete(ball.splitPairId);
        } else {
          sound.playPop(this.combo);
        }
      } else {
        sound.playPop(this.combo);
      }
      sound.popHaptic(this.combo);
      this.hitstopTimer = 0.026;
    } else if (ball.kind === 'fuse') {
      particleColor = '#ff6b35';
      const chain = ball.fuseChainId ? this.fuseChains.get(ball.fuseChainId) : null;
      if (chain && !chain.severed && ball.fuseIndex === chain.nextIndex && ball.fuseLit) {
        chain.defusedCount += 1;
        chain.nextIndex += 1;
        const nextNode = this.balls.find(
          (other) =>
            other.id !== ball.id &&
            other.kind === 'fuse' &&
            other.fuseChainId === ball.fuseChainId &&
            other.fuseIndex === chain.nextIndex &&
            other.state === 'alive'
        );
        if (nextNode) {
          nextNode.fuseLit = true;
          nextNode.ttl = chain.ttlPerLink;
          nextNode.maxTtl = chain.ttlPerLink;
          nextNode.triggerSquish(1.3);
          basePts = 30;
          label = 'DEFUSED!';
          labelColor = '#ffd13b';
          shieldDmg = 1.8;
          shake = 3.5;
          sound.playFuseTick(chain.nextIndex);
          sound.playPop(this.combo);
        } else if (chain.defusedCount >= chain.length) {
          basePts = 75;
          label = 'CHAIN DEFUSED!';
          labelColor = '#2de2e6';
          shieldDmg = 3.5;
          shake = 5.0;
          sound.playFuseDefuse();
          sound.haptic('double');
          this.fuseChains.delete(ball.fuseChainId);
        } else {
          sound.playPop(this.combo);
        }
      } else {
        if (chain) chain.severed = true;
        // Cutting out of order turns off active spark on siblings cleanly without explosion
        for (const other of this.balls) {
          if (other.id !== ball.id && other.kind === 'fuse' && other.fuseChainId === ball.fuseChainId) {
            other.fuseLit = false;
            other.kind = 'normal';
            other.color = '#ff9f0a';
            other.ttl = Math.min(other.ttl || 1.2, 1.2);
            other.maxTtl = 1.2;
          }
        }
        basePts = 12;
        label = 'WIRE CUT';
        labelColor = '#ffbd99';
        sound.playPop(this.combo);
      }
      sound.popHaptic(this.combo);
      this.hitstopTimer = 0.032;
    } else if (ball.kind === 'rat') {
      particleColor = '#00f5d4';
      if (ball.cornered) {
        basePts = 45;
        label = 'CORNERED!';
        labelColor = '#ffd13b';
        shieldDmg = 2.6;
        shake = 4.4;
        sound.playGolden(this.combo);
        sound.haptic('double');
      } else {
        basePts = 25;
        label = 'QUICK CATCH!';
        labelColor = '#00f5d4';
        shieldDmg = 1.6;
        sound.playPop(this.combo);
        sound.popHaptic(this.combo);
      }
      this.hitstopTimer = 0.032;
    } else if (ball.kind === 'echo') {
      basePts = 20;
      particleColor = '#38bdf8';
      sound.playPop(this.combo);
      sound.popHaptic(this.combo);
      this.hitstopTimer = 0.028;

      // Phase 4 System 8: Queue 420ms delayed afterimage Echo Ghost
      const ex = Math.max(
        this.thumbBounds.left + 26,
        Math.min(this.thumbBounds.right - 26, ball.x + Math.max(-18, Math.min(18, ball.vx * 0.2)))
      );
      const ey = Math.max(
        this.thumbBounds.top + 26,
        Math.min(this.thumbBounds.bottom - 26, ball.y + Math.max(-18, Math.min(18, ball.vy * 0.2)))
      );
      this._queueTell(
        {
          kind: 'echo_ghost',
          x: ex,
          y: ey,
          radius: ball.radius,
          vx: ball.vx * 0.35,
          vy: ball.vy * 0.35,
          color: '#38bdf8',
          ttl: 1.15,
          splitZone: ball.splitZone || null,
        },
        0.42,
        1.15
      );
    } else if (ball.kind === 'echo_ghost') {
      basePts = 45;
      label = 'ECHO SYNC!';
      labelColor = '#bae6fd';
      particleColor = '#38bdf8';
      particleCount = 14;
      shieldDmg = 2.4;
      shake = 4.2;
      sound.playEchoChime();
      sound.haptic('double');
      this.hitstopTimer = 0.034;
    } else if (ball.kind === 'parasite') {
      basePts = 40;
      label = 'PURGED!';
      labelColor = '#fda4af';
      particleColor = '#e11d48';
      particleCount = 15;
      shieldDmg = 3.0;
      shake = 4.4;
      sound.playRelease();
      sound.haptic('double');
      this.hitstopTimer = 0.036;
    } else {
      sound.playPop(this.combo);
      sound.popHaptic(this.combo);
      this.hitstopTimer = 0.028;
    }

    const pts = Math.round(basePts * multiplier);
    const prevTen = Math.floor(this.score / 10);
    this.score += pts;
    if (Math.floor(this.score / 10) > prevTen) {
      sound.playScoreTick();
    }
    this._chargeBattery(Math.min(22, 7 + basePts * 0.22), `+${pts}`);

    this.flashAlpha = 0.14;
    this.flashColor = particleColor;
    this.shakeMag = Math.max(this.shakeMag, shake);
    this._spawnParticles(ball.x, ball.y, particleColor, particleCount, 1.0);
    this.floatingTexts.push(
      new FloatingText(ball.x, ball.y - 16, label || `+${pts}`, labelColor, label ? 15 : 14)
    );

    if (this.selectedMode !== 'zen') {
      const shieldRes = this.master.damageShield(shieldDmg);
      if (shieldRes.brokeShield) {
        sound.playCrack();
        sound.haptic('shatter');
        this.shakeMag = Math.max(this.shakeMag, 7);
        this._spawnParticles(this.master.x, this.master.y, '#2de2e6', 15, 1.4);
        this._deliverTaunt(
          this.taunts.pickTaunt({
            nowSec: this.sessionTime,
            combo: this.combo,
            bossVulnerable: true,
            bossArmorRatio: 0,
            event: 'vulnerable',
          }),
          2.8
        );
        this.floatingTexts.push(
          new FloatingText(this.master.x, this.master.y + 44, 'SHIELD SHATTERED! TAP BOSS!', '#ffd13b', 15)
        );
      } else if (shieldRes.crackedTier) {
        sound.playCrack();
        this._spawnParticles(this.master.x, this.master.y, '#ffffff', 10, 1.1);
      }
    }

    this._refreshHud(true);
  }

  _loseEnduranceLife(reasonText = '-1 LIFE') {
    if (this.selectedMode !== 'endurance' || this.mode === 'gameover') return false;
    this.lives = Math.max(0, this.lives - 1);
    this._renderModePips();
    this.floatingTexts.push(
      new FloatingText(this.width * 0.5, this.thumbBounds.top + 10, reasonText, '#ff3b30', 15)
    );
    if (this.lives <= 0) {
      sound.playBossDefeat();
      sound.haptic('error');
      this._finishSession(false);
      return true;
    }
    return false;
  }

  _dismissPersistentSwarm() {
    this.swarmEscapePillEl.classList.add('hidden');
    this.persistentChildren.forEach((c, idx) => {
      this._spawnParticles(c.x, c.y, '#a688ff', 6, 0.9);
      setTimeout(() => sound.playChildDeflate(1.0 + idx * 0.06), idx * 55);
    });
    this.persistentChildren = [];
    this._deliverTaunt(
      {
        line: "...fine. You're not completely hopeless.",
        behavior: 'turn_away',
        sound: 'low_hum',
        tone: 'neutral',
      },
      2.4
    );
  }

  // --- SET 1: THE MOCKERY SWARM (Escalating Mistake Cascade) ---
  _triggerForbiddenPenalty(ball, tapX, tapY) {
    if (this.selectedMode === 'gauntlet' && this.sessionTime >= SESSION_DURATION - 6) {
      ball.state = 'dead';
      this._spawnParticles(ball.x, ball.y, '#ff3b30', 10, 0.8);
      return;
    }

    if (this.selectedMode === 'endurance' && this._loseEnduranceLife('POKED RED! -1 LIFE')) {
      ball.state = 'dead';
      this._spawnParticles(ball.x, ball.y, '#ff3b30', 14, 1.2);
      return;
    }

    this.mistakes += 1;
    this.taunts.recordMistake();
    const prevCombo = this.combo;
    this._breakCombo(prevCombo >= 10);
    this._crashBattery(38, 'CRASH!');
    this.hadHighComboBreak = prevCombo >= 10;
    this.debtQueue = Math.min(2, this.debtQueue + 1);

    // Silence penalty only if mistakes === 1 in Pressure phase (so Swarm events at 2/3+ always shine)
    const useSilence =
      this.mistakes === 1 &&
      this._getPhase() === 'PRESSURE' &&
      !this.silenceUsed &&
      Math.random() < 0.4;
    if (useSilence) {
      this.silenceUsed = true;
      this.mode = 'silence';
      this.freezeDuration = 2.2;
      this.freezeTimer = 2.2;
      this.shell.classList.add('silence-mode');
      this.freezeOverlayEl.classList.remove('hidden');
      this.freezeOverlayEl.classList.add('silence');
      this.freezeCountdownEl.textContent = '';
      this.freezeSubEl.textContent = '';
      ball.state = 'dead';
      sound.playMasterUhOh();
      sound.haptic('error');
      return;
    }

    this.mode = 'freeze';
    // Mistakes >= 3 uses crisp 2.0s Theater of Humiliation spectacle; 1-2 scales cleanly
    const duration = this.mistakes >= 3 ? 2.05 : prevCombo >= 6 ? 2.4 : 1.75;
    this.freezeDuration = duration;
    this.freezeTimer = duration;
    this.freezeElapsed = 0;
    this.tauntingBall = ball;
    ball.state = 'taunting';

    // Determine Swarm size by mistake escalation (cap at 5)
    let childCount = 0;
    if (this.mistakes === 2) childCount = 1;
    else if (this.mistakes === 3) childCount = 3;
    else if (this.mistakes === 4 || this.mistakes === 5 || this.mistakes === 6) childCount = 4;
    else if (this.mistakes >= 7) childCount = 5;

    // Beat 1: Master Ball leans in immediately
    this.master.triggerBehavior('lean_in', 0.65);
    sound.playForbidden();
    sound.playMasterUhOh();
    sound.haptic(childCount >= 2 ? 'swarm' : 'error');
    this.shakeMag = Math.max(this.shakeMag, 6);

    // Mistake 7+: Screen tints red for 0.5s
    if (this.mistakes >= 7) {
      this.flashColor = '#ff3b30';
      this.flashAlpha = 0.42;
    }

    // Center of child formation: mistake 6 circles player's last tap, otherwise triangle/ring around forbidden ball
    const anchorX = this.mistakes === 6 ? tapX : ball.x;
    const anchorY = this.mistakes === 6 ? tapY : ball.y;

    this.swarmChildren = [];
    this.swarmSequenceEvents = [];

    for (let i = 0; i < childCount; i++) {
      const angle = -Math.PI / 2 + (i / Math.max(1, childCount)) * Math.PI * 2;
      const dist = childCount === 1 ? 42 : 48;
      const tx = Math.max(36, Math.min(this.width - 36, anchorX + Math.cos(angle) * dist));
      const ty = Math.max(this.thumbBounds.top + 10, Math.min(this.height - 46, anchorY + Math.sin(angle) * dist));
      const variant = CHILD_VARIANTS[i % CHILD_VARIANTS.length];
      const dropDelay = 0.18 + i * 0.12;

      const child = new ChildBall({
        startX: this.master.x,
        startY: this.master.y + this.master.radius * 0.5,
        targetX: tx,
        targetY: ty,
        radius: Math.round(this.master.radius * 0.4), // 40% Master Ball size
        variant,
        mode: 'swarm',
        spawnDelay: dropDelay,
        flightDuration: 0.28,
        orbitAngle: angle,
        onLanded: () => {
          sound.playSwarmDropBoing(i);
        },
      });
      this.swarmChildren.push(child);
    }

    // Beat 3 (0.5s): Sequential laughs (Child 1 "ha!", Child 2 "ha ha!", Child 3 "HA HA HA!") + Master Ball "heh"
    if (childCount >= 1) {
      this.swarmSequenceEvents.push({
        at: 0.52,
        fired: false,
        fn: () => {
          sound.playSwarmHa(0.92);
          if (this.mistakes >= 5) sound.playTauntCue('smug_chirp'); // Master Ball joins laugh
        },
      });
    }
    if (childCount >= 2) {
      this.swarmSequenceEvents.push({
        at: 0.68,
        fired: false,
        fn: () => {
          sound.playSwarmHa(1.1);
          setTimeout(() => sound.playSwarmHa(1.18), 90);
        },
      });
    }
    if (childCount >= 3) {
      this.swarmSequenceEvents.push({
        at: 0.92,
        fired: false,
        fn: () => {
          sound.playSwarmHa(1.28);
          setTimeout(() => sound.playSwarmHa(1.36), 75);
          setTimeout(() => sound.playSwarmHa(1.46), 150);
          sound.playTauntCue('smug_chirp');
        },
      });
    }

    // Beat 4 (0.75s or immediate for 1-2): Semantic Mockery Ticker Banner with typewriter
    const bannerEntry = BANNER_BANK[Math.min(this.mistakes - 1, BANNER_BANK.length - 1)];
    const bannerDelay = childCount >= 3 ? 0.72 : 0.15;
    this.swarmSequenceEvents.push({
      at: bannerDelay,
      fired: false,
      fn: () => {
        this._showBanner(bannerEntry.line, `×${this.mistakes}`, bannerEntry.mood, 1.55, false);
      },
    });

    this.freezeOverlayEl.classList.remove('hidden', 'silence');
    this.freezeCountdownEl.textContent = duration.toFixed(1);
    this.freezeSubEl.textContent =
      this.mistakes >= 3 ? `MISTAKE ×${this.mistakes}` : prevCombo >= 10 ? 'COMBO SHATTERED.' : 'YOU POKED IT.';
  }

  _showBanner(line, countLabel, mood = 'smug', duration = 1.6, isSplit = false) {
    this.bannerTargetText = line;
    this.bannerTypedIndex = 0;
    this.bannerTypeTimer = 0;
    this.bannerMood = mood;
    this.bannerTimer = duration;
    this.bannerTextEl.textContent = '';
    this.bannerCountEl.textContent = countLabel;

    const bannerY = Math.round(this.master.y + this.master.radius + 14);
    this.mockeryBannerEl.style.setProperty('--banner-y', `${bannerY}px`);
    this.mockeryBannerEl.classList.toggle('split-straddle', isSplit);
    this.mockeryBannerEl.classList.remove('hidden');
    // Hide normal speech bubble while banner takes center stage
    this.tauntBubbleEl.classList.add('hidden');
    sound.playBannerSlide();
    sound.duckForTaunt(duration * 1000);
  }

  _endPenaltyWithRelease() {
    const wasSilence = this.mode === 'silence';
    this.mode = 'playing';
    this.shell.classList.remove('silence-mode');
    this.freezeOverlayEl.classList.add('hidden');
    this.freezeOverlayEl.classList.remove('silence');

    if (this.mistakes >= 8 && this.swarmChildren.length > 0) {
      // Persistent Swarm! Children stay bouncing/laughing until player pops 3 good balls
      this.persistentSwarmClearLeft = 3;
      this.swarmEscapeLeftEl.textContent = '3';
      this.swarmEscapePillEl.classList.remove('hidden');
      this.persistentChildren = this.swarmChildren.map((c, idx) => {
        c.mode = 'persistent';
        c.anchorX = Math.max(40, Math.min(this.width - 40, this.width * (0.18 + idx * 0.16)));
        c.anchorY = this.thumbBounds.top + 28 + (idx % 2) * 26;
        c.orbitRadius = 26;
        return c;
      });
      this.swarmChildren = [];
    } else {
      // Beat 5: Children pop themselves in cascade with sad mocking sounds!
      this.swarmChildren.forEach((c, idx) => {
        setTimeout(() => {
          this._spawnParticles(c.x, c.y, '#a688ff', 6, 0.9);
          sound.playChildDeflate(1.0 + idx * 0.08);
        }, idx * 75);
      });
      this.swarmChildren = [];
    }

    if (wasSilence) {
      sound.playSilenceCue();
    } else {
      sound.playRelease();
    }
    sound.haptic('double');

    if (this.tauntingBall) {
      this._spawnParticles(this.tauntingBall.x, this.tauntingBall.y, '#ff3b30', 15, 1.5);
      this.floatingTexts.push(
        new FloatingText(this.tauntingBall.x, this.tauntingBall.y - 20, 'GOTCHA!', '#b8ff2e', 18)
      );
      this.tauntingBall.state = 'dead';
      this.tauntingBall = null;
    }

    this.shakeMag = Math.max(this.shakeMag, 6.5);
    this.flashAlpha = 0.22;
    this.flashColor = '#b8ff2e';

    // 3-ball catch-up burst
    for (let i = 0; i < 3; i++) {
      const pos = this._randomThumbPos(24);
      const isRedeem = i === 0 && this.hadHighComboBreak;
      this.balls.push(
        new TargetBall({
          kind: isRedeem ? 'redeem' : 'normal',
          x: pos.x,
          y: pos.y,
          color: i % 2 === 0 ? '#b8ff2e' : '#ff2e88',
          ttl: 1.8,
        })
      );
    }
    this.hadHighComboBreak = false;
  }

  // --- SET 2: THE SPLIT (Structural Invasion) ---
  _triggerSplitInvasion() {
    this.splitTriggeredThisRun = true;
    this.split.active = true;
    this.split.timer = 0;
    this.split.stage = 0;
    this.split.gap = 0;
    this.split.tiltDeg = 0;
    this.split.fallY = 0;
    this.split.fractureProgress = 0;
    this.split.healProgress = 0;
    this.split.seamFlash = 0;
    this.split.laughLoopTimer = 0;
    this.split.children = [];

    // Beat 0 — The Tell (0.0s): Master Ball puffs up, eyes wide, ring flashes white, sub-bass rumble
    this.master.setSplitPose('puff');
    sound.playSplitRumble();
    sound.haptic('rumble');
  }

  _updateSplit(dt) {
    const s = this.split;
    s.timer += dt;
    if (s.seamFlash > 0) s.seamFlash = Math.max(0, s.seamFlash - dt * 6);

    // Beat 1 — The Poop (0.4s): violent contract + eject 10 tiny children radially (some at camera!)
    if (s.stage === 0 && s.timer >= 0.4) {
      s.stage = 1;
      this.master.setSplitPose('contract');
      sound.playSplitBlorp();
      sound.haptic('heavy');
      for (let i = 0; i < 10; i++) {
        const angle = Math.PI * 0.1 + (i / 9) * Math.PI * 0.8;
        const speed = 155 + Math.random() * 145;
        const atCamera = i === 3 || i === 5 || i === 7;
        const child = new ChildBall({
          startX: this.master.x,
          startY: this.master.y + this.master.radius * 0.75,
          radius: Math.max(9, Math.round(this.master.radius * 0.25)), // 25% size
          variant: CHILD_VARIANTS[i % CHILD_VARIANTS.length],
          mode: 'split_spray',
          atCamera,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          orbitAngle: (i / 10) * Math.PI * 2,
          anchorY:
            this.thumbBounds.top +
            35 +
            (i / 10) * (this.thumbBounds.bottom - this.thumbBounds.top - 70),
        });
        s.children.push(child);
        setTimeout(() => {
          if (s.active) sound.playSplitPip(i);
        }, i * 20);
      }
    }

    // Beat 2A — Crack tears top-to-bottom (0.60s -> 0.67s, ~4 frames)
    if (s.stage === 1 && s.timer >= 0.6) {
      s.stage = 1.5;
      this.master.setSplitPose('none');
      s.fractureProgress = 0.05;
    }

    if (s.stage === 1.5) {
      s.fractureProgress = Math.min(1, (s.timer - 0.6) / 0.07);
      if (s.fractureProgress >= 1) {
        // Frame 5: Crack reaches bottom -> 1-frame full-white flash + glass shatter + whoosh!
        s.stage = 2;
        sound.playCrack();
        sound.playSplitWhoosh();
        sound.haptic('shatter');
        this.flashColor = '#ffffff';
        this.flashAlpha = 0.85;
        this.shakeMag = Math.max(this.shakeMag, 4.5);

        // Squeeze existing balls into Left (0..25%) or Right (75..100%) strips
        const midX = this.width * 0.5;
        for (const b of this.balls) {
          const isLeft = b.x < midX;
          b.splitZone = isLeft ? 'left' : 'right';
          b.x = isLeft
            ? Math.min(b.x, this.width * 0.22)
            : Math.max(b.x, this.width * 0.78);
        }
        // Ensure targets exist in both narrow side strips so player adapts immediately
        if (this.balls.filter((b) => b.state === 'alive').length < 2) {
          const posL = { x: this.width * 0.14, y: (this.thumbBounds.top + this.thumbBounds.bottom) * 0.52 };
          const posR = { x: this.width * 0.86, y: (this.thumbBounds.top + this.thumbBounds.bottom) * 0.62 };
          this.balls.push(
            new TargetBall({ kind: 'normal', x: posL.x, y: posL.y, radius: 19, color: '#ff2e88', ttl: 1.5, splitZone: 'left' }),
            new TargetBall({ kind: 'normal', x: posR.x, y: posR.y, radius: 19, color: '#b8ff2e', ttl: 1.5, splitZone: 'right' })
          );
        }
      }
    }

    // Beat 2B — Separation over ~6 frames (0.67s -> 0.80s): ease-out to 15% gap & ±2° tilt
    if (s.stage >= 2 && s.stage < 4) {
      const sepT = Math.max(0, Math.min(1, (s.timer - 0.67) / 0.13));
      const easeOut = 1 - Math.pow(1 - sepT, 3);
      s.gap = this.width * 0.155 * easeOut;
      s.tiltDeg = 2.0 * easeOut;
      s.fallY = 6 * easeOut;

      // Children pour into center void gap
      if (sepT >= 0.25) {
        s.children.forEach((c) => {
          c.mode = 'split_void';
        });
      }

      // Layered synthetic "ha ha" loop every 0.5s during Beat 3
      s.laughLoopTimer -= dt;
      if (s.laughLoopTimer <= 0 && s.timer >= 0.8) {
        s.laughLoopTimer = 0.5;
        sound.playSwarmHa(0.95 + Math.random() * 0.25);
        setTimeout(() => {
          if (s.active && s.stage < 4) sound.playSwarmHa(1.2 + Math.random() * 0.25);
        }, 120);
      }
    }

    // Beat 4 — The Mockery (1.0s): split-straddling banner with illogical line
    if (s.stage === 2 && s.timer >= 1.0) {
      s.stage = 3;
      const line = SPLIT_LINES[Math.floor(Math.random() * SPLIT_LINES.length)];
      this._showBanner(line, 'WHY?', 'smug', 1.65, true);
    }

    // Beat 5 — The Collapse (2.8s -> 2.0s after Beat 3): left-to-right 10-pop drumroll over 0.4s + fast 3-frame snap-back!
    if (s.stage === 3 && s.timer >= 2.8) {
      s.stage = 4;
      s.children.sort((a, b) => a.x - b.x); // Pop left to right!
      s.collapsePopIndex = 0;
      s.collapsePopTimer = 0;
    }

    if (s.stage === 4) {
      s.collapsePopTimer -= dt;
      while (s.collapsePopTimer <= 0 && s.children.length > 0) {
        const c = s.children.shift();
        this._spawnParticles(c.x, c.y, '#a688ff', 5, 0.9);
        // 10 pops in cascade over 0.4s, ending on a low pop
        const rate = Math.max(0.65, 1.35 - s.collapsePopIndex * 0.075);
        sound.playSwarmChildPop(rate);
        s.collapsePopIndex += 1;
        s.collapsePopTimer += 0.04;
      }

      if (s.children.length === 0) {
        // Faster snap-back (~3 frames / 50ms) with ease-in feel
        s.gap = Math.max(0, s.gap - this.width * dt * 3.4);
        const ratio = s.gap / (this.width * 0.155);
        s.tiltDeg = 2.0 * ratio;
        s.fallY = 6 * ratio;

        if (s.gap <= 0.5) {
          s.gap = 0;
          s.tiltDeg = 0;
          s.fallY = 0;
          s.seamFlash = 1.0;
          s.healProgress = 1.0;
          s.stage = 4.5;
          sound.playSplitClack();
          sound.haptic('tap');
          this.shakeMag = Math.max(this.shakeMag, 2.2); // crisp 2px rejoin impact shake
          for (const b of this.balls) b.splitZone = null;
        }
      }
    }

    // Zip jagged crack shut bottom-to-top after clack
    if (s.stage === 4.5) {
      s.healProgress = Math.max(0, s.healProgress - dt * 11);
      if (s.healProgress <= 0) {
        s.stage = 5;
      }
    }

    // Beat 6 — The Aftermath (3.45s): gaslighting closing line + single "hm."
    if (s.stage === 5 && s.timer >= 3.45) {
      s.active = false;
      const line = SPLIT_GASLIGHT_LINES[Math.floor(Math.random() * SPLIT_GASLIGHT_LINES.length)];
      this._deliverTaunt({ line, behavior: 'slow_blink', sound: 'low_hum', tone: 'neutral' }, 2.2);
    }

    // Cycle child behaviors every 0.5s: Bounce -> Chase -> Gossip -> Point -> Cycle
    const behaviors = ['bounce', 'chase', 'gossip', 'point', 'cycle'];
    const phaseIdx = Math.floor(s.timer / 0.5) % behaviors.length;
    const splitContext = {
      centerX: this.width * 0.5,
      gapHalfW: Math.max(18, s.gap * 0.5),
      topY: this.thumbBounds.top,
      bottomY: this.thumbBounds.bottom,
      phaseName: behaviors[phaseIdx],
      phaseIndex: 0,
    };

    s.children.forEach((c, idx) => {
      splitContext.phaseIndex = idx;
      c.update(dt, this.pointer, splitContext);
    });
  }

  _advanceDuelRound() {
    this.duelRound += 1;
    this.score += 250;
    this._refreshHud(true);
    this._renderModePips();

    sound.playCrack();
    sound.playRelease();
    sound.haptic('shatter');
    this.shakeMag = Math.max(this.shakeMag, 8);
    this.flashColor = '#ffd13b';
    this.flashAlpha = 0.28;
    this._spawnParticles(this.master.x, this.master.y, '#ffd13b', 15, 1.5);

    const cfg =
      this.duelRound === 2
        ? { maxShield: 20, hp: 4, duelMoveAmp: 58, isZen: false }
        : { maxShield: 24, hp: 5, duelMoveAmp: 92, isZen: false };
    this.master.setRoundConfig(cfg);
    this.phasePillEl.textContent = `ROUND ${this.duelRound}/3`;

    // Master Ball fights back by spawning 2 decoy balls!
    for (let i = 0; i < 2; i++) {
      const pos = this._randomThumbPos(24);
      this.balls.push(new TargetBall({ kind: 'forbidden', x: pos.x, y: pos.y, ttl: 1.65 }));
    }

    const line =
      this.duelRound === 2 ? 'Okay, lucky shot. Round 2!' : 'ENOUGH. Round 3. No mercy.';
    this._deliverTaunt({ line, behavior: 'tremble', sound: 'panic_tremolo', tone: 'panic' }, 2.6);
  }

  _triggerBossDefeat() {
    this.mode = 'cascade';
    this.split.active = false;
    this.split.gap = 0;
    this.balls = [];
    this.tells = [];
    this.splitPairs = new Map();
    this.fuseChains = new Map();
    this.gravityWell = null;
    this.rhythmBeatPhase = 0;
    this.rhythmPulseAlpha = 0;
    this.beatSyncedSpawnPending = false;
    this.swarmChildren = [];
    this.persistentChildren = [];
    this.swarmEscapePillEl.classList.add('hidden');
    this.freezeOverlayEl.classList.add('hidden');
    this.mockeryBannerEl.classList.add('hidden');
    this.shell.classList.remove('silence-mode');

    sound.playBossDefeat();
    sound.haptic('shatter');
    this.score += 500;
    this._refreshHud(true);

    this._deliverTaunt(
      this.taunts.pickTaunt({
        nowSec: this.sessionTime,
        event: 'defeat',
      }),
      3.5
    );

    for (let i = 0; i < 7; i++) {
      const angle = (i / 7) * Math.PI * 2 + Math.random() * 0.3;
      this.shards.push(new BossShard(this.master.x, this.master.y, angle));
    }

    for (let i = 0; i < 20; i++) {
      const angle = (i / 20) * Math.PI * 2;
      const speed = 110 + Math.random() * 190;
      const colors = ['#ff2e88', '#b8ff2e', '#ffd13b', '#2de2e6'];
      this.balls.push(
        new TargetBall({
          kind: 'cascade',
          x: this.master.x,
          y: this.master.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 90,
          color: colors[i % colors.length],
          cascadeDelay: 0.45 + i * 0.055,
        })
      );
    }
  }

  _chargeBattery(amount, label) {
    this.batteryLevel = Math.min(100, this.batteryLevel + amount);
    this.batteryCrashTimer = 0;
    this.sideBatteryEl.classList.remove('crashed', 'dipping');
    this.sideBatteryFillEl.style.height = `${this.batteryLevel.toFixed(1)}%`;
    if (label) {
      this.sideBatteryDeltaEl.textContent = label;
      this.sideBatteryDeltaEl.className = 'side-battery-delta show';
      this.batteryDeltaTimer = 0.75;
    }
    this._syncBatteryTier();
  }

  _crashBattery(amount, label = 'DIP') {
    this.batteryLevel = Math.max(4, this.batteryLevel - amount);
    this.batteryCrashTimer = 0.45;
    this.sideBatteryEl.classList.remove('overcharge', 'dipping');
    this.sideBatteryEl.classList.add('crashed');
    this.sideBatteryFillEl.style.height = `${this.batteryLevel.toFixed(1)}%`;
    this.sideBatteryDeltaEl.textContent = label;
    this.sideBatteryDeltaEl.className = 'side-battery-delta show down';
    this.batteryDeltaTimer = 0.85;
  }

  _syncBatteryTier() {
    const pbBeat =
      this.selectedMode === 'gauntlet' &&
      (this.stats.gauntletBest || 0) > 0 &&
      this.score >= this.stats.gauntletBest;
    const isOver = this.batteryLevel >= 80 || this.combo >= 10 || pbBeat;
    this.sideBatteryEl.classList.toggle('overcharge', isOver && this.batteryCrashTimer <= 0);
  }

  _updateSideBattery(dt) {
    if (this.batteryDeltaTimer > 0) {
      this.batteryDeltaTimer -= dt;
      if (this.batteryDeltaTimer <= 0) {
        this.sideBatteryDeltaEl.classList.remove('show');
      }
    }
    if (this.batteryCrashTimer > 0) {
      this.batteryCrashTimer -= dt;
      if (this.batteryCrashTimer <= 0) {
        this.sideBatteryEl.classList.remove('crashed');
      }
    }
    if (this.mode === 'playing' && this.hasFirstPop) {
      const drain = this.combo > 0 ? 3.8 : 6.4;
      this.batteryLevel = Math.max(4, this.batteryLevel - drain * dt);
      this.sideBatteryFillEl.style.height = `${this.batteryLevel.toFixed(1)}%`;
      const isDipping = this.batteryLevel < 32 && this.combo === 0 && this.batteryCrashTimer <= 0;
      this.sideBatteryEl.classList.toggle('dipping', isDipping);
      this._syncBatteryTier();
    }
  }

  _breakCombo(dramatic) {
    this.combo = 0;
    this.comboDecayTimer = 0;
    this.comboEl.textContent = 'x1';
    this.comboDecayBarEl.style.width = '0%';
    this.comboWrapEl.classList.remove('hot');
    this._crashBattery(dramatic ? 28 : 14, dramatic ? 'CRASH!' : 'DIP');
    if (dramatic) {
      this.comboWrapEl.classList.add('shatter');
      setTimeout(() => this.comboWrapEl.classList.remove('shatter'), 350);
    }
  }

  _deliverTaunt(taunt, duration = 2.6) {
    if (!taunt || !taunt.line) return;
    // Don't pop normal speech bubble over an active Mockery Banner
    if (this.bannerTimer <= 0) {
      this.tauntTextEl.textContent = taunt.line;
      this.tauntBubbleEl.className = `taunt-bubble ${taunt.tone || ''}`.trim();
      this.tauntHideTimer = duration;
    }
    this.master.showBlush = taunt.bucketId === 'false_mercy';
    if (taunt.behavior) {
      this.master.triggerBehavior(taunt.behavior, Math.min(1.1, duration * 0.45));
    }
    if (taunt.sound) {
      sound.playTauntCue(taunt.sound, duration * 1000);
    }
  }

  _spawnParticles(x, y, color, count, speedScale) {
    const budget = Math.min(count, 15);
    if (this.particles.length > 90) {
      this.particles.splice(0, this.particles.length - 75);
    }
    for (let i = 0; i < budget; i++) {
      this.particles.push(new Particle(x, y, color, speedScale));
    }
  }

  _refreshHud(bump = false) {
    this.scoreEl.textContent = String(this.score);
    this.sideScoreEl.textContent = String(this.score);
    if (bump) {
      this.scoreEl.classList.add('bump');
      this.sideScoreEl.classList.add('bump');
      setTimeout(() => {
        this.scoreEl.classList.remove('bump');
        this.sideScoreEl.classList.remove('bump');
      }, 90);
    }

    const mult = (1 + Math.floor(this.combo / 5) * 0.5).toFixed(1).replace('.0', '');
    this.comboEl.textContent = this.combo > 0 ? `${this.combo} · x${mult}` : 'x1';
    if (this.combo >= 10) this.comboWrapEl.classList.add('hot');
    else this.comboWrapEl.classList.remove('hot');
  }

  _finishSession(bossDefeated) {
    this.mode = 'gameover';
    this.split.active = false;
    this.split.gap = 0;
    this.tauntBubbleEl.classList.add('hidden');
    this.mockeryBannerEl.classList.add('hidden');
    this.swarmEscapePillEl.classList.add('hidden');
    this.freezeOverlayEl.classList.add('hidden');
    this.sideBatteryEl.classList.add('hidden');
    this.gravityWell = null;
    this.shell.classList.remove('silence-mode');

    // Track Split rarity across sessions (never twice in a row)
    this.stats.lastSessionHadSplit = this.splitTriggeredThisRun;

    const today = new Date().toISOString().slice(0, 10);
    if (this.stats.lastPlayedDate && this.stats.lastPlayedDate !== today) {
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      this.stats.streakDays =
        this.stats.lastPlayedDate === yesterday ? (this.stats.streakDays || 1) + 1 : 1;
    }
    this.stats.lastPlayedDate = today;

    let isNewBest = false;
    let prevBest = 0;
    let diffToBest = 0;

    if (this.selectedMode === 'gauntlet') {
      prevBest = this.stats.gauntletBest || 0;
      isNewBest = this.score > prevBest;
      diffToBest = prevBest - this.score;
      if (isNewBest) {
        this.stats.gauntletBest = this.score;
        this.stats.bestScore = Math.max(this.stats.bestScore || 0, this.score);
        this.bestEl.textContent = String(this.score);
      }
    } else if (this.selectedMode === 'endurance') {
      const sec = Math.floor(this.sessionTime);
      prevBest = this.stats.enduranceBestSec || 0;
      isNewBest = sec > prevBest;
      if (isNewBest) {
        this.stats.enduranceBestSec = sec;
      }
    } else if (this.selectedMode === 'duel') {
      if (bossDefeated) {
        this.stats.duelWins = (this.stats.duelWins || 0) + 1;
        isNewBest = true;
      }
    }

    if (isNewBest) {
      sound.playPersonalBest();
      sound.haptic('success');
    }

    const avgReaction =
      this.reactionSamples.length > 0
        ? Math.round(this.reactionSamples.reduce((a, b) => a + b, 0) / this.reactionSamples.length)
        : null;

    let comparisonMsg = '';
    if (avgReaction && this.stats.lastAvgReactionMs) {
      const pct = Math.round(
        ((this.stats.lastAvgReactionMs - avgReaction) / this.stats.lastAvgReactionMs) * 100
      );
      if (pct >= 2) comparisonMsg = `You're ${pct}% faster than last run.`;
      else if (pct <= -2) comparisonMsg = `${Math.abs(pct)}% slower than last run — warm up again.`;
      else comparisonMsg = 'Dead even with your last pace.';
    } else if (avgReaction) {
      comparisonMsg = 'Baseline reaction locked in.';
    }
    if (avgReaction) {
      this.stats.lastAvgReactionMs = avgReaction;
    }

    this._saveStats(true);

    if (this.selectedMode === 'endurance') {
      this.endVerdictEl.textContent = 'COMPOSURE BROKEN.';
      this.endVerdictEl.className = 'end-verdict lost';
      this.endBossLineEl.textContent = '"Told you. Everyone breaks eventually."';
      this.endScoreLabelEl.textContent = 'SURVIVED';
      this.endScoreEl.textContent = this._formatDuration(this.sessionTime);
      this.endDeltaEl.textContent = isNewBest
        ? 'NEW SURVIVAL RECORD'
        : `BEST: ${this._formatDuration(this.stats.enduranceBestSec)} · SCORE ${this.score}`;
    } else if (this.selectedMode === 'duel') {
      this.endVerdictEl.textContent = bossDefeated ? 'DUEL WON.' : 'OUTLASTED.';
      this.endVerdictEl.className = bossDefeated ? 'end-verdict' : 'end-verdict lost';
      this.endBossLineEl.textContent = bossDefeated
        ? `"${this.tauntTextEl.textContent || '...fine. FINE. Three rounds. You win.'}"`
        : '"Three rounds. You weren\'t even close."';
      this.endScoreLabelEl.textContent = 'DUEL SCORE';
      this.endScoreEl.textContent = String(this.score);
      this.endDeltaEl.textContent = `TOTAL WINS: ${this.stats.duelWins || 0}`;
    } else {
      this.endVerdictEl.textContent = bossDefeated ? 'ARGUMENT SETTLED.' : 'TIME UP.';
      this.endVerdictEl.className = bossDefeated ? 'end-verdict' : 'end-verdict lost';
      this.endBossLineEl.textContent = bossDefeated
        ? `"${this.tauntTextEl.textContent || '...fine. FINE. You win this one.'}"`
        : '"Still standing. Run it back?"';
      this.endScoreLabelEl.textContent = 'FINAL SCORE';
      this.endScoreEl.textContent = String(this.score);
      if (isNewBest) {
        this.endDeltaEl.textContent = 'NEW PERSONAL BEST';
      } else if (diffToBest > 0 && diffToBest <= 120) {
        this.endDeltaEl.textContent = `ONLY ${diffToBest} PTS FROM YOUR RECORD`;
      } else {
        this.endDeltaEl.textContent = `PERSONAL BEST: ${this.stats.gauntletBest || 0}`;
      }
    }

    this.endComboEl.textContent = `${this.maxCombo}x`;
    this.endReactionEl.textContent = avgReaction ? `${avgReaction} ms` : '-- ms';
    this.endStreakEl.textContent = `${this.stats.streakDays} DAY${this.stats.streakDays > 1 ? 'S' : ''}`;
    this.endComparisonEl.textContent = comparisonMsg;

    this.gameoverEl.classList.remove('hidden');
  }

  _updateBallArray(dt, timeScale) {
    const hooks = {
      onApproach: (b) => {
        sound.playBallApproach(b.isCurrentlyForbidden(), b.voicePitch);
      },
      onIdleChirp: (b) => {
        sound.playBallIdle(b.voicePitch);
      },
      onFlee: (b) => {
        sound.playBallFlee(b.voicePitch);
      },
      onFeintCue: (b) => {
        sound.playFeintSwell(b.voicePitch);
      },
      onFuseTick: (b) => {
        sound.playFuseTick(b.fuseIndex);
      },
      onRatCornered: (b) => {
        sound.playRatCornered(b.voicePitch);
        this.floatingTexts.push(new FloatingText(b.x, b.y - 22, 'CORNERED!', '#ffd13b', 13));
      },
      onParasiteLatch: () => {
        sound.playParasiteLatch();
      },
      onParasiteDrain: (b) => {
        sound.playParasiteDrain();
        if (this.selectedMode !== 'zen') {
          this.master.healShield(0.85);
        }
        this._crashBattery(5, 'LEECH');
        this.floatingTexts.push(new FloatingText(b.x, b.y - 18, 'LEECH', '#fda4af', 11));
      },
    };

    const activeBounds =
      this.split.active && this.split.gap > 8
        ? {
            ...this.thumbBounds,
            splitActive: true,
            leftStripRight: this.width * 0.25,
            rightStripLeft: this.width * 0.75,
          }
        : this.thumbBounds;

    // Phase 1 System 1: Advance pre-spawn Tells and materialize TargetBalls on completion
    for (let i = this.tells.length - 1; i >= 0; i--) {
      const tell = this.tells[i];
      if (tell.update(dt, timeScale)) {
        const opts = tell.ballOpts;
        const ball = new TargetBall(opts);
        this.balls.push(ball);
        sound.playBallSpawn(ball.voicePitch * (opts.isDiegeticIntro ? 0.82 : 1));
        this.tells.splice(i, 1);
      }
    }

    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      const res = b.update(dt, activeBounds, this.pointer, timeScale, hooks, this.gravityWell);

      if (res === 'pop_now') {
        this._completeBallPop(b);
        this.balls.splice(i, 1);
      } else if (res === 'feint_selfpop') {
        sound.playSadSelfPop();
        this._spawnParticles(b.x, b.y, b.color, 9, 0.85);
        this.floatingTexts.push(new FloatingText(b.x, b.y - 16, 'TOO SLOW!', '#2de2e6', 14));
        this.balls.splice(i, 1);
      } else if (res === 'fuse_detonate') {
        sound.playFuseBoom();
        sound.haptic('error');
        this.shakeMag = Math.max(this.shakeMag, 8.5);
        this.flashColor = '#ff6b35';
        this.flashAlpha = 0.28;
        this._breakCombo(this.combo >= 6);
        this._spawnParticles(b.x, b.y, '#ff6b35', 16, 1.4);
        this.floatingTexts.push(new FloatingText(b.x, b.y - 16, 'BOOM!', '#ff3b30', 16));
        const chainId = b.fuseChainId;
        this.balls.splice(i, 1);
        if (chainId) {
          this.fuseChains.delete(chainId);
          for (let j = this.balls.length - 1; j >= 0; j--) {
            if (this.balls[j].kind === 'fuse' && this.balls[j].fuseChainId === chainId) {
              const sib = this.balls[j];
              this._spawnParticles(sib.x, sib.y, '#ff6b35', 12, 1.2);
              this.floatingTexts.push(new FloatingText(sib.x, sib.y - 12, 'BOOM!', '#ff3b30', 14));
              this.balls.splice(j, 1);
              if (j < i) i -= 1;
            }
          }
        }
        if (this.selectedMode === 'endurance') {
          this._loseEnduranceLife('FUSE BOOM! -1 LIFE');
        }
        this._crashBattery(42, 'BOOM!');
      } else if (res === 'expired') {
        if (b.isDiegeticIntro) {
          sound.playSadSelfPop();
          this._spawnParticles(b.x, b.y, '#ff3b30', 8, 0.7);
          this.floatingTexts.push(new FloatingText(b.x, b.y - 16, 'GOOD. AVOID RED.', '#8b92a8', 13));
        } else if (b.kind === 'bait' && b.revealed) {
          sound.playRestraint();
          this.score += 35;
          this.master.damageShield(1.8);
          this._refreshHud(true);
          this.floatingTexts.push(new FloatingText(b.x, b.y - 16, 'SHARP EYES +35', '#2de2e6', 14));
        } else if (b.kind === 'debt') {
          this._breakCombo(false);
          this.floatingTexts.push(new FloatingText(b.x, b.y - 14, 'DEBT MISSED', '#ff9f0a', 13));
        } else if (
          this.selectedMode === 'endurance' &&
          !b.isFirstIntro &&
          !b.isCurrentlyForbidden() &&
          b.kind !== 'cascade'
        ) {
          this._loseEnduranceLife('ESCAPED! -1 LIFE');
        }
        this.balls.splice(i, 1);
      }
    }
  }

  _loop(now) {
    requestAnimationFrame((t) => this._loop(t));
    const rawDt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    if (this.paused) return;

    this._update(rawDt);
    this._render();
  }

  _update(dt) {
    if (this.shakeMag > 0.1) {
      this.shakeMag *= Math.pow(0.001, dt);
    } else {
      this.shakeMag = 0;
    }

    if (this.flashAlpha > 0) {
      const rate = this.flashColor === '#ffffff' ? 14 : 2.8;
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * rate);
    }

    if (this.rhythmPulseAlpha > 0) {
      this.rhythmPulseAlpha = Math.max(0, this.rhythmPulseAlpha - dt * 3.4);
    }

    if (this.pointerIdleTimer > 0) {
      this.pointerIdleTimer -= dt;
      if (this.pointerIdleTimer <= 0) {
        this.pointer.active = false;
      }
    }

    this._updateSideBattery(dt);

    if (this.tauntHideTimer > 0) {
      this.tauntHideTimer -= dt;
      if (this.tauntHideTimer <= 0) {
        this.tauntBubbleEl.classList.add('hidden');
      }
    }

    // Banner typewriter & lifetime
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      drawBannerFace(this.bannerFaceCtx, this.sessionTime, this.bannerMood);
      if (this.bannerTypedIndex < this.bannerTargetText.length) {
        this.bannerTypeTimer -= dt;
        if (this.bannerTypeTimer <= 0) {
          this.bannerTypedIndex += 1;
          this.bannerTextEl.textContent = this.bannerTargetText.slice(0, this.bannerTypedIndex);
          if (this.bannerTypedIndex % 2 === 1) sound.playTypewriterClick();
          this.bannerTypeTimer = 0.026;
        }
      }
      if (this.bannerTimer <= 0) {
        this.mockeryBannerEl.classList.add('hidden');
        this.mockeryBannerEl.classList.remove('split-straddle');
      }
    }

    const bubbleY = Math.round(this.master.y + this.master.radius * this.master.scaleY + 14);
    this.tauntBubbleEl.style.setProperty('--bubble-y', `${bubbleY}px`);

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      this.particles[i].update(dt);
      if (this.particles[i].life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      this.floatingTexts[i].update(dt);
      if (this.floatingTexts[i].life <= 0) this.floatingTexts.splice(i, 1);
    }
    for (let i = this.shards.length - 1; i >= 0; i--) {
      this.shards[i].update(dt);
      if (this.shards[i].life <= 0) this.shards.splice(i, 1);
    }
    if (this.mode === 'gameover') return;

    if (this.mode === 'title') {
      this._updateTitle(dt);
      return;
    }

    if (this.mode === 'paused') {
      this.master.update(dt, this.pointer, false, true);
      return;
    }

    for (const c of this.persistentChildren) {
      c.update(dt, this.pointer);
    }

    if (this.mode === 'curtain') {
      this._updateCurtain(dt);
      return;
    }

    if (this.mode === 'cascade') {
      this.master.update(dt, this.pointer, false);
      for (let i = this.balls.length - 1; i >= 0; i--) {
        const res = this.balls[i].update(dt, this.thumbBounds, this.pointer, 1);
        if (res === 'cascade_pop') {
          const b = this.balls[i];
          sound.playPop(10 + Math.floor((20 - this.balls.length) * 0.3));
          sound.haptic('tap');
          this.shakeMag = Math.max(this.shakeMag, 3.5);
          this._spawnParticles(b.x, b.y, b.color, 10, 1.2);
          this.score += 25;
          this._refreshHud(true);
          this.balls.splice(i, 1);
        }
      }
      if (this.balls.length === 0 && this.master.state === 'defeated') {
        this._finishSession(true);
      }
      return;
    }

    if (this.mode === 'freeze' || this.mode === 'silence') {
      this.freezeTimer -= dt;
      this.freezeElapsed += dt;

      if (this.mode === 'freeze') {
        this.freezeCountdownEl.textContent = Math.max(0, this.freezeTimer).toFixed(1);
        for (const ev of this.swarmSequenceEvents) {
          if (!ev.fired && this.freezeElapsed >= ev.at) {
            ev.fired = true;
            ev.fn();
          }
        }
        for (const c of this.swarmChildren) {
          c.update(dt, this.pointer);
        }
      }

      this.master.update(dt, this.pointer, true);
      this._updateBallArray(dt, 0.16);

      if (this.freezeTimer <= 0) {
        this._endPenaltyWithRelease();
      }
      return;
    }

    if (this.hasFirstPop) {
      this.sessionTime += dt;

      // Combo decay timer (not enforced in Zen!)
      if (this.selectedMode !== 'zen' && this.combo > 0) {
        this.comboDecayTimer -= dt;
        const pct = Math.max(0, Math.min(100, (this.comboDecayTimer / COMBO_DECAY_WINDOW) * 100));
        this.comboDecayBarEl.style.width = `${pct}%`;
        if (this.comboDecayTimer <= 0) {
          this.combo = Math.max(0, this.combo - 1);
          this.comboDecayTimer = this.combo > 0 ? 0.85 : 0;
          this._refreshHud(false);
        }
      } else {
        this.comboDecayBarEl.style.width = '0%';
      }

      // Mode-specific HUD clock, phases & escalation
      if (this.selectedMode === 'gauntlet') {
        const pct = Math.min(100, (this.sessionTime / SESSION_DURATION) * 100);
        this.timerBarEl.style.width = `${pct}%`;
        const rem = Math.max(0, Math.ceil(SESSION_DURATION - this.sessionTime));
        this.clockEl.textContent = this._formatDuration(rem);

        const phase = this._getPhase();
        if (phase !== this.lastPhase) {
          this.lastPhase = phase;
          sound.playPhaseTransition();
        }
        this.phasePillEl.textContent = phase;
        this.phasePillEl.className = `phase-pill ${
          phase === 'PRESSURE' ? 'pressure' : phase === 'CLIMAX' ? 'climax' : ''
        }`.trim();

        // Gauntlet last 10s: Master Ball counts down mocking each second!
        if (rem <= 10 && rem >= 1 && rem !== this.lastCountdownSec) {
          this.lastCountdownSec = rem;
          this._deliverTaunt(
            {
              line: rem <= 3 ? `${rem}!!` : `${rem}...`,
              behavior: 'nervous_wobble',
              sound: 'smug_chirp',
              tone: 'panic',
            },
            0.9
          );
        }

        if (this.sessionTime > 76 && this.master.state === 'immune') {
          this.master.damageShield(dt * 2.5);
        }

        if (this.sessionTime >= SESSION_DURATION) {
          sound.playRelease();
          this._finishSession(false);
          return;
        }
      } else if (this.selectedMode === 'endurance') {
        this.clockEl.textContent = this._formatDuration(this.sessionTime);
        this.timerBarEl.style.width = `${Math.min(100, (this.sessionTime / 90) * 100)}%`;
        if (!this.enduranceCheating && this.sessionTime >= 60) {
          this.enduranceCheating = true;
          this.phasePillEl.textContent = 'CHEATING';
          this.phasePillEl.className = 'phase-pill climax';
          sound.playPhaseTransition();
          this._deliverTaunt(
            { line: 'Okay. No more playing fair.', behavior: 'lean_in', sound: 'roast_snap', tone: 'roast' },
            2.6
          );
        }
      } else if (this.selectedMode === 'duel') {
        this.clockEl.textContent = this._formatDuration(this.sessionTime);
        this.timerBarEl.style.width = `${Math.min(100, (this.duelRound / 3) * 100)}%`;
        this.phasePillEl.textContent = `ROUND ${this.duelRound}/3`;
        this.phasePillEl.className = `phase-pill ${this.duelRound === 3 ? 'climax' : 'pressure'}`;
      } else if (this.selectedMode === 'zen') {
        this.clockEl.textContent = '∞';
        this.timerBarEl.style.width = '100%';
        this.phasePillEl.textContent = 'ZEN';
        this.phasePillEl.className = 'phase-pill';
      }

      // Trigger rare Set 2 Split Invasion (Gauntlet & Endurance only, 40s-70s)
      if (
        this.splitAllowed &&
        !this.splitTriggeredThisRun &&
        !this.split.active &&
        this.sessionTime >= this.splitTriggerTime &&
        this.master.state === 'immune'
      ) {
        this._triggerSplitInvasion();
      }

      if (this.split.active) {
        this._updateSplit(dt);
      }

      // Phase 3 System 5: Orbit / Gravity Well anomaly
      if (this.gravityWell) {
        if (this.gravityWell.update(dt, 1)) {
          this.gravityWell = null;
        }
      } else if (
        this.selectedMode !== 'zen' &&
        !this.split.active &&
        (this._getPhase() !== 'HONEYMOON' && this._getPhase() !== 'INTRO')
      ) {
        this.wellCooldown -= dt;
        if (this.wellCooldown <= 0) {
          const padX = 76;
          const padY = 64;
          const minX = this.thumbBounds.left + padX;
          const maxX = Math.max(minX + 10, this.thumbBounds.right - padX);
          const minY = this.thumbBounds.top + padY;
          const maxY = Math.max(minY + 10, this.thumbBounds.bottom - padY);
          this.gravityWell = new GravityWell({
            x: minX + Math.random() * (maxX - minX),
            y: minY + Math.random() * (maxY - minY),
            pullRadius: 112,
            ttl: 7.5,
          });
          sound.playWellSpawn();
          this.wellCooldown = 13 + Math.random() * 6;
        }
      }

      // Phase 1 System 6: The Rhythm Ghost (~115-128 BPM)
      this.rhythmBeatPhase += dt * (this._getRhythmBpm() / 60);
      if (this.rhythmBeatPhase >= 1) {
        this.rhythmBeatPhase -= 1;
        this.rhythmPulseAlpha = 1;
        sound.playRhythmPulse(this.selectedMode === 'zen' ? 0.42 : 0.56);
        if (this.beatSyncedSpawnPending) {
          this.beatSyncedSpawnPending = false;
          this._spawnNextWave();
          this.spawnTimer = this._getSpawnInterval();
        }
      }

      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && !this.beatSyncedSpawnPending) {
        // ~60% of spawns lock their Tell onset to the upcoming beat boundary; ~40% stay off-beat
        if (Math.random() < 0.6 && this.rhythmBeatPhase > 0.35) {
          this.beatSyncedSpawnPending = true;
        } else {
          this._spawnNextWave();
          this.spawnTimer = this._getSpawnInterval();
        }
      }

      if (
        this.selectedMode !== 'zen' &&
        !this.split.active &&
        (this.selectedMode !== 'gauntlet' || SESSION_DURATION - this.sessionTime > 11) &&
        this.taunts.canTauntAmbient(this.sessionTime, this.sessionTime)
      ) {
        const taunt = this.taunts.pickTaunt({
          nowSec: this.sessionTime,
          combo: this.combo,
          bossVulnerable: this.master.state === 'vulnerable',
          bossArmorRatio: this.master.shield / this.master.maxShield,
          event: 'ambient',
        });
        this._deliverTaunt(taunt, 2.5);
      }
    }

    this.master.update(dt, this.pointer, false);
    this._updateBallArray(dt, 1);
  }

  _drawPlayfieldContent(ctx) {
    if (this.gravityWell) {
      this.gravityWell.draw(ctx);
    }
    // Tether lines between multi-target pairs
    const pairs = new Map();
    for (const b of this.balls) {
      if (b.kind === 'multi' && b.pairId && b.state === 'alive') {
        if (!pairs.has(b.pairId)) pairs.set(b.pairId, []);
        pairs.get(b.pairId).push(b);
      }
    }
    pairs.forEach((group) => {
      if (group.length === 2) {
        ctx.beginPath();
        ctx.moveTo(group[0].x, group[0].y);
        ctx.lineTo(group[1].x, group[1].y);
        ctx.strokeStyle = 'rgba(184, 255, 46, 0.35)';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    });

    // Phase 2 System 4: Fuse Chain burning wire connections + traveling spark
    const fuseGroups = new Map();
    for (const b of this.balls) {
      if (b.kind === 'fuse' && b.fuseChainId && b.state === 'alive') {
        if (!fuseGroups.has(b.fuseChainId)) fuseGroups.set(b.fuseChainId, []);
        fuseGroups.get(b.fuseChainId).push(b);
      }
    }
    fuseGroups.forEach((nodes) => {
      if (nodes.length < 2) return;
      nodes.sort((a, b) => a.fuseIndex - b.fuseIndex);
      for (let i = 0; i < nodes.length - 1; i++) {
        const a = nodes[i];
        const b = nodes[i + 1];
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = a.fuseLit ? 'rgba(255, 165, 59, 0.72)' : 'rgba(255, 140, 80, 0.32)';
        ctx.lineWidth = a.fuseLit ? 3.2 : 2.2;
        ctx.setLineDash([7, 5]);
        ctx.stroke();
        ctx.setLineDash([]);

        if (a.fuseLit) {
          const prog = Math.max(0, Math.min(1, 1 - a.ttl / Math.max(0.01, a.maxTtl)));
          const sx = a.x + (b.x - a.x) * prog;
          const sy = a.y + (b.y - a.y) * prog;
          ctx.beginPath();
          ctx.arc(sx, sy, 4.2, 0, Math.PI * 2);
          ctx.fillStyle = '#fff3a6';
          ctx.fill();
        }
      }
    });

    // Phase 4 System 9: Parasite crimson siphon tethers to Master Ball
    if (this.selectedMode !== 'zen') {
      for (const b of this.balls) {
        if (b.kind === 'parasite' && b.parasiteLatched && b.state === 'alive') {
          ctx.beginPath();
          ctx.moveTo(b.x, b.y);
          ctx.lineTo(this.master.x, this.master.y);
          ctx.strokeStyle = 'rgba(225, 29, 72, 0.45)';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 5]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }

    for (const t of this.tells) t.draw(ctx);
    for (const b of this.balls) b.draw(ctx);
    for (const c of this.swarmChildren) c.draw(ctx, this.pointer);
    for (const c of this.persistentChildren) c.draw(ctx, this.pointer);
    for (const s of this.shards) s.draw(ctx);
    for (const p of this.particles) p.draw(ctx);
    for (const f of this.floatingTexts) f.draw(ctx);
  }

  _drawCrackLine(ctx, maxProgress = 1, offsetX = 0) {
    if (!this.crackPoints || this.crackPoints.length < 2) return;
    const count = Math.max(2, Math.floor(this.crackPoints.length * maxProgress));
    ctx.beginPath();
    ctx.moveTo(this.crackPoints[0].x + offsetX, this.crackPoints[0].y);
    for (let i = 1; i < count; i++) {
      ctx.lineTo(this.crackPoints[i].x + offsetX, this.crackPoints[i].y);
    }
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  _drawRhythmGhost(ctx) {
    if (this.mode !== 'playing' && this.mode !== 'freeze') return;
    const breath = 0.5 + 0.5 * Math.sin(this.rhythmBeatPhase * Math.PI * 2 - Math.PI * 0.5);
    const strength = breath * 0.032 + (this.rhythmPulseAlpha || 0) * 0.055;
    if (strength <= 0.005) return;

    const cx = this.width * 0.5;
    const cy = this.height * 0.58;
    const rad = Math.max(this.width, this.height) * 0.62;
    const grad = ctx.createRadialGradient(cx, cy, rad * 0.06, cx, cy, rad);
    grad.addColorStop(0, `rgba(98, 72, 190, ${strength.toFixed(3)})`);
    grad.addColorStop(1, 'rgba(20, 22, 30, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);
  }

  _render() {
    const ctx = this.ctx;
    ctx.save();

    if (this.shakeMag > 0.2) {
      const sx = (Math.random() - 0.5) * this.shakeMag * 2;
      const sy = (Math.random() - 0.5) * this.shakeMag * 2;
      ctx.translate(sx, sy);
    }

    if (this.mode === 'silence') {
      ctx.fillStyle = '#08090c';
      ctx.fillRect(-16, -16, this.width + 32, this.height + 32);
      for (const p of this.particles) p.draw(ctx);
      for (const f of this.floatingTexts) f.draw(ctx);
      ctx.restore();
      return;
    }

    // Set 2: Split Structural Rendering (Left tilted half + Black Void + Right tilted half)
    if (this.split.active && this.split.gap > 0.5) {
      const halfW = this.width * 0.5;
      const shift = this.split.gap * 0.5;
      const fallY = this.split.fallY || 0;
      const tiltRad = (this.split.tiltDeg * Math.PI) / 180;

      // Void background between split halves
      ctx.fillStyle = '#050608';
      ctx.fillRect(-16, -16, this.width + 32, this.height + 32);

      // Left half clipped along exact jagged crack polygon
      ctx.save();
      ctx.translate(-shift, fallY);
      ctx.translate(halfW * 0.5, this.height * 0.5);
      ctx.rotate(-tiltRad);
      ctx.translate(-halfW * 0.5, -this.height * 0.5);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (const pt of this.crackPoints) ctx.lineTo(pt.x, pt.y);
      ctx.lineTo(0, this.height);
      ctx.closePath();
      ctx.clip();
      ctx.fillStyle = '#14161e';
      ctx.fillRect(0, 0, this.width, this.height);
      this._drawRhythmGhost(ctx);
      this._drawPlayfieldContent(ctx);
      this._drawCrackLine(ctx, 1, 0);
      ctx.restore();

      // Right half clipped along exact jagged crack polygon
      ctx.save();
      ctx.translate(shift, fallY);
      ctx.translate(halfW * 1.5, this.height * 0.5);
      ctx.rotate(tiltRad);
      ctx.translate(-halfW * 1.5, -this.height * 0.5);
      ctx.beginPath();
      ctx.moveTo(this.width, 0);
      for (const pt of this.crackPoints) ctx.lineTo(pt.x, pt.y);
      ctx.lineTo(this.width, this.height);
      ctx.closePath();
      ctx.clip();
      ctx.fillStyle = '#14161e';
      ctx.fillRect(0, 0, this.width, this.height);
      this._drawRhythmGhost(ctx);
      this._drawPlayfieldContent(ctx);
      this._drawCrackLine(ctx, 1, 0);
      ctx.restore();

      // Void swarm children in center gap + Master Ball presiding above gap
      for (const c of this.split.children) {
        c.draw(ctx, this.pointer);
      }
      this.master.draw(ctx);
    } else {
      // Standard unified canvas render
      ctx.fillStyle = '#14161e';
      ctx.fillRect(-16, -16, this.width + 32, this.height + 32);
      this._drawRhythmGhost(ctx);

      if (this.curtainDarkness > 0.01) {
        ctx.fillStyle = `rgba(6, 7, 10, ${this.curtainDarkness})`;
        ctx.fillRect(0, 0, this.width, this.height);
      }

      this.master.draw(ctx);
      this._drawPlayfieldContent(ctx);

      if (this.split.active) {
        if (this.split.fractureProgress > 0 && this.split.stage === 1.5) {
          this._drawCrackLine(ctx, this.split.fractureProgress, 0);
        } else if (this.split.healProgress > 0 && this.split.stage === 4.5) {
          // Zip jagged crack shut from bottom to top
          this._drawCrackLine(ctx, this.split.healProgress, 0);
        }
        for (const c of this.split.children) {
          c.draw(ctx, this.pointer);
        }
      }

      // White seam flash on Collapse rejoin
      if (this.split.seamFlash > 0) {
        ctx.save();
        ctx.globalAlpha = this.split.seamFlash;
        this._drawCrackLine(ctx, 1, 0);
        ctx.restore();
      }
    }

    if (this.flashAlpha > 0) {
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', () => {
    new Game();
  });
} else {
  new Game();
}
