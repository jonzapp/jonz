// After `expo export -p web`: writes each public page (core's publicPages)
// into dist as its own file, with its words in it, so search engines and AI
// assistants that don't run JavaScript read what the page says. Then the
// app's own file for every other address (APP_SHELL_FILE, vercel.json's last
// rewrite), sitemap.xml and robots.txt. `npm run export:web` runs it, so
// Vercel's build and the e2e's both do.
//
//   tsx scripts/prerender.ts [dist]
import { appShellHtml, APP_SHELL_FILE, publicFile, publicPageHtml, publicPages, robotsTxt, sitemapXml, TEMPLATE_MARKS, wordsFor } from '@app/core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const dist = resolve(process.argv[2] ?? 'dist');
// Expo's export: the template with the app's scripts in it, before anything here touches it.
const template = readFileSync(join(dist, 'index.html'), 'utf8');
if (!template.includes(TEMPLATE_MARKS.words)) throw new Error(`${dist}/index.html is already a written page: export again first (npm run export:web)`);
// Search engines read English, as a pasted link's card does (core's share.ts).
const words = wordsFor('en', 'housemates');
const pages = publicPages(words);

function write(file: string, text: string) {
  const path = join(dist, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

write(APP_SHELL_FILE, appShellHtml(template));
for (const page of pages) write(publicFile(page.path), publicPageHtml(template, page, words));
write('sitemap.xml', sitemapXml(pages));
write('robots.txt', robotsTxt());
console.log(`Wrote ${pages.length} public pages, ${APP_SHELL_FILE}, sitemap.xml and robots.txt into ${dist}`);
