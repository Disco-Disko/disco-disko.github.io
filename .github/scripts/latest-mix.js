// Puts the newest long video from the Disco Disko Lo-Fi channel on the front page and the music page, in both languages:
// the title, length and date, the id the play button uses, the YouTube link and the VideoObject in <head>. It also hides
// the series that have no videos yet. Reads the channel's public RSS feed (no API key, no login) and each candidate's
// watch page for its length; Shorts (under 10 minutes) are skipped.
//
// The GitHub workflow next to it (../workflows/publish.yml) runs this twice a day and on every push,
// then publishes the result to GitHub Pages, so the live site shows the newest mix without anyone
// editing anything. The committed pages keep the mix in
// web/site.mjs; change it there now and then if you want the source to follow.
//
// If YouTube cannot be read, the script warns and leaves the page as it is (exit 0), so a hiccup at
// YouTube never blocks publishing the site. A page without the marks this script looks for is a real error (exit 1).
const fs = require('fs'), path = require('path');
const site = path.resolve(__dirname, '..', '..');
const PAGES = ['index.html', 'da/index.html', 'music/index.html', 'da/music/index.html'].map(f => path.join(site, f));
const CHANNEL = 'UCWFw37sGpf1qx16s32rHmuQ', MIN_SECONDS = 600;

const get = async (url) => { const r = await fetch(url, { headers: { 'accept-language': 'en' } }); if (!r.ok) throw new Error(url + ' ' + r.status); return r.text(); };
const unxml = s => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const MONTHS = { en: ['January','February','March','April','May','June','July','August','September','October','November','December'],
                 da: ['januar','februar','marts','april','maj','juni','juli','august','september','oktober','november','december'] };

// How long a video is, in seconds, and whether it is live or upcoming. YouTube's own player endpoint
// answers from anywhere (GitHub's servers included) without a key; the watch page is the fallback.
// If neither answers, a Short is told apart by its address: youtube.com/shorts/<id> redirects to
// watch?v=<id> for an ordinary video and stays put for a Short; the length is then unknown (0).
// With a key for the YouTube Data API (repository secret YT_API_KEY, see the README), the official API
// answers reliably from GitHub's servers. Without one, the watch page is read as a browser would; from
// server addresses YouTube often leaves the length out of it, and the page then keeps the length it has.
async function details(id) {
  const key = process.env.YT_API_KEY;
  if (key) {
    try {
      const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=contentDetails,snippet&id=${id}&key=${encodeURIComponent(key)}`);
      const j = await r.json(), item = (j.items || [])[0];
      if (!r.ok) throw new Error((j.error && j.error.message) || r.status);
      if (!item) throw new Error('video not in the answer');
      const t = item.contentDetails.duration.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) || [];
      const secs = (+t[1] || 0) * 86400 + (+t[2] || 0) * 3600 + (+t[3] || 0) * 60 + (+t[4] || 0);
      return { secs, live: item.snippet.liveBroadcastContent !== 'none', known: true };
    } catch (e) { console.warn(`latest-mix: YouTube Data API failed for ${id}: ${e.message}`); }
  }
  try {
    const page = await get(`https://www.youtube.com/watch?v=${id}`);
    const secs = +((page.match(/"lengthSeconds":"(\d+)"/) || [])[1] || 0);
    if (secs > 0) return { secs, live: /"isLiveNow":true/.test(page) || /"isUpcoming":true/.test(page), known: true };
  } catch (e) { /* fall through */ }
  const r = await fetch(`https://www.youtube.com/shorts/${id}`, { redirect: 'manual' });
  const isShort = r.status === 200;
  return { secs: 0, live: false, known: false, isShort };
}

async function newestMix() {
  const feed = await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL}`);
  const entries = [...feed.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(m => m[1]);
  if (!entries.length) throw new Error('no videos in the feed');
  for (const e of entries) {
    const id = e.match(/<yt:videoId>([^<]+)/)[1];
    const { secs, live, known, isShort } = await details(id);
    if (live || (known ? secs < MIN_SECONDS : isShort)) continue;
    if (!known) console.warn(`latest-mix: length of ${id} unknown`);
    const desc = unxml((e.match(/<media:description>([\s\S]*?)<\/media:description>/) || [, ''])[1]).split('\n')[0].trim();
    return { id, secs, desc,
      title: unxml(e.match(/<title>([^<]*)/)[1]),
      published: e.match(/<published>([^<]+)/)[1],
      thumb: (e.match(/<media:thumbnail url="([^"]+)"/) || [, `https://i.ytimg.com/vi/${id}/hqdefault.jpg`])[1] };
  }
  throw new Error('no video of 10 minutes or more in the feed');
}

