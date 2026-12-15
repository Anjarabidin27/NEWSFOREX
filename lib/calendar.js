/**
 * Pengelola Kalender Ekonomi (1 Minggu & 1 Bulan) + Konteks Berita Sebelumnya + Prediksi Pra-Rilis
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getRealNowMs } = require('./net-time');

const FEED_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';
const CACHE_TTL_MS = 20 * 60 * 1000;

function ensureDataDir(dataDir) {
  try {
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  } catch {}
}

function makeEventId(item) {
  const ts = new Date(item.date || '').getTime();
  const dateKey = Number.isFinite(ts) ? String(ts) : String(item.date || '');
  const key = `${String(item.country || '').toUpperCase()}|${String(item.title || '').trim().toLowerCase()}|${dateKey}`;
  return crypto.createHash('sha1').update(key).digest('hex').slice(0, 12);
}

function readJsonSafe(filePath, defaultValue) {
  try {
    if (!fs.existsSync(filePath)) return defaultValue;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return defaultValue;
  }
}

function writeJsonSafe(filePath, data) {
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  } catch {}
}

function guessPresetId(title, country) {
  const t = String(title || '').toLowerCase();
  const c = String(country || '').toUpperCase();
  if (c !== 'USD') {
    if (t.includes('rate') || t.includes('policy') || t.includes('ecb') || t.includes('boe') || t.includes('boj')) {
      return 'non_usd_cb';
    }
    return 'custom';
  }
  if (t.includes('fomc') || t.includes('federal funds rate')) return 'fomc';
  if (t.includes('cpi') || t.includes('pce')) return 'cpi';
  if (t.includes('ppi')) return 'ppi';
  if (t.includes('non-farm') || t.includes('nonfarm') || t.includes('unemployment rate')) return 'nfp';
  if (t.includes('retail sales')) return 'retail_sales';
  if (t.includes('unemployment claims') || t.includes('jobless claims')) return 'jobless';
  if (t.includes('pmi')) return 'pmi';
  return 'custom';
}

/**
 * Konteks berita-berita sebelumnya yang saat ini membentuk arah pasar Gold & USD
 */
function getMacroContextSummary() {
  return {
    overallBias: 'USD Cenderung Kuat (The Fed Hawkish) — Gold Sensitif Terhadap Data Inflasi Inti & Belanja AS',
    updatedLabel: 'Konteks Makro Terbaru (Desember 2026)',
    previousEvents: [
      {
        dateLabel: 'Jumat, 4 Des 2026',
        title: 'US Non-Farm Payrolls (NFP)',
        result: 'Tenaga kerja AS tetap solid & stabil',
        impactOnGold: 'Menahan kenaikan Gold',
        explanation:
          'Pasar tenaga kerja yang masih kuat membuat The Fed tidak terburu-buru melonggarkan kebijakan, sehingga setiap data tenaga kerja baru akan dibandingkan dengan kondisi stabil ini.'
      },
      {
        dateLabel: '9–10 Des 2026 (Dini Hari WIB)',
        title: 'FOMC Rate Decision & Dot Plot',
        result: 'Bunga naik +25 bps ke 4.00%–4.25% (Vote 12-0) + Proyeksi Hawkish',
        impactOnGold: 'Tekanan Turun (Bearish Bias untuk Gold)',
        explanation:
          'Bukan cuma naik 25 bps, proyeksi The Fed (SEP/Dot Plot) memberi sinyal masih ada potensi 2x kenaikan di 2027 dan belum ada pemangkasan bunga sampai 2028. Ini yang membuat penguatan Gold gampang tertahan jika data AS ikut kuat.'
      },
      {
        dateLabel: 'Kamis, 10 Des 2026 (20:30 WIB)',
        title: 'US CPI (Headline vs Core)',
        result: 'Headline CPI -0.1% m/m (turun), TAPI Core CPI masih +0.2% m/m (2.9% y/y)',
        impactOnGold: 'Pemicu Whipsaw (Naik Sesaat Lalu Turun)',
        explanation:
          'Headline turun karena harga bensin/energi melemah, tapi inflasi inti (Core) masih lengket jauh di atas target 2%. Efeknya: pasar lebih fokus ke data inti (Core PPI, Core PCE) daripada angka headline saja.'
      }
    ]
  };
}

