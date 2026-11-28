/**
 * The Bucket System: 8 emotional buckets × 10 lines = 80 unique phrases,
 * paired with physical behaviors, weighted selection, recency guarantees,
 * attention modulation, and rare off-script "human tell" moments.
 */

export const TAUNT_BUCKETS = {
  dismissal: {
    id: 'dismissal',
    trigger: 'player_success',
    sound: 'low_hum',
    weight: 1.0,
    tone: 'neutral',
    entries: [
      { line: 'Hm. Adequate.', behavior: 'slow_blink' },
      { line: 'Even a broken clock...', behavior: 'lazy_roll' },
      { line: "I've seen worse. Barely.", behavior: 'turn_away' },
      { line: 'Is that your best?', behavior: 'yawn' },
      { line: 'Cute.', behavior: 'smug_bounce' },
      { line: 'You practice this?', behavior: 'lazy_roll' },
      { line: 'Adorable, really.', behavior: 'slow_blink' },
      { line: "Keep going. I'm riveted.", behavior: 'slow_blink' },
      { line: "Someone's trying.", behavior: 'slow_blink' },
      { line: 'Mm. Noted.', behavior: 'turn_away' },
    ],
  },
  prediction: {
    id: 'prediction',
    trigger: 'mistake_or_warning',
    sound: 'smug_chirp',
    weight: 1.0,
    tone: 'roast',
    entries: [
      { line: 'There it is.', behavior: 'point' },
      { line: 'I was wondering when.', behavior: 'smug_bounce' },
      { line: 'Knew it.', behavior: 'slow_blink' },
      { line: 'Right on schedule.', behavior: 'smug_bounce' },
      { line: 'Called it.', behavior: 'lean_in' },
      { line: 'You always do that.', behavior: 'slow_blink' },
      { line: 'Predictable.', behavior: 'turn_away' },
      { line: 'Saw that coming.', behavior: 'yawn' },
      { line: 'Every time.', behavior: 'lazy_roll' },
      { line: 'Told you.', behavior: 'smug_bounce' },
    ],
  },
  false_mercy: {
    id: 'false_mercy',
    trigger: 'player_struggling',
    sound: 'soft_hum',
    weight: 1.05,
    tone: 'neutral',
    entries: [
      { line: 'We can stop if you want.', behavior: 'smug_bounce' },
      { line: 'Take your time.', behavior: 'lazy_roll' },
      { line: 'No shame in quitting.', behavior: 'slow_blink' },
      { line: 'Want a hint?', behavior: 'lean_in' },
      { line: "It's okay. Really.", behavior: 'lazy_roll' },
      { line: 'You look tired.', behavior: 'slow_blink' },
      { line: 'Maybe rest?', behavior: 'lean_in' },
      { line: "I'll wait.", behavior: 'fake_sleep' },
      { line: 'Poor thing.', behavior: 'smug_bounce' },
      { line: 'There, there.', behavior: 'lazy_roll' },
    ],
  },
  escalation: {
    id: 'escalation',
    trigger: 'high_combo',
    sound: 'nervous_squeak',
    weight: 1.15,
    tone: 'neutral',
    entries: [
      { line: 'Okay. Okay.', behavior: 'smug_bounce' },
      { line: "You've done this before.", behavior: 'lean_in' },
      { line: 'Fine. Fine.', behavior: 'crack' },
      { line: 'Not bad. Not bad.', behavior: 'nervous_wobble' },
      { line: 'Huh.', behavior: 'slow_blink' },
      { line: 'Interesting.', behavior: 'lean_in' },
      { line: "Where'd you learn that?", behavior: 'nervous_wobble' },
      { line: 'Lucky streak.', behavior: 'nervous_wobble' },
      { line: "Beginner's luck.", behavior: 'turn_away' },
      { line: 'This changes nothing.', behavior: 'nervous_wobble' },
    ],
  },
  panic: {
    id: 'panic',
    trigger: 'near_victory',
    sound: 'panic_tremolo',
    weight: 1.3,
    tone: 'panic',
    entries: [
      { line: 'Wait. Wait.', behavior: 'nervous_wobble' },
      { line: "Let's talk about this.", behavior: 'shrink' },
      { line: 'Hold on—', behavior: 'crack' },
      { line: "You don't want to do this.", behavior: 'tremble' },
      { line: 'I was joking!', behavior: 'shrink' },
      { line: 'It was a bit! A bit!', behavior: 'tremble' },
      { line: 'We can negotiate.', behavior: 'nervous_wobble' },
      { line: 'Please—', behavior: 'shrink' },
      { line: 'Not like this.', behavior: 'tremble' },
      { line: 'I have a family!', behavior: 'crack' },
    ],
  },
  roast: {
    id: 'roast',
    trigger: 'mistake',
    sound: 'roast_snap',
    weight: 1.2,
    tone: 'roast',
    entries: [
      { line: 'Oof.', behavior: 'winces' },
      { line: 'That was rough.', behavior: 'lazy_roll' },
      { line: 'Yikes.', behavior: 'turn_away' },
      { line: 'You okay?', behavior: 'lean_in' },
      { line: 'Butterfingers.', behavior: 'point' },
      { line: 'Slippery today.', behavior: 'smug_bounce' },
      { line: 'Nerves?', behavior: 'lean_in' },
      { line: 'Shaky.', behavior: 'nervous_wobble' },
      { line: 'Almost. Almost.', behavior: 'point' },
      { line: 'So close.', behavior: 'slow_clap' },
    ],
  },
  boredom: {
    id: 'boredom',
    trigger: 'idle',
    sound: 'yawn_sigh',
    weight: 1.1,
    tone: 'neutral',
    entries: [
      { line: 'Hello?', behavior: 'point' },
      { line: 'Still there?', behavior: 'lean_in' },
      { line: "I'm waiting.", behavior: 'lazy_roll' },
      { line: 'Any day now.', behavior: 'yawn' },
      { line: 'Did you fall asleep?', behavior: 'point' },
      { line: 'Bored.', behavior: 'turn_away' },
      { line: 'This is painful.', behavior: 'yawn' },
      { line: "Wake me when you're ready.", behavior: 'fake_sleep' },
      { line: 'Zzz.', behavior: 'fake_sleep' },
      { line: 'Take your time. Really.', behavior: 'slow_blink' },
    ],
  },
  defeat: {
    id: 'defeat',
    trigger: 'boss_defeated',
    sound: 'defeat_sigh',
    weight: 1.0,
    tone: 'panic',
    entries: [
      { line: '...fine.', behavior: 'crack' },
      { line: 'FINE.', behavior: 'shatter' },
      { line: 'You win this one.', behavior: 'shrink' },
      { line: 'This changes nothing.', behavior: 'shatter' },
      { line: 'I let you win.', behavior: 'smug_bounce' },
      { line: 'Rematch. Later.', behavior: 'shatter' },
      { line: "Don't get used to it.", behavior: 'crack' },
      { line: "Beginner's luck.", behavior: 'shatter' },
      { line: "I'll remember this.", behavior: 'shatter' },
      { line: 'Next time.', behavior: 'shatter' },
    ],
  },
};

