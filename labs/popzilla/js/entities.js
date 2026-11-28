/**
 * Game Entities: Target Balls, Laughing Minions, Budgeted Particles, and Floating Callouts.
 */

let nextId = 1;

const PLUSH_PALETTES = {
  '#ff2e88': { hi: '#ff94c2', mid: '#ff2e88', lo: '#9e0b4e', rim: 'rgba(255, 175, 215, 0.42)' },
  '#b8ff2e': { hi: '#e6ff99', mid: '#b8ff2e', lo: '#578c00', rim: 'rgba(230, 255, 160, 0.4)' },
  '#ffd13b': { hi: '#fff1a6', mid: '#ffd13b', lo: '#b87d00', rim: 'rgba(255, 240, 170, 0.48)' },
  '#ff3b30': { hi: '#ff968f', mid: '#ff3b30', lo: '#9c1008', rim: 'rgba(255, 160, 150, 0.38)' },
  '#ff9f0a': { hi: '#ffd485', mid: '#ff9f0a', lo: '#a65700', rim: 'rgba(255, 210, 130, 0.4)' },
  '#2de2e6': { hi: '#a6fbff', mid: '#2de2e6', lo: '#097e87', rim: 'rgba(180, 250, 255, 0.42)' },
  '#9b5de5': { hi: '#d6b4ff', mid: '#9b5de5', lo: '#532196', rim: 'rgba(218, 185, 255, 0.44)' },
  '#ff6b35': { hi: '#ffbd99', mid: '#ff6b35', lo: '#9e2e04', rim: 'rgba(255, 195, 150, 0.45)' },
  '#00f5d4': { hi: '#b8fff3', mid: '#00f5d4', lo: '#007d6d', rim: 'rgba(150, 255, 240, 0.48)' },
  '#38bdf8': { hi: '#bae6fd', mid: '#38bdf8', lo: '#0369a1', rim: 'rgba(186, 230, 253, 0.46)' },
  '#e11d48': { hi: '#fda4af', mid: '#e11d48', lo: '#881337', rim: 'rgba(255, 160, 180, 0.44)' },
};

export class TargetBall {
  constructor(opts) {
    this.id = nextId++;
    this.kind = opts.kind || 'normal'; // normal | golden | forbidden | bait | debt | feint | redeem | multi | splitter | mini | fuse | rat | echo | echo_ghost | parasite | cascade
    this.x = opts.x;
    this.y = opts.y;
    this.vx = opts.vx || 0;
    this.vy = opts.vy || 0;

    // Visual radius is compact; invisible hitbox radius is >= 28px (56px diameter > 48dp minimum)
    this.radius = opts.radius || (this.kind === 'golden' ? 21 : this.kind === 'cascade' ? 14 : 24);
    this.baseRadius = this.radius;
    this.hitRadius = Math.max(29, this.radius + 7);
    this.splitZone = opts.splitZone || null; // 'left' | 'right' | null during Split

    this.ttl = opts.ttl ?? 2.3;
    this.maxTtl = this.ttl;
    this.age = 0;

    this.color = opts.color || '#ff2e88';
    this.spawnTimeMs = performance.now();

    // Anticipation -> Impact -> Recovery
    this.state = 'alive'; // 'alive' | 'winding_up' | 'taunting' | 'dead'
    this.windupTimer = 0;
    this.windupDuration = 0.055; // ~3 frames of squash anticipation before pop!

    // Special mechanics
    this.hitsLeft = this.kind === 'debt' ? 2 : 1;
    this.revealDelay = this.kind === 'bait' ? 0.22 : 0; // 220ms fair Stroop reveal
    this.revealed = this.kind !== 'bait';
    this.isDiegeticIntro = Boolean(opts.isDiegeticIntro);
    this.pairId = opts.pairId || null;
    this.splitPairId = opts.splitPairId || null;
    this.fuseChainId = opts.fuseChainId || null;
    this.fuseIndex = opts.fuseIndex ?? 0;
    this.fuseLit = Boolean(opts.fuseLit);
    this.fuseTickTimer = 0.24;
    this.partnerPopped = false;
    this.feintTriggered = false;
    this.feintWarned = false;
    this.feintMode = opts.feintMode || (Math.random() < 0.58 ? 'juke' : 'bluff');
    this.feintBluffAt = 0;
    this.cornered = false;
    this.cornerTimer = 0;
    this.fleeBoostTimer = 0;
    this.parasiteLatched = false;
    this.parasiteTickTimer = 0.65;
    this.isFirstIntro = Boolean(opts.isFirstIntro);
    this.cascadeDelay = opts.cascadeDelay || 0;

    this.wobblePhase = Math.random() * Math.PI * 2;
    this.voicePitch = 0.85 + Math.random() * 0.3; // 0.85–1.15 per creature
    this.approachCooldown = 0.35;
    this.idleVoiceTimer = 2.0 + Math.random() * 1.4;
    this.fleeWarned = false;
    this.dropOffsetY = opts.dropOffsetY || 0;
    this.scaleX = 1.18;
    this.scaleY = 0.78;
    this.squishTimer = 0.15;
    this.squishDuration = 0.15;
    this.squishAmp = 1.0;
    this.lookX = 0;
    this.lookY = 0;
  }

  triggerSquish(amp = 1.0) {
    this.squishTimer = this.squishDuration;
    this.squishAmp = amp;
  }

  isCurrentlyForbidden() {
    if (this.kind === 'forbidden') return true;
    if (this.kind === 'bait' && this.revealed) return true;
    return false;
  }

  hitTest(px, py) {
    if (this.state !== 'alive') return false;
    const dx = px - this.x;
    const dy = py - this.y;
    return dx * dx + dy * dy <= this.hitRadius * this.hitRadius;
  }