/**
 * Menambahkan prediksi sistem, skenario Actual >/< Forecast, & relasi berita sebelumnya untuk tiap event
 */
function enrichEventPrediction(ev) {
  const t = String(ev.title || '').toLowerCase();
  const c = String(ev.country || '').toUpperCase();

  let ifHigherGold = 'Gold Cenderung TURUN (USD Kuat)';
  let ifLowerGold = 'Gold Cenderung NAIK (USD Lemah)';
  let previousDrivers = 'FOMC 9 Des (Hawkish 4.00%-4.25%) & CPI 10 Des (Core lengket 2.9%)';
  let systemPrediction = '';
  let conflictWatch = '';
  let conclusionLabel = 'KESIMPULAN: TUNGGU ANGKA RILIS';
  let conclusionTone = 'neutral'; // 'bullish' | 'bearish' | 'conflict' | 'neutral'

  if (c !== 'USD') {
    if (t.includes('cpi') || t.includes('rate') || t.includes('boe') || t.includes('ecb') || t.includes('boj')) {
      ifHigherGold = `Gold Bisa Ikut NAIK Tipis (${c} Kuat -> DXY Tertekan)`;
      ifLowerGold = `Gold Bisa Ikut TURUN Tipis (${c} Lemah -> DXY Menguat)`;
      previousDrivers = `Sentimen DXY pasca FOMC Hawkish (9 Des) + kebijakan bank sentral ${c}`;
      systemPrediction =
        `Dampak tidak langsung ke XAUUSD lewat Indeks Dolar (DXY). Kalah kuat dibanding news USD, kecuali nada konferensi pers ${c} mengejutkan.`;
      conflictWatch = `Jika rilis ${c} berdekatan dengan data USD di hari yang sama, utamakan arah data USD.`;
      conclusionLabel = `KESIMPULAN: EFEK KE GOLD KECIL (Ikuti Kejutan Suku Bunga ${c})`;
      conclusionTone = 'neutral';
    } else {
      ifHigherGold = `${c} Menguat (Efek ke Gold kecil)`;
      ifLowerGold = `${c} Melemah (Efek ke Gold kecil)`;
      previousDrivers = `Sentimen mata uang ${c}`;
      systemPrediction = `Dampak langsung ke XAUUSD relatif kecil dibanding rilis USD.`;
      conclusionLabel = `KESIMPULAN: BUKAN PENGGERAK UTAMA GOLD`;
      conclusionTone = 'neutral';
    }
  } else if (t.includes('ppi')) {
    previousDrivers = 'CPI 10 Des (Headline -0.1% tapi Core +0.2%) & FOMC Hawkish';
    if (t.includes('core')) {
      systemPrediction =
        'Forecast turun dari 0.3% ke 0.2%. Jika hasil <= 0.2%, tekanan inflasi mereda (Gold berpeluang naik). Jika >= 0.3%, searah dengan Core CPI kemarin -> Gold rawan dibanting turun.';
      conclusionLabel = 'KESIMPULAN: PENENTU ARAH MALAM INI — Condong Gold NAIK jika sesuai <= 0.2%, SELL jika >= 0.3%';
      conclusionTone = 'bullish';
    } else {
      systemPrediction =
        'Forecast turun tajam (0.3% -> -0.1%) mengikuti penurunan harga energi seperti CPI kemarin. Karena sudah ditebak turun, pasar lebih melihat pasangannya (Core PPI).';
      conclusionLabel = 'KESIMPULAN: IKUTI CORE PPI — Jika PPI turun tapi Core PPI tinggi, SKIP (rawan tipu-tipu)';
      conclusionTone = 'conflict';
    }
    conflictWatch = 'Rilis bersamaan Core PPI + PPI: kalau PPI turun tapi Core PPI naik/tinggi, rawan jarum naik dulu lalu banting turun!';
  } else if (t.includes('retail sales')) {
    previousDrivers = 'FOMC 9 Des (Ekonomi AS dinilai masih kuat) & NFP 4 Des';
    systemPrediction =
      'Forecast belanja konsumen turun tajam dari bulan lalu (Core -0.1% vs 0.6%; Retail 0.0% vs 0.2%). Karena ekspektasi sudah rendah, jika ternyata keluar kuat (>= 0.2%) searah FOMC Hawkish -> Gold cepat turun.';
    conclusionLabel = 'KESIMPULAN: CONDONG GOLD NAIK jika sesuai <= Forecast, WASPADA BANTING TURUN jika >= 0.2%';
    conclusionTone = 'bullish';
    conflictWatch = 'Cek Core Retail Sales vs Retail Sales bersamaan. Kalau satu merah satu hijau, tunggu 5-15 menit.';
  } else if (t.includes('unemployment claims') || t.includes('jobless claims')) {
    ifHigherGold = 'Gold Cenderung NAIK (Klaim Naik = USD Lemah)';
    ifLowerGold = 'Gold Cenderung TURUN (Klaim Rendah = USD Kuat)';
    previousDrivers = 'NFP 4 Des (Tenaga kerja stabil) & FOMC (Belum mau potong bunga)';
    systemPrediction =
      'Polaritas terbalik! Forecast 220K hampir sama dengan 218K. Hanya menggerakkan Gold tajam jika meleset jauh (> 235K = BUY Gold, < 205K = SELL Gold).';
    conclusionLabel = 'KESIMPULAN: NETRAL / TUNGGU MELESET JAUH (Terbalik: Angka Naik = Gold Naik)';
    conclusionTone = 'neutral';
    conflictWatch = 'Sering kalah sentimen jika hari itu ada berita bank sentral besar (ECB/BoE).';
  } else if (t.includes('pmi')) {
    previousDrivers = 'FOMC 9 Des & Retail Sales';
    systemPrediction =
      'Forecast masih di atas 54 (ekspansi kuat), sehingga masih mendukung USD. Gold baru terdorong naik kuat jika PMI anjlok mendekati atau di bawah 52.';
    conclusionLabel = 'KESIMPULAN: BIAS USD MASIH KUAT (Gold Baru Naik Jika PMI Anjlok <= 52)';
    conclusionTone = 'bearish';
  } else if (t.includes('pce') || t.includes('gdp')) {
    previousDrivers = 'CPI 10 Des (Core 2.9% y/y) & FOMC 9 Des (Proyeksi 2027 masih naik)';
    systemPrediction =
      'Core PCE adalah ukuran inflasi favorit The Fed! Jika Core PCE masih panas (>= 0.3% m/m), pasar makin yakin bunga tinggi bertahan lama -> Gold turun.';
    conclusionLabel = 'KESIMPULAN: BERITA BESAR AKHIR TAHUN — Panas (>= 0.3%) SELL, Dingin (<= 0.1%) BUY';
    conclusionTone = 'conflict';
    conflictWatch = 'Rilis bersamaan dengan GDP Q3 Final & menjelang libur Natal (likuiditas bisa tipis / spike lebar).';
  } else if (t.includes('fomc') || t.includes('federal funds rate')) {
    previousDrivers = 'NFP Januari 2027, CPI Januari 2027, & Dot Plot Des 2026';
    systemPrediction =
      'Fokus pada Statement (02:00 WIB) dan Konferensi Pers Powell (02:30 WIB), bukan hanya angka suku bunga.';
    conclusionLabel = 'KESIMPULAN: RAWAN 2 GELOMBANG (02:00 & 02:30 WIB) — Ikuti Nada Hawkish/Dovish';
    conclusionTone = 'conflict';
    conflictWatch = 'Sangat sering terjadi 2 gelombang arah berlawanan antara jam 02:00 WIB dan 02:30 WIB.';
  } else if (t.includes('non-farm') || t.includes('nonfarm')) {
    previousDrivers = 'FOMC Des 2026 (4.00%-4.25%) & PCE Des 2026';
    systemPrediction =
      'Perhatikan 3 angka sekaligus: NFP Jobs, Unemployment Rate (terbalik!), dan Average Hourly Earnings (upah/inflasi).';
    conclusionLabel = 'KESIMPULAN: RILIS TERBESAR BULANAN — Entry Hanya Jika NFP & Pengangguran Searah';
    conclusionTone = 'conflict';
    conflictWatch = 'Kalau NFP Jobs naik tapi Unemployment Rate ikut naik, Gold hampir pasti whipsaw atas-bawah.';
  } else if (t.includes('cpi')) {
    previousDrivers = 'FOMC Des 2026 & Core PCE Des 2026';
    systemPrediction =
      'Pasar sekarang jauh lebih melihat Core CPI dibanding Headline CPI. Jika Core CPI turun di bawah ekspektasi, peluang Gold naik sangat terbuka.';
    conclusionLabel = 'KESIMPULAN: FOKUS KE CORE CPI — Dingin BUY Gold, Panas SELL Gold';
    conclusionTone = 'conflict';
    conflictWatch = 'Headline CPI vs Core CPI beda arah = jebakan spike.';
  } else if (t.includes('consumer confidence')) {
    previousDrivers = 'Retail Sales Des & Core PCE Des';
    systemPrediction =
      'Mengukur optimisme belanja konsumen AS di minggu akhir tahun saat likuiditas tipis.';
    conclusionLabel = 'KESIMPULAN: HATI-HATI LIKUIDITAS AKHIR TAHUN (Spread Bisa Lebar)';
    conclusionTone = 'neutral';
  } else {
    systemPrediction =
      'Bandingkan Actual dengan Forecast: lebih kuat dari forecast menguatkan mata uang terkait (USD kuat menekan Gold).';
    conclusionLabel = 'KESIMPULAN: IKUTI SELISIH ACTUAL VS FORECAST';
    conclusionTone = 'neutral';
  }

  return {
    ...ev,
    presetId: ev.presetId || guessPresetId(ev.title, ev.country),
    ifHigherGold,
    ifLowerGold,
    previousDrivers,
    systemPrediction,
    conflictWatch,
    conclusionLabel,
    conclusionTone
  };
}

