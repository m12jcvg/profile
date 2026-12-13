// Builds dist/ from site/ for the Docker image. The pages render everything with JavaScript, which most
// crawlers, AI agents and recruiter tools never run, so this bakes the CV text into the HTML and adds
// cv.md and llms.txt. site/ still works as is for local dev; the scripts fill the same spots at runtime.
//
//   node scripts/build.mjs
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { profile } from '../site/jobs.js';
import { aboutHtml, cvHtml, cvMarkdown, current, headline, llmsTxt, personJsonLd } from '../site/cv.js';

const out = new URL('../dist/', import.meta.url);
rmSync(out, { recursive: true, force: true });
cpSync(new URL('../site/', import.meta.url), out, { recursive: true });

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Replace each marker exactly once, so a renamed element fails the build instead of shipping an empty page.
function fill(file, pairs) {
  let html = readFileSync(new URL(file, out), 'utf8');
  for (const [from, to] of pairs) {
    if (html.split(from).length !== 2) throw new Error(`${file}: expected exactly one ${from}`);
    html = html.replace(from, () => to);
  }
  writeFileSync(new URL(file, out), html);
}

const now = current();
const jsonLd = JSON.stringify(personJsonLd()).replace(/</g, '\\u003c');
fill('index.html', [
  ['<meta name="description" content="Interactive voxel CV: scroll to drive through the places I\'ve worked." />',
    `<meta name="description" content="${esc(`${profile.name}, ${profile.title} in ${profile.location}. Currently ${now.role} at ${now.company}. Interactive voxel CV with a plain-text version.`)}" />`],
  ['</head>', `  <script type="application/ld+json">${jsonLd}</script>\n</head>`],
  ['<h1 id="name"></h1>', `<h1 id="name">${esc(profile.name)}</h1>`],
  ['<p id="title"></p>', `<p id="title">${esc(headline())}</p>`],
  ['<div class="text-body"></div>', `<div class="text-body">${cvHtml()}</div>`],
]);
fill('about.html', [
  ['<h1 id="name"></h1>', `<h1 id="name">${esc(profile.name)}</h1>`],
  ['<noscript><p style="padding:2rem">This page needs JavaScript for the 3D view.</p></noscript>',
    `<noscript><div style="padding:2rem"><p>This page needs JavaScript for the 3D view.</p>${aboutHtml()}</div></noscript>`],
]);
writeFileSync(new URL('cv.md', out), cvMarkdown());
writeFileSync(new URL('llms.txt', out), llmsTxt());
console.log('built dist/');