  beginPopWindup() {
    this.state = 'winding_up';
    this.windupTimer = 0;
  }

  update(dt, bounds, pointer, timeScale = 1, hooks = null, well = null) {
    const scaledDt = dt * timeScale;
    this.age += scaledDt;
    this.wobblePhase += scaledDt * 6.5;
    if (this.dropOffsetY > 0.5) {
      this.dropOffsetY *= Math.pow(0.0005, dt);
    } else {
      this.dropOffsetY = 0;
    }

    // Cascade balls auto-pop on staggered delay during boss defeat
    if (this.kind === 'cascade') {
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.vy += 420 * dt;
      this.scaleX += (1 - this.scaleX) * Math.min(1, dt * 15);
      this.scaleY = this.scaleX;
      this.cascadeDelay -= dt;
      if (this.cascadeDelay <= 0) {
        return 'cascade_pop';
      }
      return null;
    }

    // Taunting forbidden ball during penalty freeze wobbles at full speed
    if (this.state === 'taunting') {
      this.wobblePhase += dt * 12;
      this.scaleX = 1 + Math.sin(this.wobblePhase) * 0.14;
      this.scaleY = 1 - Math.sin(this.wobblePhase) * 0.14;
      return null;
    }

    // 3-frame anticipation squash before pop!
    if (this.state === 'winding_up') {
      this.windupTimer += dt; // Real time so anticipation feels snappy
      const p = Math.min(1, this.windupTimer / this.windupDuration);
      this.scaleX = 1 + p * 0.34;
      this.scaleY = 1 - p * 0.34;
      if (this.windupTimer >= this.windupDuration) {
        this.state = 'dead';
        return 'pop_now';
      }
      return null;
    }

    // Organic jelly breathing + 150ms ease-out-back squash & stretch spring
    const jelly = this.isFirstIntro
      ? Math.sin(this.wobblePhase * 0.85) * 0.085
      : Math.sin(this.wobblePhase) * 0.055;
    let targetSX = 1 + jelly;
    let targetSY = 1 - jelly;

    if (this.squishTimer > 0) {
      this.squishTimer = Math.max(0, this.squishTimer - dt);
      const t = 1 - this.squishTimer / this.squishDuration; // 0 -> 1 over 150ms
      const c1 = 1.70158;
      const c3 = c1 + 1;
      const easeOutBack = 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
      const remain = 1 - easeOutBack;
      targetSX = 1 + 0.16 * this.squishAmp * remain;
      targetSY = 1 - 0.22 * this.squishAmp * remain;
      this.scaleX = targetSX;
      this.scaleY = targetSY;
    } else {
      this.scaleX += (targetSX - this.scaleX) * Math.min(1, dt * 18);
      this.scaleY += (targetSY - this.scaleY) * Math.min(1, dt * 18);
    }

    // Bait ball reveal at 220ms
    if (this.kind === 'bait' && !this.revealed && this.age >= this.revealDelay) {
      this.revealed = true;
      this.triggerSquish(1.2);
    }

    // Phase 2 System 2: Upgraded Feint behavior (telegraphed lie -> juke dodge OR self-pop bluff)
    if (this.kind === 'feint') {
      if (!this.feintWarned && this.age >= this.maxTtl * 0.26) {
        this.feintWarned = true;
        this.triggerSquish(1.35);
        if (timeScale >= 0.9 && hooks && hooks.onFeintCue) {
          hooks.onFeintCue(this);
        }
      }
      if (!this.feintTriggered && this.age >= this.maxTtl * 0.42) {
        this.feintTriggered = true;
        if (this.feintMode === 'juke') {
          this.triggerSquish(1.45);
          this.vx = (Math.random() < 0.5 ? -1 : 1) * (165 + Math.random() * 65);
          this.vy = (Math.random() - 0.5) * 115;
        } else {
          this.feintBluffAt = this.age;
          this.triggerSquish(1.55);
          this.vx *= 0.25;
          this.vy *= 0.25;
        }
      } else if (
        this.feintTriggered &&
        this.feintMode === 'bluff' &&
        this.age >= this.feintBluffAt + 0.42
      ) {
        this.state = 'dead';
        return 'feint_selfpop';
      }
    }

    // Phase 3 System 7: Cornered Rat pointer evasion & wall freeze
    if (this.kind === 'rat') {
      if (this.fleeBoostTimer > 0) this.fleeBoostTimer = Math.max(0, this.fleeBoostTimer - scaledDt);
      if (this.cornered) {
        this.cornerTimer -= scaledDt;
        this.vx = 0;
        this.vy = 0;
        if (this.cornerTimer <= 0) {
          this.cornered = false;
          // Bolt back toward arena center if survived corner lock!
          const cx = (bounds.left + bounds.right) * 0.5;
          const cy = (bounds.top + bounds.bottom) * 0.5;
          const ang = Math.atan2(cy - this.y, cx - this.x);
          this.vx = Math.cos(ang) * 155;
          this.vy = Math.sin(ang) * 155;
          this.triggerSquish(1.1);
        }
      } else if (pointer && pointer.active && timeScale >= 0.9) {
        const dxP = this.x - pointer.x;
        const dyP = this.y - pointer.y;
        const distP = Math.hypot(dxP, dyP) || 1;
        if (distP < 122) {
          const strength = (1 - distP / 122) * 520;
          this.vx += (dxP / distP) * strength * scaledDt;
          this.vy += (dyP / distP) * strength * scaledDt;
          const spd = Math.hypot(this.vx, this.vy);
          if (spd > 215) {
            this.vx = (this.vx / spd) * 215;
            this.vy = (this.vy / spd) * 215;
          }
          if (this.fleeBoostTimer <= 0) {
            this.triggerSquish(0.85);
          }
          this.fleeBoostTimer = 0.45;
        }
      }
    }

    // Phase 3 System 5: Gravity Well orbital curve
    if (
      well &&
      !this.isFirstIntro &&
      !this.isCurrentlyForbidden() &&
      this.kind !== 'fuse' &&
      !this.cornered
    ) {
      const dxW = well.x - this.x;
      const dyW = well.y - this.y;
      const distW = Math.hypot(dxW, dyW);
      if (distW > 18 && distW < well.pullRadius) {
        const nx = dxW / distW;
        const ny = dyW / distW;
        const factor = 1 - distW / well.pullRadius;
        const pull = 195 * factor * scaledDt;
        const spin = 210 * well.spinDir * factor * scaledDt;
        // Centripetal pull + tangential orbital swerve
        this.vx += nx * pull - ny * spin;
        this.vy += ny * pull + nx * spin;
        const spd = Math.hypot(this.vx, this.vy);
        if (spd > 195) {
          this.vx = (this.vx / spd) * 195;
          this.vy = (this.vy / spd) * 195;
        }
      }
    }

    // Movement & bouncing inside thumb-zone playfield (or squeezed 25% side strips during Split)
    this.x += this.vx * scaledDt;
    this.y += this.vy * scaledDt;

    const targetR = bounds.splitActive ? Math.min(18, this.baseRadius) : this.baseRadius;
    this.radius += (targetR - this.radius) * Math.min(1, dt * 16);

    const pad = this.radius + 8;
    let minX = bounds.left + pad;
    let maxX = bounds.right - pad;
    if (bounds.splitActive) {
      const zone = this.splitZone || (this.x < (bounds.left + bounds.right) * 0.5 ? 'left' : 'right');
      this.splitZone = zone;
      if (zone === 'left') {
        maxX = Math.max(minX + 6, bounds.leftStripRight - pad);
      } else {
        minX = Math.min(maxX - 6, bounds.rightStripLeft + pad);
      }
    }

    let hitWall = false;
    if (this.x < minX) {
      this.x = minX;
      this.vx = Math.abs(this.vx);
      this.triggerSquish(0.6);
      hitWall = true;
    } else if (this.x > maxX) {
      this.x = maxX;
      this.vx = -Math.abs(this.vx);
      this.triggerSquish(0.6);
      hitWall = true;
    }
    if (this.y < bounds.top + pad) {
      this.y = bounds.top + pad;
      this.vy = Math.abs(this.vy);
      this.triggerSquish(0.6);
      hitWall = true;
    } else if (this.y > bounds.bottom - pad) {
      this.y = bounds.bottom - pad;
      this.vy = -Math.abs(this.vy);
      this.triggerSquish(0.6);
      hitWall = true;
    }

    if (hitWall && this.kind === 'rat' && !this.cornered && this.fleeBoostTimer > 0) {
      this.cornered = true;
      this.cornerTimer = 0.72;
      this.vx = 0;
      this.vy = 0;
      this.triggerSquish(1.35);
      if (timeScale >= 0.9 && hooks && hooks.onRatCornered) {
        hooks.onRatCornered(this);
      }
    }

    // Eye tracking + pointer approach vocalization
    if (this.approachCooldown > 0) this.approachCooldown -= scaledDt;
    if (pointer && pointer.active) {
      const dx = pointer.x - this.x;
      const dy = pointer.y - this.y;
      const dist = Math.hypot(dx, dy) || 1;
      const clamp = Math.min(1, dist / 90);
      this.lookX = (dx / dist) * clamp;
      this.lookY = (dy / dist) * clamp;

      if (timeScale >= 0.9 && this.approachCooldown <= 0 && dist < 80) {
        this.approachCooldown = 0.95;
        this.triggerSquish(0.85);
        if (hooks && hooks.onApproach) {
          hooks.onApproach(this);
        }
      }
    } else {
      this.lookX = Math.sin(this.wobblePhase * 0.4) * 0.3;
      this.lookY = Math.cos(this.wobblePhase * 0.4) * 0.25;
    }

    // Subtle idle wobble chirp
    this.idleVoiceTimer -= scaledDt;
    if (this.idleVoiceTimer <= 0) {
      this.idleVoiceTimer = 2.2 + Math.random() * 1.4;
      if (timeScale >= 0.9 && hooks && hooks.onIdleChirp) {
        hooks.onIdleChirp(this);
      }
    }

    // First intro ball never expires until tapped; unlit Fuse nodes wait cleanly for the spark
    if (this.isFirstIntro) return null;
    if (this.kind === 'fuse' && !this.fuseLit) return null;

    if (this.kind === 'fuse' && this.fuseLit) {
      this.fuseTickTimer -= scaledDt;
      if (this.fuseTickTimer <= 0) {
        this.fuseTickTimer = 0.26;
        if (timeScale >= 0.9 && hooks && hooks.onFuseTick) {
          hooks.onFuseTick(this);
        }
      }
    }

    // Phase 4 System 9: Parasite leeching ticks (heals boss shield / drains battery)
    if (this.kind === 'parasite') {
      if (!this.parasiteLatched && this.age >= 0.45) {
        this.parasiteLatched = true;
        this.triggerSquish(1.25);
        if (timeScale >= 0.9 && hooks && hooks.onParasiteLatch) {
          hooks.onParasiteLatch(this);
        }
      } else if (this.parasiteLatched) {
        this.parasiteTickTimer -= scaledDt;
        if (this.parasiteTickTimer <= 0) {
          this.parasiteTickTimer = 0.65;
          this.triggerSquish(0.85);
          if (timeScale >= 0.9 && hooks && hooks.onParasiteDrain) {
            hooks.onParasiteDrain(this);
          }
        }
      }
    }

    this.ttl -= scaledDt;
    if (!this.fleeWarned && this.ttl <= 0.3 && this.ttl > 0 && !this.isCurrentlyForbidden() && this.kind !== 'fuse') {
      this.fleeWarned = true;
      if (timeScale >= 0.9 && hooks && hooks.onFlee) {
        hooks.onFlee(this);
      }
    }
    if (this.ttl <= 0) {
      this.state = 'dead';
      return this.kind === 'fuse' ? 'fuse_detonate' : 'expired';
    }
    return null;
  }

