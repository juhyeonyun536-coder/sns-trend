// 공개 RSS 피드에서 최신 기사를 모아 대시보드에 전달합니다.
const FEEDS = [
  { name: 'Creative Boom', cat: '디자인', url: 'https://www.creativeboom.com/feed/' },
  { name: "It's Nice That", cat: '디자인', url: 'https://www.itsnicethat.com/rss' },
  { name: 'Social Media Today', cat: 'SNS', url: 'https://www.socialmediatoday.com/feeds/news/' },
  { name: 'HubSpot Marketing', cat: 'SNS', url: 'https://blog.hubspot.com/marketing/rss.xml' },
  { name: 'Adweek', cat: '광고', url: 'https://www.adweek.com/feed/' },
];
const PER_FEED = 8;
const COLORS = ['#d6c1a8', '#c5b393', '#d9a5a3', '#c7c9c7', '#e4d4c7', '#d0d9e9', '#d9e2c9', '#b9c8d4', '#e9d99b'];

const decode = (s) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
  .replace(/&amp;/g, '&');
const strip = (s) => decode(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const pick = (block, tag) => {
  const m = block.match(new RegExp('<' + tag + '[^>]*>([\\s\\S]*?)</' + tag + '>', 'i'));
  return m ? m[1] : '';
};
const isHttps = (u) => typeof u === 'string' && /^https:\/\//i.test(u);

function findImages(block) {
  const out = [];
  const add = (u) => { u = decode(u || '').trim(); if (isHttps(u) && !out.includes(u)) out.push(u); };
  for (const m of block.matchAll(/<media:(?:content|thumbnail)[^>]*\burl=["']([^"']+)["']/gi)) add(m[1]);
  for (const m of block.matchAll(/<enclosure[^>]*\burl=["']([^"']+)["'][^>]*>/gi)) {
    if (/image|\.(jpe?g|png|webp)/i.test(m[0])) add(m[1]);
  }
  const html = decode(pick(block, 'content:encoded') + ' ' + pick(block, 'description'));
  for (const m of html.matchAll(/<img[^>]*\bsrc=["']([^"']+)["']/gi)) add(m[1]);
  return out.filter((u) => !/\.(svg|gif)(\?|$)/i.test(u)).slice(0, 4);
}

function parseFeed(xml, feed) {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  return blocks.slice(0, PER_FEED).map((b, i) => {
    const title = strip(pick(b, 'title'));
    let link = strip(pick(b, 'link'));
    if (!link) { const m = b.match(/<link[^>]*href=["']([^"']+)["']/i); link = m ? m[1] : ''; }
    const date = new Date(strip(pick(b, 'pubDate') || pick(b, 'published') || pick(b, 'updated')));
    const ok = !isNaN(date);
    const summary = strip(pick(b, 'description') || pick(b, 'summary')).slice(0, 180);
    const imgs = findImages(b);
    const stamp = ok ? date.toISOString().slice(0, 10).replace(/-/g, '.') : '';
    return {
      id: 'l-' + Buffer.from(link).toString('base64').replace(/[^a-z0-9]/gi, '').slice(-14),
      cat: feed.cat, title, source: feed.name + (stamp ? ' · ' + stamp : ''),
      summary, tip: '', url: link, visual: feed.name.toUpperCase(),
      color: COLORS[(i + feed.name.length) % COLORS.length],
      image: imgs[0] || '', images: imgs.slice(1), ts: ok ? date.getTime() : 0,
    };
  }).filter((x) => x.title && isHttps(x.url));
}

async function loadFeed(feed) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(feed.url, {
      signal: ctl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TrendLabBot/1.0)', Accept: 'application/rss+xml, application/xml, text/xml, */*' },
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return parseFeed(await r.text(), feed);
  } finally { clearTimeout(t); }
}

exports.handler = async () => {
  const results = await Promise.allSettled(FEEDS.map(loadFeed));
  const items = [], errors = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') items.push(...r.value);
    else errors.push(FEEDS[i].name + ': ' + (r.reason && r.reason.message || 'error'));
  });
  items.sort((a, b) => b.ts - a.ts);
  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=900' },
    body: JSON.stringify({ at: new Date().toISOString(), items, errors }),
  };
};
