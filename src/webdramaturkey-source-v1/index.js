/**
 * WebDramaTurkey Video Source Module - Synthetiq Player
 * Target: Web Drama Turkey (https://webdramaturkey2.com)
 * Contract Version 3 | contentType: video
 * Features:
 *   - Korean, Chinese & Japanese Dramas, Movies, Variety Shows & Donghua/Anime
 *   - Rate-limit safe multi-source resolution (prioritizes WDT FirePlayer HLS -> VidMoly HLS -> OK.ru)
 *   - Stops on first working stream to avoid tripping anti-spam rate limits
 *   - Full-resolution widescreen Hero backdrops & poster shelves (strips thumb- prefix)
 *   - 100% iOS JavaScriptCore compatible (zero eval, zero URLSearchParams, zero Buffer)
 */

const BASE_URL = 'https://webdramaturkey2.com';

function cleanText(text) {
  if (!text) return '';
  return String(text)
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#39;|&apos;|&#8217;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function makeAbsolute(path, base) {
  if (!path) return '';
  const trimmed = String(path).trim();
  if (trimmed.indexOf('http://') === 0 || trimmed.indexOf('https://') === 0) return trimmed;
  if (trimmed.indexOf('//') === 0) return 'https:' + trimmed;
  const cleanBase = String(base || BASE_URL).replace(/\/+$/, '');
  return trimmed.indexOf('/') === 0 ? cleanBase + trimmed : cleanBase + '/' + trimmed;
}

function upgradeCover(url) {
  if (!url) return '';
  const abs = makeAbsolute(url, BASE_URL);
  return abs.replace(/\/cover\/thumb-/i, '/cover/');
}

function getOrigin(url) {
  const m = String(url || '').match(/^(https?:\/\/[^\/]+)/i);
  return m ? m[1] : BASE_URL;
}

