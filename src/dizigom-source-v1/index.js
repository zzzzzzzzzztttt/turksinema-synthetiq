/**
 * Dizigom Source Module - Synthetiq Player
 * Target: Dizigom / DiziBox (https://ddizibox2.live)
 * Contract Version 3 | contentType: video
 * Features:
 *   - Comprehensive catalog search (/ara?q= + /ara/oneri) for Movies, TV Series & Asian Dramas
 *   - Accurate relevance ranking (e.g. "The Mentalist", "Pulp Fiction", "Mr. Queen")
 *   - Multi-season series episode parser
 *   - Native HLS stream extraction with inlined WebVTT subtitles
 */

const BASE_URL = 'https://ddizibox2.live';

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
    .trim();
}

function makeAbsolute(path, base = BASE_URL) {
  if (!path) return '';
  const trimmed = String(path).trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('//')) return 'https:' + trimmed;
  const cleanBase = base.replace(/\/+$/, '');
  return trimmed.startsWith('/') ? cleanBase + trimmed : cleanBase + '/' + trimmed;
}

/**
 * Universal HTTP GET supporting iOS Synthetiq fetchv2 and standard fetch
 */
async function httpGet(url, customHeaders = {}) {
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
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

  if (!res) return '';

  // 1. Check res.body (string from fetchv2 or custom shim)
  if (typeof res.body === 'string' && res.body) return res.body;

  // 2. Check res.text() (standard fetch Response in Node / Web)
  if (typeof res.text === 'function') {
    try {
      const t = await res.text();
      if (typeof t === 'string' && t) return t;
    } catch (_) {}
  }

  // 3. Check res.json (Synthetiq native fetchv2 JSON property)
  if (res.json != null) {
    try {
      const v = typeof res.json === 'function' ? await res.json() : res.json;
      if (v != null) return typeof v === 'string' ? v : JSON.stringify(v);
    } catch (_) {}
  }

  return '';
}

function parseDizigomCards(html) {
  const items = [];
  const seen = new Set();
  const blockRegex = /<(?:article|div|li)[^>]*class="[^"]*(?:card|item|poster|relative)[^"]*"[^>]*>([\s\S]*?)<\/(?:article|div|li)>/gi;
  let m;
  while ((m = blockRegex.exec(html)) !== null) {
    const block = m[1];
    const linkMatch = block.match(/href="([^"]*(?:\/film\/|\/dizi\/)[^"]*)"/i);
    if (!linkMatch) continue;
    const rawUrl = linkMatch[1];
    if (rawUrl.includes('/sezon-') || rawUrl.includes('/bolum-') || rawUrl.includes('/kategori/') || rawUrl.includes('/oyuncu/')) continue;
    const itemUrl = makeAbsolute(rawUrl);
    if (seen.has(itemUrl)) continue;

    const imgMatch = block.match(/<img[^>]+(?:src|data-src)="([^"]+)"/i);
    const titleMatch = block.match(/alt="([^"]+?)(?:\s*(?:Film|Dizi)\s*izle)?"/i) ||
                       block.match(/<(?:h2|h3|h4|span|p)[^>]*class="[^"]*(?:title|name|font-semibold)[^"]*"[^>]*>([\s\S]*?)<\//i);

    if (imgMatch && titleMatch) {
      seen.add(itemUrl);
      const title = cleanText(titleMatch[1]);
      const cover = makeAbsolute(imgMatch[1]);
      const isSeries = itemUrl.includes('/dizi/');
      items.push({
        id: itemUrl,
        title: title,
        url: itemUrl,
        href: itemUrl,
        image: cover,
        poster: cover,
        coverUrl: cover,
        backdrop: cover,
        isSeries: isSeries,
        type: isSeries ? 'tv' : 'movie',
        badge: isSeries ? 'Dizi' : 'Film'
      });
    }
  }

  if (items.length === 0) {
    const cardRegex = /<a[^>]+href="([^"]*(?:\/film\/|\/dizi\/)[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
    let cm;
    while ((cm = cardRegex.exec(html)) !== null) {
      const rawUrl = cm[1];
      if (rawUrl.includes('/sezon-') || rawUrl.includes('/bolum-') || rawUrl.includes('/kategori/') || rawUrl.includes('/oyuncu/')) continue;
      const itemUrl = makeAbsolute(rawUrl);
      if (seen.has(itemUrl)) continue;

      const block = cm[2];
      const imgMatch = block.match(/(?:src|data-src)="([^"]+)"/i);
      const titleMatch = block.match(/alt="([^"]+)"/i) || block.match(/<(?:h2|h3|h4|span|div|p)[^>]*>([\s\S]*?)<\//i);
      if (imgMatch) {
        seen.add(itemUrl);
        const title = titleMatch ? cleanText(titleMatch[1]) : itemUrl.split('/').filter(Boolean).pop();
        const cover = makeAbsolute(imgMatch[1]);
        const isSeries = itemUrl.includes('/dizi/');
        items.push({
          id: itemUrl,
          title,
          url: itemUrl,
          href: itemUrl,
          image: cover,
          poster: cover,
          coverUrl: cover,
          backdrop: cover,
          isSeries,
          type: isSeries ? 'tv' : 'movie',
          badge: isSeries ? 'Dizi' : 'Film'
        });
      }
    }
  }
  return items;
}

