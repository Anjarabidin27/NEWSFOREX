/**
 * Mesin Analisa Berita Ekonomi & Detektor Konflik Sinyal untuk XAUUSD (Gold) & USD.
 * Fokus menjawab: dampak hasil berita (Actual vs Forecast vs Previous),
 * perbedaan komponen inti vs headline, dan konflik dengan berita/konteks sebelumnya.
 */

const PRESETS = {
  fomc: {
    id: 'fomc',
    name: 'FOMC Rate Decision + Statement/Powell',
    currency: 'USD',
    primaryLabel: 'Suku Bunga The Fed (%)',
    primaryPlaceholderPrev: '4.00',
    primaryPlaceholderFore: '4.00',
    primaryPolarity: 'higher_bullish_usd',
    hasSecondaryNumeric: false,
    hasFedTone: true,
    secondaryLabel: 'Nada Statement / Dot Plot / Konferensi Pers Powell',
    notes:
      'Di FOMC, angka suku bunga sering sudah diprediksi pasar (priced-in). Penentu arah sebenarnya sering datang dari proyeksi suku bunga (Dot Plot) dan nada bicara Ketua The Fed 30 menit setelah rilis.'
  },
  cpi: {
    id: 'cpi',
    name: 'US CPI (Inflasi Konsumen: Headline vs Core)',
    currency: 'USD',
    primaryLabel: 'CPI m/m atau y/y (Headline %)',
    primaryPlaceholderPrev: '0.2%',
    primaryPlaceholderFore: '0.2%',
    primaryPolarity: 'higher_bullish_usd',
    hasSecondaryNumeric: true,
    hasFedTone: false,
    secondaryLabel: 'Core CPI m/m atau y/y (Inflasi Inti %)',
    secondaryPlaceholderPrev: '0.3%',
    secondaryPlaceholderFore: '0.2%',
    secondaryPolarity: 'higher_bullish_usd',
    notes:
      'The Fed lebih memantau Core CPI (tanpa pangan & energi yang fluktuatif). Jika Headline turun tapi Core CPI naik/tetap tinggi, Gold rawan naik sesaat lalu berbalik turun.'
  },
  ppi: {
    id: 'ppi',
    name: 'US PPI (Inflasi Produsen: Headline vs Core)',
    currency: 'USD',
    primaryLabel: 'PPI m/m (%)',
    primaryPlaceholderPrev: '0.3%',
    primaryPlaceholderFore: '-0.1%',
    primaryPolarity: 'higher_bullish_usd',
    hasSecondaryNumeric: true,
    hasFedTone: false,
    secondaryLabel: 'Core PPI m/m (%)',
    secondaryPlaceholderPrev: '0.3%',
    secondaryPlaceholderFore: '0.2%',
    secondaryPolarity: 'higher_bullish_usd',
    notes:
      'PPI mengukur tekanan inflasi di level produsen. PPI dan Core PPI sering rilis bersamaan pada jam yang sama; perbedaan arah keduanya memicu jarum atas-bawah.'
  },
  nfp: {
    id: 'nfp',
    name: 'US NFP (Non-Farm Payrolls + Pengangguran)',
    currency: 'USD',
    primaryLabel: 'Non-Farm Employment Change (K)',
    primaryPlaceholderPrev: '180K',
    primaryPlaceholderFore: '165K',
    primaryPolarity: 'higher_bullish_usd',
    hasSecondaryNumeric: true,
    hasFedTone: false,
    secondaryLabel: 'Unemployment Rate (%) — [TERBALIK: Lebih tinggi = USD Lemah]',
    secondaryPlaceholderPrev: '4.2%',
    secondaryPlaceholderFore: '4.2%',
    secondaryPolarity: 'higher_bearish_usd',
    notes:
      'Wajib cek 2 angka sekaligus! NFP tinggi = USD kuat, TAPI Unemployment Rate tinggi = USD lemah. Jika NFP naik namun pengangguran juga naik, market hampir selalu whipsaw.'
  },
  retail_sales: {
    id: 'retail_sales',
    name: 'US Retail Sales (Headline vs Core)',
    currency: 'USD',
    primaryLabel: 'Retail Sales m/m (%)',
    primaryPlaceholderPrev: '0.2%',
    primaryPlaceholderFore: '0.0%',
    primaryPolarity: 'higher_bullish_usd',
    hasSecondaryNumeric: true,
    hasFedTone: false,
    secondaryLabel: 'Core Retail Sales m/m (%)',
    secondaryPlaceholderPrev: '0.6%',
    secondaryPlaceholderFore: '-0.1%',
    secondaryPolarity: 'higher_bullish_usd',
    notes:
      'Belanja konsumen menyumbang porsi besar ekonomi AS. Retail Sales yang kuat menandakan ekonomi panas sehingga menahan peluang pemangkasan bunga.'
  },
  jobless: {
    id: 'jobless',
    name: 'US Initial Jobless Claims (Klaim Pengangguran)',
    currency: 'USD',
    primaryLabel: 'Unemployment Claims (K) — [TERBALIK: Lebih tinggi = USD Lemah]',
    primaryPlaceholderPrev: '220K',
    primaryPlaceholderFore: '225K',
    primaryPolarity: 'higher_bearish_usd',
    hasSecondaryNumeric: false,
    hasFedTone: false,
    notes:
      'Hati-hati terbalik! Angka klaim pengangguran yang LEBIH TINGGI dari perkiraan artinya makin banyak orang kehilangan kerja -> buruk buat USD -> Gold cenderung NAIK.'
  },
  pmi: {
    id: 'pmi',
    name: 'US PMI (ISM / Flash Manufacturing & Services)',
    currency: 'USD',
    primaryLabel: 'Services / ISM PMI',
    primaryPlaceholderPrev: '54.7',
    primaryPlaceholderFore: '54.4',
    primaryPolarity: 'higher_bullish_usd',
    hasSecondaryNumeric: true,
    hasFedTone: false,
    secondaryLabel: 'Manufacturing PMI',
    secondaryPlaceholderPrev: '54.5',
    secondaryPlaceholderFore: '54.0',
    secondaryPolarity: 'higher_bullish_usd',
    notes:
      'Angka di atas 50 menandakan ekspansi ekonomi. Services PMI di AS umumnya punya bobot lebih besar dibanding Manufacturing PMI.'
  },
  non_usd_cb: {
    id: 'non_usd_cb',
    name: 'Bank Sentral Lain (ECB / BoE / BoJ) — Dampak ke DXY & Gold',
    currency: 'EUR/GBP/JPY',
    primaryLabel: 'Suku Bunga / Data Utama (EUR/GBP/JPY)',
    primaryPlaceholderPrev: '3.00%',
    primaryPlaceholderFore: '3.00%',
    primaryPolarity: 'higher_bullish_foreign',
    hasSecondaryNumeric: false,
    hasFedTone: true,
    secondaryLabel: 'Nada Bank Sentral (ECB/BoE/BoJ)',
    notes:
      'Berita EUR/GBP/JPY menggerakkan Indeks Dolar (DXY) secara tidak langsung. Jika ECB/BoE/BoJ hawkish, mata uang mereka menguat -> DXY tertekan -> Gold bisa ikut terdorong naik (tapi lebih lemah dari news USD).'
  },
  custom: {
    id: 'custom',
    name: 'Event Kustom (Pilih Arah Sendiri)',
    currency: 'USD',
    primaryLabel: 'Indikator Utama',
    primaryPlaceholderPrev: '1.0',
    primaryPlaceholderFore: '1.2',
    primaryPolarity: 'higher_bullish_usd',
    hasSecondaryNumeric: false,
    hasFedTone: false,
    notes: 'Gunakan mode ini untuk data ekonomi lain dengan menentukan apakah angka lebih tinggi bersifat menguatkan USD atau melemahkan USD.'
  }
};

