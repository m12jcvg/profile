// Edit this file to make the CV yours. Everything in the 3D world is generated from it.

export const profile = {
  name: 'Julio Vidal',
  title: 'Senior Full-Stack Software Developer',
  location: 'Ottawa, Ontario',
  // No email: keep it off the public page.
  links: [
    { label: 'LinkedIn', href: 'https://www.linkedin.com/in/julio-vidal-1a598a162/' },
    { label: 'GitHub', href: 'https://github.com/m12jcvg' },
  ],
};

// Oldest first — the scroll journey follows this order.
// scene: which voxel world to generate:
//   'garage' | 'warehouse' | 'lab' | 'campus' | 'port' | 'tower' | 'market' | 'hub' | 'office'
// tag: optional badge, e.g. 'Contract' or 'Freelance'
// accent: colour for awnings, doors and trim (keep it generic, not a brand colour)
export const jobs = [
  {
    company: 'ASCOMSA',
    role: 'IT Consultant',
    years: '2009 – 2012',
    scene: 'garage',
    accent: 0xe07a5f,
    summary: 'Building custom software and hardware for small businesses.',
    highlights: [
      'Online store with MySQL/PHP and online payments via Adquira México (BBVA)',
      'Automated parking lot access and billing with a Raspberry Pi, sensors and relays',
      'Migrated SCO OpenServer/Informix to CentOS, cutting the busiest processes from 15h to 3h',
      'Web app for CFD v2.0 digital invoices to comply with Mexican tax rules',
    ],
    stack: ['PHP', 'MySQL', 'Ruby', 'Raspberry Pi'],
  },
  {
    company: 'Converto & Quinher',
    role: 'Lead Developer → Engineering Manager',
    years: '2012 – 2020',
    scene: 'warehouse',
    accent: 0x3d9970,
    summary: 'Grew from lead developer to building and managing the IT and software team.',
    highlights: [
      'Built and led a 5-person IT and development team',
      'Led the ERP rewrite on web tech: accounting, banking, payables and receivables',
      'Sales agent Android app cut warehouse overtime for loading trucks from 4h to 1h',
      'Delivery truck tracking app, CFDI invoice scraper and an XMPP order bot',
    ],
    stack: ['Ruby', 'Android', 'Informix', 'JavaScript'],
  },
  {
    company: 'Shopify',
    role: 'Senior Backend Software Developer',
    years: '2020 – 2023',
    scene: 'campus',
    accent: 0x6c8ebf,
    summary: 'Tech lead on shipping, delivery promise and freight APIs.',
    highlights: [
      'Freight APIs to quote, book and track freight — 95% less manual work for freight ops',
      'Mail-class cutoffs: +10% delivery promise accuracy, introduced shipping “lanes”',
      'Shipping speeds for flat rates: +1% conversion, 70% fewer checkout hacks',
      'Fulfillment backend refactor removed 90%+ of unnecessary database records',
    ],
    stack: ['Ruby on Rails', 'MySQL', 'GraphQL'],
  },
  {
    company: 'Flexport',
    role: 'Senior Full-Stack Software Developer',
    years: '2023',
    scene: 'port',
    accent: 0xf2b134,
    summary: 'Tech lead for the freight quote refactor.',
    highlights: [
      'Cut freight quote latency from ~20s to ~1s (caching, fewer calls, N+1 fixes)',
      'Introduced RequestForQuote: multiple quotes in a single call for other teams',
    ],
    stack: ['Ruby', 'TypeScript'],
  },
  {
    company: 'Stripe',
    role: 'Senior Full-Stack Software Developer',
    years: '2023 – 2025',
    scene: 'tower',
    accent: 0x9b6bd6,
    summary: 'DRI for self-serve support and support site projects.',
    highlights: [
      'Support site migration + live channels: resolution time 4h → 35m, CSAT 50% → 72%',
      'Self-serve verification flow targeting ~350 cases/week (est. ~$550k/yr savings)',
      'Self-serve for large merchants: +15% CSAT, 63% lower contact rate',
      'Fixed SLO-hurting 500s, 17 incident remediations, on-call rotation',
    ],
    stack: ['Ruby', 'TypeScript', 'React'],
  },
  {
    company: 'Instacart',
    role: 'Senior Software Developer',
    years: '2025',
    scene: 'market',
    accent: 0xe57373,
    summary: 'A short stint on search, before moving to Parsel.',
    highlights: [
      'Owned (DRI) the seasonal campaign boosting project: a config-driven way to boost and pin search results across several search surfaces, to lift click-through and conversion during seasonal events',
    ],
    stack: [],
  },
  {
    company: 'Parsel',
    role: 'Software Developer · Parcel Wrangler',
    years: '2025 – present',
    scene: 'hub',
    accent: 0xff7043,
    current: true,
    summary: 'Building the shipping network behind Parsel: rate shopping, first-mile pickups and carrier integrations. 677 merged PRs since June 2025.',
    highlights: [
      'Made cost and margin per package visible for every network location, daily: built the economics rollup and margin dashboards (revenue, trip, sort and last-mile costs)',
      'Connected 6+ first-mile delivery partners through one shared pipeline, so adding a new partner no longer means rewriting provider-specific code',
      'Kept label buying reliable at peak volume (~160 purchases/min) with retries, timeouts, metrics and tracing, while cutting metric series ~60% to lower observability costs',
      'Brought new partner sites online across the US end to end: lanes, routing, bills of lading and dock scanning',
      'Prototyped an AI code review tool (multiple models, streaming reviews, chat over the diff) that I use on my own pull requests',
    ],
    stack: ['Elixir', 'Phoenix LiveView', 'Go', 'TypeScript'],
  },
];