/**
 * Search results handler
 * Combines full catalog search page and instant autocomplete API for maximum coverage
 */
async function searchResults(query) {
  try {
    const q = String(query || '').trim();
    if (!q) return [];

    // 1. Query full search results page
    const searchUrl = `${BASE_URL}/ara?q=${encodeURIComponent(q)}`;
    const html = await httpGet(searchUrl);
    const htmlItems = parseDizigomCards(html);

    // 2. Also query autocomplete suggestions API
    let oneriItems = [];
    try {
      const oneriUrl = `${BASE_URL}/ara/oneri?q=${encodeURIComponent(q)}`;
      const oneriText = await httpGet(oneriUrl, {
        'Accept': 'application/json, text/plain, */*',
        'X-Requested-With': 'XMLHttpRequest'
      });
      if (oneriText) {
        const json = JSON.parse(oneriText);
        const list = [
          ...(Array.isArray(json.series) ? json.series : []),
          ...(Array.isArray(json.movies) ? json.movies : [])
        ];
        for (const item of list) {
          if (!item.url || !item.title) continue;
          const isSeries = item.type === 'series' || item.url.includes('/dizi/');
          const itemUrl = makeAbsolute(item.url);
          const poster = item.poster ? makeAbsolute(item.poster) : '';
          oneriItems.push({
            id: itemUrl,
            title: cleanText(item.title),
            url: itemUrl,
            href: itemUrl,
            image: poster,
            poster: poster,
            coverUrl: poster,
            isSeries: isSeries,
            type: isSeries ? 'series' : 'movie'
          });
        }
      }
    } catch (_) {}

    // Combine and deduplicate
    const seen = new Set();
    const combined = [];
    for (const item of [...htmlItems, ...oneriItems]) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      combined.push(item);
    }

    if (combined.length === 0) return [];

    // Score by query relevance so exact matches (e.g. "The Mentalist", "Pulp Fiction") rank first
    const qLower = q.toLowerCase();
    const qWords = qLower.split(/\s+/).filter(w => w.length > 1);

    combined.sort((a, b) => {
      const aTitle = String(a.title || '').toLowerCase();
      const bTitle = String(b.title || '').toLowerCase();
      let aScore = 0;
      let bScore = 0;
      if (aTitle === qLower) aScore += 1000;
      if (bTitle === qLower) bScore += 1000;
      if (aTitle.startsWith(qLower)) aScore += 500;
      if (bTitle.startsWith(qLower)) bScore += 500;
      if (aTitle.includes(qLower)) aScore += 250;
      if (bTitle.includes(qLower)) bScore += 250;
      for (const w of qWords) {
        if (aTitle.includes(w)) aScore += 50;
        if (bTitle.includes(w)) bScore += 50;
      }
      return bScore - aScore;
    });

    return combined.slice(0, 40);
  } catch (err) {
    return [];
  }
}

/**
 * Extract item details
 */
async function extractDetails(targetUrl) {
  try {
    const html = await httpGet(targetUrl);
    const titleMatch = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const title = titleMatch ? cleanText(titleMatch[1]) : 'Dizi / Film';

    const descMatch = html.match(/<meta[^>]+name="description"[^>]+content="([^"]*)"/i) ||
                      html.match(/<div[^>]+class="[^"]*(?:description|synopsis|summary|storyline)[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const description = descMatch ? cleanText(descMatch[1]) : '';

    const imgMatch = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i) ||
                     html.match(/<img[^>]+class="[^"]*poster[^"]*"[^>]+src="([^"]+)"/i);
    const poster = imgMatch ? makeAbsolute(imgMatch[1]) : '';

    return {
      id: targetUrl,
      title: title,
      url: targetUrl,
      href: targetUrl,
      image: poster,
      poster: poster,
      coverUrl: poster,
      description: description,
      plot: description
    };
  } catch (err) {
    return {
      id: targetUrl,
      title: 'Dizi / Film',
      url: targetUrl,
      href: targetUrl,
      image: '',
      poster: '',
      coverUrl: '',
      description: '',
      plot: ''
    };
  }
}

