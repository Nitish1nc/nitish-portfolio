/**
 * The Master Ball — Per-session antagonist with visible shield immunity,
 * crack progression, pointer-tracking eyes, and 15 expressive physical behaviors.
 */
export class MasterBall {
  constructor(width, height) {
    this.resize(width, height);
    this.reset();
  }

  resize(width, height) {
    this.viewW = width;
    this.viewH = height;
    this.homeX = width * 0.5;
    this.homeY = Math.max(108, height * 0.175);
    this.baseRadius = Math.min(38, Math.max(30, width * 0.088));
  }

  reset() {
    this.x = this.homeX;
    this.y = -70;
    this.scaleX = 1;
    this.scaleY = 1;
    this.rotation = 0;
    this.radius = this.baseRadius;

    // Entrance & Lifecycle
    this.state = 'curtain_wait'; // 'curtain_wait' | 'entering' | 'immune' | 'vulnerable' | 'defeating' | 'defeated'
    this.entranceTimer = 0;
    this.entranceDuration = 0.95;

    // Immunity / Shield Armor (30 points to crack shield -> vulnerable)
    this.maxShield = 30;
    this.shield = this.maxShield;
    this.hp = 5;
    this.maxHp = 5;
    this.crackLevel = 0; // 0, 1, 2, 3 (broken)
    this.shieldFlash = 0;
    this.hitFlash = 0;

    // Behavior animation state
    this.behavior = null;
    this.behaviorTimer = 0;
    this.behaviorDuration = 0.75;
    this.blinkAmount = 0; // 0 = open, 1 = closed
    this.idleBlinkTimer = 2.8;
    this.turnAngle = 0; // for turn_away
    this.mouthMode = 'smug'; // 'smug' | 'yawn' | 'panic' | 'sleep' | 'wince'

    // Eye tracking & Phase 4 Predictive Stare Tell
    this.lookX = 0;
    this.lookY = 0.3;
    this.glanceTarget = null;
    this.glanceTimer = 0;
    this.bobPhase = 0;
    this.defeatTimer = 0;
    this.showBlush = false;
    this.splitPose = 'none'; // 'none' | 'puff' | 'contract'
    this.duelMoveAmp = 0;
    this.isZen = false;
    this.squishTimer = 0;
    this.squishDuration = 0.15;
  }

  setRoundConfig({ maxShield = 30, hp = 5, duelMoveAmp = 0, isZen = false } = {}) {
    this.maxShield = maxShield;
    this.shield = maxShield;
    this.hp = hp;
    this.maxHp = hp;
    this.crackLevel = 0;
    this.duelMoveAmp = duelMoveAmp;
    this.isZen = isZen;
    this.state = 'immune';
  }

  setSplitPose(pose) {
    this.splitPose = pose;
  }

  setGlanceTarget(x, y, duration = 0.62) {
    this.glanceTarget = { x, y };
    this.glanceTimer = duration;
  }

  healShield(amount) {
    if (this.state !== 'immune') return;
    this.shield = Math.min(this.maxShield, this.shield + amount);
    const ratio = this.shield / this.maxShield;
    this.crackLevel = ratio <= 0.34 ? 2 : ratio <= 0.68 ? 1 : 0;
  }

  triggerBehavior(name, duration = 0.85) {
    this.behavior = name;
    this.behaviorTimer = 0;
    this.behaviorDuration = duration;
    if (name === 'crack') {
      this.shieldFlash = 1;
    }
  }

  /**
   * Apply skill pressure against the Master Ball's shield.
   * Returns { crackedTier, brokeShield }
   */
  damageShield(amount) {
    if (this.state !== 'immune') return { crackedTier: false, brokeShield: false };
    const prevTier = this.crackLevel;
    this.shield = Math.max(0, this.shield - amount);
    const ratio = this.shield / this.maxShield;

    if (this.shield <= 0) {
      this.crackLevel = 3;
      this.state = 'vulnerable';
      this.mouthMode = 'panic';
      this.triggerBehavior('tremble', 1.2);
      return { crackedTier: true, brokeShield: true };
    }

    if (ratio <= 0.34) this.crackLevel = 2;
    else if (ratio <= 0.68) this.crackLevel = 1;

    if (this.crackLevel > prevTier) {
      this.triggerBehavior('crack', 0.7);
      return { crackedTier: true, brokeShield: false };
    }
    return { crackedTier: false, brokeShield: false };
  }