function parseMetricValue(raw) {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw).trim().replace(/,/g, '').replace(/%/g, '');
  if (!cleaned) return null;

  const match = cleaned.match(/^([+-]?\d*\.?\d+)([kKmMbBtT]?)$/);
  if (!match) return null;

  const num = Number(match[1]);
  if (!Number.isFinite(num)) return null;

  const suffix = match[2].toUpperCase();
  const multipliers = { '': 1, K: 1e3, M: 1e6, B: 1e9, T: 1e12 };
  return num * (multipliers[suffix] ?? 1);
}

function evaluateComponent(actualRaw, forecastRaw, previousRaw, polarity) {
  const actual = parseMetricValue(actualRaw);
  const forecast = parseMetricValue(forecastRaw);
  const previous = parseMetricValue(previousRaw);

  if (actual === null || (forecast === null && previous === null)) {
    return { valid: false, signal: 0, diff: 0, surpriseRatio: 0, note: 'Data angka belum lengkap.' };
  }

  const benchmark = forecast !== null ? forecast : previous;
  const diff = actual - benchmark;
  const scale = Math.max(Math.abs(benchmark), previous !== null ? Math.abs(previous) : 0, 0.1);
  const surpriseRatio = Math.abs(diff) / scale;

  let rawDirection = 0;
  if (Math.abs(diff) > 1e-9) {
    rawDirection = diff > 0 ? 1 : -1;
  }

  // Konversi ke dampak USD: +1 = Bullish USD (Gold turun), -1 = Bearish USD (Gold naik)
  let usdSignal = 0;
  if (polarity === 'higher_bullish_usd') {
    usdSignal = rawDirection;
  } else if (polarity === 'higher_bearish_usd') {
    usdSignal = -rawDirection;
  } else if (polarity === 'higher_bullish_foreign') {
    // Mata uang rival (EUR/GBP/JPY) menguat -> DXY cenderung tertekan
    usdSignal = -rawDirection;
  }

  let strength = 'Netral (Sesuai Perkiraan)';
  if (usdSignal !== 0) {
    if (surpriseRatio >= 0.35) strength = 'Kuat (Deviasi Besar)';
    else if (surpriseRatio >= 0.1) strength = 'Sedang';
    else strength = 'Tipis (Beda Sedikit)';
  }

  // Cek deviasi vs previous jika actual sama dengan forecast
  let previousShiftNote = '';
  if (previous !== null && forecast !== null && Math.abs(actual - previous) > 1e-9) {
    const vsPrevDir = actual > previous ? 'naik dibanding periode lalu' : 'turun dibanding periode lalu';
    previousShiftNote = `Aktual ${vsPrevDir} (${previousRaw} -> ${actualRaw}).`;
  }

  return {
    valid: true,
    actual,
    forecast,
    previous,
    diff,
    surpriseRatio,
    signal: usdSignal,
    strength,
    previousShiftNote
  };
}