// A series on the page (data-feed="playlist_id=…") is only shown when its public feed has a video in it, so nobody is sent
// to an empty playlist. A feed that cannot be read leaves that part of the page as it is.
async function showFilled() {
  const html = new Map(PAGES.map(p => [p, fs.readFileSync(p, 'utf8')]));
  for (const feed of new Set([...html.values()].flatMap(h => [...h.matchAll(/data-feed="([^"]+)"/g)].map(m => m[1])))) {
    let n;
    try { n = (await get('https://www.youtube.com/feeds/videos.xml?' + feed)).split('<entry>').length - 1; }
    catch (e) { console.warn(`latest-mix: ${feed} could not be read (${e.message}); left as it is`); continue; }
    for (const [p, h] of html) { const shown = h.split(`data-feed="${feed}" hidden`).join(`data-feed="${feed}"`); html.set(p, n ? shown : shown.split(`data-feed="${feed}"`).join(`data-feed="${feed}" hidden`)); }
    console.log(`${feed}: ${n} video(s), ${n ? 'shown' : 'hidden'}`);
  }
  for (const [p, h] of html) fs.writeFileSync(p, h);
}

(async () => {
  await showFilled();
  let mix;
  try { mix = await newestMix(); }
  catch (e) { console.warn(`latest-mix: YouTube could not be read (${e.message}); the page keeps the mix it has`); return; }

  // "Rainy Night in Old Town 🌧️ 2 Hours of Lofi Hip Hop & Rain Sounds | Study · Sleep · Relax" -> the part before " | "
  const short = mix.title.split(' | ')[0].trim();
  const d = new Date(mix.published);
  const h = Math.floor(mix.secs / 3600), m = Math.round((mix.secs % 3600) / 60);
  const len = { en: h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`, da: h ? `${h} t${m ? ` ${m} min` : ''}` : `${m} min` };
  const date = { en: `${d.getUTCDate()} ${MONTHS.en[d.getUTCMonth()]} ${d.getUTCFullYear()}`, da: `${d.getUTCDate()}. ${MONTHS.da[d.getUTCMonth()]} ${d.getUTCFullYear()}` };
  const meta = { en: mix.secs ? `${len.en} · ${date.en}` : date.en, da: mix.secs ? `${len.da} · ${date.da}` : date.da };
  const iso = mix.secs ? `PT${h ? h + 'H' : ''}${m ? m + 'M' : ''}` : undefined;

  const before = (fs.readFileSync(path.join(site, 'music', 'index.html'), 'utf8').match(/data-mix="([^"]*)"/) || [])[1];
  if (!mix.secs && before === mix.id) {   // same mix as the page already has, and its length is in there: keep the page
    console.log(`latest mix: ${mix.id} "${short}" unchanged; the length could not be read, so the pages are left as they are`);
    return;
  }
  const watch = `https://www.youtube.com/watch?v=${mix.id}`;
  const ld = { '@context': 'https://schema.org', '@type': 'VideoObject', name: mix.title, description: mix.desc || short,
    thumbnailUrl: [`https://i.ytimg.com/vi/${mix.id}/maxresdefault.jpg`], uploadDate: mix.published, duration: iso,
    url: watch, embedUrl: `https://www.youtube-nocookie.com/embed/${mix.id}`,
    publisher: { '@type': 'Organization', name: 'Disco Disko', url: 'https://discodisko.com/' },
    isPartOf: { '@type': 'CreativeWorkSeries', name: 'Disco Disko Lo-Fi', url: 'https://www.youtube.com/@DiscoDiskoLoFi' } };
  for (const p of PAGES) {
    let html = fs.readFileSync(p, 'utf8'), n = 0; const lang = /<html lang="da"/.test(html) ? 'da' : 'en';
    // every replacement is a function, so nothing in a title or description is read as a "$1" group reference
    const sub = (re, fn) => { html = html.replace(re, (...a) => { n++; return fn(...a); }); };
    sub(/(<a data-mix-title href=")[^"]*("[^>]*>)[^<]*(<\/a>)/g, (_, a, b, c) => `${a}${watch}${b}${esc(short)}${c}`);
    sub(/(<span data-mix-meta>)[^<]*(<\/span>)/g, (_, a, b) => `${a}${meta[lang]}${b}`);
    sub(/(data-mix=")[^"]*(")/g, (_, a, b) => `${a}${mix.id}${b}`);
    sub(/(<a class="[^"]*" data-mix-watch href=")[^"]*(")/g, (_, a, b) => `${a}${watch}${b}`);
    sub(/(<script type="application\/ld\+json" data-mix-ld>)[\s\S]*?(<\/script>)/, (_, a, b) => a + JSON.stringify(ld).replace(/<\//g, '<\\/') + b);
    const want = /music/.test(path.relative(site, p)) ? 5 : 1;
    if (n !== want) { console.error(`latest-mix: expected ${want} marks in ${path.relative(site, p)}, found ${n}`); process.exit(1); }
    fs.writeFileSync(p, html);
  }

  if (before !== mix.id) {   // a new mix: these pages changed, say so in the sitemap
    const sm = path.join(site, 'sitemap.xml'), today = new Date().toISOString().slice(0, 10);
    fs.writeFileSync(sm, fs.readFileSync(sm, 'utf8').replace(/(<loc>https:\/\/discodisko\.com(?:\/da)?\/(?:music\/)?<\/loc><lastmod>)[^<]+/g, `$1${today}`));
  }
  console.log(`latest mix: ${mix.id} "${short}" (${meta.en})${before === mix.id ? ', unchanged' : ' (new, was ' + before + ')'}`);
})().catch(e => { console.error(e.message); process.exit(1); });