function slugToTitle(url) {
  const clean = String(url || '').replace(/\/+$/, '').split('/').pop() || '';
  return clean
    .replace(/-izle$/i, '')
    .split('-')
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

async function readResponseBody(res) {
  if (!res) return '';
  if (typeof res === 'string') return res;
  if (typeof res.body === 'string' && res.body) return res.body;
  if (typeof res.response === 'string' && res.response) return res.response;
  if (typeof res.data === 'string' && res.data) return res.data;
  if (res.data != null && typeof res.data === 'object' && typeof res.data.getReader !== 'function') {
    try {
      const s = JSON.stringify(res.data);
      if (s && s !== '{}') return s;
    } catch (_) {}
  }
  if (typeof res.text === 'function') {
    try {
      const t = await res.text();
      if (typeof t === 'string' && t) return t;
    } catch (_) {}
  }
  if (res.json != null) {
    try {
      const v = typeof res.json === 'function' ? await res.json() : res.json;
      if (typeof v === 'string' && v) return v;
      if (v != null && typeof v === 'object') return JSON.stringify(v);
    } catch (_) {}
  }
  if (res.body && typeof res.body === 'object' && typeof res.body.getReader !== 'function') {
    try {
      const s = JSON.stringify(res.body);
      if (s && s !== '{}') return s;
    } catch (_) {}
  }
  return '';
}

async function httpGet(url, customHeaders = {}) {
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,application/json,*/*;q=0.8',
    'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
    'Referer': BASE_URL + '/',
    ...customHeaders
  };

  let res;
  if (typeof fetchv2 === 'function') {
    res = await fetchv2(url, headers, 'GET', null, { timeoutMs: 25000 });
  } else {
    res = await fetch(url, { method: 'GET', headers });
  }
  return await readResponseBody(res);
}

async function httpPost(url, body, customHeaders = {}) {
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    'X-Requested-With': 'XMLHttpRequest',
    'Origin': getOrigin(url),
    'Referer': BASE_URL + '/',
    ...customHeaders
  };

  let res;
  if (typeof fetchv2 === 'function') {
    res = await fetchv2(url, headers, 'POST', body, { timeoutMs: 25000 });
  } else {
    res = await fetch(url, { method: 'POST', headers, body });
  }
  return await readResponseBody(res);
}

/**
 * Pure JavaScript Dean Edwards packer unpacker (safe, zero eval)
 */
function unpackDeanEdwards(p, a, c, k) {
  const d = {};
  const e = function(val) {
    return (val < a ? '' : e(parseInt(val / a, 10))) + ((val = val % a) > 35 ? String.fromCharCode(val + 29) : val.toString(36));
  };
  while (c--) {
    d[e(c)] = k[c] || e(c);
  }
  return p.replace(/\b\w+\b/g, (elem) => d[elem] || elem);
}

function safeUnpack(html) {
  if (!html || typeof html !== 'string') return '';
  const match = html.match(/}\s*\(\s*['"]([\s\S]*?)['"]\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*['"]([\s\S]*?)['"]\.split\(['"]\|['"]\)/);
  if (!match) return '';
  try {
    return unpackDeanEdwards(match[1], parseInt(match[2], 10), parseInt(match[3], 10), match[4].split('|'));
  } catch (_) {
    return '';
  }
}

/**
 * Parse <div class="list-movie"> cards from any WDT page
 */
function parseListMovies(html) {
  const items = [];
  const seen = new Set();
  const cardRegex = /<div class="list-movie">([\s\S]*?)<\/div>\s*<\/div>/gi;
  let m;

  while ((m = cardRegex.exec(html)) !== null) {
    const block = m[1];
    const linkMatch = block.match(/href="([^"]*(?:\/dizi\/|\/film\/|\/anime\/|\/program\/)[^"]*)"/i);
    if (!linkMatch) continue;

    const itemUrl = makeAbsolute(linkMatch[1], BASE_URL);
    if (!itemUrl || seen.has(itemUrl)) continue;
    // Skip episode URLs inside card grids if any
    if (/\/\d+-sezon\/\d+-bolum/i.test(itemUrl)) continue;

    const imgMatch = block.match(/data-src="([^"]+)"/i) || block.match(/src="([^"]+)"/i);
    const titleMatch = block.match(/<a[^>]*class="list-title"[^>]*>([\s\S]*?)<\/a>/i)
      || block.match(/class="list-title"[^>]*>([\s\S]*?)<\//i)
      || block.match(/alt="([^"]+)"/i);

    const cover = upgradeCover(imgMatch ? imgMatch[1] : '');
    const title = cleanText(titleMatch ? titleMatch[1] : '') || slugToTitle(itemUrl);
    if (!title || !cover || cover.indexOf('data:image') === 0) continue;

    seen.add(itemUrl);
    const isMovie = itemUrl.indexOf('/film/') !== -1;
    items.push({
      id: itemUrl,
      title: title,
      url: itemUrl,
      href: itemUrl,
      image: cover,
      poster: cover,
      coverUrl: cover,
      posterUrl: cover,
      backdrop: cover,
      isSeries: !isMovie,
      type: isMovie ? 'movie' : 'series',
      badge: isMovie ? 'Film' : (itemUrl.indexOf('/anime/') !== -1 ? 'Anime' : 'Dizi')
    });
  }

  return items;
}

/**
 * Discovery Home handler
 */
async function discoveryHome() {
  try {
    const html = await httpGet(BASE_URL + '/');
    if (!html) return { sections: [] };

    const sections = [];

    // 1. Hero Carousel (10 widescreen slides)
    const heroItems = [];
    const seenHero = new Set();
    const heroRegex = /<div class="carousel-item[^"]*">\s*<a href="([^"]+)"[^>]*class="[^"]*slide[^"]*"(?:[^>]*data-slide-src="([^"]+)")?[^>]*>([\s\S]*?)<\/a>/gi;
    let hm;
    while ((hm = heroRegex.exec(html)) !== null) {
      const itemUrl = makeAbsolute(hm[1], BASE_URL);
      if (!itemUrl || seenHero.has(itemUrl)) continue;
      const img = hm[2] || (hm[3].match(/src="([^"]+)"/i) || [])[1] || '';
      const slideImg = makeAbsolute(img, BASE_URL);
      if (!slideImg || slideImg.indexOf('data:image') === 0) continue;

      seenHero.add(itemUrl);
      const isMovie = itemUrl.indexOf('/film/') !== -1;
      heroItems.push({
        id: itemUrl,
        title: slugToTitle(itemUrl),
        url: itemUrl,
        href: itemUrl,
        image: slideImg,
        poster: slideImg,
        coverUrl: slideImg,
        backdrop: slideImg,
        isSeries: !isMovie,
        type: isMovie ? 'movie' : 'series'
      });
    }

    if (heroItems.length > 0) {
      sections.push({
        id: 'wdt-hero',
        title: 'Öne Çıkan Asya Yapımları',
        style: 'hero',
        items: heroItems.slice(0, 6),
        viewAll: { mode: 'feed', feedId: 'diziler' }
      });
    }

    // 2. Parse named sections from homepage
    const parts = html.split(/<div class="app-heading[^"]*">/i).slice(1);
    const wanted = [
      { match: 'Yeni Diziler', id: 'wdt-series', title: 'Yeni Asya Dizileri', style: 'poster', feedId: 'diziler', alsoTop10: true },
      { match: 'Yeni Filmler', id: 'wdt-movies', title: 'Yeni Asya Filmleri', style: 'poster', feedId: 'filmler' },
      { match: 'Yeni Animeler', id: 'wdt-anime', title: 'Yeni Animeler & Donghua', style: 'poster', feedId: 'animeler' },
      { match: 'Yeni Programlar', id: 'wdt-shows', title: 'Asya Şov & Programları', style: 'poster', feedId: 'programlar' }
    ];

    for (const part of parts) {
      const headingText = cleanText(part.slice(0, 180));
      const cfg = wanted.find(w => headingText.indexOf(w.match) !== -1);
      if (!cfg) continue;

      const items = parseListMovies(part);
      if (items.length === 0) continue;

      if (cfg.alsoTop10 && items.length >= 10) {
        sections.push({
          id: 'wdt-top10',
          title: 'En Popüler 10 Asya Dizisi',
          style: 'top10',
          items: items.slice(0, 10),
          viewAll: { mode: 'feed', feedId: 'diziler' }
        });
      }

      sections.push({
        id: cfg.id,
        title: cfg.title,
        style: cfg.style,
        items: items.slice(0, 20),
        viewAll: { mode: 'feed', feedId: cfg.feedId }
      });
    }

    return { sections };
  } catch (_) {
    return { sections: [] };
  }
}

/**
 * Discovery Feed handler
 */
async function discoveryFeed(feedId, page = 1) {
  try {
    const id = String(feedId || 'diziler').toLowerCase();
    const p = Math.max(1, Number(page) || 1);
    let path = '/diziler';
    if (id.indexOf('film') !== -1) path = '/filmler';
    else if (id.indexOf('anime') !== -1) path = '/animeler';
    else if (id.indexOf('program') !== -1 || id.indexOf('show') !== -1) path = '/programlar';

    const url = p > 1 ? `${BASE_URL}${path}?page=${p}` : `${BASE_URL}${path}`;
    const html = await httpGet(url);
    const items = parseListMovies(html);
    return {
      feedId: feedId || 'diziler',
      page: p,
      items: items.slice(0, 30),
      hasMore: items.length >= 18
    };
  } catch (_) {
    return { feedId: feedId || 'diziler', page: Number(page) || 1, items: [], hasMore: false };
  }
}

/**
 * Search handler via /arama/<query>
 */
async function searchResults(query) {
  try {
    const q = String(query || '').trim();
    if (!q) return [];

    const url = `${BASE_URL}/arama/${encodeURIComponent(q)}`;
    const html = await httpGet(url);
    const items = parseListMovies(html);

    const qLower = q.toLowerCase();
    items.sort((a, b) => {
      const at = a.title.toLowerCase();
      const bt = b.title.toLowerCase();
      const aScore = at === qLower ? 3 : (at.indexOf(qLower) === 0 ? 2 : (at.indexOf(qLower) !== -1 ? 1 : 0));
      const bScore = bt === qLower ? 3 : (bt.indexOf(qLower) === 0 ? 2 : (bt.indexOf(qLower) !== -1 ? 1 : 0));
      return bScore - aScore;
    });

    return items.slice(0, 40);
  } catch (_) {
    return [];
  }
}

/**
 * Details handler
 */
async function extractDetails(targetUrl) {
  const raw = (typeof targetUrl === 'object' && targetUrl !== null)
    ? (targetUrl.url || targetUrl.id || targetUrl.href || '')
    : String(targetUrl || '');
  const cleanUrl = makeAbsolute(raw, BASE_URL).replace(/\/\d+-sezon\/\d+-bolum.*$/i, '');

  try {
    const html = await httpGet(cleanUrl);
    const titleMatch = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)
      || html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i);
    const title = cleanText(titleMatch ? titleMatch[1] : '')
      .replace(/\s*[-|]\s*Web Drama Turkey.*$/i, '')
      .replace(/\s+[İi]zle$/i, '')
      .trim() || slugToTitle(cleanUrl);

    const descMatch = html.match(/class="[^"]*(?:text-content|detail-text|summary|description)[^"]*"[^>]*>([\s\S]*?)<\/div>/i)
      || html.match(/<meta[^>]+property="og:description"[^>]+content="([^"]+)"/i)
      || html.match(/<meta[^>]+name="description"[^>]+content="([^"]+)"/i);
    const desc = cleanText(descMatch ? descMatch[1] : '');

    const imgMatch = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i)
      || html.match(/data-src="(https:\/\/cdn\.webdrama\.io\/cover\/[^"]+)"/i);
    const poster = upgradeCover(imgMatch ? imgMatch[1] : '');

    const yearMatch = html.match(/\b(19\d\d|20\d\d)\b/);
    const year = yearMatch ? parseInt(yearMatch[1], 10) : null;
    const isMovie = cleanUrl.indexOf('/film/') !== -1;

    return {
      id: cleanUrl,
      title: title,
      url: cleanUrl,
      href: cleanUrl,
      description: desc,
      synopsis: desc,
      image: poster,
      poster: poster,
      coverUrl: poster,
      posterUrl: poster,
      backdrop: poster,
      year: year,
      isSeries: !isMovie,
      type: isMovie ? 'movie' : 'series',
      status: 'Available'
    };
  } catch (_) {
    return {
      id: cleanUrl,
      title: slugToTitle(cleanUrl) || 'WebDramaTurkey',
      url: cleanUrl,
      href: cleanUrl,
      description: '',
      image: '',
      poster: '',
      coverUrl: ''
    };
  }
}

