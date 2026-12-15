const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { parseMetricValue, analyzeNews } = require('../lib/analyzer');
const { classifyHeadlineSentiment, evaluateSpike } = require('../lib/live-market');
const { answerUserQuestion, buildLiveConclusion } = require('../lib/assistant');
const { getCalendar } = require('../lib/calendar');
const { createAppServer, getDefaultDataDir } = require('../server');
const vercelHandler = require('../api/index');

async function runTests() {
  // 1. Metric parsing
  assert.strictEqual(parseMetricValue('0.3%'), 0.3);
  assert.strictEqual(parseMetricValue('-0.1%'), -0.1);
  assert.strictEqual(parseMetricValue('165K'), 165000);

  // 2. Analyzer logic
  const fomcHawk = analyzeNews({
    presetId: 'fomc',
    primaryPrevious: '4.00',
    primaryForecast: '4.00',
    primaryActual: '4.00',
    fedTone: 'hawkish',
    previousNewsBias: 'neutral',
    pricePreRun: 'choppy_range',
    geopoliticsOrYield: 'neutral'
  });
  assert.strictEqual(fomcHawk.ok, true);
  assert.strictEqual(fomcHawk.goldDirectionCode, 'bearish');

  // 3. Headline sentiment & spike detection
  assert.strictEqual(
    classifyHeadlineSentiment('Gold slumps to near $3,650 on hawkish Fed stance - FXStreet'),
    'TEKAN GOLD / USD KUAT'
  );
  assert.strictEqual(
    classifyHeadlineSentiment('Gold surges on weak dollar and rate cut bets'),
    'DORONG GOLD NAIK'
  );

  const now = Date.now();
  const whipsaw = evaluateSpike(
    [
      { ts: now - 180000, price: 3690 },
      { ts: now - 120000, price: 3699 },
      { ts: now - 60000, price: 3689 }
    ],
    3691,
    now
  );
  assert.strictEqual(whipsaw.spikeStatus, 'WHIPSAW');

  // 4. Q&A Assistant ("Tanya Sistem") reasoning
  const calDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gold-news-qa-'));
  fs.writeFileSync(
    path.join(calDir, 'calendar-cache.json'),
    JSON.stringify({ fetchedAt: Date.now(), lastAttemptAt: Date.now(), status: 'cached', events: [] }),
    'utf8'
  );
  const cal = await getCalendar(calDir, false);
  const fakeNow = Date.parse('2026-12-15T10:20:00+07:00');

  const ansPpi = answerUserQuestion('Malam ini PPI arahnya ke mana?', {
    nowMs: fakeNow,
    liveMarket: {
      gold: { price: 3696.5, change5m: 0.4, spikeStatus: 'NORMAL', spikeNote: 'stabil' },
      news: { dominantSentiment: 'USD KUAT (GOLD TERTEKAN)', headlines: [{ title: 'Gold falls on dollar strength - Reuters' }] }
    },
    calendar: cal
  });
  assert.strictEqual(ansPpi.ok, true);
  assert.ok(ansPpi.headlineAnswer.includes('PPI'));
  assert.ok(ansPpi.thoughts.length >= 3);

  const ansWait = answerUserQuestion('Sekarang aman masuk nggak?', {
    nowMs: fakeNow,
    liveMarket: {
      gold: { price: 3696.5, change5m: 0.2, spikeStatus: 'NORMAL', spikeNote: 'stabil' },
      news: { dominantSentiment: 'USD KUAT (GOLD TERTEKAN)', headlines: [] }
    },
    calendar: cal
  });
  assert.strictEqual(ansWait.ok, true);
  assert.ok(ansWait.headlineAnswer.includes('TAHAN DULU'));

  const conc = buildLiveConclusion({
    nowMs: fakeNow,
    liveMarket: {
      gold: { price: 3696.5, change5m: 0.2, spikeStatus: 'NORMAL' },
      news: { dominantSentiment: 'USD KUAT (GOLD TERTEKAN)' }
    },
    calendar: cal
  });
  assert.ok(conc.statusTitle.includes('Tahan Dulu'));
  assert.ok(conc.nextAction.includes('Core PPI'));

  fs.rmSync(calDir, { recursive: true, force: true });

  // 5. HTTP integration test
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gold-news-auto-'));
  const server = createAppServer(tmpDir);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const htmlRes = await fetch(`${base}/`);
    assert.strictEqual(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('Monitor News Gold (XAUUSD) Otomatis'));
    assert.ok(html.includes('Tanya Sistem'));

    fs.writeFileSync(
      path.join(tmpDir, 'calendar-cache.json'),
      JSON.stringify({ fetchedAt: Date.now(), lastAttemptAt: Date.now(), status: 'cached', events: [] }),
      'utf8'
    );

    const liveRes = await fetch(`${base}/api/live`);
    assert.strictEqual(liveRes.status, 200);
    const liveJson = await liveRes.json();
    assert.strictEqual(liveJson.ok, true);
    assert.ok(liveJson.calendar.events.length > 0);
    assert.ok(liveJson.calendar.events.every((e) => e.conclusionLabel && e.conclusionTone));
    assert.ok(liveJson.conclusion && liveJson.conclusion.nextAction);

    const askRes = await fetch(`${base}/api/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Kenapa kemarin FOMC bikin gold turun terus naik?' })
    });
    assert.strictEqual(askRes.status, 200);
    const askJson = await askRes.json();
    assert.strictEqual(askJson.ok, true);
    assert.ok(askJson.thoughts.length >= 2);

    // 6. Verify Vercel handler rewrite routing (?__path=/api/presets) and /tmp data dir under VERCEL=1
    const prevVercel = process.env.VERCEL;
    process.env.VERCEL = '1';
    assert.ok(getDefaultDataDir().includes('gold-news-data'));
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;

    const http = require('http');
    const vServer = http.createServer((req, res) => vercelHandler(req, res));
    await new Promise((resolve) => vServer.listen(0, '127.0.0.1', resolve));
    const vPort = vServer.address().port;
    try {
      const vRes = await fetch(`http://127.0.0.1:${vPort}/api/index?__path=/api/presets`);
      assert.strictEqual(vRes.status, 200);
      const vJson = await vRes.json();
      assert.strictEqual(vJson.ok, true);
      assert.ok(vJson.presets.fomc);
    } finally {
      vServer.close();
    }

    console.log('ALL TESTS PASSED!');
  } finally {
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