  hitTest(px, py) {
    const dx = px - this.x;
    const dy = py - this.y;
    const hitR = Math.max(this.radius + 14, 44);
    return dx * dx + dy * dy <= hitR * hitR;
  }

  onDirectTap() {
    this.squishTimer = this.squishDuration; // 150ms ease-out-back tap deformation
    if (this.state === 'immune') {
      this.shieldFlash = 1;
      this.triggerBehavior('smug_bounce', 0.45);
      return { result: 'blocked' };
    }
    if (this.state === 'vulnerable') {
      this.hp -= 1;
      this.hitFlash = 1;
      this.triggerBehavior('winces', 0.35);
      if (this.hp <= 0) {
        this.state = 'defeating';
        this.defeatTimer = 0;
        this.triggerBehavior('shatter', 1.1);
        return { result: 'defeated' };
      }
      return { result: 'damaged', hpLeft: this.hp };
    }
    return { result: 'ignored' };
  }

  beginEntrance() {
    this.state = 'entering';
    this.entranceTimer = 0;
  }

  update(dt, pointer, isFrozen, isPaused = false) {
    if (isPaused) {
      this.blinkAmount = 1;
      this.mouthMode = 'sleep';
      return;
    }

    this.bobPhase += dt * Math.PI; // 2-second breathing period
    if (this.shieldFlash > 0) this.shieldFlash = Math.max(0, this.shieldFlash - dt * 3.5);
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt * 4.5);

    if (this.state === 'curtain_wait') {
      this.x = this.homeX;
      this.y = -75;
      return;
    }

    // Entrance roll-in from top edge
    if (this.state === 'entering') {
      this.entranceTimer += dt;
      const t = Math.min(1, this.entranceTimer / this.entranceDuration);
      const ease = 1 - Math.pow(1 - t, 3);
      this.x = this.homeX + Math.sin(t * Math.PI) * 14;
      this.y = -70 + (this.homeY + 70) * ease;
      this.rotation = (1 - ease) * Math.PI * 2;
      if (t >= 1) {
        this.state = 'immune';
        this.x = this.homeX;
        this.y = this.homeY;
        this.rotation = 0;
      }
      return;
    }

    if (this.state === 'defeating') {
      this.defeatTimer += dt;
      // High-frequency tremble and swell before shattering
      this.x = this.homeX + (Math.random() - 0.5) * 9;
      this.y = this.homeY + (Math.random() - 0.5) * 9;
      const swell = 1 + this.defeatTimer * 0.25;
      this.scaleX = swell;
      this.scaleY = swell;
      if (this.defeatTimer >= 0.72) {
        this.state = 'defeated';
      }
      return;
    }

    if (this.state === 'defeated') return;

    // Gentle 2s breathing hover (plus wide dodging in Duel Rounds 2 & 3)
    const xAmp = this.duelMoveAmp > 0 ? this.duelMoveAmp : 11;
    let targetX = this.homeX + Math.sin(this.bobPhase * (this.duelMoveAmp > 0 ? 0.9 : 0.5)) * xAmp;
    let targetY = this.homeY + Math.sin(this.bobPhase) * 5.5;
    let sx = 1 + Math.sin(this.bobPhase) * 0.02;
    let sy = 1 - Math.sin(this.bobPhase) * 0.02;
    let rot = 0;
    this.mouthMode = this.state === 'vulnerable' ? 'panic' : 'smug';

    // Eye tracking: Phase 4 Predictive Stare Tell overrides pointer briefly before danger spawns
    if (this.glanceTimer > 0 && this.glanceTarget) {
      this.glanceTimer = Math.max(0, this.glanceTimer - dt);
      const dx = this.glanceTarget.x - this.x;
      const dy = this.glanceTarget.y - this.y;
      const dist = Math.hypot(dx, dy) || 1;
      const clamp = Math.min(1, dist / 90);
      this.lookX += ((dx / dist) * clamp - this.lookX) * Math.min(1, dt * 24);
      this.lookY += ((dy / dist) * clamp - this.lookY) * Math.min(1, dt * 24);
      if (this.glanceTimer <= 0) this.glanceTarget = null;
    } else if (pointer && pointer.active) {
      const dx = pointer.x - this.x;
      const dy = pointer.y - this.y;
      const dist = Math.hypot(dx, dy) || 1;
      const clamp = Math.min(1, dist / 95);
      this.lookX += ((dx / dist) * clamp - this.lookX) * Math.min(1, dt * 15);
      this.lookY += ((dy / dist) * clamp - this.lookY) * Math.min(1, dt * 15);
    } else {
      this.lookX += (0 - this.lookX) * Math.min(1, dt * 4);
      this.lookY += (0.35 - this.lookY) * Math.min(1, dt * 4);
    }