  draw(ctx) {
    if (this.state === 'dead') return;

    ctx.save();
    if (this.kind === 'echo_ghost') {
      ctx.globalAlpha = 0.78;
    }
    const trembleX = this.cornered ? (Math.random() - 0.5) * 3.2 : 0;
    const trembleY = this.cornered ? (Math.random() - 0.5) * 3.2 : 0;
    ctx.translate(this.x + trembleX, this.y - this.dropOffsetY + trembleY);
    ctx.scale(this.scaleX, this.scaleY);

    const r = this.radius;
    const lifeRatio = this.isFirstIntro ? 1 : Math.max(0, this.ttl / this.maxTtl);
    const forbidden = this.isCurrentlyForbidden();

    // Outer invitation / urgency ring
    if (this.isFirstIntro) {
      const pulse = 0.35 + Math.sin(this.wobblePhase * 1.1) * 0.25;
      ctx.beginPath();
      ctx.arc(0, 0, r + 10 + Math.sin(this.wobblePhase) * 3, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 46, 136, ${pulse})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    } else if (this.kind !== 'cascade') {
      ctx.beginPath();
      ctx.arc(0, 0, r + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * lifeRatio);
      ctx.strokeStyle = forbidden
        ? 'rgba(255, 59, 48, 0.7)'
        : this.kind === 'golden'
          ? 'rgba(255, 209, 59, 0.85)'
          : this.kind === 'debt'
            ? 'rgba(255, 159, 10, 0.9)'
            : this.kind === 'splitter'
              ? 'rgba(195, 145, 255, 0.85)'
              : this.kind === 'fuse'
                ? this.fuseLit
                  ? 'rgba(255, 107, 53, 0.95)'
                  : 'rgba(255, 190, 120, 0.35)'
                : this.kind === 'feint' && this.feintWarned && !this.feintTriggered
                  ? 'rgba(45, 226, 230, 0.78)'
                  : 'rgba(255, 255, 255, 0.24)';
      ctx.lineWidth = this.kind === 'fuse' && this.fuseLit ? 3.2 : 2.5;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Fill color & plush pillow palette
    let fill = this.color;
    if (forbidden) fill = '#ff3b30';
    else if (this.kind === 'golden') fill = '#ffd13b';
    else if (this.kind === 'debt') fill = '#ff9f0a';
    else if (this.kind === 'redeem') fill = '#2de2e6';
    else if (this.kind === 'multi') fill = '#b8ff2e';
    else if (this.kind === 'splitter' || this.kind === 'mini') fill = '#9b5de5';
    else if (this.kind === 'fuse') fill = '#ff6b35';
    else if (this.kind === 'rat') fill = '#00f5d4';
    else if (this.kind === 'echo' || this.kind === 'echo_ghost') fill = '#38bdf8';
    else if (this.kind === 'parasite') fill = '#e11d48';
    const pal = PLUSH_PALETTES[fill] || PLUSH_PALETTES['#ff2e88'];

    // Soft contact shadow underneath (widens as ball squashes)
    ctx.beginPath();
    ctx.ellipse(0, r * 0.9, r * 0.82, r * 0.24, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.fill();

    // Echo concentric halo or Parasite siphon spikes
    if (this.kind === 'echo' || this.kind === 'echo_ghost') {
      ctx.beginPath();
      ctx.arc(0, 0, r + 9 + Math.sin(this.wobblePhase * 1.4) * 2, 0, Math.PI * 2);
      ctx.strokeStyle = this.kind === 'echo_ghost' ? 'rgba(56, 189, 248, 0.6)' : 'rgba(56, 189, 248, 0.36)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (this.kind === 'parasite') {
      for (let k = 0; k < 5; k++) {
        const a = this.wobblePhase * 0.4 + (k / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (r + 3), Math.sin(a) * (r + 3), 3.6, 0, Math.PI * 2);
        ctx.fillStyle = '#fda4af';
        ctx.fill();
      }
    }

    // Soft 3D plush pillow body gradient
    const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.08, r * 0.08, r * 0.12, r * 1.12);
    grad.addColorStop(0, pal.hi);
    grad.addColorStop(0.45, pal.mid);
    grad.addColorStop(1, pal.lo);

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    // Plush underside cushion rim bounce-light
    ctx.beginPath();
    ctx.arc(0, 0, r - 1.5, Math.PI * 0.16, Math.PI * 0.84);
    ctx.strokeStyle = pal.rim;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Double glossy mochi highlight
    ctx.beginPath();
    ctx.ellipse(-r * 0.3, -r * 0.36, r * 0.28, r * 0.14, -0.52, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(-r * 0.56, -r * 0.14, r * 0.08, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.fill();

    // Debt crack & 2x badge
    if (this.kind === 'debt') {
      ctx.strokeStyle = '#18100a';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, -r * 0.15);
      ctx.lineTo(-r * 0.1, 0);
      ctx.lineTo(r * 0.45, -r * 0.28);
      ctx.stroke();
    }

    // Splitter divide-seam stitch across middle
    if (this.kind === 'splitter') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.82);
      ctx.lineTo(0, r * 0.82);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Fuse top spark wick & burning ember when active
    if (this.kind === 'fuse') {
      ctx.strokeStyle = '#ffd13b';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.92);
      ctx.quadraticCurveTo(r * 0.22, -r * 1.24, r * 0.42, -r * 1.18);
      ctx.stroke();
      if (this.fuseLit) {
        const pulseR = 4.2 + Math.sin(this.wobblePhase * 3.5) * 1.8;
        ctx.beginPath();
        ctx.arc(r * 0.42, -r * 1.18, pulseR, 0, Math.PI * 2);
        ctx.fillStyle = '#fff3a6';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(r * 0.42, -r * 1.18, pulseR * 1.55, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 107, 53, 0.45)';
        ctx.fill();
      }
    }

    // Cornered Rat gold lock halo & panicked "O" eyes
    if (this.kind === 'rat' && this.cornered) {
      ctx.save();
      ctx.strokeStyle = '#ffd13b';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, r + 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Eyes (give normal/annoying balls personality!)
    if (this.kind !== 'cascade') {
      const eyeR = r * (this.cornered ? 0.25 : 0.19);
      const ex = r * 0.28;
      const ey = -r * 0.08;

      [-1, 1].forEach((side) => {
        ctx.beginPath();
        ctx.arc(side * ex, ey, eyeR, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(
          side * ex + this.lookX * eyeR * 0.4,
          ey + this.lookY * eyeR * 0.4,
          eyeR * 0.5,
          0,
          Math.PI * 2
        );
        ctx.fillStyle = '#121318';
        ctx.fill();
      });

      // Expression: forbidden gets angry/smug X badge + smirk; normal gets cheeky grin
      if (forbidden) {
        // Thick unmistakable "X" mark on forehead/cheek + smug smirk
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-5, r * 0.22);
        ctx.lineTo(5, r * 0.48);
        ctx.moveTo(5, r * 0.22);
        ctx.lineTo(-5, r * 0.48);
        ctx.stroke();

        // Angry brows
        ctx.strokeStyle = '#3d0400';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-ex - eyeR, ey - eyeR * 1.3);
        ctx.lineTo(-ex + eyeR, ey - eyeR * 0.8);
        ctx.moveTo(ex - eyeR, ey - eyeR * 0.8);
        ctx.lineTo(ex + eyeR, ey - eyeR * 1.3);
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#14161e';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        if (this.state === 'winding_up' || this.cornered) {
          ctx.arc(0, r * 0.34, r * 0.16, 0, Math.PI * 2);
        } else {
          ctx.moveTo(-r * 0.2, r * 0.32);
          ctx.quadraticCurveTo(0, r * 0.48, r * 0.22, r * 0.28);
        }
        ctx.stroke();
      }
    }