function mapToneToUsdSignal(tone, isForeignCentralBank = false) {
  if (!tone || tone === 'neutral') return 0;
  if (tone === 'hawkish') return isForeignCentralBank ? -1 : 1;
  if (tone === 'dovish') return isForeignCentralBank ? 1 : -1;
  return 0;
}

function analyzeNews(input) {
  const preset = PRESETS[input.presetId] || PRESETS.custom;
  const primaryPolarity = input.primaryPolarity || preset.primaryPolarity;
  const isForeignCB = primaryPolarity === 'higher_bullish_foreign';

  const primaryEval = evaluateComponent(
    input.primaryActual,
    input.primaryForecast,
    input.primaryPrevious,
    primaryPolarity
  );

  if (!primaryEval.valid) {
    return {
      ok: false,
      error: 'Masukkan minimal angka Forecast (atau Previous) dan Actual pada indikator utama.'
    };
  }

  let secondaryEval = null;
  let secondarySignal = 0;
  let secondaryLabelUsed = '';

  if (preset.hasSecondaryNumeric && (input.secondaryActual !== '' && input.secondaryActual !== undefined)) {
    const secPol = input.secondaryPolarity || preset.secondaryPolarity || 'higher_bullish_usd';
    secondaryEval = evaluateComponent(
      input.secondaryActual,
      input.secondaryForecast,
      input.secondaryPrevious,
      secPol
    );
    if (secondaryEval.valid) {
      secondarySignal = secondaryEval.signal;
      secondaryLabelUsed = preset.secondaryLabel;
    }
  } else if (preset.hasFedTone && input.fedTone && input.fedTone !== 'none') {
    secondarySignal = mapToneToUsdSignal(input.fedTone, isForeignCB);
    secondaryLabelUsed = `Nada ${isForeignCB ? 'Bank Sentral Asing' : 'FOMC / Powell'}: ${input.fedTone.toUpperCase()}`;
  }

  const reasons = [];
  const warnings = [];
  let conflictScore = 0;

  // 1. Evaluasi komponen utama
  if (primaryEval.signal === 1) {
    reasons.push(
      `Indikator utama (${preset.primaryLabel}) lebih menguatkan USD (${primaryEval.strength}). Secara teori memberi tekanan TURUN pada XAUUSD.`
    );
  } else if (primaryEval.signal === -1) {
    reasons.push(
      `Indikator utama (${preset.primaryLabel}) cenderung melemahkan USD (${primaryEval.strength}). Secara teori memberi dorongan NAIK pada XAUUSD.`
    );
  } else {
    reasons.push(
      `Indikator utama (${preset.primaryLabel}) keluar PERSIS sesuai perkiraan (Inline). Angka ini umumnya sudah priced-in sebelum rilis.`
    );
  }

  if (primaryEval.previousShiftNote) {
    reasons.push(primaryEval.previousShiftNote);
  }

  // 2. Evaluasi komponen sekunder & deteksi konflik internal
  if (secondaryLabelUsed) {
    if (secondarySignal !== 0 && primaryEval.signal !== 0 && secondarySignal !== primaryEval.signal) {
      conflictScore += 2;
      warnings.push(
        `KONFLIK INTERNAL BERITA: Indikator utama mengarah ${primaryEval.signal === 1 ? 'Bullish USD (Gold Turun)' : 'Bearish USD (Gold Naik)'}, TETAPI ${secondaryLabelUsed} mengarah sebaliknya! Kondisi ini paling sering memicu jarum atas-bawah (whipsaw).`
      );
    } else if (primaryEval.signal === 0 && secondarySignal !== 0) {
      reasons.push(
        `Karena angka utama sesuai ekspektasi, market akan mengikuti ${secondaryLabelUsed} (${secondarySignal === 1 ? 'Bullish USD / Gold Turun' : 'Bearish USD / Gold Naik'}).`
      );
    } else if (secondarySignal !== 0 && secondarySignal === primaryEval.signal) {
      reasons.push(
        `Konfirmasi searah dari ${secondaryLabelUsed}: memperkuat sinyal utama sehingga peluang tren lebih bersih.`
      );
    }
  }

  // 3. Evaluasi konteks makro / berita sebelumnya
  const prevBiasMap = { hawkish_usd: 1, neutral: 0, dovish_usd: -1 };
  const macroSignal = prevBiasMap[input.previousNewsBias] ?? 0;

  // Hitung gabungan sinyal berita saat ini (bobot utama ke komponen inti / FOMC tone jika angka utama netral)
  let netUsdSignal = primaryEval.signal + secondarySignal;
  if (primaryEval.signal === 0 && secondarySignal !== 0) {
    netUsdSignal = secondarySignal;
  } else if (preset.id === 'fomc' && secondarySignal !== 0) {
    // Di FOMC, nada Powell / Dot Plot lebih dominan daripada suku bunga yang sesuai forecast
    netUsdSignal = secondarySignal * 2 + primaryEval.signal;
  } else if (preset.id === 'cpi' && secondarySignal !== 0 && primaryEval.signal !== secondarySignal) {
    // Di CPI, Core CPI sering lebih diutamakan The Fed daripada Headline CPI
    netUsdSignal = secondarySignal;
  }

  const netDirection = netUsdSignal > 0 ? 1 : netUsdSignal < 0 ? -1 : 0;

  if (macroSignal !== 0 && netDirection !== 0 && macroSignal !== netDirection) {
    conflictScore += 1;
    warnings.push(
      `BERTENTANGAN DENGAN BERITA SEBELUMNYA: Rilis hari ini berlawanan dengan sentimen makro sebelumnya (${input.previousNewsBias === 'hawkish_usd' ? 'Sebelumnya Hawkish/USD Kuat' : 'Sebelumnya Dovish/USD Lemah'}). Rawan terjadi pantulan tajam setelah spike pertama.`
    );
  } else if (macroSignal !== 0 && netDirection !== 0 && macroSignal === netDirection) {
    reasons.push(
      `Searah dengan berita makro sebelumnya: momentum lanjutan cenderung lebih kuat karena tidak melawan arus besar.`
    );
  }

  if (input.pricePreRun === 'already_ran_same_way' && netDirection !== 0) {
    conflictScore += 1;
    warnings.push(
      `RISIKO PRICED-IN ("Buy the Rumor, Sell the News"): Harga sudah bergerak jauh ke arah yang sama sebelum news keluar. Waspada profit-taking bandar yang bikin harga berbalik arah!`
    );
  }

  if (input.geopoliticsOrYield === 'risk_off_gold_bid' && netDirection === 1) {
    conflictScore += 1;
    warnings.push(
      `TARIK-MENARIK SAFE HAVEN: Data USD mendukung Gold turun, namun ketegangan geopolitik membuat pelaku pasar tetap memburu Gold. Penurunan Gold bisa tertahan atau cepat mantul.`
    );
  } else if (input.geopoliticsOrYield === 'rising_yields_usd_bid' && netDirection === -1) {
    conflictScore += 1;
    warnings.push(
      `TEKANAN YIELD OBLIGASI (US10Y): Yield AS sedang naik tinggi sehingga bisa mengerem kenaikan Gold.`
    );
  }

  // 4. Penentuan Vonis Akhir
  let goldBias = 'NETRAL / WAIT & SEE';
  let goldDirectionCode = 'neutral';
  let action = 'SKIP / TUNGGU ARAH JELAS';
  let riskLevel = 'SEDANG';

  if (conflictScore >= 2) {
    goldBias = 'KONFLIK TINGGI — RAWAN WHIPSAW (NAIK-TURUN MENIPU)';
    goldDirectionCode = 'conflict';
    action = 'SKIP SAAT RILIS — Jangan Kejar Spike! Tunggu 15–30 menit setelah market memilih sisi menang.';
    riskLevel = 'TINGGI';
  } else if (netDirection === -1) {
    goldBias = conflictScore === 1 ? 'CENDERUNG NAIK (Dengan Hati-Hati / Ada Konflik Ringan)' : 'BULLISH XAUUSD (Potensi Gold NAIK)';
    goldDirectionCode = 'bullish';
    action = conflictScore === 1
      ? 'TUNGGU KONFIRMASI — Jangan langsung Hajar Kanan di detik 00, tunggu retest/stabil.'
      : 'CARIAN SETUP BUY XAUUSD — Tetap wajib pasang Stop Loss & batasi lot (maks 1-2% risiko).';
    riskLevel = conflictScore === 1 ? 'MENENGAH-TINGGI' : 'TERKENDALI (Wajib SL)';
  } else if (netDirection === 1) {
    goldBias = conflictScore === 1 ? 'CENDERUNG TURUN (Dengan Hati-Hati / Ada Konflik Ringan)' : 'BEARISH XAUUSD (Potensi Gold TURUN)';
    goldDirectionCode = 'bearish';
    action = conflictScore === 1
      ? 'TUNGGU KONFIRMASI — Waspada pantulan balik karena ada faktor penahan.'
      : 'CARIAN SETUP SELL XAUUSD — Tetap wajib pasang Stop Loss & cek pelebaran spread.';
    riskLevel = conflictScore === 1 ? 'MENENGAH-TINGGI' : 'TERKENDALI (Wajib SL)';
  } else {
    goldBias = 'INLINE / TIDAK ADA KEJUTAN';
    goldDirectionCode = 'neutral';
    action = 'SKIP / TIDAK ENTRY — Berita sesuai perkiraan biasanya cuma bikin gerak acak (choppy) tanpa tren.';
    riskLevel = 'TIDAK LAYAK TRADE';
  }

  return {
    ok: true,
    presetName: preset.name,
    currency: preset.currency,
    goldBias,
    goldDirectionCode,
    action,
    riskLevel,
    conflictScore,
    primaryStrength: primaryEval.strength,
    reasons,
    warnings,
    presetNotes: preset.notes
  };
}

module.exports = {
  PRESETS,
  parseMetricValue,
  evaluateComponent,
  analyzeNews
};