    // Idle blink
    this.idleBlinkTimer -= dt;
    if (this.idleBlinkTimer <= 0) {
      this.idleBlinkTimer = 2.6 + Math.random() * 2.5;
    }
    this.blinkAmount = this.idleBlinkTimer < 0.12 ? 1 : 0;

    // Active behavior choreography (15 behaviors)
    if (this.behavior) {
      this.behaviorTimer += dt;
      const p = Math.min(1, this.behaviorTimer / this.behaviorDuration);

      switch (this.behavior) {
        case 'slow_blink':
          this.blinkAmount = Math.sin(p * Math.PI);
          break;
        case 'lazy_roll':
          rot = Math.sin(p * Math.PI * 2) * 0.35;
          targetX += Math.sin(p * Math.PI * 2) * 18;
          break;
        case 'yawn':
          sx = 1 - Math.sin(p * Math.PI) * 0.12;
          sy = 1 + Math.sin(p * Math.PI) * 0.18;
          this.mouthMode = 'yawn';
          this.blinkAmount = Math.sin(p * Math.PI) * 0.85;
          break;
        case 'smug_bounce': {
          const b = Math.abs(Math.sin(p * Math.PI * 2));
          targetY -= b * 14;
          sx = 1 + (1 - b) * 0.1;
          sy = 1 - (1 - b) * 0.1;
          break;
        }
        case 'nervous_wobble':
          targetX += Math.sin(p * Math.PI * 10) * 6;
          sx = 1 + Math.sin(p * Math.PI * 8) * 0.06;
          sy = 1 - Math.sin(p * Math.PI * 8) * 0.06;
          break;
        case 'tremble':
          targetX += (Math.random() - 0.5) * 9;
          targetY += (Math.random() - 0.5) * 7;
          this.mouthMode = 'panic';
          break;
        case 'shrink': {
          const s = 1 - Math.sin(p * Math.PI) * 0.22;
          sx = s;
          sy = s;
          this.mouthMode = 'panic';
          break;
        }
        case 'crack':
          targetX += Math.sin(p * Math.PI * 12) * 8 * (1 - p);
          sx = 1 + Math.sin(p * Math.PI) * 0.12;
          sy = 1 - Math.sin(p * Math.PI) * 0.12;
          break;
        case 'point':
          targetY -= Math.sin(p * Math.PI) * 6;
          break;
        case 'lean_in': {
          const zoom = 1 + Math.sin(p * Math.PI) * 0.25;
          sx = zoom;
          sy = zoom;
          targetY += Math.sin(p * Math.PI) * 18;
          break;
        }
        case 'turn_away':
          this.turnAngle = Math.sin(p * Math.PI) * 0.48;
          rot = Math.sin(p * Math.PI) * 0.27; // ~15 deg dismissive tilt
          break;
        case 'fake_sleep':
          this.blinkAmount = 1;
          this.mouthMode = 'sleep';
          targetY += Math.sin(p * Math.PI * 2) * 5;
          break;
        case 'slow_clap':
          targetY += Math.sin(p * Math.PI * 4) * 3;
          break;
        case 'winces':
          sx = 1.18;
          sy = 0.82;
          this.blinkAmount = 1;
          this.mouthMode = 'wince';
          break;
        case 'shatter':
          sx = 1.2;
          sy = 1.2;
          break;
      }

      if (this.behaviorTimer >= this.behaviorDuration) {
        this.behavior = null;
        this.turnAngle = 0;
      }
    }

    if (isFrozen) {
      targetY += Math.sin(this.bobPhase * 1.5) * 2;
    }

