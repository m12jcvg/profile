// The CV as plain text, built from jobs.js. main.js uses cvHtml() for the "Text version" dialog, and
// scripts/build.mjs bakes the same text into the pages (plus cv.md and llms.txt) for crawlers and AI agents
// that don't run JavaScript.
import { profile, jobs, side, about } from './jobs.js';

export const SITE = 'https://jcvg.dev';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const link = (l) => `<a href="${esc(l.href)}">${esc(l.label)}</a>`;
const newestFirst = () => [...jobs].reverse();
export const current = () => jobs.find((j) => j.current) ?? jobs.at(-1);
export const headline = () => [profile.title, profile.location].filter(Boolean).join(' · ');

export function cvHtml() {
  return `
  <h1>${esc(profile.name)}</h1><p>${esc(headline())}</p>
  <p>${profile.links.map(link).join(' · ')}</p>
  ${newestFirst().map((j) => `
    <section><h2>${esc(j.company)} <small>${esc(j.years)}${j.tag ? ` · ${esc(j.tag.toLowerCase())}` : ''}</small></h2><p class="role">${esc(j.role)}</p>
    <ul>${j.highlights.map((h) => `<li>${esc(h)}</li>`).join('')}</ul></section>`).join('')}
  ${side ? `<section><h2>${esc(side.title)}</h2>${side.sections.map((sec) => `
    <p class="role">${esc(sec.heading)}</p><ul>${sec.items.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
    ${(sec.links ?? []).map((l) => `<p>${link(l)}</p>`).join('')}`).join('')}</section>` : ''}`;
}

// The about page's zones, for its <noscript>.
export function aboutHtml() {
  return `<h1>${esc(profile.name)}: ${esc(about.title)}</h1><p>${esc(about.intro)}</p>
  ${about.zones.map((z) => `<section><h2>${esc(z.title)}</h2><p>${esc(z.text)}</p>
    ${(z.links ?? []).map((l) => `<p>${link(l)}</p>`).join('')}</section>`).join('')}`;
}

const mdLink = (l) => `[${l.label}](${l.href})`;
const stack = (s) => (s?.length ? [``, `Stack: ${s.join(', ')}`] : []);

export function cvMarkdown() {
  return [
    `# ${profile.name}`,
    ``,
    headline(),
    ``,
    ...profile.links.map((l) => `- ${l.label}: ${l.href}`),
    `- Interactive CV: ${SITE}/`,
    ``,
    `## Experience`,
    ...newestFirst().flatMap((j) => [
      ``,
      `### ${j.role}, ${j.company} (${j.years})`,
      ``,
      j.summary,
      ``,
      ...j.highlights.map((h) => `- ${h}`),
      ...stack(j.stack),
    ]),
    ...(side
      ? [``, `## ${side.title}`, ...side.sections.flatMap((sec) => [
          ``,
          `### ${sec.heading}`,
          ``,
          ...sec.items.map((h) => `- ${h}`),
          ...stack(sec.stack),
          ...(sec.links?.length ? [``, ...sec.links.map((l) => `- ${mdLink(l)}`)] : []),
        ])]
      : []),
    ``,
    `## ${about.title}`,
    ...about.zones.flatMap((z) => [``, `### ${z.title}`, ``, z.text, ...(z.links?.length ? [``, ...z.links.map((l) => `- ${mdLink(l)}`)] : [])]),
    ``,
  ].join('\n');
}

// https://llmstxt.org: a short index that points agents at the full text.
export function llmsTxt() {
  const now = current();
  const projects = about.zones.flatMap((z) => z.links ?? []);
  return [
    `# ${profile.name}`,
    ``,
    `> ${profile.title} in ${profile.location}, currently ${now.role} at ${now.company}. Experience: ${newestFirst().map((j) => `${j.company} (${j.years})`).join(', ')}.`,
    ``,
    `${SITE}/ is an interactive 3D CV that needs JavaScript. The files below hold the same content as plain text.`,
    ``,
    `## CV`,
    ``,
    `- [Full CV in Markdown](${SITE}/cv.md): every role with highlights and stack, side work, and life outside work`,
    `- [Interactive CV](${SITE}/): the career as a drive through voxel towns`,
    `- [Off the clock](${SITE}/about): hobbies and things built for fun`,
    ``,
    `## Profiles`,
    ``,
    ...profile.links.map((l) => `- ${mdLink(l)}`),
    ...(projects.length ? [``, `## Projects`, ``, ...projects.map((l) => `- ${mdLink(l)}`)] : []),
    ``,
  ].join('\n');
}

// schema.org Person, for search engines and recruiter tools.
export function personJsonLd() {
  const now = current();
  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: profile.name,
    jobTitle: profile.title,
    url: `${SITE}/`,
    image: `${SITE}/avatar.jpg`,
    homeLocation: { '@type': 'Place', name: profile.location },
    worksFor: { '@type': 'Organization', name: now.company },
    knowsAbout: [...new Set(jobs.flatMap((j) => j.stack))],
    sameAs: profile.links.map((l) => l.href),
  };
}