    // Small "2x" tag for debt ball, or sequence order badge on Fuse link
    if (this.kind === 'debt' && this.hitsLeft > 1) {
      ctx.fillStyle = '#14161e';
      ctx.font = '900 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('2x', 0, r * 0.72);
    } else if (this.kind === 'fuse') {
      ctx.fillStyle = this.fuseLit ? '#ffffff' : 'rgba(20, 22, 30, 0.72)';
      ctx.font = '900 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(this.fuseIndex + 1), 0, r * 0.76);
    }

    ctx.restore();
  }
}

export const CHILD_VARIANTS = ['laugher', 'pointer', 'gossip', 'judge', 'crier'];

export class ChildBall {
  constructor(opts) {
    this.startX = opts.startX;
    this.startY = opts.startY;
    this.x = opts.startX;
    this.y = opts.startY;
    this.targetX = opts.targetX ?? opts.startX;
    this.targetY = opts.targetY ?? opts.startY;

    // 40% Master Ball size for Swarm (~14-15px), 25% size for Split (~9-10px)
    this.radius = opts.radius || 14.5;
    this.variant = opts.variant || CHILD_VARIANTS[Math.floor(Math.random() * CHILD_VARIANTS.length)];
    this.mode = opts.mode || 'swarm'; // 'swarm' | 'persistent' | 'split_spray' | 'split_void'
    this.spawnDelay = opts.spawnDelay || 0;
    this.spawned = this.spawnDelay <= 0;
    this.onLanded = opts.onLanded || null;
    this.landed = false;

    // Radial spray velocity for Split Beat 1
    this.vx = opts.vx || 0;
    this.vy = opts.vy || 0;
    this.atCamera = Boolean(opts.atCamera);
    this.tiltAngle = 0;
    this.isGossiping = false;
    this.isPointing = false;

    this.age = 0;
    this.flightT = 0;
    this.flightDuration = opts.flightDuration || 0.32;
    this.scaleX = 0.6;
    this.scaleY = 1.3;
    this.wobblePhase = Math.random() * Math.PI * 2;
    this.orbitAngle = opts.orbitAngle || Math.random() * Math.PI * 2;
    this.orbitRadius = opts.orbitRadius || 52;
    this.anchorX = opts.anchorX ?? this.targetX;
    this.anchorY = opts.anchorY ?? this.targetY;
    this.laughBoost = 0;
  }