    // Split Invasion Tell & Poop poses
    if (this.splitPose === 'puff') {
      sx = 1.24 + (Math.random() - 0.5) * 0.04;
      sy = 1.18 + (Math.random() - 0.5) * 0.04;
      this.mouthMode = 'panic';
    } else if (this.splitPose === 'contract') {
      sx = 0.78;
      sy = 1.26;
      this.mouthMode = 'wince';
    } else {
      // Slight squash-sit bottom heaviness + micro-wobble
      sx *= 1.03;
      sy *= 0.97;
    }

    if (this.squishTimer > 0) {
      this.squishTimer = Math.max(0, this.squishTimer - dt);
      const t = 1 - this.squishTimer / this.squishDuration;
      const c1 = 1.70158;
      const c3 = c1 + 1;
      const easeOutBack = 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
      const remain = 1 - easeOutBack;
      sx = 1 + 0.14 * remain;
      sy = 1 - 0.2 * remain;
    }

    this.x += (targetX - this.x) * Math.min(1, dt * 14);
    this.y += (targetY - this.y) * Math.min(1, dt * 14);
    this.scaleX += (sx - this.scaleX) * Math.min(1, dt * 18);
    this.scaleY += (sy - this.scaleY) * Math.min(1, dt * 18);
    this.rotation = rot;
  }

  draw(ctx) {
    if (this.state === 'defeated') return;

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rotation);
    ctx.scale(this.scaleX, this.scaleY);

    const r = this.radius;

    // Immunity shield aura (or white Tell flash for The Split)
    if (this.splitPose === 'puff') {
      ctx.beginPath();
      ctx.arc(0, 0, r + 12, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.lineWidth = 4;
      ctx.stroke();
    } else if (!this.isZen && (this.state === 'immune' || this.state === 'entering')) {
      const shieldPct = Math.max(0, this.shield / this.maxShield);
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r + 9, 0, Math.PI * 2);
      ctx.strokeStyle =
        this.shieldFlash > 0
          ? `rgba(255, 255, 255, ${0.4 + this.shieldFlash * 0.6})`
          : 'rgba(130, 175, 255, 0.32)';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, r + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * shieldPct);
      ctx.strokeStyle = this.crackLevel >= 2 ? '#ffd13b' : '#2de2e6';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    } else if (this.state === 'vulnerable') {
      const pulse = 0.55 + Math.sin(this.bobPhase * 3.5) * 0.35;
      ctx.beginPath();
      ctx.arc(0, 0, r + 10, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 46, 136, ${pulse})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Soft plush contact shadow underneath
    ctx.beginPath();
    ctx.ellipse(0, r * 0.92, r * 0.8, r * 0.22, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.fill();

    // Plushy 3D pillow body gradient
    const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.34, r * 0.08, r * 0.08, r * 0.1, r * 1.12);
    if (this.hitFlash > 0.2) {
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(1, '#ff77aa');
    } else if (this.state === 'vulnerable' || this.state === 'defeating') {
      grad.addColorStop(0, '#ffa6cc');
      grad.addColorStop(0.5, '#ff2e88');
      grad.addColorStop(1, '#7a093b');
    } else {
      grad.addColorStop(0, '#c8b5ff');
      grad.addColorStop(0.5, '#7246ff');
      grad.addColorStop(1, '#2b136b');
    }

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    // Soft underside rim bounce light
    ctx.beginPath();
    ctx.arc(0, 0, r - 2, Math.PI * 0.18, Math.PI * 0.82);
    ctx.strokeStyle =
      this.state === 'vulnerable' || this.state === 'defeating'
        ? 'rgba(255, 180, 210, 0.42)'
        : 'rgba(195, 175, 255, 0.35)';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Double glossy mochi highlight
    ctx.beginPath();
    ctx.ellipse(-r * 0.32, -r * 0.36, r * 0.28, r * 0.14, -0.52, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-r * 0.56, -r * 0.14, r * 0.08, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fill();

    // Cracks on body according to crackLevel
    if (this.crackLevel >= 1 || this.state === 'vulnerable' || this.state === 'defeating') {
      ctx.save();
      ctx.strokeStyle = 'rgba(18, 12, 32, 0.85)';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.65, -r * 0.25);
      ctx.lineTo(-r * 0.28, -r * 0.08);
      ctx.lineTo(-r * 0.12, -r * 0.35);
      ctx.stroke();

      if (this.crackLevel >= 2 || this.state === 'vulnerable' || this.state === 'defeating') {
        ctx.beginPath();
        ctx.moveTo(r * 0.62, r * 0.22);
        ctx.lineTo(r * 0.22, r * 0.12);
        ctx.lineTo(r * 0.32, -r * 0.28);
        ctx.stroke();
      }
      if (this.state === 'vulnerable' || this.state === 'defeating') {
        ctx.beginPath();
        ctx.moveTo(-r * 0.18, r * 0.72);
        ctx.lineTo(0, r * 0.32);
        ctx.lineTo(r * 0.2, r * 0.6);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Punchable Asymmetric Face
    const faceVisible = this.turnAngle < 0.55;
    if (faceVisible) {
      const faceScaleX = 1 - this.turnAngle * 1.4;
      ctx.save();
      ctx.scale(Math.max(0.15, faceScaleX), 1);

      // Fake-nice blush cheeks (only when pretending sympathy)
      if (this.showBlush) {
        ctx.fillStyle = 'rgba(255, 110, 150, 0.45)';
        ctx.beginPath();
        ctx.ellipse(-r * 0.45, r * 0.16, r * 0.14, r * 0.08, 0, 0, Math.PI * 2);
        ctx.ellipse(r * 0.45, r * 0.16, r * 0.14, r * 0.08, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      const eyeOffsetX = r * 0.31;
      const eyeOffsetY = -r * 0.07;
      const baseEyeR = r * 0.22;

      [-1, 1].forEach((side) => {
        const ex = side * eyeOffsetX;
        const ey = eyeOffsetY;
        // Asymmetry: right eye slightly squinted in smug mode
        const squint = this.mouthMode === 'smug' && side === 1 ? 0.8 : 1.0;
        const eyeR = baseEyeR * squint;

        if (this.blinkAmount > 0.7) {
          ctx.beginPath();
          ctx.moveTo(ex - baseEyeR, ey);
          ctx.lineTo(ex + baseEyeR, ey);
          ctx.strokeStyle = '#12131a';
          ctx.lineWidth = 2.6;
          ctx.stroke();
        } else {
          ctx.save();
          ctx.beginPath();
          ctx.ellipse(ex, ey, baseEyeR, eyeR * (1 - this.blinkAmount * 0.82), 0, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();

          // Pupil tracking
          const px = ex + this.lookX * baseEyeR * 0.44;
          const py = ey + this.lookY * eyeR * 0.44;
          if (this.glanceTimer > 0) {
            ctx.beginPath();
            ctx.arc(px, py, baseEyeR * 0.62, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(45, 226, 230, 0.48)';
            ctx.fill();
          }
          ctx.beginPath();
          ctx.arc(px, py, baseEyeR * 0.44, 0, Math.PI * 2);
          ctx.fillStyle = '#101118';
          ctx.fill();

          // Wet specular highlight in eye
          ctx.beginPath();
          ctx.arc(px - baseEyeR * 0.16, py - baseEyeR * 0.18, baseEyeR * 0.15, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();

          // Half-lidded smug upper eyelid (when not panicking)
          if (this.mouthMode === 'smug' && this.splitPose !== 'puff') {
            ctx.beginPath();
            ctx.arc(ex, ey, baseEyeR + 0.5, Math.PI * 1.05, Math.PI * 1.95);
            ctx.lineTo(ex + baseEyeR, ey - eyeR * 0.32);
            ctx.lineTo(ex - baseEyeR, ey - eyeR * (side === 1 ? 0.12 : 0.38));
            ctx.closePath();
            ctx.fillStyle = '#5a32d6';
            ctx.fill();
          }
          ctx.restore();
        }

        // Expressive angled eyebrows (90% of smugness!)
        ctx.beginPath();
        if (this.mouthMode === 'panic' || this.mouthMode === 'wince') {
          ctx.moveTo(ex - baseEyeR, ey - baseEyeR * 1.1);
          ctx.lineTo(ex + baseEyeR, ey - baseEyeR * 1.5 * side * -1);
        } else if (side === -1) {
          // Left brow raised high & cocky
          ctx.moveTo(ex - baseEyeR * 1.05, ey - baseEyeR * 1.35);
          ctx.lineTo(ex + baseEyeR * 0.95, ey - baseEyeR * 1.65);
        } else {
          // Right brow lowered & skeptical
          ctx.moveTo(ex - baseEyeR * 1.0, ey - baseEyeR * 1.02);
          ctx.lineTo(ex + baseEyeR * 1.05, ey - baseEyeR * 1.35);
        }
        ctx.strokeStyle = '#141024';
        ctx.lineWidth = 3.0;
        ctx.lineCap = 'round';
        ctx.stroke();
      });

      // Lopsided punchable mouth + tiny tooth
      ctx.strokeStyle = '#141024';
      ctx.fillStyle = '#141024';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';

      if (this.mouthMode === 'smug') {
        ctx.beginPath();
        ctx.moveTo(-r * 0.3, r * 0.36);
        ctx.quadraticCurveTo(r * 0.02, r * 0.52, r * 0.34, r * 0.22);
        ctx.stroke();

        // Tiny smug tooth poking out on the smirk side
        ctx.beginPath();
        ctx.moveTo(r * 0.14, r * 0.36);
        ctx.lineTo(r * 0.22, r * 0.45);
        ctx.lineTo(r * 0.27, r * 0.3);
        ctx.closePath();
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      } else if (this.mouthMode === 'yawn' || this.mouthMode === 'sleep') {
        ctx.beginPath();
        ctx.ellipse(0, r * 0.38, r * 0.15, r * 0.19, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (this.mouthMode === 'panic') {
        ctx.beginPath();
        ctx.ellipse(0, r * 0.38, r * 0.23, r * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (this.mouthMode === 'wince') {
        ctx.beginPath();
        ctx.moveTo(-r * 0.24, r * 0.34);
        ctx.lineTo(0, r * 0.44);
        ctx.lineTo(r * 0.24, r * 0.34);
        ctx.stroke();
      }

      ctx.restore();
    }

    // Nubs for 'point' or 'slow_clap' behaviors
    if (this.behavior === 'point') {
      const p = Math.sin((this.behaviorTimer / this.behaviorDuration) * Math.PI);
      ctx.beginPath();
      ctx.arc(0, r + 8 + p * 8, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#a688ff';
      ctx.fill();
    } else if (this.behavior === 'slow_clap') {
      const clap = Math.abs(Math.sin((this.behaviorTimer / this.behaviorDuration) * Math.PI * 3));
      const spread = 8 + clap * 14;
      [-1, 1].forEach((side) => {
        ctx.beginPath();
        ctx.arc(side * spread, r + 6, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#a688ff';
        ctx.fill();
      });
    }

    ctx.restore();
  }
}

/**
 * Animated mini Master Ball icon for the semantic mockery banner.
 */
export function drawBannerFace(ctx, timeSec, mood = 'smug') {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w / 2, h / 2);
  const r = w * 0.44;

  const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
  grad.addColorStop(0, '#a688ff');
  grad.addColorStop(1, '#4c24b8');
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  const blinking = Math.sin(timeSec * 3.1) > 0.94;
  [-1, 1].forEach((side) => {
    const ex = side * r * 0.33;
    const ey = -r * 0.08;
    if (blinking) {
      ctx.beginPath();
      ctx.moveTo(ex - 3, ey);
      ctx.lineTo(ex + 3, ey);
      ctx.strokeStyle = '#12131a';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(ex, ey, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + 0.7, ey + 0.5, 1.4, 0, Math.PI * 2);
      ctx.fillStyle = '#12131a';
      ctx.fill();
    }
    // Smug asymmetric brows
    ctx.beginPath();
    ctx.moveTo(ex - 3, ey - (side === -1 ? 4.8 : 3.2));
    ctx.lineTo(ex + 3, ey - (side === -1 ? 5.6 : 4.2));
    ctx.strokeStyle = '#141024';
    ctx.lineWidth = 1.7;
    ctx.stroke();
  });

  // Lopsided smirk or wince
  ctx.beginPath();
  ctx.strokeStyle = '#141024';
  ctx.lineWidth = 1.7;
  if (mood === 'wince') {
    ctx.moveTo(-4, r * 0.32);
    ctx.lineTo(0, r * 0.42);
    ctx.lineTo(4, r * 0.32);
  } else {
    ctx.moveTo(-4.5, r * 0.36);
    ctx.quadraticCurveTo(0, r * 0.52, 5, r * 0.22);
  }
  ctx.stroke();

  ctx.restore();
}
