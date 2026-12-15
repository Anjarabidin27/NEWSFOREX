/**
 * Asisten "Tanya Sistem" (Pikiran & Penalaran Otomatis)
 * Menggabungkan:
 * - Harga Gold (XAUUSD) live & deteksi spike
 * - Berita live terbaru (RSS)
 * - Konteks berita sebelumnya (NFP, FOMC, CPI)
 * - Jadwal news berikutnya + skenario konflik
 */

const WIB_FMT = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  weekday: 'long',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false
});

function formatDurationId(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d} hari ${h} jam ${m} menit`;
  return `${h} jam ${m} menit`;
}

function findMatchingUpcomingEvent(q, events, nowMs) {
  const upcoming = events
    .filter((e) => e.impact !== 'Low' && new Date(e.date).getTime() >= nowMs - 2 * 3600 * 1000)
    .sort((a, b) => new Date(a.date) - new Date(b.date));

  const keywords = ['ppi', 'retail', 'claims', 'fomc', 'cpi', 'nfp', 'pce', 'gdp', 'pmi', 'boe', 'ecb', 'boj'];
  for (const kw of keywords) {
    if (q.includes(kw)) {
      const found = upcoming.find((e) => e.title.toLowerCase().includes(kw));
      if (found) return found;
    }
  }
  return upcoming.find((e) => e.country === 'USD' && e.impact === 'High') || upcoming[0] || null;
}

function answerUserQuestion(questionRaw, context) {
  const question = String(questionRaw || '').trim();
  if (!question) {
    return {
      ok: false,
      error: 'Tulis pertanyaanmu dulu, misalnya: "Malam ini PPI bagusnya buy atau sell?"'
    };
  }

  const q = question.toLowerCase();
  const { nowMs, liveMarket, calendar } = context;
  const gold = liveMarket.gold || {};
  const news = liveMarket.news || {};
  const events = calendar.events || [];
  const macro = calendar.macroContext || {};

  const nextUsd = events
    .filter((e) => e.country === 'USD' && e.impact === 'High' && new Date(e.date).getTime() > nowMs)
    .sort((a, b) => new Date(a.date) - new Date(b.date))[0];

  const matchedEvent = findMatchingUpcomingEvent(q, events, nowMs);
  const goldText = gold.price ? `$${gold.price}` : 'sedang memuat';
  const latestHeadline = news.headlines?.[0]?.title || 'Belum ada headline baru';
  const timeToNext = nextUsd ? formatDurationId(new Date(nextUsd.date).getTime() - nowMs) : '-';

  let headlineAnswer = '';
  const thoughts = [];
  let actionPlan = '';

  // KATEGORI 1: Pertanyaan soal berita kemarin / kenapa whipsaw / berita bertentangan
  if (
    q.includes('kenapa') &&
    (q.includes('turun') || q.includes('naik') || q.includes('fomc') || q.includes('kemarin') || q.includes('bertentangan') || q.includes('tipu'))
  ) {
    headlineAnswer = 'Harga Gold sering naik-turun menipu saat news karena pasar membaca LEBIH DARI SATU angka dan membandingkannya dengan proyeksi The Fed.';
    thoughts.push(
      '1) Saat FOMC (9–10 Des), bukan cuma keputusan bunga yang dilihat, tapi juga proyeksi 2027 (Dot Plot) dan nada Powell 30 menit setelahnya. Kalau bunganya sesuai perkiraan tapi proyeksinya ketat (hawkish), harga gampang berbalik turun.'
    );
    thoughts.push(
      '2) Di US CPI (10 Des), angka utama (Headline) turun -0.1% karena harga energi turun (bikin spike naik sesaat), TAPI inflasi inti (Core CPI) tetap 2.9% y/y — sehingga pasar tetap menilai The Fed ketat dan Gold kembali tertekan.'
    );
    thoughts.push(
      `3) Pola sama bisa terulang kalau dua berita rilis di jam yang sama dengan hasil bertentangan (contoh: PPI headline turun tapi Core PPI tinggi).`
    );
    actionPlan = 'Jangan langsung kejar spike di detik ke-1 kalau dua angka rilisnya saling bertentangan. Tunggu pasar memilih salah satu arah dengan jelas.';
  }
  // KATEGORI 2: Pertanyaan "Sekarang aman masuk / entry nggak?" atau kondisi live saat ini
  else if (
    q.includes('sekarang') ||
    q.includes('aman') ||
    q.includes('entry') ||
    q.includes('masuk') ||
    q.includes('harga') ||
    q.includes('berapa')
  ) {
    const minsToNext = nextUsd ? (new Date(nextUsd.date).getTime() - nowMs) / 60000 : 9999;

    if (gold.spikeStatus === 'WHIPSAW') {
      headlineAnswer = `JANGAN MASUK DULU! XAUUSD (${goldText}) barusan berayun tajam bolak-balik (whipsaw).`;
      actionPlan = 'Tunggu minimal 15–30 menit sampai gerak harga kembali tenang.';
    } else if (minsToNext > 25 && minsToNext < 9999) {
      headlineAnswer = `Saran Sistem: TAHAN DULU (Wait & See). Saat ini belum masuk jam rilis news (${nextUsd.title} masih ${timeToNext} lagi).`;
      actionPlan = `Kamu sendiri sering minus kalau masuk di jam harian biasa sebelum news. Simpan peluru sampai mendekati ${WIB_FMT.format(new Date(nextUsd.date))} WIB.`;
    } else if (minsToNext <= 25 && minsToNext >= -5) {
      headlineAnswer = `SIAGA RILIS! ${nextUsd.title} sangat dekat (${timeToNext}). Harga XAUUSD live: ${goldText}.`;
      actionPlan = 'Perhatikan patokan Forecast vs hasil rilis dan awasi pelebaran spread broker.';
    } else {
      headlineAnswer = `Harga XAUUSD live saat ini ${goldText} (${gold.spikeNote || 'stabil'}).`;
      actionPlan = 'Tetap utamakan masuk hanya saat ada pemicu news High Impact.';
    }

    thoughts.push(`Posisi harga XAUUSD live sekarang: ${goldText} (perubahan 5 menit terakhir: ${gold.change5m >= 0 ? '+' : ''}$${gold.change5m || 0}).`);
    thoughts.push(`Sentimen berita makro terbaru: ${news.dominantSentiment || 'Netral'} — headline terbaru: "${latestHeadline}".`);
    thoughts.push(`Arah besar berita sebelumnya: ${macro.overallBias || 'The Fed Hawkish (USD Kuat)'}.`);
  }
  // KATEGORI 3: Pertanyaan soal berita sebelumnya apa saja
  else if (q.includes('sebelumnya') || q.includes('pengaruh') || q.includes('berita apa')) {
    headlineAnswer = `Saat ini ada 3 berita besar sebelumnya yang masih menekan pergerakan Gold (${goldText}): NFP (4 Des), FOMC (9–10 Des), dan CPI (10 Des).`;
    for (const prev of macro.previousEvents || []) {
      thoughts.push(`${prev.title} (${prev.dateLabel}): ${prev.result}. Efek: ${prev.explanation}`);
    }
    thoughts.push(`Berita pasar terbaru di media: "${latestHeadline}".`);
    actionPlan = 'Karena arah besar masih cenderung menguatkan USD (The Fed hawkish), data AS baru yang hasilnya PANAS (lebih tinggi dari Forecast) punya tenaga lebih kuat untuk menekan Gold turun.';
  }
  // KATEGORI 4: Pertanyaan arah / buy atau sell untuk news tertentu (PPI, Retail, FOMC, CPI, NFP, dll)
  else if (
    q.includes('buy') ||
    q.includes('sell') ||
    q.includes('arah') ||
    q.includes('prediksi') ||
    q.includes('bagusnya') ||
    q.includes('gimana') ||
    matchedEvent
  ) {
    const ev = matchedEvent || nextUsd;
    if (ev) {
      headlineAnswer = `Untuk ${ev.title} (${WIB_FMT.format(new Date(ev.date))} WIB), sistem TIDAK menebak buta sebelum rilis — fokus pada selisih hasil vs Forecast (${ev.forecast || '-'}) dan pasangan datanya.`;
      thoughts.push(`1) Posisi Pasar Sekarang: XAUUSD live di ${goldText}. Sentimen berita terkini: ${news.dominantSentiment || 'USD Kuat'}.`);
      thoughts.push(`2) Analisa Pra-Rilis: ${ev.systemPrediction}`);
      thoughts.push(`3) Pengaruh Berita Sebelumnya: ${ev.previousDrivers}.`);
      if (ev.conflictWatch) {
        thoughts.push(`4) ⚠️ Awas Jebakan: ${ev.conflictWatch}`);
      }
      actionPlan = `Patokan Cepat: ${ev.ifHigherGold} jika Actual > ${ev.forecast || 'Forecast'}, atau ${ev.ifLowerGold} jika Actual < ${ev.forecast || 'Forecast'}.`;
    } else {
      headlineAnswer = `Saat ini XAUUSD di ${goldText} dengan sentimen ${news.dominantSentiment || 'Netral'}.`;
      thoughts.push(`Headline terbaru: "${latestHeadline}".`);
      actionPlan = 'Cek tab 1 Bulan untuk melihat jadwal FOMC/NFP/CPI besar berikutnya.';
    }
  }
  // KATEGORI 5: Pertanyaan umum / lainnya -> tetap jawab dengan konteks live penuh
  else {
    headlineAnswer = `Ringkasan Pikiran Sistem saat ini: XAUUSD live di ${goldText}, sentimen berita ${news.dominantSentiment || 'Campuran'}, news USD terdekat adalah ${nextUsd ? `${nextUsd.title} (${timeToNext} lagi)` : 'lihat jadwal 1 Bulan'}.`;
    thoughts.push(`Berita sebelumnya (NFP/FOMC/CPI) masih memberi bias USD kuat karena The Fed menaikkan bunga ke 4.00%–4.25% dengan proyeksi hawkish.`);
    thoughts.push(`Berita live terbaru: "${latestHeadline}".`);
    if (nextUsd) {
      thoughts.push(`Agenda terdekat: ${nextUsd.title} (Prev ${nextUsd.previous || '-'} / Forecast ${nextUsd.forecast || '-'}) — ${nextUsd.systemPrediction}`);
    }
    actionPlan = 'Coba tanyakan spesifik seperti: "Malam ini PPI bagusnya apa?", "Sekarang aman masuk ga?", atau "Kenapa berita bertentangan bikin whipsaw?".';
  }

  return {
    ok: true,
    question,
    answeredAtWib: `${WIB_FMT.format(new Date(nowMs))} WIB`,
    headlineAnswer,
    thoughts,
    actionPlan,
    snapshot: {
      goldPrice: gold.price,
      spikeStatus: gold.spikeStatus,
      dominantSentiment: news.dominantSentiment
    }
  };
}

function buildLiveConclusion(context) {
  const { nowMs, liveMarket, calendar } = context;
  const gold = liveMarket.gold || {};
  const news = liveMarket.news || {};
  const events = calendar.events || [];
  const macro = calendar.macroContext || {};

  const nextUsd = events
    .filter((e) => e.country === 'USD' && e.impact === 'High' && new Date(e.date).getTime() > nowMs)
    .sort((a, b) => new Date(a.date) - new Date(b.date))[0];

  const recentUsd = events
    .filter((e) => e.country === 'USD' && e.impact === 'High')
    .map((e) => ({ ...e, diffMin: (nowMs - new Date(e.date).getTime()) / 60000 }))
    .find((e) => e.diffMin >= 0 && e.diffMin <= 45);

  const minsToNext = nextUsd ? (new Date(nextUsd.date).getTime() - nowMs) / 60000 : 9999;
  const goldText = gold.price ? `$${gold.price}` : '-';

  let statusCode = 'wait'; // 'wait' | 'ready' | 'warning'
  let statusBadge = 'TUNGGU JADWAL NEWS';
  let statusTitle = 'Belum Waktu Entry — Tahan Dulu (Hindari Market Harian Biasa)';

  if (gold.spikeStatus === 'WHIPSAW') {
    statusCode = 'warning';
    statusBadge = 'WASPADA WHIPSAW';
    statusTitle = `Jangan Entry Sekarang — XAUUSD (${goldText}) Baru Berayun Tajam Bolak-Balik`;
  } else if (recentUsd && recentUsd.diffMin <= 10) {
    statusCode = 'ready';
    statusBadge = 'JENDELA RILIS NEWS';
    statusTitle = `Sedang Rilis: ${recentUsd.title} — Pantau Arah Lonjakan Harga Live (${goldText})`;
  } else if (recentUsd && recentUsd.diffMin > 10) {
    statusCode = 'warning';
    statusBadge = 'RAWAN AFTER-NEWS';
    statusTitle = `Pasca Rilis ${recentUsd.title} — Hati-Hati Pembalikan Arah (After-News Trap)`;
  } else if (nextUsd && minsToNext <= 20) {
    statusCode = 'ready';
    statusBadge = 'SIAGA RILIS';
    statusTitle = `Sebentar Lagi Rilis: ${nextUsd.title} (${formatDurationId(new Date(nextUsd.date).getTime() - nowMs)} lagi)`;
  } else if (nextUsd) {
    statusTitle = `Tahan Dulu (Wait & See) — News USD Terdekat: ${nextUsd.title} (${formatDurationId(new Date(nextUsd.date).getTime() - nowMs)} lagi)`;
  }

  // Kesimpulan bias saat ini dari berita sebelumnya + headline live
  const sentiment = news.dominantSentiment || 'USD KUAT (GOLD TERTEKAN)';
  const biasSummary =
    `Arah Besar Saat Ini: ${sentiment}. ` +
    `FOMC sebelumnya (9–10 Des) menaikkan bunga ke 4.00%–4.25% dengan sikap hawkish ke 2027 dan Core CPI masih 2.9%, sehingga penguatan Gold mudah tertahan jika data AS baru kembali panas.`;

  // Kesimpulan rencana untuk news USD terdekat
  let nextAction = 'Pantau jadwal di tabel bawah sebelum mengambil posisi.';
  if (nextUsd) {
    const t = nextUsd.title.toLowerCase();
    if (t.includes('ppi')) {
      nextAction =
        `Kesimpulan Rencana (${WIB_FMT.format(new Date(nextUsd.date))} WIB): Fokus ke Core PPI (Forecast 0.2%) & PPI (Forecast -0.1%). ` +
        `Jika hasil lebih rendah/dingin -> peluang Gold NAIK (BUY). Jika Core PPI >= 0.3% (panas) -> peluang Gold TURUN (SELL). ` +
        `Jika PPI turun tapi Core PPI naik -> SKIP dulu karena rawan naik sebentar lalu dibanting turun.`;
    } else if (t.includes('retail')) {
      nextAction =
        `Kesimpulan Rencana (${WIB_FMT.format(new Date(nextUsd.date))} WIB): Forecast Retail Sales sudah rendah (0.0% / Core -0.1%). ` +
        `Jika keluar lebih kuat (>= 0.2%) -> Gold berpeluang TURUN cepat. Jika sesuai atau lebih lemah -> Gold berpeluang NAIK.`;
    } else if (t.includes('claims')) {
      nextAction =
        `Kesimpulan Rencana (${WIB_FMT.format(new Date(nextUsd.date))} WIB): Ingat terbalik! Klaim pengangguran lebih tinggi dari ${nextUsd.forecast} -> Gold NAIK; lebih rendah -> Gold TURUN.`;
    } else {
      nextAction = `Kesimpulan Rencana (${WIB_FMT.format(new Date(nextUsd.date))} WIB): ${nextUsd.ifHigherGold} jika Actual > Forecast, atau ${nextUsd.ifLowerGold} jika Actual < Forecast.`;
    }
  }

  return {
    statusCode,
    statusBadge,
    statusTitle,
    biasSummary,
    nextAction,
    updatedWib: `${WIB_FMT.format(new Date(nowMs))} WIB`
  };
}

module.exports = {
  answerUserQuestion,
  buildLiveConclusion
};
