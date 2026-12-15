/**
 * Pelacak Pasar Otomatis Real-Time:
 * - Harga Spot Gold (XAUUSD) otomatis dari api.gold-api.com/price/XAU
 * - Kurs USD utama (EUR, GBP, JPY, IDR) otomatis dari open.er-api.com
 * - Berita Makro / Gold terbaru otomatis via Google News RSS (sorted terbaru)
 * - Detektor lonjakan harga (Spike / Whipsaw) dari riwayat harga lokal
 */

const { getRealNowMs } = require('./net-time');

const GOLD_URL = 'https://api.gold-api.com/price/XAU';
const FX_URL = 'https://open.er-api.com/v6/latest/USD';
const NEWS_RSS_URL =
  'https://news.google.com/rss/search?q=gold+price+OR+XAUUSD+OR+Federal+Reserve+OR+US+PPI+CPI&hl=en-US&gl=US&ceid=US:en';

const marketState = {
  gold: {
    price: null,
    updatedAtIso: null,
    fetchedAtMs: 0,
    sessionStartPrice: null,
    changeFromStart: 0,
    change5m: 0,
    spikeStatus: 'NORMAL', // 'NORMAL' | 'SPIKE_UP' | 'SPIKE_DOWN' | 'WHIPSAW'
    spikeNote: 'Pergerakan harga terpantau stabil.',
    history: [] // { ts, price }
  },
  fx: {
    usdIdr: null,
    usdJpy: null,
    eurUsd: null,
    gbpUsd: null,
    fetchedAtMs: 0
  },
  news: {
    headlines: [],
    dominantSentiment: 'NETRAL',
    fetchedAtMs: 0
  },
  isAutoRunning: false
};

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function classifyHeadlineSentiment(title) {
  const t = String(title || '').toLowerCase();
  const bearishGoldWords = ['falls', 'slumps', 'slides', 'retreats', 'drops', 'eases', 'pressure', 'hawkish', 'dollar strength', 'dollar rallies', 'high', 'rate hike'];
  const bullishGoldWords = ['rises', 'jumps', 'surges', 'rallies', 'gains', 'rebounds', 'dovish', 'rate cut', 'weak dollar', 'safe haven', 'geopolitical'];

  let bear = 0;
  let bull = 0;
  for (const w of bearishGoldWords) if (t.includes(w)) bear++;
  for (const w of bullishGoldWords) if (t.includes(w)) bull++;

  if (t.includes('gold') && (t.includes('falls') || t.includes('slumps') || t.includes('slides') || t.includes('pressure'))) {
    bear += 2;
  }
  if (t.includes('gold') && (t.includes('rises') || t.includes('jumps') || t.includes('surges') || t.includes('rebounds'))) {
    bull += 2;
  }

  if (bear > bull) return 'TEKAN GOLD / USD KUAT';
  if (bull > bear) return 'DORONG GOLD NAIK';
  return 'NETRAL / CAMPURAN';
}

function evaluateSpike(history, currentPrice, nowMs) {
  if (history.length < 3) {
    return {
      change5m: 0,
      spikeStatus: 'NORMAL',
      spikeNote: 'Baru mulai memantau pergerakan harga live.'
    };
  }

  const fiveMinAgo = nowMs - 5 * 60 * 1000;
  const recent = history.filter((p) => p.ts >= fiveMinAgo);
  const basePoint = recent.length ? recent[0] : history[0];
  const change5m = Number((currentPrice - basePoint.price).toFixed(2));

  const prices = recent.map((p) => p.price);
  const hi = Math.max(...prices);
  const lo = Math.min(...prices);
  const swing = Number((hi - lo).toFixed(2));

  // Deteksi whipsaw: swing > $6 dalam 5 menit tapi harga kembali ke tengah
  if (swing >= 6 && Math.abs(change5m) < swing * 0.4) {
    return {
      change5m,
      spikeStatus: 'WHIPSAW',
      spikeNote: `Terjadi ayunan tajam $${swing} dalam 5 menit lalu berbalik arah (rawan tipu-tipu!).`
    };
  }
  if (change5m >= 4.5) {
    return {
      change5m,
      spikeStatus: 'SPIKE_UP',
      spikeNote: `Lonjakan naik cepat +$${change5m} dalam 5 menit terakhir.`
    };
  }
  if (change5m <= -4.5) {
    return {
      change5m,
      spikeStatus: 'SPIKE_DOWN',
      spikeNote: `Tekanan turun cepat $${change5m} dalam 5 menit terakhir.`
    };
  }

  return {
    change5m,
    spikeStatus: 'NORMAL',
    spikeNote: `Gerak 5 menit terakhir ${change5m >= 0 ? '+' : ''}$${change5m} (normal).`
  };
}

