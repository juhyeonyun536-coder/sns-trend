// 기사 주소를 받아 대표 이미지(og:image 등)를 찾아 돌려줍니다.
const isHttps = (u) => typeof u === 'string' && /^https:\/\//i.test(u);
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#0?38;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'");

// 내부 주소로 접근하는 것을 막는 안전장치
function safeUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return null;
    const h = u.hostname;
    if (h === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(':') || !h.includes('.')) return null;
    return u;
  } catch { return null; }
}

exports.handler = async (event) => {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' };
  const page = safeUrl((event.queryStringParameters || {}).article);
  if (!page) return { statusCode: 400, headers, body: JSON.stringify({ images: [] }) };

  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(page.href, {
      signal: ctl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; TrendLabBot/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const html = (await r.text()).slice(0, 600000);
    const out = [];
    const add = (u) => {
      if (!u) return;
      try {
        u = new URL(decode(u.trim()), page).href;
        if (isHttps(u) && !/\.(svg|gif|ico)(\?|$)/i.test(u) && !/logo|icon|avatar|sprite/i.test(u) && !out.includes(u)) out.push(u);
      } catch {}
    };
    for (const m of html.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["'][^>]*>/gi)) {
      const c = m[0].match(/content=["']([^"']+)["']/i); if (c) add(c[1]);
    }
    for (const m of html.matchAll(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)["']/gi)) add(m[1]);
    for (const m of html.matchAll(/<img[^>]+\bsrc=["']([^"']+)["']/gi)) { if (out.length >= 5) break; add(m[1]); }
    return { statusCode: 200, headers, body: JSON.stringify({ images: out.slice(0, 5) }) };
  } catch (e) {
    return { statusCode: 200, headers: { ...headers, 'Cache-Control': 'no-store' }, body: JSON.stringify({ images: [] }) };
  } finally { clearTimeout(t); }
};