/**
 * Jadwal lengkap minggu ini (14-18 Des 2026) + sisa bulan Desember 2026 + event utama Januari 2027
 */
function getBaselineScheduleEvents() {
  const items = [
    // --- MINGGU INI (14-18 Des 2026) ---
    {
      title: 'CPI m/m, Median & Trimmed CPI y/y',
      country: 'CAD',
      date: '2026-12-14T20:30:00+07:00',
      impact: 'High',
      forecast: '-0.4%',
      previous: '0.2%',
      actual: ''
    },
    {
      title: 'Core PPI m/m',
      country: 'USD',
      date: '2026-12-15T20:30:00+07:00',
      impact: 'High',
      forecast: '0.2%',
      previous: '0.3%',
      actual: ''
    },
    {
      title: 'PPI m/m',
      country: 'USD',
      date: '2026-12-15T20:30:00+07:00',
      impact: 'High',
      forecast: '-0.1%',
      previous: '0.3%',
      actual: ''
    },
    {
      title: 'Core Retail Sales m/m',
      country: 'USD',
      date: '2026-12-16T20:30:00+07:00',
      impact: 'High',
      forecast: '-0.1%',
      previous: '0.6%',
      actual: ''
    },
    {
      title: 'Retail Sales m/m',
      country: 'USD',
      date: '2026-12-16T20:30:00+07:00',
      impact: 'High',
      forecast: '0.0%',
      previous: '0.2%',
      actual: ''
    },
    {
      title: 'Flash Services & Manufacturing PMI',
      country: 'USD',
      date: '2026-12-16T21:45:00+07:00',
      impact: 'Medium',
      forecast: '54.4',
      previous: '54.7',
      actual: ''
    },
    {
      title: 'BoE Official Bank Rate Decision (Inggris)',
      country: 'GBP',
      date: '2026-12-17T19:00:00+07:00',
      impact: 'High',
      forecast: '4.50%',
      previous: '4.50%',
      actual: ''
    },
    {
      title: 'ECB Rate Decision & Press Conference (Eropa)',
      country: 'EUR',
      date: '2026-12-17T20:15:00+07:00',
      impact: 'High',
      forecast: '2.00%',
      previous: '2.00%',
      actual: ''
    },
    {
      title: 'Unemployment Claims (Klaim Pengangguran AS)',
      country: 'USD',
      date: '2026-12-17T20:30:00+07:00',
      impact: 'High',
      forecast: '220K',
      previous: '218K',
      actual: ''
    },
    {
      title: 'BoJ Policy Rate Decision (Jepang)',
      country: 'JPY',
      date: '2026-12-18T10:00:00+07:00',
      impact: 'High',
      forecast: '0.75%',
      previous: '0.75%',
      actual: ''
    },
    // --- SISA DESEMBER 2026 & JANUARI 2027 (1 BULAN KE DEPAN) ---
    {
      title: 'Core PCE Price Index & GDP Q3 Final (Inflasi Favorit The Fed)',
      country: 'USD',
      date: '2026-12-23T20:30:00+07:00',
      impact: 'High',
      forecast: 'Menunggu rilis',
      previous: '2.8% (PCE)',
      actual: ''
    },
    {
      title: 'US CB Consumer Confidence',
      country: 'USD',
      date: '2026-12-29T22:00:00+07:00',
      impact: 'High',
      forecast: 'Menunggu rilis',
      previous: '-',
      actual: ''
    },
    {
      title: 'US Non-Farm Payrolls (NFP) & Unemployment Rate',
      country: 'USD',
      date: '2027-01-08T20:30:00+07:00',
      impact: 'High',
      forecast: 'Menunggu konsensus',
      previous: 'Solid (Des)',
      actual: ''
    },
    {
      title: 'US CPI (Headline & Core Consumer Inflation)',
      country: 'USD',
      date: '2027-01-13T20:30:00+07:00',
      impact: 'High',
      forecast: 'Menunggu konsensus',
      previous: '3.7% / 2.9%',
      actual: ''
    },
    {
      title: 'FOMC Rate Decision & Powell Press Conference (Januari 2027)',
      country: 'USD',
      date: '2027-01-28T02:00:00+07:00',
      impact: 'High',
      forecast: '4.00%-4.25%',
      previous: '4.00%-4.25%',
      actual: ''
    }
  ];

  return items.map((item) => ({
    id: makeEventId(item),
    ...item,
    source: 'schedule'
  }));
}