async function refreshGoldPrice() {
  const nowMs = getRealNowMs();
  if (nowMs - marketState.gold.fetchedAtMs < 10 * 1000 && marketState.gold.price !== null) {
    return marketState.gold;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(GOLD_URL, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return marketState.gold;

    const data = await res.json();
    const price = Number(data.price);
    if (!Number.isFinite(price) || price <= 0) return marketState.gold;

    if (marketState.gold.sessionStartPrice === null) {
      marketState.gold.sessionStartPrice = price;
    }

    marketState.gold.price = Number(price.toFixed(2));
    marketState.gold.updatedAtIso = data.updatedAt || new Date(nowMs).toISOString();
    marketState.gold.fetchedAtMs = nowMs;
    marketState.gold.changeFromStart = Number((price - marketState.gold.sessionStartPrice).toFixed(2));

    marketState.gold.history.push({ ts: nowMs, price: marketState.gold.price });
    // Simpan riwayat maksimal 30 menit terakhir
    const cutoff = nowMs - 30 * 60 * 1000;
    marketState.gold.history = marketState.gold.history.filter((p) => p.ts >= cutoff);

    const spike = evaluateSpike(marketState.gold.history, marketState.gold.price, nowMs);
    marketState.gold.change5m = spike.change5m;
    marketState.gold.spikeStatus = spike.spikeStatus;
    marketState.gold.spikeNote = spike.spikeNote;
  } catch {
    // Pertahankan data terakhir jika request sesaat gagal
  }
  return marketState.gold;
}

async function refreshFxRates() {
  const nowMs = getRealNowMs();
  if (nowMs - marketState.fx.fetchedAtMs < 15 * 60 * 1000 && marketState.fx.usdIdr !== null) {
    return marketState.fx;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(FX_URL, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return marketState.fx;

    const data = await res.json();
    const r = data.rates || {};
    if (r.IDR) {
      marketState.fx = {
        usdIdr: Math.round(r.IDR),
        usdJpy: r.JPY ? Number(r.JPY.toFixed(2)) : null,
        eurUsd: r.EUR ? Number((1 / r.EUR).toFixed(4)) : null,
        gbpUsd: r.GBP ? Number((1 / r.GBP).toFixed(4)) : null,
        fetchedAtMs: nowMs
      };
    }
  } catch {}
  return marketState.fx;
}

async function refreshHeadlines() {
  const nowMs = getRealNowMs();
  if (nowMs - marketState.news.fetchedAtMs < 10 * 60 * 1000 && marketState.news.headlines.length > 0) {
    return marketState.news;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(NEWS_RSS_URL, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return marketState.news;

    const xml = await res.text();
    const sevenDaysAgo = nowMs - 7 * 24 * 3600 * 1000;
    const parsed = [];

    for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const block = m[1];
      const titleRaw = block.match(/<title>([\s\S]*?)<\/title>/)?.[1];
      const pubDateRaw = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1];
      const linkRaw = block.match(/<link>([\s\S]*?)<\/link>/)?.[1];
      if (!titleRaw || !pubDateRaw) continue;

      const ts = Date.parse(pubDateRaw);
      if (!Number.isFinite(ts) || ts < sevenDaysAgo || ts > nowMs + 3600 * 1000) continue;

      const title = decodeXmlEntities(titleRaw);
      parsed.push({
        title,
        pubDate: new Date(ts).toISOString(),
        ts,
        link: linkRaw ? decodeXmlEntities(linkRaw) : '',
        sentiment: classifyHeadlineSentiment(title)
      });
    }

    parsed.sort((a, b) => b.ts - a.ts);
    const top = parsed.slice(0, 6);

    let bearCount = 0;
    let bullCount = 0;
    for (const item of top) {
      if (item.sentiment === 'TEKAN GOLD / USD KUAT') bearCount++;
      else if (item.sentiment === 'DORONG GOLD NAIK') bullCount++;
    }

    let dominantSentiment = 'NETRAL / CAMPURAN';
    if (bearCount > bullCount) dominantSentiment = 'USD KUAT (GOLD TERTEKAN)';
    else if (bullCount > bearCount) dominantSentiment = 'GOLD MENDAPAT DORONGAN NAIK';

    if (top.length > 0) {
      marketState.news = {
        headlines: top,
        dominantSentiment,
        fetchedAtMs: nowMs
      };
    }
  } catch {}
  return marketState.news;
}

async function getLiveMarketSnapshot(forceGold = false) {
  if (forceGold) marketState.gold.fetchedAtMs = 0;
  const [gold, fx, news] = await Promise.all([
    refreshGoldPrice(),
    refreshFxRates(),
    refreshHeadlines()
  ]);
  return { gold, fx, news };
}

function startLiveAutomation() {
  if (marketState.isAutoRunning) return;
  marketState.isAutoRunning = true;

  getLiveMarketSnapshot(true).catch(() => {});
  setInterval(() => refreshGoldPrice().catch(() => {}), 15 * 1000);
  setInterval(() => refreshFxRates().catch(() => {}), 15 * 60 * 1000);
  setInterval(() => refreshHeadlines().catch(() => {}), 10 * 60 * 1000);
}

module.exports = {
  getLiveMarketSnapshot,
  startLiveAutomation,
  classifyHeadlineSentiment,
  evaluateSpike
};