  poke() {
    this.laughBoost = 0.6;
    this.scaleX = 1.35;
    this.scaleY = 0.72;
  }

  update(dt, pointer, splitContext = null) {
    if (!this.spawned) {
      this.spawnDelay -= dt;
      if (this.spawnDelay <= 0) {
        this.spawned = true;
      } else {
        return;
      }
    }

    this.age += dt;
    this.wobblePhase += dt * 11;
    if (this.laughBoost > 0) this.laughBoost = Math.max(0, this.laughBoost - dt);

    // Set 2: The Split radial spray -> void gap swarm
    if (this.mode === 'split_spray') {
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.vx *= 0.96;
      this.vy += 320 * dt;
      const targetScale = this.atCamera ? 1.85 : 1.0;
      this.scaleX += (targetScale - this.scaleX) * Math.min(1, dt * 14);
      this.scaleY = this.scaleX;
      return;
    }

    this.tiltAngle = 0;
    this.isGossiping = false;
    this.isPointing = false;

    if (this.mode === 'split_void' && splitContext) {
      const { centerX, gapHalfW, topY, bottomY, phaseName, phaseIndex } = splitContext;
      // Cycle through Bounce -> Chase -> Gossip -> Point -> Cycle every 0.5s
      let tx = this.targetX;
      let ty = this.targetY;

      if (phaseName === 'bounce') {
        tx = centerX + Math.sin(this.orbitAngle + this.age * 2) * (gapHalfW * 0.65);
        ty = this.anchorY - Math.abs(Math.sin(this.wobblePhase)) * 18;
      } else if (phaseName === 'chase' && pointer && pointer.active) {
        tx = centerX + Math.max(-gapHalfW * 0.7, Math.min(gapHalfW * 0.7, (pointer.x - centerX) * 0.4));
        ty = Math.max(topY + 20, Math.min(bottomY - 20, pointer.y + Math.sin(this.orbitAngle) * 28));
      } else if (phaseName === 'gossip') {
        // Pair up and physically lean toward neighbor in the gap
        const side = phaseIndex % 2 === 0 ? -1 : 1;
        tx = centerX + side * 11;
        ty = this.anchorY + Math.sin(this.age * 6) * 4;
        this.tiltAngle = side === -1 ? 0.24 : -0.24;
        this.isGossiping = side === -1;
      } else if (phaseName === 'point') {
        tx = centerX + Math.cos(this.orbitAngle) * (gapHalfW * 0.48);
        ty = this.anchorY;
        this.isPointing = true;
      } else {
        // Cycle: rotate around center of gap
        this.orbitAngle += dt * 5.2;
        tx = centerX + Math.cos(this.orbitAngle) * (gapHalfW * 0.68);
        ty = (topY + bottomY) * 0.52 + Math.sin(this.orbitAngle) * 110;
      }

      this.x += (tx - this.x) * Math.min(1, dt * 10);
      this.y += (ty - this.y) * Math.min(1, dt * 10);
      const squ = 1 + Math.sin(this.wobblePhase) * (0.08 + this.laughBoost * 0.12);
      this.scaleX = squ;
      this.scaleY = 2 - squ;
      return;
    }

    // Set 1: Drop from Master Ball to triangle/circle landing spot
    if (!this.landed) {
      this.flightT += dt;
      const p = Math.min(1, this.flightT / this.flightDuration);
      const ease = 1 - Math.pow(1 - p, 2.4);
      this.x = this.startX + (this.targetX - this.startX) * ease;
      this.y = this.startY + (this.targetY - this.startY) * ease - Math.sin(p * Math.PI) * 26;
      this.scaleX = 0.8 + p * 0.2;
      this.scaleY = 1.2 - p * 0.2;

      if (p >= 1) {
        this.landed = true;
        this.scaleX = 1.38;
        this.scaleY = 0.68; // squish on land!
        if (this.onLanded) this.onLanded(this);
      }
      return;
    }

    // Persistent or circling swarm motion
    if (this.mode === 'persistent') {
      this.orbitAngle += dt * 2.1;
      const tx = this.anchorX + Math.cos(this.orbitAngle) * this.orbitRadius;
      const ty = this.anchorY + Math.sin(this.orbitAngle * 1.4) * 14 - Math.abs(Math.sin(this.wobblePhase * 0.8)) * 8;
      this.x += (tx - this.x) * Math.min(1, dt * 8);
      this.y += (ty - this.y) * Math.min(1, dt * 8);
    } else {
      // Bounce excitedly in triangle/circle around target
      this.x += (this.targetX - this.x) * Math.min(1, dt * 10);
      this.y = this.targetY - Math.abs(Math.sin(this.wobblePhase * 0.9)) * 11;
    }

    const bounceSq = 1 + Math.sin(this.wobblePhase) * 0.08;
    this.scaleX += (bounceSq - this.scaleX) * Math.min(1, dt * 14);
    this.scaleY += (2 - bounceSq - this.scaleY) * Math.min(1, dt * 14);
  }

