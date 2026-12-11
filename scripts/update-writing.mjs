// Refreshes the "Recent writing" list in README.md from Cẩm Nang AI.
// The RSS feed is Vietnamese only, so each article is mapped to its English
// edition through the sitemap's hreflang links, and the English page title is
// used. An article without an English edition keeps its Vietnamese title.
// Node 20+, no dependencies. Run: node scripts/update-writing.mjs
import { readFile, writeFile } from 'node:fs/promises';

const SITE = 'https://camnangai.com';
const COUNT = 5;
const README = new URL('../README.md', import.meta.url);

const get = async (url) => {
  const res = await fetch(url, { headers: { 'user-agent': 'profile-readme-bot' } });
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return res.text();
};

const decode = (s) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .trim();

const tag = (xml, name) => xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1];

const [rss, sitemap] = await Promise.all([get(`${SITE}/rss.xml`), get(`${SITE}/sitemap.xml`)]);

const items = [...rss.matchAll(/<item>([\s\S]*?)<\/item>/g)]
  .map(([, x]) => ({
    title: decode(tag(x, 'title') ?? ''),
    link: decode(tag(x, 'link') ?? ''),
    date: new Date(tag(x, 'pubDate') ?? ''),
  }))
  .filter((i) => i.title && i.link)
  .sort((a, b) => b.date - a.date)
  .slice(0, COUNT);

// vi URL -> en URL, from <xhtml:link hreflang="en"> inside each <url>
const english = new Map();
for (const [, block] of sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
  const loc = tag(block, 'loc');
  const en = block.match(/hreflang="en"\s+href="([^"]+)"/)?.[1];
  if (loc && en && loc !== en) english.set(loc.trim(), en.trim());
}

const lines = [];
for (const item of items) {
  let { title, link } = item;
  const en = english.get(link);
  if (en) {
    try {
      const page = await get(en);
      const t = page.match(/<title>([^<]+)<\/title>/)?.[1];
      if (t) {
        title = decode(t).replace(/\s+[—|-]\s+C[aẩ]m Nang AI$/i, '');
        link = en;
      }
    } catch {
      // keep the Vietnamese title and link
    }
  }
  const day = item.date.toISOString().slice(0, 10);
  lines.push(`- [${title.replace(/[[\]]/g, '')}](${link}) · ${day}`);
}

if (lines.length === 0) throw new Error('No articles found; leaving README unchanged');

const readme = await readFile(README, 'utf8');
const next = readme.replace(
  /(<!-- writing starts -->)[\s\S]*?(<!-- writing ends -->)/,
  `$1\n${lines.join('\n')}\n$2`,
);
if (next !== readme) {
  await writeFile(README, next);
  console.log(`Updated with ${lines.length} articles`);
} else {
  console.log('No change');
}