function mergeEvents(feedEvents, baselineEvents, customEvents, existingOverrides = {}) {
  const byId = new Map();

  // Masukkan jadwal baseline (termasuk bulan depan) terlebih dahulu
  for (const ev of baselineEvents) {
    const id = makeEventId(ev);
    const override = existingOverrides[id] || {};
    byId.set(id, enrichEventPrediction({
      ...ev,
      id,
      forecast: override.forecast !== undefined ? override.forecast : (ev.forecast || ''),
      previous: override.previous !== undefined ? override.previous : (ev.previous || ''),
      actual: override.actual !== undefined ? override.actual : (ev.actual || '')
    }));
  }

  // Override / tambahkan dari live feed minggu ini jika tersedia
  for (const ev of feedEvents) {
    const id = makeEventId(ev);
    const override = existingOverrides[id] || {};
    byId.set(id, enrichEventPrediction({
      id,
      title: ev.title,
      country: ev.country,
      date: ev.date,
      impact: ev.impact || 'Low',
      forecast: override.forecast !== undefined ? override.forecast : (ev.forecast || ''),
      previous: override.previous !== undefined ? override.previous : (ev.previous || ''),
      actual: override.actual !== undefined ? override.actual : (ev.actual || ''),
      source: ev.source || 'live-feed'
    }));
  }

  for (const cev of customEvents) {
    const id = cev.id || makeEventId(cev);
    byId.set(id, enrichEventPrediction({
      ...cev,
      id,
      source: 'manual'
    }));
  }

  return Array.from(byId.values()).sort((a, b) => new Date(a.date) - new Date(b.date));
}

