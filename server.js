const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

// Read .env without requiring external packages.
const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !Object.prototype.hasOwnProperty.call(process.env, m[1])) {
      process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
}

const PORT = Number(process.env.PORT || 3000);
const PUBLIC = path.join(__dirname, 'public');
const MIME = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.svg':'image/svg+xml', '.png':'image/png', '.ico':'image/x-icon' };
const json = (res, status, data) => {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' });
  res.end(body);
};

async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (req.method === 'GET' && url.pathname === '/api/health') {
    return json(res, 200, { ok:true, configured:!!process.env.AI_API_KEY && process.env.AI_API_KEY !== 'PASTE_YOUR_API_KEY' });
  }
  if (req.method === 'POST' && url.pathname === '/api/chat') {
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 1_000_000) return json(res, 413, { error:'حجم پیام بیش از حد مجاز است.' });
    }
    let payload;
    try { payload = JSON.parse(raw || '{}'); } catch { return json(res, 400, { error:'درخواست ارسالی JSON معتبر نیست.' }); }
    if (!Array.isArray(payload.messages) || payload.messages.length === 0) return json(res, 400, { error:'لطفاً یک پیام بنویس.' });
    const key = process.env.AI_API_KEY;
    if (!key || key === 'PASTE_YOUR_API_KEY') return json(res, 503, { error:'سرور روشن است، اما کلید API تنظیم نشده. مقدار AI_API_KEY را در تنظیمات Render وارد کن.' });
    const base = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const messages = payload.messages.slice(-20).map(m => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.content || '').slice(0, 10000)
    }));
    try {
      const upstream = await fetch(base + '/chat/completions', {
        method:'POST',
        headers:{ 'Content-Type':'application/json', 'Authorization':`Bearer ${key}` },
        body:JSON.stringify({ model:process.env.AI_MODEL || 'gpt-4o-mini', messages:[
          { role:'system', content:'تو NOVA AI هستی. دقیق، مفید و دوستانه پاسخ بده. با زبان کاربر صحبت کن و اگر فارسی نوشت، فارسی روان بنویس.' },
          ...messages
        ], temperature:0.7 }),
        signal:AbortSignal.timeout(60000)
      });
      const text = await upstream.text();
      let data;
      try { data = JSON.parse(text); } catch { return json(res, 502, { error:'سرویس مدل پاسخ JSON نداد. آدرس AI_BASE_URL را بررسی کن.' }); }
      if (!upstream.ok) return json(res, 502, { error:data?.error?.message || `خطای سرویس مدل (${upstream.status})` });
      const answer = data?.choices?.[0]?.message?.content;
      if (typeof answer !== 'string' || !answer.trim()) return json(res, 502, { error:'پاسخ متنی معتبری از مدل دریافت نشد.' });
      return json(res, 200, { answer });
    } catch (e) {
      console.error('Provider request failed:', e.message);
      return json(res, 502, { error:'ارتباط با سرویس مدل برقرار نشد یا بیش از حد طول کشید. تنظیمات API را بررسی کن.' });
    }
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error:'این روش درخواست پشتیبانی نمی‌شود.' });
  let requested = decodeURIComponent(url.pathname);
  if (requested === '/') requested = '/index.html';
  const file = path.resolve(PUBLIC, '.' + requested);
  if (!file.startsWith(PUBLIC + path.sep)) return json(res, 403, { error:'دسترسی غیرمجاز.' });
  fs.readFile(file, (err, data) => {
    if (err) {
      if (!path.extname(requested)) {
        fs.readFile(path.join(PUBLIC, 'index.html'), (e, html) => e ? json(res,404,{error:'صفحه پیدا نشد.'}) : (res.writeHead(200,{'Content-Type':MIME['.html']}),res.end(html)));
      } else json(res, 404, { error:'فایل پیدا نشد.' });
      return;
    }
    res.writeHead(200, { 'Content-Type':MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control':'no-cache' });
    res.end(data);
  });
}

http.createServer((req,res) => { handle(req,res).catch(err => { console.error(err); if (!res.headersSent) json(res,500,{error:'خطای داخلی سرور.'}); }); })
.listen(PORT, '0.0.0.0', () => console.log(`NOVA AI ready on port ${PORT}`));
