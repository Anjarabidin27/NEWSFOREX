const state = {
  events: [],
  macroContext: null,
  liveMarket: null,
  range: 'week',
  countryMode: 'USD',
  baseRealMs: null,
  basePerfMs: null,
  clientGoldHistory: []
};

const WIB_TIME = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false
});

const CLOCK_FMT = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false
});

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function api(url, opts = {}) {
  const res = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Error');
  return data;
}

function getRealNowMs() {
  if (state.baseRealMs !== null && state.basePerfMs !== null) {
    return Math.round(state.baseRealMs + (performance.now() - state.basePerfMs));
  }
  return Date.now();
}

function applyTimeInfo(info) {
  if (!info || !Number.isFinite(info.realNowMs)) return;
  state.baseRealMs = info.realNowMs;
  state.basePerfMs = performance.now();
  document.getElementById('clock-meta').textContent = `Jam Internet WIB (${info.source || 'Net'})`;

  const driftEl = document.getElementById('pc-drift-warn');
  const absMin = Math.abs(info.pcDriftMinutes || 0);
  if (absMin >= 2) {
    const hrs = Math.floor(absMin / 60);
    const mins = absMin % 60;
    driftEl.textContent = `Info: Jam lokal komputer Anda meleset ${hrs > 0 ? `${hrs} jam ` : ''}${mins} menit. Halaman ini memakai Jam Internet WIB asli.`;
    driftEl.classList.remove('hidden');
  } else {
    driftEl.classList.add('hidden');
  }
}

function formatCountdown(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d} hari ${h} jam lagi`;
  return `${h} jam ${m} menit lagi`;
}

function updateClock() {
  const now = getRealNowMs();
  document.getElementById('live-clock').textContent = `${CLOCK_FMT.format(new Date(now))} WIB`;

  const nextUsd = state.events
    .filter((e) => e.impact === 'High' && e.country === 'USD')
    .map((e) => ({ ...e, ts: new Date(e.date).getTime() }))
    .filter((e) => Number.isFinite(e.ts) && e.ts > now)
    .sort((a, b) => a.ts - b.ts)[0];

  document.getElementById('next-countdown').textContent = nextUsd
    ? `News USD terdekat: ${nextUsd.title} (${formatCountdown(nextUsd.ts - now)})`
    : 'Pilih tab 1 Bulan untuk melihat jadwal besar berikutnya.';
}

function renderLiveMarket() {
  const m = state.liveMarket;
  if (!m) return;

  const gold = m.gold || {};
  const fx = m.fx || {};
  const news = m.news || {};

  if (gold.price) {
    const now = getRealNowMs();
    state.clientGoldHistory.push({ ts: now, price: gold.price });
    state.clientGoldHistory = state.clientGoldHistory.filter((p) => p.ts >= now - 5 * 60 * 1000);
  }

  let spikeNote = gold.spikeNote || 'Memantau...';
  if (state.clientGoldHistory.length >= 2 && (!gold.spikeNote || gold.spikeNote.includes('Baru mulai'))) {
    const delta = Number((gold.price - state.clientGoldHistory[0].price).toFixed(2));
    spikeNote = `Gerak sejak pantauan (${state.clientGoldHistory.length} titik): ${delta >= 0 ? '+' : ''}$${delta}`;
  }

  document.getElementById('gold-price').textContent = gold.price ? `$${gold.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '-';
  document.getElementById('gold-spike').textContent = spikeNote;

  if (fx.usdIdr) {
    document.getElementById('fx-mini').textContent = `USD/IDR: Rp ${fx.usdIdr.toLocaleString('id-ID')}`;
  }

  document.getElementById('news-sentiment-pill').textContent = news.dominantSentiment || 'NETRAL';
  const headlines = news.headlines || [];
  document.getElementById('live-headlines-list').innerHTML = headlines.length
    ? headlines
        .slice(0, 4)
        .map((h) => `<li><strong>[${esc(h.sentiment)}]</strong> ${esc(h.title)} <span class="sub">(${esc(WIB_TIME.format(new Date(h.ts)))} WIB)</span></li>`)
        .join('')
    : '<li class="sub">Belum ada headline baru.</li>';
}

function renderMacroContext() {
  const ctx = state.macroContext;
  if (!ctx) return;
  document.getElementById('macro-overall-bias').textContent = ctx.overallBias;
  document.getElementById('previous-news-list').innerHTML = ctx.previousEvents
    .map((x) => `<li><strong>${esc(x.title)} (${esc(x.dateLabel)}):</strong> ${esc(x.result)} — <em>${esc(x.impactOnGold)}</em>.</li>`)
    .join('');
}

function shortPrediction(text) {
  return String(text || '').replace(/^Prediksi Sistem:\s*/i, '');
}

function getStartOfTodayWibMs(nowMs) {
  const wibStr = new Date(nowMs + 7 * 3600 * 1000).toISOString().slice(0, 10);
  return Date.parse(`${wibStr}T00:00:00+07:00`);
}

