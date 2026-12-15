/**
 * Penyedia Waktu Internet (UTC -> WIB) tanpa bergantung pada jam lokal komputer.
 * Menggunakan header HTTP Date dari server internet + process.hrtime.bigint() monotonik.
 */

const TIME_SOURCES = [
  'https://www.google.com/generate_204',
  'https://cloudflare.com/cdn-cgi/trace',
  'https://www.microsoft.com'
];

const RE_SYNC_INTERVAL_MS = 10 * 60 * 1000;

let syncState = {
  syncedEpochMs: null,
  syncedHrNs: null,
  source: 'unsynced',
  lastSyncAttemptHrNs: null
};

async function fetchNetEpochFromUrl(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  const t0 = process.hrtime.bigint();
  try {
    const res = await fetch(url, {
      method: 'HEAD',
      signal: controller.signal,
      headers: { 'Cache-Control': 'no-cache' }
    });
    const t1 = process.hrtime.bigint();
    clearTimeout(timer);

    const dateHdr = res.headers.get('date');
    if (!dateHdr) return null;
    const parsedMs = Date.parse(dateHdr);
    if (!Number.isFinite(parsedMs)) return null;

    const rttMs = Number(t1 - t0) / 1e6;
    // Tambah setengah RTT + 500ms kompensasi pembulatan detik HTTP Date
    return {
      epochMs: Math.round(parsedMs + rttMs / 2 + 500),
      hrNs: t1,
      source: new URL(url).hostname
    };
  } catch {
    clearTimeout(timer);
    return null;
  }
}

async function syncNetworkTime(force = false) {
  const nowHr = process.hrtime.bigint();
  if (
    !force &&
    syncState.syncedEpochMs !== null &&
    syncState.syncedHrNs !== null &&
    Number(nowHr - syncState.syncedHrNs) / 1e6 < RE_SYNC_INTERVAL_MS
  ) {
    return getTimeInfo();
  }

  syncState.lastSyncAttemptHrNs = nowHr;

  for (const url of TIME_SOURCES) {
    const result = await fetchNetEpochFromUrl(url);
    if (result) {
      syncState.syncedEpochMs = result.epochMs;
      syncState.syncedHrNs = result.hrNs;
      syncState.source = `Internet (${result.source})`;
      return getTimeInfo();
    }
  }

  // Fallback jika benar-benar offline
  if (syncState.syncedEpochMs === null) {
    syncState.syncedEpochMs = Date.now();
    syncState.syncedHrNs = process.hrtime.bigint();
    syncState.source = 'fallback-local';
  }
  return getTimeInfo();
}

function getRealNowMs() {
  if (syncState.syncedEpochMs === null || syncState.syncedHrNs === null) {
    return Date.now();
  }
  const elapsedMs = Number(process.hrtime.bigint() - syncState.syncedHrNs) / 1e6;
  return Math.round(syncState.syncedEpochMs + elapsedMs);
}

function getTimeInfo() {
  const realNowMs = getRealNowMs();
  const localPcNowMs = Date.now();
  const pcDriftMinutes = Math.round((localPcNowMs - realNowMs) / 60000);
  return {
    realNowMs,
    localPcNowMs,
    pcDriftMinutes,
    source: syncState.source
  };
}

module.exports = {
  syncNetworkTime,
  getRealNowMs,
  getTimeInfo
};
