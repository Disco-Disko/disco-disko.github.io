// Checks the site before it is published, so a broken page never goes live:
//   - every page has a title, a description, its own address as canonical, and the right language on <html>
//   - every English page has its Danish one under /da/ (and the other way round), and the two point at each other
//   - every image has an alt text; every link, picture and clip points at a file that exists, and every #place at a
//     place that exists on the page it leads to
//   - links on Danish pages stay in Danish; no leftover placeholders
//   - sitemap.xml lists every page (except 404.html and pages marked noindex) and nothing that is missing
// Prints each problem with its file and exits 1 if there are any. Dependency-free.
// Run: npm run site (it ends with this), or node site/.github/scripts/check.js; the publish workflow runs it too
const fs = require('fs'), path = require('path');
const site = path.resolve(__dirname, '..', '..'), HOME = 'https://discodisko.com';
const problems = [], say = (page, msg) => problems.push(`${page}: ${msg}`);

const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.name.startsWith('.') ? [] : e.isDirectory() ? files(path.join(dir, e.name)) : /\.html$/.test(e.name) ? [path.join(dir, e.name)] : []);
const pages = new Map(files(site).map(f => ['/' + path.relative(site, f).replace(/\\/g, '/').replace(/(^|\/)index\.html$/, '$1'), fs.readFileSync(f, 'utf8')]));
const listed = [...fs.readFileSync(path.join(site, 'sitemap.xml'), 'utf8').matchAll(/<loc>https:\/\/discodisko\.com([^<]*)<\/loc>/g)].map(m => m[1]);
const get = (html, re) => (html.match(re) || [])[1];

for (const [page, html] of pages) {
  const single = page === '/404.html', danish = page.startsWith('/da/'), en = danish ? page.slice(3) : page;
  if (!/<title>[^<]+<\/title>/.test(html)) say(page, 'no <title>');
  if (!get(html, /<meta name="description" content="([^"]+)"/)) say(page, 'no meta description');
  if (get(html, /<html lang="(\w+)"/) !== (danish ? 'da' : 'en')) say(page, 'the wrong language on <html>');
  if (!single) {
    if (get(html, /<link rel="canonical" href="([^"]+)"/) !== HOME + page) say(page, 'canonical is not its own address');
    if (!pages.has(danish ? en : '/da' + page)) say(page, 'has no page in the other language');
    for (const [lang, to] of [['en', en], ['da', '/da' + en]]) if (!html.includes(`hreflang="${lang}" href="${HOME}${to}"`)) say(page, `does not point at its ${lang} page`);
    if (!/<meta name="robots" content="noindex">/.test(html) && !listed.includes(page)) say(page, 'not in sitemap.xml');
  }
  for (const m of html.matchAll(/<img\b[^>]*>/g)) if (!/\balt="/.test(m[0])) say(page, `image without alt text: ${m[0].slice(0, 80)}`);
  for (const m of html.matchAll(/<(\w+)\b[^>]*?\b(?:href|src|poster)="([^"]*)"[^>]*>/g)) {
    const [tag, , ref] = m; if (/^(https?:|mailto:|data:)/.test(ref)) continue;
    const [to, place] = ref.split('?')[0].split('#'), target = to === '' ? page : to;
    if (!target.startsWith('/')) { say(page, `link is not from the root: ${ref}`); continue; }
    const f = path.join(site, target);
    if (!pages.has(target) && !(fs.existsSync(f) && fs.statSync(f).isFile())) { say(page, `leads nowhere: ${ref}`); continue; }
    if (place && pages.has(target) && !pages.get(target).includes(`id="${place}"`)) say(page, `no such place on the page: ${ref}`);
    if (danish && m[1] === 'a' && pages.has(target) && !target.startsWith('/da/') && !/data-switch/.test(tag)) say(page, `leaves the Danish pages: ${ref}`);
  }
  for (const m of html.matchAll(/\bundefined\b|\[object |\{\{|\$[12]\b|TODO|FIXME/g)) say(page, `leftover "${m[0]}"`);
}
for (const url of listed) if (!pages.has(url)) say('sitemap.xml', `lists a missing page: ${url}`);

if (problems.length) { console.error(problems.join('\n')); console.error(`\n${problems.length} problem(s)`); process.exit(1); }
console.log(`check: ${pages.size} pages, no problems`);