function renderSchedule() {
  const now = getRealNowMs();
  const minTs = getStartOfTodayWibMs(now);
  const maxTs = now + (state.range === 'week' ? 7 : 46) * 24 * 3600 * 1000;

  const list = state.events.filter((ev) => {
    const ts = new Date(ev.date).getTime();
    if (!Number.isFinite(ts) || ts < minTs || ts > maxTs) return false;
    if (ev.impact === 'Low') return false;
    if (state.countryMode === 'USD' && ev.country !== 'USD') return false;
    if (state.countryMode === 'MAJOR' && !['USD', 'EUR', 'GBP', 'JPY'].includes(ev.country)) return false;
    return true;
  });

  const listEl = document.getElementById('schedule-list');
  if (!list.length) {
    listEl.innerHTML = '<div class="empty">Tidak ada jadwal High/Medium pada rentang ini.</div>';
    return;
  }

  listEl.innerHTML = list
    .map((ev) => {
      const tagCls = ev.impact === 'High' ? 'tag-high' : 'tag-med';
      const isInverse =
        ev.title.toLowerCase().includes('claims') ||
        ev.title.toLowerCase().includes('unemployment rate');
      const highTxt = isInverse ? 'Gold Naik' : 'Gold Turun';
      const lowTxt = isInverse ? 'Gold Turun' : 'Gold Naik';
      const highCls = isInverse ? 'up' : 'down';
      const lowCls = isInverse ? 'down' : 'up';
      const toneCls = `conc-${ev.conclusionTone || 'neutral'}`;

      return `
        <article class="sched-item">
          <div class="sched-head">
            <div class="sched-title-group">
              <span class="sched-time">${esc(WIB_TIME.format(new Date(ev.date)))} WIB</span>
              <span class="news-name">${esc(ev.title)}</span>
              <span class="tag ${tagCls}">${esc(ev.country)} • ${esc(ev.impact)}</span>
            </div>
            <div class="sched-nums">
              Prev: <strong>${esc(ev.previous || '-')}</strong> &nbsp;|&nbsp; Forecast: <strong>${esc(ev.forecast || '-')}</strong>
            </div>
          </div>

          <div class="sched-conclusion ${toneCls}">
            ${esc(ev.conclusionLabel || 'KESIMPULAN: IKUTI SELISIH ACTUAL VS FORECAST')}
          </div>

          <div class="sched-meta">
            <span>${esc(shortPrediction(ev.systemPrediction))}</span>
            <span class="sched-patokan">
              &gt; Forecast: <span class="${highCls}">${ev.country === 'USD' ? highTxt : esc(ev.ifHigherGold)}</span>
              &nbsp;•&nbsp;
              &lt; Forecast: <span class="${lowCls}">${ev.country === 'USD' ? lowTxt : esc(ev.ifLowerGold)}</span>
            </span>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderConclusion(conc) {
  if (!conc) return;
  const box = document.getElementById('conclusion-box');
  box.className = `conclusion-box status-${conc.statusCode || 'wait'}`;
  document.getElementById('conc-badge').textContent = `KESIMPULAN: ${conc.statusBadge}`;
  document.getElementById('conc-time').textContent = `Diperbarui: ${conc.updatedWib}`;
  document.getElementById('conc-title').textContent = conc.statusTitle;
  document.getElementById('conc-bias').textContent = conc.biasSummary;
  document.getElementById('conc-action').textContent = conc.nextAction;
}

async function askSystem(question) {
  const box = document.getElementById('ask-answer');
  box.innerHTML = '<div class="sub">Sistem sedang membaca data live dan menyusun kesimpulan...</div>';
  box.classList.remove('hidden');

  try {
    const res = await api('/api/ask', {
      method: 'POST',
      body: JSON.stringify({ question })
    });
    box.innerHTML = `
      <div class="answer-main">KESIMPULAN: ${esc(res.headlineAnswer)}</div>
      <ul class="answer-thoughts">
        ${res.thoughts.map((t) => `<li>${esc(t)}</li>`).join('')}
      </ul>
      <div class="answer-action">Saran Aksi (${esc(res.answeredAtWib)}): ${esc(res.actionPlan)}</div>
    `;
  } catch (err) {
    box.innerHTML = `<div class="sub">${esc(err.message)}</div>`;
  }
}

async function refreshAll() {
  const data = await api('/api/live');
  if (data.timeInfo) applyTimeInfo(data.timeInfo);
  state.liveMarket = data.liveMarket;
  state.events = data.calendar?.events || [];
  state.macroContext = data.calendar?.macroContext;

  renderConclusion(data.conclusion);
  renderLiveMarket();
  renderMacroContext();
  renderSchedule();
  updateClock();

  document.getElementById('last-auto-update').textContent =
    `Update otomatis terakhir: ${CLOCK_FMT.format(new Date(getRealNowMs()))} WIB`;
}

function bindEvents() {
  document.querySelectorAll('[data-range]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.range = btn.dataset.range;
      document.querySelectorAll('[data-range]').forEach((b) => b.classList.toggle('active', b === btn));
      renderSchedule();
    });
  });

  document.querySelectorAll('[data-country]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.countryMode = btn.dataset.country;
      document.querySelectorAll('[data-country]').forEach((b) => b.classList.toggle('active', b === btn));
      renderSchedule();
    });
  });

  document.getElementById('ask-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('ask-input');
    if (input.value.trim()) askSystem(input.value.trim());
  });

  document.querySelectorAll('.q-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const q = btn.dataset.q;
      document.getElementById('ask-input').value = q;
      askSystem(q);
    });
  });
}

bindEvents();
refreshAll().catch(console.error);
setInterval(updateClock, 1000);
setInterval(() => refreshAll().catch(() => {}), 15 * 1000);