const OFF_SCRIPT_MOMENTS = [
  {
    line: "...that was actually good. Don't let it go to your head.",
    behavior: 'slow_blink',
    sound: 'low_hum',
    tone: 'neutral',
  },
  {
    line: 'Wait. Why am I even arguing with a thumb?',
    behavior: 'turn_away',
    sound: 'yawn_sigh',
    tone: 'neutral',
  },
  {
    line: '...okay, I felt that one.',
    behavior: 'winces',
    sound: 'nervous_squeak',
    tone: 'panic',
  },
];

export class TauntDirector {
  constructor() {
    this.reset();
  }

  reset() {
    this.recentBuckets = [];
    this.recentLines = [];
    this.tauntCount = 0;
    this.offScriptUsed = 0;
    this.lastTauntTime = -999;
    this.tapTimestamps = [];
    this.recentMistakes = 0;
    this.lastTapTime = 0;
  }

  recordTap(nowSec) {
    this.lastTapTime = nowSec;
    this.tapTimestamps.push(nowSec);
    if (this.tapTimestamps.length > 8) {
      this.tapTimestamps.shift();
    }
  }

  recordMistake() {
    this.recentMistakes += 1;
  }

  decayMistakes() {
    if (this.recentMistakes > 0) {
      this.recentMistakes = Math.max(0, this.recentMistakes - 0.35);
    }
  }

  /**
   * Measures attention & flow state from tap cadence.
   * Fast rhythmic taps = player in flow -> taunt less often so we don't interrupt flow.
   * Hesitation or idle gaps -> player is available to be messed with -> taunt more readily.
   */
  getAttentionProfile(nowSec) {
    const idleSec = this.lastTapTime > 0 ? nowSec - this.lastTapTime : 0;
    let avgGap = 0.85;
    if (this.tapTimestamps.length >= 3) {
      let sum = 0;
      for (let i = 1; i < this.tapTimestamps.length; i++) {
        sum += this.tapTimestamps[i] - this.tapTimestamps[i - 1];
      }
      avgGap = sum / (this.tapTimestamps.length - 1);
    }

    const inFlow = this.tapTimestamps.length >= 4 && avgGap < 0.58 && idleSec < 1.2;
    const hesitating = idleSec >= 2.1;

    return { idleSec, avgGap, inFlow, hesitating };
  }

  canTauntAmbient(nowSec, sessionTime) {
    const profile = this.getAttentionProfile(nowSec);
    // Sparse presence: every 8-15s normally; longer cooldown during flow, shorter if hesitating
    let minGap = 9.0;
    if (profile.inFlow) minGap = 13.5;
    if (profile.hesitating) minGap = 6.5;
    if (sessionTime > 70) minGap = 11.0; // Late-session fatigue: reduce ambient noise
    return nowSec - this.lastTauntTime >= minGap;
  }

