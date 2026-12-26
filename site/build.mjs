// Generates the static public pages into public/. Run: npm run build
// The output is committed so the existing deploy workflow needs no build step;
// `npm test` fails if public/ is out of date with these sources.
import { applyBuilt } from './lib/live.mjs';
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import home from './pages/home.mjs';
import { about, faith, history, churchesPage } from './pages/about.mjs';
import { meetingsPage } from './pages/meetings.mjs';
import { activitiesPage } from './pages/activities.mjs';
import { noticesPage, documentPage, covidPage } from './pages/notices.mjs';
import { contactPage } from './pages/contact.mjs';
import { creditsPage, privacyPage, loginPage, attendanceLinkPage, notFoundPage } from './pages/misc.mjs';
import { editIndex, newsIndex } from './pages/edit.mjs';
import { memberIndex } from './pages/members.mjs';
import { uiverseLicence, slidePhotos } from './data/credits.mjs';

export const PAGES = {
  'index.html': home,
  'about/index.html': about,
  'about/faith/index.html': faith,
  'about/history/index.html': history,
  'about/churches/index.html': churchesPage,
  'meetings/index.html': meetingsPage,
  'activities/index.html': activitiesPage,
  'notices/index.html': noticesPage,
  'notices/weather/index.html': () => documentPage('weather'),
  'notices/song-copyright/index.html': () => documentPage('song-copyright'),
  'notices/recreation/index.html': () => documentPage('recreation'),
  'notices/weddings-funerals/index.html': () => documentPage('weddings-funerals'),
  'notices/covid-2023/index.html': covidPage,
  'contact/index.html': contactPage,
  'credits/index.html': creditsPage,
  'privacy/index.html': privacyPage,
  'login/index.html': loginPage,
  'attendance/index.html': attendanceLinkPage,
  '404.html': notFoundPage,
  'robots.txt': robots,
  'sitemap.xml': sitemap,
  'assets/UIVERSE-LICENSE.txt': uiverseLicence,
  'assets/SLIDE-PHOTOS.txt': slidePhotos,
  '../src/member-index.txt': memberIndex,
  '../src/edit-index.txt': editIndex,
  '../src/news-index.txt': newsIndex,
};

// Search engines: only the public pages on www.fhcem-skw.org (the Worker adds noindex elsewhere).
const SITE = 'https://www.fhcem-skw.org';
const PRIVATE = ['login/', 'attendance/', '404.html', '../'];
function sitemap() {
  const urls = Object.keys(PAGES).filter(f => f.endsWith('.html') && !PRIVATE.some(p => f.startsWith(p)))
    .map(f => SITE + '/' + f.replace(/index\.html$/, ''));
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + urls.map(u => `  <url><loc>${u}</loc></url>`).join('\n') + '\n</urlset>\n';
}
function robots() {
  return `User-agent: *\nDisallow: /members/\nDisallow: /api/\nDisallow: /login/\nDisallow: /attendance/\n\nSitemap: ${SITE}/sitemap.xml\n`;
}

// Set by scripts/cms-refresh.mjs; until then the pages keep the first copy in site/data.
const COPY = new URL('./data/cms-copy.json', import.meta.url);
const builtCopy = existsSync(COPY) ? JSON.parse(readFileSync(COPY, 'utf8')) : null;
const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
export function render(copy = builtCopy) { return Object.fromEntries(Object.entries(PAGES).map(([file, fn]) => [file, copy && file.endsWith('.html') ? applyBuilt(fn(), copy, ['meeting', 'staff', 'weather']) : fn()])); }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  let stale = [];
  for (const [file, html] of Object.entries(render())) {
    const out = join(root, file);
    if (check) { let cur = ''; try { cur = readFileSync(out, 'utf8'); } catch {} if (cur !== html) stale.push(file); continue; }
    mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, html);
  }
  if (check && stale.length) { console.error('public/ is out of date; run npm run build:', stale.join(', ')); process.exit(1); }
  console.log(check ? 'public/ pages are up to date.' : `Built ${Object.keys(PAGES).length} pages.`);
}