function parseEpisodesFromHtml(html, defaultSeason = 1) {
  const episodes = [];
  const regex = /<a\s+href="([^"]*\/sezon-(\d+)\/bolum-(\d+))"[^>]*class="group">([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = regex.exec(html)) !== null) {
    const url = makeAbsolute(m[1]);
    const season = parseInt(m[2], 10) || defaultSeason;
    const episode = parseInt(m[3], 10);
    const body = m[4];
    const nameMatch = body.match(/font-semibold[^>]*>([^<]+)<\/p>/i);
    const title = nameMatch ? cleanText(nameMatch[1]) : `Bölüm ${episode}`;
    const imgMatch = body.match(/<img[^>]+src="([^"]+)"/i);
    const still = imgMatch ? makeAbsolute(imgMatch[1]) : '';

    episodes.push({
      id: url,
      title: `${season}. Sezon ${episode}. Bölüm: ${title}`,
      seasonNumber: season,
      episodeNumber: episode,
      season: season,
      episode: episode,
      url: url,
      href: url,
      image: still
    });
  }
  return episodes;
}

/**
 * Extract episodes handler
 */
async function extractEpisodes(targetUrl) {
  try {
    const isMovie = targetUrl.includes('/film/');
    if (isMovie) {
      return [{
        id: targetUrl,
        title: 'Full Movie',
        seasonNumber: 1,
        episodeNumber: 1,
        season: 1,
        episode: 1,
        url: targetUrl,
        href: targetUrl
      }];
    }

    const html = await httpGet(targetUrl);
    let allEpisodes = parseEpisodesFromHtml(html, 1);

    // Look for additional seasons in navigation: ?sezon=2#bolumler, ?sezon=3#bolumler, etc.
    const seasonMatches = [...html.matchAll(/[?&]sezon=(\d+)/gi)];
    const additionalSeasons = new Set();
    for (const sm of seasonMatches) {
      const sNum = parseInt(sm[1], 10);
      if (sNum > 1) additionalSeasons.add(sNum);
    }

    if (additionalSeasons.size > 0) {
      const sortedSeasons = Array.from(additionalSeasons).sort((a, b) => a - b);
      for (const sNum of sortedSeasons) {
        try {
          const sUrl = targetUrl.includes('?') ? `${targetUrl}&sezon=${sNum}` : `${targetUrl}?sezon=${sNum}`;
          const sHtml = await httpGet(sUrl);
          const sEps = parseEpisodesFromHtml(sHtml, sNum);
          allEpisodes.push(...sEps);
        } catch (_) {}
      }
    }

    if (!allEpisodes.length) {
      allEpisodes.push({
        id: targetUrl,
        title: '1. Bölüm',
        seasonNumber: 1,
        episodeNumber: 1,
        season: 1,
        episode: 1,
        url: targetUrl,
        href: targetUrl
      });
    }

    allEpisodes.sort((a, b) => (a.seasonNumber - b.seasonNumber) || (a.episodeNumber - b.episodeNumber));
    return allEpisodes;
  } catch (err) {
    return [{
      id: targetUrl,
      title: '1. Bölüm',
      seasonNumber: 1,
      episodeNumber: 1,
      season: 1,
      episode: 1,
      url: targetUrl,
      href: targetUrl
    }];
  }
}

/**
 * Extract video stream handler
 */