async function getCalendar(dataDir, forceRefresh = false) {
  ensureDataDir(dataDir);
  const cacheFile = path.join(dataDir, 'calendar-cache.json');
  const customFile = path.join(dataDir, 'calendar-custom.json');
  const overridesFile = path.join(dataDir, 'calendar-overrides.json');

  const cache = readJsonSafe(cacheFile, { fetchedAt: 0, events: [], status: 'empty' });
  const customEvents = readJsonSafe(customFile, []);
  const overrides = readJsonSafe(overridesFile, {});

  const now = getRealNowMs();
  const cacheFresh = cache.events && cache.events.length > 0 && (now - cache.fetchedAt) < CACHE_TTL_MS;

  let syncStatus = cache.status || 'cached';
  let feedEvents = cache.events && cache.events.length > 0 ? cache.events : [];
  let lastSyncedAt = cache.fetchedAt || null;

  if (!cacheFresh || forceRefresh) {
    const minCooldownOk = !cache.lastAttemptAt || (now - cache.lastAttemptAt) > 60 * 1000;
    if (minCooldownOk) {
      cache.lastAttemptAt = now;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7000);
        const res = await fetch(FEED_URL, {
          signal: controller.signal,
          headers: { 'Accept': 'application/json', 'User-Agent': 'GoldNewsSystem/1.0' }
        });
        clearTimeout(timer);

        const contentType = res.headers.get('content-type') || '';
        const text = await res.text();
        if (res.ok && (contentType.includes('json') || text.trim().startsWith('['))) {
          const parsed = JSON.parse(text);
          if (Array.isArray(parsed) && parsed.length > 0) {
            feedEvents = parsed.map((ev) => ({
              id: makeEventId(ev),
              title: ev.title,
              country: ev.country,
              date: ev.date,
              impact: ev.impact || 'Low',
              forecast: ev.forecast || '',
              previous: ev.previous || '',
              actual: ev.actual || '',
              source: 'live-feed'
            }));
            lastSyncedAt = now;
            syncStatus = 'live-synced';
            writeJsonSafe(cacheFile, {
              fetchedAt: now,
              lastAttemptAt: now,
              status: 'live-synced',
              events: feedEvents
            });
          }
        } else {
          syncStatus = feedEvents.length ? 'cached-rate-limited' : 'schedule-local';
          writeJsonSafe(cacheFile, { ...cache, lastAttemptAt: now, status: syncStatus });
        }
      } catch {
        syncStatus = feedEvents.length ? 'cached-offline' : 'schedule-local';
        writeJsonSafe(cacheFile, { ...cache, lastAttemptAt: now, status: syncStatus });
      }
    } else {
      syncStatus = feedEvents.length ? 'cached-cooldown' : 'schedule-local';
    }
  }

  const events = mergeEvents(feedEvents, getBaselineScheduleEvents(), customEvents, overrides);
  return {
    events,
    syncStatus,
    lastSyncedAt,
    macroContext: getMacroContextSummary()
  };
}