/**
 * Episodes handler
 */
async function extractEpisodes(targetUrl) {
  const raw = (typeof targetUrl === 'object' && targetUrl !== null)
    ? (targetUrl.url || targetUrl.id || targetUrl.href || '')
    : String(targetUrl || '');
  const cleanUrl = makeAbsolute(raw, BASE_URL).replace(/\/\d+-sezon\/\d+-bolum.*$/i, '');

  if (cleanUrl.indexOf('/film/') !== -1) {
    return [{
      id: cleanUrl,
      title: 'Full Movie',
      url: cleanUrl,
      href: cleanUrl,
      season: 1,
      episode: 1,
      seasonNumber: 1,
      episodeNumber: 1
    }];
  }

  try {
    const html = await httpGet(cleanUrl);
    const episodes = [];
    const seen = new Set();

    const epRegex = /<a[^>]+href="([^"]*\/\d+-sezon\/\d+-bolum\/?)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = epRegex.exec(html)) !== null) {
      const epUrl = makeAbsolute(m[1], BASE_URL);
      if (seen.has(epUrl)) continue;
      seen.add(epUrl);

      const nums = epUrl.match(/\/(\d+)-sezon\/(\d+)-bolum/i);
      const sNum = nums ? parseInt(nums[1], 10) : 1;
      const eNum = nums ? parseInt(nums[2], 10) : (episodes.length + 1);
      const rawLabel = cleanText(m[2]);
      const epTitle = rawLabel && rawLabel.length <= 60 ? rawLabel : `${sNum}. Sezon ${eNum}. Bölüm`;

      episodes.push({
        id: epUrl,
        title: `${sNum}. Sezon ${eNum}. Bölüm${epTitle !== `${eNum}. Bölüm` && epTitle !== `${sNum}. Sezon ${eNum}. Bölüm` ? ' - ' + epTitle : ''}`,
        url: epUrl,
        href: epUrl,
        season: sNum,
        episode: eNum,
        seasonNumber: sNum,
        episodeNumber: eNum,
        number: eNum
      });
    }

    episodes.sort((a, b) => (a.seasonNumber - b.seasonNumber) || (a.episodeNumber - b.episodeNumber));

    if (episodes.length === 0) {
      episodes.push({
        id: cleanUrl,
        title: '1. Bölüm',
        url: cleanUrl,
        href: cleanUrl,
        season: 1,
        episode: 1,
        seasonNumber: 1,
        episodeNumber: 1,
        number: 1
      });
    }
    return episodes;
  } catch (_) {
    return [{
      id: cleanUrl,
      title: '1. Bölüm',
      url: cleanUrl,
      href: cleanUrl,
      season: 1,
      episode: 1,
      seasonNumber: 1,
      episodeNumber: 1,
      number: 1
    }];
  }
}

