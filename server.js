const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { URL } = require('url');

const { PRESETS, analyzeNews } = require('./lib/analyzer');
const { getCalendar } = require('./lib/calendar');
const { syncNetworkTime, getRealNowMs, getTimeInfo } = require('./lib/net-time');
const { getLiveMarketSnapshot, startLiveAutomation } = require('./lib/live-market');
const { answerUserQuestion, buildLiveConclusion } = require('./lib/assistant');

const PUBLIC_DIR = path.join(__dirname, 'public');

function getDefaultDataDir() {
  if (process.env.VERCEL || process.env.NOW_REGION) {
    return path.join(os.tmpdir(), 'gold-news-data');
  }
  return path.join(__dirname, 'data');
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  if (req.body && typeof req.body === 'object') {
    return Promise.resolve(req.body);
  }
  if (typeof req.body === 'string') {
    try {
      return Promise.resolve(JSON.parse(req.body));
    } catch {
      return Promise.reject(new Error('Format JSON tidak valid'));
    }
  }
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) {
        req.destroy();
        reject(new Error('Payload terlalu besar'));
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Format JSON tidak valid'));
      }
    });
    req.on('error', reject);
  });
}

function createRequestHandler(dataDir = getDefaultDataDir()) {
  return async (req, res) => {
    try {
      const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const rewrittenPath = urlObj.searchParams.get('__path');
      const pathname = rewrittenPath || urlObj.pathname;

      if (pathname === '/api/time' && req.method === 'GET') {
        const force = urlObj.searchParams.get('refresh') === '1';
        const timeInfo = await syncNetworkTime(force);
        return sendJson(res, 200, { ok: true, ...timeInfo });
      }

      if (pathname === '/api/live' && req.method === 'GET') {
        const forceGold = urlObj.searchParams.get('refresh') === '1';
        const timeInfo = await syncNetworkTime(false);
        const [liveMarket, calendar] = await Promise.all([
          getLiveMarketSnapshot(forceGold),
          getCalendar(dataDir, false)
        ]);
        const conclusion = buildLiveConclusion({
          nowMs: getRealNowMs(),
          liveMarket,
          calendar
        });
        return sendJson(res, 200, {
          ok: true,
          timeInfo,
          liveMarket,
          calendar,
          conclusion
        });
      }

      if (pathname === '/api/ask' && req.method === 'POST') {
        const body = await readBody(req);
        await syncNetworkTime(false);
        const [liveMarket, calendar] = await Promise.all([
          getLiveMarketSnapshot(false),
          getCalendar(dataDir, false)
        ]);
        const answer = answerUserQuestion(body.question, {
          nowMs: getRealNowMs(),
          liveMarket,
          calendar
        });
        return sendJson(res, answer.ok ? 200 : 400, answer);
      }

      if (pathname === '/api/presets' && req.method === 'GET') {
        return sendJson(res, 200, { ok: true, presets: PRESETS });
      }

      if (pathname === '/api/calendar' && req.method === 'GET') {
        const force = urlObj.searchParams.get('refresh') === '1';
        const timeInfo = await syncNetworkTime(false);
        const result = await getCalendar(dataDir, force);
        return sendJson(res, 200, { ok: true, ...result, timeInfo });
      }

      if (pathname === '/api/analyze' && req.method === 'POST') {
        const body = await readBody(req);
        const result = analyzeNews(body);
        return sendJson(res, result.ok ? 200 : 400, result);
      }

      const relPath = pathname === '/' ? '/index.html' : pathname;
      const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
      const fullPath = path.join(PUBLIC_DIR, safePath);

      if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Not Found');
      }

      const ext = path.extname(fullPath);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message || 'Internal Server Error' });
    }
  };
}

function createAppServer(dataDir = getDefaultDataDir()) {
  return http.createServer(createRequestHandler(dataDir));
}

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 3456;
  const HOST = process.env.PORT ? '0.0.0.0' : '127.0.0.1';
  const dataDir = getDefaultDataDir();
  const server = createAppServer(dataDir);

  syncNetworkTime(true).finally(() => {
    const info = getTimeInfo();
    console.log(`Waktu sinkron (${info.source}): ${new Date(info.realNowMs).toISOString()}`);
    startLiveAutomation();
    getCalendar(dataDir, false).catch(() => {});
    setInterval(() => getCalendar(dataDir, false).catch(() => {}), 20 * 60 * 1000);
  });

  server.listen(PORT, HOST, () => {
    console.log(`Jadwal & Prediksi News XAUUSD berjalan di http://${HOST}:${PORT}`);
  });
}

module.exports = { createAppServer, createRequestHandler, getDefaultDataDir };