function addManualEvent(dataDir, payload) {
  ensureDataDir(dataDir);
  const customFile = path.join(dataDir, 'calendar-custom.json');
  const customEvents = readJsonSafe(customFile, []);

  const newEvent = enrichEventPrediction({
    id: `manual-${crypto.randomBytes(4).toString('hex')}`,
    title: String(payload.title || '').trim(),
    country: String(payload.country || 'USD').trim().toUpperCase(),
    date: payload.date,
    impact: payload.impact || 'High',
    forecast: String(payload.forecast || '').trim(),
    previous: String(payload.previous || '').trim(),
    actual: String(payload.actual || '').trim(),
    presetId: payload.presetId || guessPresetId(payload.title, payload.country),
    source: 'manual'
  });

  customEvents.push(newEvent);
  writeJsonSafe(customFile, customEvents);
  return newEvent;
}

function updateEventValues(dataDir, id, patch) {
  ensureDataDir(dataDir);
  const customFile = path.join(dataDir, 'calendar-custom.json');
  const overridesFile = path.join(dataDir, 'calendar-overrides.json');

  const customEvents = readJsonSafe(customFile, []);
  const customIdx = customEvents.findIndex((e) => e.id === id);

  if (customIdx !== -1) {
    customEvents[customIdx] = {
      ...customEvents[customIdx],
      forecast: patch.forecast !== undefined ? String(patch.forecast) : customEvents[customIdx].forecast,
      previous: patch.previous !== undefined ? String(patch.previous) : customEvents[customIdx].previous,
      actual: patch.actual !== undefined ? String(patch.actual) : customEvents[customIdx].actual
    };
    writeJsonSafe(customFile, customEvents);
    return customEvents[customIdx];
  }

  const overrides = readJsonSafe(overridesFile, {});
  overrides[id] = {
    ...(overrides[id] || {}),
    ...(patch.forecast !== undefined ? { forecast: String(patch.forecast) } : {}),
    ...(patch.previous !== undefined ? { previous: String(patch.previous) } : {}),
    ...(patch.actual !== undefined ? { actual: String(patch.actual) } : {})
  };
  writeJsonSafe(overridesFile, overrides);
  return { id, ...overrides[id] };
}

module.exports = {
  getCalendar,
  addManualEvent,
  updateEventValues,
  guessPresetId,
  getMacroContextSummary,
  enrichEventPrediction
};