/**
 * Resolver: FirePlayer (dtpasn.asia and similar hosts used by WDT)
 */
async function resolveFirePlayer(embedUrl) {
  try {
    const cleanUrl = makeAbsolute(embedUrl, BASE_URL);
    const origin = getOrigin(cleanUrl);
    const pathHash = (cleanUrl.match(/\/video\/([a-f0-9]{24,})/i) || [])[1];
    let hash = pathHash || '';

    if (!hash) {
      const html = await httpGet(cleanUrl, { 'Referer': BASE_URL + '/' });
      const hm = html.match(/FirePlayer\(["']([a-f0-9]{24,})["']/i) || html.match(/([a-f0-9]{32})\|+FirePlayer/i);
      if (hm) hash = hm[1];
      if (!hash) {
        const unpacked = safeUnpack(html);
        const um = unpacked.match(/FirePlayer\(["']([a-f0-9]{24,})["']/i);
        if (um) hash = um[1];
      }
    }
    if (!hash) return null;

    const apiUrl = `${origin}/player/index.php?data=${hash}&do=getVideo`;
    const body = `hash=${hash}&r=${encodeURIComponent(BASE_URL + '/')}`;
    const raw = await httpPost(apiUrl, body, { 'Referer': cleanUrl, 'Origin': origin });
    if (!raw) return null;

    const data = JSON.parse(raw);
    const hlsUrl = data.securedLink || data.videoSource || '';
    if (!hlsUrl || hlsUrl.indexOf('http') !== 0) return null;

    const headers = {
      'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
      'Referer': origin + '/'
    };

    return {
      url: hlsUrl,
      streamUrl: hlsUrl,
      streamType: data.hls === false && hlsUrl.indexOf('.mp4') !== -1 ? 'mp4' : 'hls',
      format: data.hls === false && hlsUrl.indexOf('.mp4') !== -1 ? 'mp4' : 'hls',
      quality: '1080p',
      defaultQuality: '1080p',
      headers,
      streams: ['WDT 1080p HLS', hlsUrl],
      servers: [{ name: 'WDT (Ad-Free HLS)', label: 'WDT · 1080p HLS', url: hlsUrl, streamType: 'hls', headers }],
      subtitles: []
    };
  } catch (_) {
    return null;
  }
}

/**
 * Resolver: VidMoly (vidmoly.biz)
 */
async function resolveVidMoly(embedUrl) {
  try {
    let cleanUrl = makeAbsolute(embedUrl, BASE_URL);
    if (cleanUrl.indexOf('vidmoly.to') !== -1) cleanUrl = cleanUrl.replace('vidmoly.to', 'vidmoly.biz');
    if (cleanUrl.indexOf('vidmoly.net') !== -1) cleanUrl = cleanUrl.replace('vidmoly.net', 'vidmoly.biz');

    const html = await httpGet(cleanUrl, { 'Referer': BASE_URL + '/' });
    const m = html ? html.match(/file:\s*["']([^"']+\.m3u8[^"']*)["']/) : null;
    if (!m || !m[1]) return null;

    const hlsUrl = m[1];
    const headers = {
      'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
      'Referer': 'https://vidmoly.biz/'
    };
    return {
      url: hlsUrl,
      streamUrl: hlsUrl,
      streamType: 'hls',
      format: 'hls',
      quality: 'Auto',
      defaultQuality: 'Auto',
      headers,
      streams: ['VidMoly HLS', hlsUrl],
      servers: [{ name: 'VidMoly HLS', label: 'VidMoly · Adaptive HLS', url: hlsUrl, streamType: 'hls', headers }],
      subtitles: []
    };
  } catch (_) {
    return null;
  }
}

/**
 * Resolver: OK.ru / Odnoklassniki (direct or via bulgu.net wrapper)
 */
async function resolveOkRu(embedUrl) {
  try {
    let cleanUrl = makeAbsolute(embedUrl, BASE_URL);
    if (cleanUrl.indexOf('bulgu.net') !== -1) {
      const wrapHtml = await httpGet(cleanUrl, { 'Referer': BASE_URL + '/' });
      if (!wrapHtml || wrapHtml.indexOf('yok.html') !== -1) return null;
      const inner = wrapHtml.match(/<iframe[^>]+src=["']([^"']+)["']/i);
      if (!inner || !inner[1]) return null;
      cleanUrl = makeAbsolute(inner[1], 'https://bulgu.net');
    }

    if (cleanUrl.indexOf('ok.ru') === -1 && cleanUrl.indexOf('odnoklassniki.ru') === -1) return null;

    const iosUa = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
    const html = await httpGet(cleanUrl, { 'User-Agent': iosUa, 'Referer': 'https://ok.ru/' });
    const optMatch = html.match(/data-options=["']([^"']+)["']/i);
    if (!optMatch) return null;

    const decoded = optMatch[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    const opts = JSON.parse(decoded);
    const meta = (opts.flashvars && typeof opts.flashvars.metadata === 'string')
      ? JSON.parse(opts.flashvars.metadata)
      : (opts.flashvars && opts.flashvars.metadata ? opts.flashvars.metadata : {});

    const headers = { 'User-Agent': iosUa, 'Referer': 'https://ok.ru/' };
    if (Array.isArray(meta.videos) && meta.videos.length > 0) {
      const order = ['full', 'hd', 'sd', 'low', 'lowest', 'mobile'];
      const labels = { full: '1080p', hd: '720p', sd: '480p', low: '360p', lowest: '240p', mobile: '144p' };
      const sorted = meta.videos.filter(v => v && v.url).sort((a, b) => {
        const ia = order.indexOf(a.name);
        const ib = order.indexOf(b.name);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      });
      if (sorted.length > 0) {
        const best = sorted[0];
        const qLabel = labels[best.name] || 'HD';
        const streams = [];
        const servers = [];
        for (const v of sorted) {
          const ql = labels[v.name] || v.name;
          streams.push(`${ql} MP4`, v.url);
          servers.push({ name: `OK.ru (${ql})`, label: `OK.ru · ${ql} MP4`, url: v.url, streamType: 'mp4', headers });
        }
        return {
          url: best.url,
          streamUrl: best.url,
          streamType: 'mp4',
          format: 'mp4',
          quality: qLabel,
          defaultQuality: qLabel,
          headers,
          streams,
          servers,
          subtitles: []
        };
      }
    }

    if (meta.hlsManifestUrl) {
      return {
        url: meta.hlsManifestUrl,
        streamUrl: meta.hlsManifestUrl,
        streamType: 'hls',
        format: 'hls',
        quality: 'Auto',
        defaultQuality: 'Auto',
        headers,
        streams: ['OK.ru HLS', meta.hlsManifestUrl],
        servers: [{ name: 'OK.ru HLS', label: 'OK.ru · Adaptive HLS', url: meta.hlsManifestUrl, streamType: 'hls', headers }],
        subtitles: []
      };
    }
    return null;
  } catch (_) {
    return null;
  }
}

/**
 * Stream URL extractor
 * Rate-limit safe: queries sources sequentially (WDT -> Moly -> OK.ru) and stops at the first working stream.
 */
async function extractStreamUrl(episode, server) {
  const raw = (typeof episode === 'object' && episode !== null)
    ? (episode.url || episode.id || episode.href || '')
    : String(episode || '');
  const pageUrl = makeAbsolute(raw, BASE_URL);

  try {
    const html = await httpGet(pageUrl);
    if (!html) {
      return { url: '', streams: [], servers: [], subtitles: [], error: { message: 'Sayfa yüklenemedi.' } };
    }

    const buttons = [];
    const seenIds = new Set();
    const btnRegex = /<button[^>]*data-embed="(\d+)"[^>]*>([\s\S]*?)<\/button>/gi;
    let bm;
    while ((bm = btnRegex.exec(html)) !== null) {
      const id = bm[1];
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      buttons.push({ id, label: cleanText(bm[2]) });
    }

    if (buttons.length === 0) {
      return { url: '', streams: [], servers: [], subtitles: [], error: { message: 'Video kaynağı bulunamadı.' } };
    }

    // Prioritize reliable, ad-free / non-Turnstile sources first
    function rankSource(label) {
      const l = String(label || '').toLowerCase();
      if (l.indexOf('wdt') !== -1) return 1;
      if (l.indexOf('moly') !== -1) return 2;
      if (l.indexOf('odnoklassniki') !== -1 || l.indexOf('ok.ru') !== -1) return 3;
      return 9;
    }

    const sorted = buttons.slice().sort((a, b) => rankSource(a.label) - rankSource(b.label));
    // Cap at 3 attempts per call so we never trip WDT's anti-spam rate limiter
    const candidates = sorted.slice(0, 3);

    for (const src of candidates) {
      const embedResp = await httpPost(`${BASE_URL}/ajax/embed`, `id=${src.id}`, {
        'Referer': pageUrl,
        'Origin': BASE_URL
      });
      if (!embedResp) continue;
      if (embedResp.indexOf('embed-spam') !== -1 || embedResp.indexOf('challenges.cloudflare.com/turnstile') !== -1) {
        return {
          url: '',
          streams: [],
          servers: [],
          subtitles: [],
          error: { message: 'WebDramaTurkey spam koruması aktif. Lütfen biraz sonra tekrar deneyin.' }
        };
      }

      const vphpMatch = embedResp.match(/src=["']([^"']+)["']/i);
      if (!vphpMatch || !vphpMatch[1]) continue;

      let embedUrl = makeAbsolute(vphpMatch[1], BASE_URL);
      if (embedUrl.indexOf('video.php') !== -1) {
        const vphpHtml = await httpGet(embedUrl, { 'Referer': pageUrl });
        const innerIframe = vphpHtml.match(/<iframe[^>]+src=["']([^"']+)["']/i);
        if (!innerIframe || !innerIframe[1]) continue;
        embedUrl = makeAbsolute(innerIframe[1], BASE_URL);
      }

      let resolved = null;
      if (embedUrl.indexOf('dtpasn.') !== -1 || embedUrl.indexOf('/video/') !== -1) {
        resolved = await resolveFirePlayer(embedUrl);
      } else if (embedUrl.indexOf('vidmoly') !== -1) {
        resolved = await resolveVidMoly(embedUrl);
      } else if (embedUrl.indexOf('ok.ru') !== -1 || embedUrl.indexOf('odnoklassniki') !== -1 || embedUrl.indexOf('bulgu.net') !== -1) {
        resolved = await resolveOkRu(embedUrl);
      }

      if (resolved && resolved.url) {
        return resolved;
      }
    }

    return {
      url: '',
      streams: [],
      servers: [],
      subtitles: [],
      error: { message: 'WebDramaTurkey: Oynatılabilir kaynak bulunamadı.' }
    };
  } catch (err) {
    return {
      url: '',
      streams: [],
      servers: [],
      subtitles: [],
      error: { message: err ? err.message : 'WebDramaTurkey stream extraction failed' }
    };
  }
}

// Module Exports
globalThis.searchResults = searchResults;
globalThis.extractDetails = extractDetails;
globalThis.extractEpisodes = extractEpisodes;
globalThis.extractStreamUrl = extractStreamUrl;
globalThis.discoveryHome = discoveryHome;
globalThis.discoveryFeed = discoveryFeed;

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    searchResults,
    extractDetails,
    extractEpisodes,
    extractStreamUrl,
    discoveryHome,
    discoveryFeed
  };
}
