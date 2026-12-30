/**
 * SetFilmizle Video Source Module - Synthetiq Player
 * Target: SetFilmizle (https://www.setfilmizle.ltd)
 * Contract Version 3 | contentType: video
 * Features:
 *   - 1080p Full HD Movies & TV Series with native dual-audio HLS (English Original + Turkish Dub)
 *   - Inlined WebVTT subtitles (Türkçe, İngilizce, Türkçe Forced)
 *   - Instant JSON live search (matches both English & Turkish titles)
 *   - Rich Home tab with widescreen Hero carousel, Top 10 movies, latest Movies & Series shelves
 *   - 100% iOS JavaScriptCore compatible (zero eval, zero Buffer, zero URLSearchParams)
 */

const BASE_URL = 'https://www.setfilmizle.ltd';

function cleanText(text) {
  if (!text) return '';
  return String(text)
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#39;|&apos;|&#8217;|&#x27;/gi, "'")
    .replace(/&#8211;|&ndash;/gi, '-')
    .replace(/&#8212;|&mdash;/gi, '-')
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

function getOrigin(url) {
  const m = String(url || '').match(/^(https?:\/\/[^\/]+)/i);
  return m ? m[1] : BASE_URL;
}

function upgradeThumb(url) {
  if (!url) return '';
  return makeAbsolute(url, BASE_URL).replace(/-\d+x\d+(\.[a-z0-9]+(?:\?.*)?)$/i, '$1');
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

function parseCards(html) {
  const items = [];
  const seen = new Set();
  const cardRegex = /<a[^>]*class="card-link"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;

  while ((m = cardRegex.exec(html)) !== null) {
    const itemUrl = makeAbsolute(m[1], BASE_URL);
    if (!itemUrl || seen.has(itemUrl)) continue;
    if (itemUrl.indexOf('/film/') === -1 && itemUrl.indexOf('/dizi/') === -1) continue;
    if (/\/(?:film|dizi)\/?$/i.test(itemUrl)) continue;

    const block = m[2];
    const imgMatch = block.match(/<img[^>]+(?:data-src|src)="([^"]+)"/i);
    const titleMatch = block.match(/<h[234][^>]*>([\s\S]*?)<\/h[23]>/i) || block.match(/alt="([^"]+)"/i);
    const imdbMatch = block.match(/badge-imdb[^>]*>([\d.]+)/i);

    const cover = imgMatch ? makeAbsolute(imgMatch[1], BASE_URL) : '';
    const title = cleanText(titleMatch ? titleMatch[1] : '');
    if (!title || !cover || cover.indexOf('data:image') === 0) continue;

    seen.add(itemUrl);
    const isSeries = itemUrl.indexOf('/dizi/') !== -1;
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
      rating: imdbMatch ? parseFloat(imdbMatch[1]) : undefined,
      isSeries: isSeries,
      type: isSeries ? 'series' : 'movie',
      badge: isSeries ? 'Dizi' : 'Film'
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

    // 1. Hero Carousel (12 slides with widescreen banners)
    const heroItems = [];
    const seenHero = new Set();
    const slideRegex = /<a[^>]*class="slide"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let sm;
    while ((sm = slideRegex.exec(html)) !== null) {
      const itemUrl = makeAbsolute(sm[1], BASE_URL);
      if (!itemUrl || seenHero.has(itemUrl)) continue;
      const block = sm[2];
      const bgMatch = block.match(/data-bg="([^"]+)"/i) || block.match(/background-image:\s*url\(['"]?([^'")]+)['"]?\)/i);
      const titleMatch = block.match(/class="slide-ad"[^>]*>([\s\S]*?)<\/span>/i)
        || block.match(/class="slide-title"[^>]*>([\s\S]*?)<\/div>/i)
        || block.match(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/i);
      const imdbMatch = block.match(/imdb-tag[^>]*>[^<]*<\/span>\s*([\d.]+)/i);

      const bg = bgMatch ? makeAbsolute(bgMatch[1], BASE_URL) : '';
      const title = cleanText(titleMatch ? titleMatch[1] : '')
        .replace(/^\s*IMDb\s*[\d.]+\s*/i, '')
        .replace(/\s*\b(19|20)\d{2}\b\s*$/, '')
        .trim();
      if (!bg || !title) continue;

      seenHero.add(itemUrl);
      const isSeries = itemUrl.indexOf('/dizi/') !== -1;
      heroItems.push({
        id: itemUrl,
        title: title,
        url: itemUrl,
        href: itemUrl,
        image: bg,
        poster: bg,
        coverUrl: bg,
        posterUrl: bg,
        backdrop: bg,
        rating: imdbMatch ? parseFloat(imdbMatch[1]) : undefined,
        isSeries: isSeries,
        type: isSeries ? 'series' : 'movie'
      });
    }

    if (heroItems.length > 0) {
      sections.push({
        id: 'stf-hero',
        title: 'Öne Çıkan Filmler & Diziler',
        style: 'hero',
        items: heroItems.slice(0, 6),
        viewAll: { mode: 'feed', feedId: 'movies' }
      });
    }

    // 2. Named sections split by section-head
    const parts = html.split(/class="section-head">/i).slice(1);
    let movies = [];
    let series = [];

    for (const part of parts) {
      const head = cleanText(part.slice(0, 120));
      const cards = parseCards(part);
      if (head.indexOf('Son Filmler') !== -1 && cards.length > 0) {
        movies = cards;
      } else if (head.indexOf('Son Diziler') !== -1 && cards.length > 0) {
        series = cards;
      }
    }

    if (movies.length === 0) {
      movies = parseCards(html).filter(it => !it.isSeries);
    }
    if (series.length === 0) {
      series = parseCards(html).filter(it => it.isSeries);
    }

    if (movies.length >= 10) {
      sections.push({
        id: 'stf-top10',
        title: 'Günün En Popüler 10 Filmi',
        style: 'top10',
        items: movies.slice(0, 10),
        viewAll: { mode: 'feed', feedId: 'movies' }
      });
    }

    if (movies.length > 0) {
      sections.push({
        id: 'stf-movies',
        title: 'Son Eklenen Filmler',
        style: 'poster',
        items: movies.slice(0, 24),
        viewAll: { mode: 'feed', feedId: 'movies' }
      });
    }

    if (series.length > 0) {
      sections.push({
        id: 'stf-series',
        title: 'Son Eklenen Diziler',
        style: 'poster',
        items: series.slice(0, 24),
        viewAll: { mode: 'feed', feedId: 'series' }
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
    const id = String(feedId || 'movies').toLowerCase();
    const p = Math.max(1, Number(page) || 1);
    const cat = (id.indexOf('series') !== -1 || id.indexOf('dizi') !== -1) ? 'dizi' : 'film';
    const url = p > 1 ? `${BASE_URL}/${cat}/page/${p}/` : `${BASE_URL}/${cat}/`;
    const html = await httpGet(url);
    const items = parseCards(html);
    return {
      feedId: feedId || 'movies',
      page: p,
      items: items.slice(0, 30),
      hasMore: items.length >= 15
    };
  } catch (_) {
    return { feedId: feedId || 'movies', page: Number(page) || 1, items: [], hasMore: false };
  }
}

/**
 * Search handler via instant stf_live_search JSON API (matches English & Turkish)
 */
async function searchResults(query) {
  try {
    const q = String(query || '').trim();
    if (!q) return [];

    const items = [];
    const seen = new Set();

    // 1. Instant JSON API (supports both English & Turkish queries)
    try {
      const apiUrl = `${BASE_URL}/wp-admin/admin-ajax.php?action=stf_live_search&keyword=${encodeURIComponent(q)}`;
      const raw = await httpGet(apiUrl, { 'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest' });
      if (raw && raw.charAt(0) === '{') {
        const data = JSON.parse(raw);
        for (const key of Object.keys(data)) {
          const entry = data[key];
          if (!entry || !entry.url || !entry.title) continue;
          const itemUrl = makeAbsolute(entry.url, BASE_URL);
          if (seen.has(itemUrl)) continue;
          seen.add(itemUrl);

          const cover = upgradeThumb(entry.img || '');
          const isSeries = itemUrl.indexOf('/dizi/') !== -1;
          const year = entry.extra && entry.extra.date ? parseInt(entry.extra.date, 10) : null;
          const rating = entry.extra && entry.extra.imdb ? parseFloat(entry.extra.imdb) : null;

          items.push({
            id: itemUrl,
            title: cleanText(entry.title),
            url: itemUrl,
            href: itemUrl,
            image: cover,
            poster: cover,
            coverUrl: cover,
            posterUrl: cover,
            backdrop: cover,
            year: year || undefined,
            rating: rating || undefined,
            isSeries: isSeries,
            type: isSeries ? 'series' : 'movie'
          });
        }
      }
    } catch (_) {}

    // 2. Fallback: HTML search page /?s=
    if (items.length === 0) {
      const html = await httpGet(`${BASE_URL}/?s=${encodeURIComponent(q)}`);
      for (const it of parseCards(html)) {
        if (!seen.has(it.url)) {
          seen.add(it.url);
          items.push(it);
        }
      }
    }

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
  const cleanUrl = makeAbsolute(raw, BASE_URL);

  try {
    const html = await httpGet(cleanUrl);
    const titleMatch = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)
      || html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i);
    const title = cleanText(titleMatch ? titleMatch[1] : '')
      .replace(/\s*\|\s*Set Film.*$/i, '')
      .trim() || 'SetFilmizle';

    const descMatch = html.match(/<meta[^>]+property="og:description"[^>]+content="([^"]+)"/i)
      || html.match(/<meta[^>]+name="description"[^>]+content="([^"]+)"/i);
    const desc = cleanText(descMatch ? descMatch[1] : '');

    const imgMatch = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i);
    const poster = imgMatch ? makeAbsolute(imgMatch[1], BASE_URL) : '';

    const yearMatch = html.match(/\((\d{4})\)/) || html.match(/\b(19\d\d|20\d\d)\b/);
    const year = yearMatch ? parseInt(yearMatch[1], 10) : null;
    const isSeries = cleanUrl.indexOf('/dizi/') !== -1;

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
      year: year || undefined,
      isSeries: isSeries,
      type: isSeries ? 'series' : 'movie',
      status: 'Available'
    };
  } catch (_) {
    return {
      id: cleanUrl,
      title: 'SetFilmizle',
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
  const cleanUrl = makeAbsolute(raw, BASE_URL);

  if (cleanUrl.indexOf('/dizi/') === -1) {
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

    const epRegex = /<a[^>]+href="(https?:\/\/[^"]*\/bolum\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = epRegex.exec(html)) !== null) {
      const epUrl = makeAbsolute(m[1], BASE_URL);
      if (seen.has(epUrl)) continue;
      seen.add(epUrl);

      const nums = epUrl.match(/(\d+)-sezon-(\d+)-bolum/i);
      const sNum = nums ? parseInt(nums[1], 10) : 1;
      const eNum = nums ? parseInt(nums[2], 10) : (episodes.length + 1);

      episodes.push({
        id: epUrl,
        title: `${sNum}. Sezon ${eNum}. Bölüm`,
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
 * Extract stream URL (Contract Version 3)
 * Returns SetPlay multi-audio HLS (English Original + Turkish Dub) with inlined WebVTT subtitles.
 */
async function extractStreamUrl(episode, lang) {
  const raw = (typeof episode === 'object' && episode !== null)
    ? (episode.url || episode.id || episode.href || '')
    : String(episode || '');
  const pageUrl = makeAbsolute(raw, BASE_URL);

  try {
    const html = await httpGet(pageUrl);
    if (!html) {
      return { url: '', streams: [], servers: [], subtitles: [], error: { message: 'Sayfa yüklenemedi.' } };
    }

    const nonceMatch = html.match(/nonces:\s*\{[^}]*video:\s*["']([^"']+)["']/i);
    const postIdMatch = html.match(/data-post-id=["'](\d+)["']/i);
    if (!nonceMatch || !postIdMatch) {
      return { url: '', streams: [], servers: [], subtitles: [], error: { message: 'SetFilmizle video kimliği bulunamadı.' } };
    }

    const nonce = nonceMatch[1];
    const postId = postIdMatch[1];

    const want = String(lang || 'sub').toLowerCase() === 'dub' ? 'dub' : 'sub';

    // Collect available source buttons and sort by requested language preference
    const buttons = [];
    const btnRegex = /<button[^>]*data-player-name=["']([^"']+)["'][^>]*data-part-key=["']([^"']*)["'][^>]*>/gi;
    let bm;
    while ((bm = btnRegex.exec(html)) !== null) {
      buttons.push({ name: bm[1], partKey: bm[2] || '' });
    }
    if (buttons.length === 0) {
      buttons.push({ name: 'SetPlay', partKey: '' });
    }
    buttons.sort((a, b) => {
      const ak = a.partKey.toLowerCase();
      const bk = b.partKey.toLowerCase();
      const prefKey = want === 'dub' ? 'dublaj' : 'altyazi';
      const aMatch = ak.indexOf(prefKey) !== -1 ? 0 : 1;
      const bMatch = bk.indexOf(prefKey) !== -1 ? 0 : 1;
      return aMatch - bMatch;
    });

    const iosHeaders = {
      'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
    };
    const resolvedList = [];
    let lastReason = '';

    for (const btn of buttons) {
      const body = `action=get_video_url&nonce=${encodeURIComponent(nonce)}&post_id=${postId}&player_name=${encodeURIComponent(btn.name)}&part_key=${encodeURIComponent(btn.partKey)}`;
      const ajaxText = await httpPost(`${BASE_URL}/wp-admin/admin-ajax.php`, body, {
        'Origin': BASE_URL,
        'Referer': pageUrl
      });
      if (!ajaxText) { lastReason = 'empty ajax response'; continue; }

      let parsed;
      try {
        parsed = typeof ajaxText === 'string' ? JSON.parse(ajaxText) : ajaxText;
      } catch (_) {
        lastReason = 'invalid ajax json';
        continue;
      }

      // Unwrap possible nested shapes returned by iOS fetchv2 bridges
      const streamObj = (parsed && parsed.data && parsed.data.stream)
        || (parsed && parsed.body && parsed.body.data && parsed.body.data.stream)
        || (parsed && parsed.json && parsed.json.data && parsed.json.data.stream)
        || (parsed && parsed.stream)
        || null;
      const rawBridgeUrl = streamObj && streamObj.url ? String(streamObj.url).replace(/\\\//g, '/') : '';
      const bridgeUrl = rawBridgeUrl ? makeAbsolute(rawBridgeUrl, BASE_URL) : '';
      if (!bridgeUrl) { lastReason = 'missing bridge url'; continue; }

      // Load SetPlay bridge with &nb2=1 to get the direct HLS manifest & WebVTT subtitles
      const nbUrl = bridgeUrl.indexOf('nb2=1') !== -1 ? bridgeUrl : `${bridgeUrl}${bridgeUrl.indexOf('?') !== -1 ? '&' : '?'}nb2=1`;
      const bridgeOrigin = getOrigin(bridgeUrl);
      const bridgeBase = bridgeUrl.replace(/\/[^\/?#]*(\?.*)?$/, '/');
      const nbHtml = await httpGet(nbUrl, { 'Referer': BASE_URL + '/', ...iosHeaders });
      if (!nbHtml) { lastReason = 'empty setplay bridge'; continue; }

      const srcMatch = nbHtml.match(/src:\s*["'](manifest\.php\?[^"']+)["']/i)
        || nbHtml.match(/src:\s*["'](https?:\/\/[^"']+\.m3u8[^"']*)["']/i);
      if (!srcMatch || !srcMatch[1]) { lastReason = 'manifest missing in bridge'; continue; }

      const hlsUrl = srcMatch[1].indexOf('http') === 0 ? srcMatch[1] : `${bridgeBase}${srcMatch[1]}`;
      const partLower = String(btn.partKey || '').toLowerCase();
      const isDub = partLower.indexOf('dublaj') !== -1;
      const isSub = partLower.indexOf('altyazi') !== -1;
      const serverLabel = isDub
        ? 'SetPlay · 1080p HLS (Türkçe Dublaj)'
        : (isSub ? 'SetPlay · 1080p HLS (Altyazılı)' : 'SetPlay · 1080p HLS (TR Dub / EN Original)');

      // Only inline subtitles for the primary (first) resolved stream
      const subtitles = [];
      if (resolvedList.length === 0) {
        const seenSubs = new Set();
        const subsJsonMatch = nbHtml.match(/subtitles:\s*(\[[\s\S]*?\])\s*,/);
        if (subsJsonMatch) {
          try {
            const rawSubs = JSON.parse(subsJsonMatch[1]);
            let totalBytes = 0;
            for (const s of rawSubs) {
              if (!s || !s.file || s.kind === 'thumbnails') continue;
              const subUrl = String(s.file);
              const dedupKey = `${s.lang || ''}:${s.forced ? '1' : '0'}`;
              if (seenSubs.has(dedupKey)) continue;
              seenSubs.add(dedupKey);

              const isTr = String(s.lang || '').toLowerCase().indexOf('tur') === 0;
              const label = s.forced
                ? `${s.label || 'Türkçe'} (Forced)`
                : (s.label || (isTr ? 'Türkçe' : 'English'));

              let content = '';
              if (totalBytes < 450000) {
                try {
                  const rawVtt = await httpGet(subUrl, { 'Referer': bridgeOrigin + '/' });
                  if (rawVtt && rawVtt.indexOf('-->') !== -1) {
                    let cleaned = String(rawVtt).replace(/^\uFEFF/, '').trim();
                    if (cleaned.indexOf('WEBVTT') !== 0) cleaned = 'WEBVTT\n\n' + cleaned;
                    if (cleaned.length <= 220000) {
                      content = cleaned;
                      totalBytes += cleaned.length;
                    }
                  }
                } catch (_) {}
              }

              subtitles.push({
                id: subUrl,
                url: subUrl,
                file: subUrl,
                label: label,
                language: isTr ? 'tr' : 'en',
                lang: isTr ? 'tr' : 'en',
                kind: 'captions',
                default: isTr && !s.forced,
                content: content || undefined,
                format: 'vtt',
                headers: {
                  'User-Agent': iosHeaders['User-Agent'],
                  'Referer': bridgeOrigin + '/'
                }
              });
            }
          } catch (_) {}
        }
      }

      const headers = {
        'User-Agent': iosHeaders['User-Agent'],
        'Referer': bridgeOrigin + '/'
      };

      resolvedList.push({
        hlsUrl,
        headers,
        subtitles,
        lang: isDub ? 'dub' : (isSub ? 'sub' : want),
        name: isDub ? 'SetPlay (Dublaj)' : (isSub ? 'SetPlay (Altyazılı)' : 'SetPlay (Dual Audio)'),
        label: serverLabel
      });
    }

    if (resolvedList.length > 0) {
      const primary = resolvedList[0];
      return {
        url: primary.hlsUrl,
        streamUrl: primary.hlsUrl,
        streamType: 'hls',
        format: 'hls',
        lang: primary.lang,
        quality: '1080p',
        defaultQuality: '1080p',
        headers: primary.headers,
        streams: resolvedList.reduce((acc, r) => {
          acc.push(r.label, r.hlsUrl);
          return acc;
        }, []),
        servers: resolvedList.map(r => ({
          name: r.name,
          label: r.label,
          url: r.hlsUrl,
          streamType: 'hls',
          lang: r.lang,
          quality: '1080p',
          headers: r.headers
        })),
        subtitles: primary.subtitles
      };
    }

    return {
      url: '',
      streams: [],
      servers: [],
      subtitles: [],
      error: { message: `SetFilmizle: Oynatılabilir kaynak bulunamadı (${lastReason || 'unknown'}).` }
    };
  } catch (err) {
    return {
      url: '',
      streams: [],
      servers: [],
      subtitles: [],
      error: { message: err ? err.message : 'SetFilmizle stream extraction failed' }
    };
  }
}

async function extractSubtitles(episodeUrl) {
  try {
    const stream = await extractStreamUrl(episodeUrl);
    return stream.subtitles || [];
  } catch (_) {
    return [];
  }
}

// Module Exports
globalThis.searchResults = searchResults;
globalThis.extractDetails = extractDetails;
globalThis.extractEpisodes = extractEpisodes;
globalThis.extractStreamUrl = extractStreamUrl;
globalThis.extractSubtitles = extractSubtitles;
globalThis.discoveryHome = discoveryHome;
globalThis.discoveryFeed = discoveryFeed;

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    searchResults,
    extractDetails,
    extractEpisodes,
    extractStreamUrl,
    extractSubtitles,
    discoveryHome,
    discoveryFeed
  };
}