// A floating island off the main road for work outside the main jobs.
// `near` places it beside that company's stop.
export const side = {
  title: 'Side work',
  tag: 'Off the road', // badge on the island's card and its timeline entry
  scene: 'sidework',
  accent: 0x69f0ae,
  near: 'Shopify',
  summary: 'A business I run and security research, alongside my main jobs.',
  sections: [
    {
      heading: 'E-invoicing platform (my own business, since 2024)',
      items: [
        'Multi-tenant CFDI 4.0 e-invoicing platform for Mexican businesses, in production with several tenants',
        '~30,000 invoices per month, each tenant with its own branches, invoice series and users',
        'Invoices, payment complements, Carta Porte 3.1 waybills and cancellations, with PDF generation and XML import',
        'Mobile invoicing and payment collection for field sales, plus an API for integrations',
        'The same problem I first solved at ASCOMSA (CFD 2.0) and Converto (CFDI 3.0), rebuilt as a product',
      ],
      stack: ['Ruby on Rails 8', 'MySQL', 'Hotwire', 'Solid Queue', 'Kamal'],
    },
    {
      heading: 'Security research',
      items: [
        'MetabaseQ (2023, contract): lead reverse engineer documenting the Fénix botnet targeting Mexico and Chile',
        'Extracted IOCs and classified malware samples for an internal SOC team',
        'AT&T Bug Bounty Hall of Fame (2019)',
        '1st place, Capture The Captcha by Bonsai Information Security (2011)',
      ],
      // The original metabaseq.com post is gone (the company is now Batuta); this archived copy credits me.
      links: [
        { label: 'Read the Fénix botnet research (archived)', href: 'https://web.archive.org/web/20240521025751/https://www.metabaseq.com/fenix-botnet/' },
        { label: 'Coverage in The Hacker News', href: 'https://thehackernews.com/2023/07/fenix-cybercrime-group-poses-as-tax.html' },
      ],
    },
  ],
};

// The "off the clock" page (about.html): one island, one zone per thing I love.
// Edit the text freely; `id` must stay as is (it picks the zone on the island).
export const about = {
  title: 'Off the clock',
  intro: 'The person behind the commits.',
  zones: [
    {
      id: 'mountain',
      icon: '🏂',
      label: 'Mountain',
      title: 'Snowboard & ski',
      text: 'I’m just getting started on a snowboard and skis, but I love extreme sports, and I’m planning to keep going.',
    },
    {
      id: 'home',
      icon: '🎮',
      label: 'Home',
      title: 'Games & code',
      text: 'Video games to unwind, and coding just for fun: side projects, experiments, and whatever I’m curious about. This voxel CV is one of them.',
      // Things I've built for fun; the arcade cabinet opens the first one.
      links: [
        { label: '🕹️ Play Blockhold, a voxel RTS', href: 'https://blockhold.jcvg.dev/' },
      ],
    },
    {
      id: 'beach',
      icon: '🏖️',
      label: 'Beach',
      title: 'Beach days',
      text: 'Summer means sun, sand and the sound of waves.',
    },
    {
      id: 'bbq',
      icon: '🍖',
      label: 'BBQ',
      title: 'BBQ with friends & family',
      text: 'My favourite plan: a grill going, good food, and the people I love around the table.',
    },
    {
      id: 'food',
      icon: '🌮',
      label: 'Tacos',
      title: 'Tacos, Mexico & Canada',
      text: 'I’m originally from Mexico and in love with both Mexico and Canada. I love tacos, and I’m always ready to talk about food.',
    },
  ],
};