async function extractStreamUrl(pageUrl, lang) {
  try {
    const want = String(lang || 'sub').trim().toLowerCase() === 'dub' ? 'dub' : 'sub';
    const html = await httpGet(pageUrl);

    // Find data-pv
    const pvMatch = html.match(/data-pv=["']([^"']+)["']/i);
    if (!pvMatch) {
      if (html.includes('data-player-type="none"')) {
        throw new Error('Video kaynağı henüz eklenmemiş.');
      }
      throw new Error('data-pv not found on page');
    }
    const slug = pvMatch[1];

    // Find base domain for pilavyer from script src
    const scriptMatch = html.match(/<script[^>]+src=["'](https?:\/\/[^\/]*pilavyer[^\/]*)\/assets\/js\/core\.js/i) ||
                        html.match(/<script[^>]+src=["'](https?:\/\/[^"']*)\/assets\/js\/core\.js/i);
    const pilavyerBase = scriptMatch ? scriptMatch[1] : 'https://play2.pilavyerplay.top';

    const sUrl = `${pilavyerBase}/assets/js/s.php?s=${slug}`;
    const sText = await httpGet(sUrl, { 'Referer': BASE_URL + '/' });

    // Parse player configuration
    const playerMatch = sText.match(/window\.__PLAYER__\s*=\s*(\{[\s\S]*?\});/);
    if (!playerMatch) throw new Error('window.__PLAYER__ not found in player HTML');

    const config = JSON.parse(playerMatch[1]);
    const streamUrl = String(config.stream || '').replace(/\\u0026/g, '&');
    if (!streamUrl) throw new Error('Stream URL missing in player configuration');

    // Fetch and inline subtitles so iOS AVPlayer doesn't fail with 403
    const subtitles = [];
    if (Array.isArray(config.subs)) {
      for (const s of config.subs) {
        if (!s.src) continue;
        const subUrl = String(s.src).replace(/\\u0026/g, '&');
        const subLabel = s.label || 'Türkçe Altyazı';
        let vttContent = '';
        try {
          vttContent = await httpGet(subUrl, { 'Referer': `${pilavyerBase}/` });
        } catch (_) {}

        subtitles.push({
          url: subUrl,
          label: subLabel,
          language: s.lang || 'tr',
          format: 'vtt',
          isDefault: s.default === 1 || subtitles.length === 0,
          content: vttContent
        });
      }
    }

    const defaultQuality = '1080p';
    const streamLabel = (want === 'dub' ? 'dub ' : 'sub ') + defaultQuality;

    return {
      url: streamUrl,
      streams: [streamLabel, streamUrl, 'Auto ' + defaultQuality, streamUrl],
      streamType: 'hls',
      lang: want,
      quality: defaultQuality,
      defaultQuality: defaultQuality,
      qualities: [{
        label: defaultQuality,
        url: streamUrl,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Referer': BASE_URL + '/'
        }
      }],
      servers: [{
        name: 'Pilavyer HLS',
        label: 'Dizigom · HLS (Çift Ses & Türkçe Altyazı)',
        audioLanguage: 'tr',
        audioLanguages: ['tr', 'en'],
        qualities: [{
          label: 'Auto (1080p HLS)',
          url: streamUrl,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            'Referer': BASE_URL + '/'
          }
        }],
        subtitles: subtitles
      }],
      subtitles: subtitles,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': BASE_URL + '/'
      }
    };
  } catch (err) {
    return {
      streams: [],
      subtitles: [],
      error: { message: err ? err.message : 'Dizigom stream extraction failed' }
    };
  }
}

/**
 * Dedicated Subtitles extractor
 */
async function extractSubtitles(episodeUrl) {
  try {
    const stream = await extractStreamUrl(episodeUrl);
    return stream.subtitles || [];
  } catch (_) {
    return [];
  }
}

/**
 * Discovery Home handler
 */
async function discoveryHome() {
  try {
    const html = await httpGet(BASE_URL + '/');
    const items = parseDizigomCards(html);
    const sections = [];
    if (items.length > 0) {
      sections.push({
        id: 'dizigom-hero',
        title: 'Öne Çıkan Popüler Diziler',
        style: 'hero',
        items: items.slice(0, 6),
        viewAll: { mode: 'feed', feedId: 'hero' }
      });

      if (items.length >= 10) {
        sections.push({
          id: 'dizigom-top10',
          title: 'En Popüler 10 Dizi',
          style: 'top10',
          items: items.slice(0, 10),
          viewAll: { mode: 'feed', feedId: 'top10' }
        });
      }

      sections.push({
        id: 'dizigom-latest',
        title: 'Trend Yabancı Diziler',
        style: 'poster',
        items: items.slice(0, 30),
        viewAll: { mode: 'feed', feedId: 'latest' }
      });
    }
    return { sections };
  } catch (err) {
    return { sections: [] };
  }
}

/**
 * Discovery Feed handler
 */
async function discoveryFeed(feedId, page = 1) {
  try {
    const home = await discoveryHome();
    const sections = Array.isArray(home && home.sections) ? home.sections : [];
    const id = String(feedId || '').toLowerCase();
    const section = sections.find(s => s.id === id || s.id.includes(id)) || sections[0];
    const items = section ? section.items : [];
    return {
      items: items,
      page: Number(page) || 1,
      hasMore: false
    };
  } catch (err) {
    return { items: [], page: 1, hasMore: false };
  }
}

globalThis.searchResults = searchResults;
globalThis.extractDetails = extractDetails;
globalThis.extractEpisodes = extractEpisodes;
globalThis.extractStreamUrl = extractStreamUrl;
globalThis.extractSubtitles = extractSubtitles;
globalThis.discoveryHome = discoveryHome;
globalThis.discoveryFeed = discoveryFeed;