  /**
   * Pick a coherent { line, behavior, sound, tone, bucketId } from the state machine.
   */
  pickTaunt(context) {
    const {
      nowSec,
      combo,
      bossVulnerable,
      bossArmorRatio,
      event = 'ambient', // 'entrance' | 'mistake' | 'ambient' | 'vulnerable' | 'defeat'
    } = context;

    if (event === 'entrance') {
      this.lastTauntTime = nowSec;
      return {
        bucketId: 'entrance',
        line: "Oh. You're the one they sent?",
        behavior: 'lean_in',
        sound: 'smug_chirp',
        tone: 'neutral',
      };
    }

    if (event === 'defeat') {
      this.lastTauntTime = nowSec;
      const entry = this._pickEntry(TAUNT_BUCKETS.defeat);
      return {
        bucketId: 'defeat',
        line: entry.line,
        behavior: entry.behavior,
        sound: TAUNT_BUCKETS.defeat.sound,
        tone: TAUNT_BUCKETS.defeat.tone,
      };
    }

    // Rare off-script human tell after 6+ taunts (max 1-2 per session)
    if (
      event === 'ambient' &&
      this.tauntCount >= 6 &&
      this.offScriptUsed < 2 &&
      Math.random() < 0.16
    ) {
      const tell = OFF_SCRIPT_MOMENTS[this.offScriptUsed % OFF_SCRIPT_MOMENTS.length];
      this.offScriptUsed += 1;
      this.tauntCount += 1;
      this.lastTauntTime = nowSec;
      return { bucketId: 'off_script', ...tell };
    }

    const profile = this.getAttentionProfile(nowSec);
    const candidateIds = this._resolveValidBuckets({
      event,
      combo,
      bossVulnerable,
      bossArmorRatio,
      profile,
    });

    // Dynamic combo-specific personal callout occasionally at milestones
    if (event === 'ambient' && combo >= 12 && Math.random() < 0.25) {
      this.tauntCount += 1;
      this.lastTauntTime = nowSec;
      return {
        bucketId: 'escalation',
        line:
          combo >= 25
            ? `${combo}? ...you're not supposed to be this good.`
            : `${combo}? Even a broken clock...`,
        behavior: combo >= 25 ? 'tremble' : 'nervous_wobble',
        sound: combo >= 25 ? 'panic_tremolo' : 'nervous_squeak',
        tone: combo >= 25 ? 'panic' : 'neutral',
      };
    }

    // Weighted selection with recency penalty (hard-block immediate repeat)
    const weighted = candidateIds
      .filter((id) => id !== this.recentBuckets[0])
      .map((id) => {
        const b = TAUNT_BUCKETS[id];
        let penalty = 1.0;
        if (this.recentBuckets[1] === id) penalty *= 0.25;
        if (this.recentBuckets[2] === id) penalty *= 0.5;
        return { bucket: b, weight: b.weight * penalty };
      });

    const pool = weighted.length > 0 ? weighted : candidateIds.map((id) => ({ bucket: TAUNT_BUCKETS[id], weight: 1 }));
    const chosen = this._weightedRandom(pool);
    const entry = this._pickEntry(chosen);

    this.recentBuckets.unshift(chosen.id);
    if (this.recentBuckets.length > 3) this.recentBuckets.pop();

    this.recentLines.unshift(entry.line);
    if (this.recentLines.length > 6) this.recentLines.pop();

    this.tauntCount += 1;
    this.lastTauntTime = nowSec;

    return {
      bucketId: chosen.id,
      line: entry.line,
      behavior: entry.behavior,
      sound: chosen.sound,
      tone: chosen.tone,
    };
  }

  _resolveValidBuckets({ event, combo, bossVulnerable, bossArmorRatio, profile }) {
    if (event === 'vulnerable') {
      return ['panic'];
    }
    if (event === 'mistake') {
      if (this.recentMistakes >= 2.5) {
        return ['roast', 'prediction', 'false_mercy'];
      }
      return ['roast', 'prediction'];
    }
    if (bossVulnerable || bossArmorRatio <= 0.2) {
      return ['panic', 'escalation'];
    }
    if (profile.hesitating) {
      return ['boredom', 'false_mercy'];
    }
    if (combo >= 15 || bossArmorRatio <= 0.45) {
      return ['escalation', 'dismissal'];
    }
    if (this.recentMistakes >= 2) {
      return ['false_mercy', 'dismissal'];
    }
    return ['dismissal', 'escalation'];
  }

  _pickEntry(bucket) {
    const fresh = bucket.entries.filter((e) => !this.recentLines.slice(0, 3).includes(e.line));
    const list = fresh.length > 0 ? fresh : bucket.entries;
    return list[Math.floor(Math.random() * list.length)];
  }

  _weightedRandom(items) {
    const total = items.reduce((acc, item) => acc + item.weight, 0);
    let r = Math.random() * total;
    for (const item of items) {
      r -= item.weight;
      if (r <= 0) return item.bucket;
    }
    return items[0].bucket;
  }
}