  draw(ctx, pointer = null) {
    if (!this.spawned) return;

    ctx.save();
    ctx.translate(this.x, this.y);
    if (this.tiltAngle) ctx.rotate(this.tiltAngle);
    ctx.scale(this.scaleX, this.scaleY);

    const r = this.radius;

    // Soft shadow + plushy miniature Master Ball pillow gradient
    ctx.beginPath();
    ctx.ellipse(0, r * 0.9, r * 0.78, r * 0.24, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.fill();

    const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.08, 0, 0, r * 1.1);
    grad.addColorStop(0, '#cbb8ff');
    grad.addColorStop(0.5, '#7648ff');
    grad.addColorStop(1, '#32177a');

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(-r * 0.3, -r * 0.36, r * 0.26, r * 0.13, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.fill();

    // Look vector toward pointer
    let lx = 0;
    let ly = 0.2;
    if (pointer && pointer.active) {
      const dx = pointer.x - this.x;
      const dy = pointer.y - this.y;
      const d = Math.hypot(dx, dy) || 1;
      lx = (dx / d) * 0.45;
      ly = (dy / d) * 0.45;
    }

    const eyeX = r * 0.32;
    const eyeY = -r * 0.1;
    const eyeR = r * 0.21;

    ctx.strokeStyle = '#141024';
    ctx.fillStyle = '#141024';
    ctx.lineWidth = Math.max(1.4, r * 0.13);
    ctx.lineCap = 'round';

    if (this.variant === 'laugher') {
      // Squeezed laughing >< eyes + wide open laughing mouth
      [-1, 1].forEach((s) => {
        ctx.beginPath();
        ctx.moveTo(s * eyeX - eyeR * 0.8, eyeY - eyeR * 0.6);
        ctx.lineTo(s * eyeX + (s === -1 ? eyeR * 0.5 : -eyeR * 0.5), eyeY);
        ctx.lineTo(s * eyeX - eyeR * 0.8, eyeY + eyeR * 0.6);
        ctx.stroke();
      });
      ctx.beginPath();
      ctx.arc(0, r * 0.24, r * 0.34, 0, Math.PI);
      ctx.fill();
    } else if (this.variant === 'pointer') {
      // Left eye wide tracking, right eye squinted, pointing nub
      [-1, 1].forEach((s) => {
        if (s === 1) {
          ctx.beginPath();
          ctx.moveTo(eyeX - eyeR, eyeY);
          ctx.lineTo(eyeX + eyeR, eyeY);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(-eyeX, eyeY, eyeR, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.beginPath();
          ctx.arc(-eyeX + lx * eyeR, eyeY + ly * eyeR, eyeR * 0.48, 0, Math.PI * 2);
          ctx.fillStyle = '#121318';
          ctx.fill();
        }
      });
      // Smug flat line mouth
      ctx.beginPath();
      ctx.moveTo(-r * 0.28, r * 0.34);
      ctx.lineTo(r * 0.28, r * 0.26);
      ctx.stroke();
      // Pointing nub
      ctx.beginPath();
      ctx.arc(0, r + 3.5, r * 0.26, 0, Math.PI * 2);
      ctx.fillStyle = '#b399ff';
      ctx.fill();
    } else if (this.variant === 'gossip') {
      // Wide eyes + nub covering mouth ("oh no no no")
      [-1, 1].forEach((s) => {
        ctx.beginPath();
        ctx.arc(s * eyeX, eyeY - r * 0.05, eyeR * 1.1, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(s * eyeX + lx * eyeR, eyeY + ly * eyeR, eyeR * 0.48, 0, Math.PI * 2);
        ctx.fillStyle = '#121318';
        ctx.fill();
      });
      ctx.beginPath();
      ctx.arc(r * 0.08, r * 0.36, r * 0.32, 0, Math.PI * 2);
      ctx.fillStyle = '#c4afff';
      ctx.fill();
      ctx.stroke();
    } else if (this.variant === 'judge') {
      // Half-lidded eyes + both brows angled down + flat mouth
      [-1, 1].forEach((s) => {
        ctx.beginPath();
        ctx.arc(s * eyeX, eyeY, eyeR, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(s * eyeX + lx * eyeR, eyeY + ly * eyeR, eyeR * 0.45, 0, Math.PI * 2);
        ctx.fillStyle = '#121318';
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(s * eyeX - eyeR, eyeY - eyeR * (s === -1 ? 1.3 : 0.9));
        ctx.lineTo(s * eyeX + eyeR, eyeY - eyeR * (s === -1 ? 0.9 : 1.3));
        ctx.stroke();
      });
      ctx.beginPath();
      ctx.moveTo(-r * 0.25, r * 0.35);
      ctx.lineTo(r * 0.25, r * 0.35);
      ctx.stroke();
    } else {
      // 'crier': fake cyan tear drops + wobbly mouth
      [-1, 1].forEach((s) => {
        ctx.beginPath();
        ctx.arc(s * eyeX, eyeY, eyeR * 0.9, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(s * eyeX, eyeY, eyeR * 0.45, 0, Math.PI * 2);
        ctx.fillStyle = '#121318';
        ctx.fill();
        // Fake tear
        ctx.beginPath();
        ctx.arc(s * eyeX, eyeY + eyeR * 1.45, r * 0.14, 0, Math.PI * 2);
        ctx.fillStyle = '#2de2e6';
        ctx.fill();
      });
      ctx.beginPath();
      ctx.moveTo(-r * 0.28, r * 0.38);
      ctx.quadraticCurveTo(-r * 0.1, r * 0.26, 0, r * 0.38);
      ctx.quadraticCurveTo(r * 0.1, r * 0.5, r * 0.28, r * 0.34);
      ctx.stroke();
    }

    if (this.isGossiping) {
      // Tiny whisper dots between gossiping pair
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      for (let d = 0; d < 3; d++) {
        ctx.beginPath();
        ctx.arc(r + 4 + d * 4, -r * 0.2 - d * 1.5, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (this.isPointing && pointer && pointer.active) {
      const ang = Math.atan2(pointer.y - this.y, pointer.x - this.x);
      ctx.beginPath();
      ctx.arc(Math.cos(ang) * (r + 5), Math.sin(ang) * (r + 5), r * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = '#c4afff';
      ctx.fill();
    }

    ctx.restore();
  }
}

export class Particle {
  constructor(x, y, color, speedScale = 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = (95 + Math.random() * 210) * speedScale;
    this.x = x;
    this.y = y;
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed - 40;
    this.radius = 2.6 + Math.random() * 4.2;
    this.color = color;
    this.life = 0.28 + Math.random() * 0.24;
    this.maxLife = this.life;
  }

  update(dt) {
    this.life -= dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.vx *= 0.94;
    this.vy = this.vy * 0.94 + 340 * dt;
  }

  draw(ctx) {
    if (this.life <= 0) return;
    const alpha = Math.max(0, this.life / this.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius * (0.4 + alpha * 0.6), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

export class FloatingText {
  constructor(x, y, text, color = '#ffffff', size = 16) {
    this.x = x;
    this.y = y;
    this.text = text;
    this.color = color;
    this.size = size;
    this.life = 0.68;
    this.maxLife = 0.68;
  }

  update(dt) {
    this.life -= dt;
    this.y -= 42 * dt;
  }

  draw(ctx) {
    if (this.life <= 0) return;
    const alpha = Math.min(1, (this.life / this.maxLife) * 1.4);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `900 ${this.size}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = this.color;
    ctx.fillText(this.text, this.x, this.y);
    ctx.restore();
  }
}

export class BossShard {
  constructor(x, y, angle) {
    this.x = x;
    this.y = y;
    const speed = 130 + Math.random() * 190;
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed - 120;
    this.rot = Math.random() * Math.PI * 2;
    this.vRot = (Math.random() - 0.5) * 14;
    this.size = 11 + Math.random() * 10;
    this.life = 1.35;
    this.maxLife = 1.35;
  }

  update(dt) {
    this.life -= dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.vy += 520 * dt;
    this.rot += this.vRot * dt;
  }

  draw(ctx) {
    if (this.life <= 0) return;
    const alpha = Math.max(0, Math.min(1, (this.life / this.maxLife) * 1.4));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rot);
    ctx.beginPath();
    ctx.moveTo(-this.size * 0.6, -this.size * 0.4);
    ctx.lineTo(this.size * 0.7, -this.size * 0.15);
    ctx.lineTo(this.size * 0.1, this.size * 0.65);
    ctx.closePath();
    ctx.fillStyle = '#ff2e88';
    ctx.fill();
    ctx.strokeStyle = '#ffd13b';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
}

export class SpawnTell {
  /** Pre-spawn ghost ripple + outline with inconsistent 80-300ms lead time. */
  constructor({ x, y, radius = 34, color = '#ff2e88', leadTime = null, ballOpts = null }) {
    this.x = x;
    this.y = y;
    this.radius = radius;
    this.color = color;
    this.ballOpts = ballOpts;
    // Inconsistent lead time (odd-ball temporal expectancy): fast 80-130ms vs slow 200-300ms
    if (typeof leadTime === 'number') {
      this.leadTime = Math.max(0.06, leadTime);
    } else {
      const fast = Math.random() < 0.42;
      this.leadTime = fast
        ? 0.08 + Math.random() * 0.05
        : 0.2 + Math.random() * 0.1;
    }
    this.elapsed = 0;
  }

  update(dt, timeScale = 1) {
    this.elapsed += dt * timeScale;
    return this.elapsed >= this.leadTime;
  }

  draw(ctx) {
    const p = Math.max(0, Math.min(1, this.elapsed / this.leadTime));
    const palette = PLUSH_PALETTES[this.color] || { mid: this.color, rim: this.color };
    const r = this.radius;

    ctx.save();
    // 1. Soft shadow pooling under spawn point
    ctx.globalAlpha = 0.08 + p * 0.2;
    ctx.fillStyle = '#05060b';
    ctx.beginPath();
    ctx.ellipse(this.x, this.y + r * 0.72, r * (0.45 + p * 0.4), r * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Faint contracting + outer expanding ripple
    const outerR = r * (1.05 + p * 0.65);
    ctx.globalAlpha = (1 - p) * 0.34;
    ctx.strokeStyle = palette.rim;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(this.x, this.y, outerR, 0, Math.PI * 2);
    ctx.stroke();

    // 3. Dashed ghost outline tightening onto target radius
    const ghostR = r * (1.28 - p * 0.28);
    ctx.globalAlpha = 0.18 + p * 0.45;
    ctx.fillStyle = palette.mid;
    ctx.beginPath();
    ctx.arc(this.x, this.y, ghostR, 0, Math.PI * 2);
    ctx.globalAlpha = p * p * 0.16;
    ctx.fill();

    ctx.globalAlpha = 0.22 + p * 0.52;
    ctx.strokeStyle = palette.mid;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(this.x, this.y, ghostR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
}

export class GravityWell {
  /** Phase 3 System 5: Curved orbital gravity anomaly distorting ball trajectories. */
  constructor({ x, y, pullRadius = 112, ttl = 7.5 }) {
    this.x = x;
    this.y = y;
    this.pullRadius = pullRadius;
    this.ttl = ttl;
    this.maxTtl = ttl;
    this.age = 0;
    this.spinDir = Math.random() < 0.5 ? 1 : -1;
    this.angle = Math.random() * Math.PI * 2;
  }

  update(dt, timeScale = 1) {
    const sdt = dt * timeScale;
    this.age += sdt;
    this.ttl -= sdt;
    this.angle += sdt * 1.45 * this.spinDir;
    return this.ttl <= 0;
  }

  draw(ctx) {
    const fadeIn = Math.min(1, this.age / 0.45);
    const fadeOut = Math.min(1, Math.max(0, this.ttl / 0.6));
    const alpha = Math.min(fadeIn, fadeOut);
    if (alpha <= 0.01) return;

    ctx.save();
    ctx.globalAlpha = alpha;
    const grad = ctx.createRadialGradient(this.x, this.y, 4, this.x, this.y, this.pullRadius);
    grad.addColorStop(0, 'rgba(45, 226, 230, 0.16)');
    grad.addColorStop(0.55, 'rgba(98, 72, 190, 0.08)');
    grad.addColorStop(1, 'rgba(20, 22, 30, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.pullRadius, 0, Math.PI * 2);
    ctx.fill();

    // Rotating orbital field ring + 3 orbiting motes
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle);
    ctx.strokeStyle = 'rgba(45, 226, 230, 0.24)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, this.pullRadius * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * (this.pullRadius * 0.72), Math.sin(a) * (this.pullRadius * 0.72), 2.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(45, 226, 230, 0.55)';
      ctx.fill();
    }
    ctx.restore();

    // Luminous vortex core
    ctx.beginPath();
    ctx.arc(this.x, this.y, 7 + Math.sin(this.age * 4) * 1.4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(45, 226, 230, 0.38)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(this.x, this.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#b8fff3';
    ctx.fill();
    ctx.restore();
  }
}
