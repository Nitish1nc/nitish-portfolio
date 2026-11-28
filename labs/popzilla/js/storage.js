/**
 * Modular Player Records & Persistence Adapter.
 *
 * Keeps gameplay decoupled from storage mechanics:
 * - Synchronous localStorage read/write for instant frame-0 rendering and offline fallback.
 * - Optional per-client remote sync (GET/PUT JSON) via configurable recordsApiUrl.
 * - High-water-mark merging so stale tabs or offline clients never overwrite higher records.
 */

export const STORAGE_KEY = 'pop_annoying_ball_v1';
export const PLAYER_ID_KEY = 'pop_annoying_ball_player_id';

export function defaultStats() {
  return {
    bestScore: 0,
    gauntletBest: 0,
    enduranceBestSec: 0,
    duelWins: 0,
    lastAvgReactionMs: null,
    streakDays: 1,
    lastPlayedDate: null,
    hasSeenTapHint: false,
    lastSessionHadSplit: false,
    hapticsEnabled: true,
    unlockedEnduranceNotified: false,
    unlockedDuelNotified: false,
  };
}

/**
 * Pure monotonic merge between two stats objects (e.g. local cache + remote DB).
 */
export function mergeStats(a = {}, b = {}) {
  const base = defaultStats();
  const left = { ...base, ...(a || {}) };
  const right = { ...base, ...(b || {}) };

  const gauntletBest = Math.max(
    Number(left.gauntletBest) || 0,
    Number(left.bestScore) || 0,
    Number(right.gauntletBest) || 0,
    Number(right.bestScore) || 0
  );

  let lastPlayedDate = left.lastPlayedDate || right.lastPlayedDate || null;
  if (left.lastPlayedDate && right.lastPlayedDate) {
    lastPlayedDate = left.lastPlayedDate >= right.lastPlayedDate ? left.lastPlayedDate : right.lastPlayedDate;
  }

  return {
    ...left,
    ...right,
    bestScore: gauntletBest,
    gauntletBest,
    enduranceBestSec: Math.max(Number(left.enduranceBestSec) || 0, Number(right.enduranceBestSec) || 0),
    duelWins: Math.max(Number(left.duelWins) || 0, Number(right.duelWins) || 0),
    streakDays: Math.max(Number(left.streakDays) || 1, Number(right.streakDays) || 1),
    lastPlayedDate,
    lastAvgReactionMs: left.lastAvgReactionMs ?? right.lastAvgReactionMs ?? null,
    hasSeenTapHint: Boolean(left.hasSeenTapHint || right.hasSeenTapHint),
    lastSessionHadSplit: Boolean(left.lastSessionHadSplit || right.lastSessionHadSplit),
    hapticsEnabled: left.hapticsEnabled !== false && right.hapticsEnabled !== false,
    unlockedEnduranceNotified: Boolean(left.unlockedEnduranceNotified || right.unlockedEnduranceNotified),
    unlockedDuelNotified: Boolean(left.unlockedDuelNotified || right.unlockedDuelNotified),
  };
}

function getConfig() {
  return (typeof globalThis !== 'undefined' && globalThis.window && globalThis.window.POP_BALL_CONFIG) || {};
}

export function getRecordsApiUrl() {
  const cfg = getConfig();
  if (cfg.recordsApiUrl === null || cfg.recordsApiUrl === false) return null;
  if (typeof cfg.recordsApiUrl === 'string' && cfg.recordsApiUrl.trim()) {
    return cfg.recordsApiUrl.replace(/\/+$/, '');
  }
  return '/api/records';
}

function randomId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `plr_${crypto.randomUUID()}`;
    }
  } catch {
    // fallback below
  }
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `plr_${ts}_${rand}`;
}

export function getPlayerId() {
  const cfg = getConfig();
  if (typeof cfg.playerId === 'string' && cfg.playerId.trim().length >= 4) {
    return cfg.playerId.trim();
  }

  let pid = null;
  try {
    pid = localStorage.getItem(PLAYER_ID_KEY);
  } catch {
    pid = null;
  }

  if (!pid && typeof document !== 'undefined' && typeof document.cookie === 'string') {
    const m = document.cookie.match(/(?:^|;\s*)pop_ball_pid=([^;]+)/);
    if (m && m[1]) pid = decodeURIComponent(m[1]);
  }

  if (!pid || pid.length < 4) {
    pid = randomId();
  }

  try {
    localStorage.setItem(PLAYER_ID_KEY, pid);
  } catch {
    // ignore storage quota errors
  }
  try {
    if (typeof document !== 'undefined' && typeof document.cookie === 'string') {
      document.cookie = `pop_ball_pid=${encodeURIComponent(pid)}; path=/; max-age=31536000; SameSite=Lax`;
    }
  } catch {
    // ignore cookie errors in non-browser runtimes
  }
  return pid;
}

export function loadStatsLocal() {
  let parsed = null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) parsed = JSON.parse(raw);
  } catch {
    // ignore storage errors
  }
  return mergeStats(defaultStats(), parsed || {});
}

export function saveStatsLocal(stats) {
  const clean = mergeStats(defaultStats(), stats);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage errors
  }
  return clean;
}

export async function syncRemoteStats(localStats, onMerged = null) {
  const apiUrl = getRecordsApiUrl();
  if (!apiUrl || typeof fetch !== 'function') return localStats;

  const playerId = getPlayerId();
  try {
    const url = `${apiUrl}?playerId=${encodeURIComponent(playerId)}`;
    const res = await fetch(url, { method: 'GET', cache: 'no-store' });
    if (!res.ok) return localStats;
    const payload = await res.json();
    if (!payload || !payload.stats) return localStats;

    const merged = mergeStats(localStats, payload.stats);
    saveStatsLocal(merged);
    if (typeof onMerged === 'function') {
      onMerged(merged);
    }
    return merged;
  } catch {
    // Server offline or static-only host -> keep local cache seamlessly
    return localStats;
  }
}

export async function pushRemoteStats(stats, keepalive = false) {
  const apiUrl = getRecordsApiUrl();
  if (!apiUrl || typeof fetch !== 'function') return false;

  const playerId = getPlayerId();
  try {
    const res = await fetch(apiUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, stats }),
      keepalive: Boolean(keepalive),
    });
    return res.ok;
  } catch {
    return false;
  }
}
