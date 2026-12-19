export type PublicRoutePath =
  | '/'
  | '/privacy'
  | '/terms'
  | '/dpdp-compliance'
  | '/google-api-disclosure'
  | '/data-deletion'
  | '/security'
  | '/sitemap';

export interface RouteSeoMeta {
  path: PublicRoutePath;
  label: string;
  title: string;
  description: string;
  changefreq: 'weekly' | 'monthly' | 'yearly';
  priority: string;
  group: 'core' | 'legal' | 'compliance';
  noindex?: boolean;
}

export const PUBLIC_ROUTES: RouteSeoMeta[] = [
  {
    path: '/',
    label: 'Home',
    title: 'Lifemaxxing AI — Honest Year-in-Review Analyst',
    description:
      'Turn scattered finance, work, social exports, and Google services into an evidence-backed year review and next-year plan.',
    changefreq: 'weekly',
    priority: '1.0',
    group: 'core',
  },
  {
    path: '/privacy',
    label: 'Privacy Policy',
    title: 'Privacy Policy — Lifemaxxing AI by LexiCorn',
    description:
      'How Lifemaxxing AI processes data only with consent, enforces private redaction, honors Google Limited Use, and protects DPDP Act rights.',
    changefreq: 'monthly',
    priority: '0.8',
    group: 'legal',
  },
  {
    path: '/terms',
    label: 'Terms of Service',
    title: 'Terms of Service — Lifemaxxing AI by LexiCorn',
    description:
      'Terms governing use of Lifemaxxing AI, acceptable use, AI output disclaimers, liability limits, and Indian governing law (Kolkata).',
    changefreq: 'monthly',
    priority: '0.7',
    group: 'legal',
  },
  {
    path: '/dpdp-compliance',
    label: 'DPDP Act & India IT Compliance',
    title: 'DPDP Act 2023 & IT Compliance — Lifemaxxing AI',
    description:
      'Mapping Lifemaxxing AI controls to India’s Digital Personal Data Protection Act 2023, IT Act 2000, Intermediary Rules, and Grievance Redressal.',
    changefreq: 'monthly',
    priority: '0.9',
    group: 'compliance',
  },
  {
    path: '/google-api-disclosure',
    label: 'Google API & Limited Use',
    title: 'Google API Disclosure & Limited Use — Lifemaxxing AI',
    description:
      'Exact read-only Google Drive, Tasks, Calendar, Photos Picker, and Gmail scopes, in-memory token handling, Limited Use affirmation, and revocation guide.',
    changefreq: 'monthly',
    priority: '0.8',
    group: 'compliance',
  },
  {
    path: '/data-deletion',
    label: 'Data Deletion & Rights',
    title: 'Data Deletion & DPDP Rights — Lifemaxxing AI',
    description:
      'Disconnect Google services, erase imported archives, delete your account immediately, or submit a DPDP Act erasure and grievance request.',
    changefreq: 'monthly',
    priority: '0.8',
    group: 'compliance',
  },
  {
    path: '/security',
    label: 'Security & Architecture',
    title: 'Security & Privacy Architecture — Lifemaxxing AI',
    description:
      'Learn how Lifemaxxing AI isolates multi-user accounts in Cloud SQL, parses ZIP archives safely, avoids bank logins, and keeps OAuth tokens in memory.',
    changefreq: 'monthly',
    priority: '0.7',
    group: 'compliance',
  },
  {
    path: '/sitemap',
    label: 'HTML Sitemap',
    title: 'Sitemap — Lifemaxxing AI',
    description:
      'Complete directory of public pages, legal policies, DPDP Act compliance disclosures, Google API verification notices, and deletion tools on Lifemaxxing AI.',
    changefreq: 'monthly',
    priority: '0.5',
    group: 'core',
  },
];

export const ROUTE_SEO_MAP = new Map<string, RouteSeoMeta>(
  PUBLIC_ROUTES.map((r) => [r.path, r])
);

export function isPublicRoutePath(pathname: string): pathname is PublicRoutePath {
  return ROUTE_SEO_MAP.has(normalizePathname(pathname));
}

export function normalizePathname(pathname: string): string {
  const trimmed = (pathname || '/').replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string) {
  let el = document.querySelector('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function upsertBreadcrumbLd(meta: RouteSeoMeta, canonicalUrl: string, origin: string) {
  const scriptId = 'lifemaxxing-breadcrumb-ld';
  let el = document.getElementById(scriptId) as HTMLScriptElement | null;
  if (!el) {
    el = document.createElement('script');
    el.id = scriptId;
    el.type = 'application/ld+json';
    document.head.appendChild(el);
  }
  const items = [
    {
      '@type': 'ListItem',
      position: 1,
      name: 'Lifemaxxing AI',
      item: `${origin}/`,
    },
  ];
  if (meta.path !== '/') {
    items.push({
      '@type': 'ListItem',
      position: 2,
      name: meta.label,
      item: canonicalUrl,
    });
  }
  el.textContent = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items,
  });
}

export function applyRouteSeo(pathname: string, options?: { privateScreen?: boolean }) {
  const normalized = normalizePathname(pathname);
  const meta = ROUTE_SEO_MAP.get(normalized) ?? ROUTE_SEO_MAP.get('/')!;
  const origin = window.location.origin;
  const canonicalUrl = `${origin}${meta.path === '/' ? '/' : meta.path}`;

  if (options?.privateScreen) {
    document.title = 'Workspace — Lifemaxxing AI';
    upsertMeta('name', 'robots', 'noindex, nofollow');
    return;
  }

  document.title = meta.title;
  upsertMeta('name', 'description', meta.description);
  upsertMeta('name', 'robots', meta.noindex ? 'noindex, nofollow' : 'index, follow');
  upsertMeta('property', 'og:title', meta.title);
  upsertMeta('property', 'og:description', meta.description);
  upsertMeta('property', 'og:url', canonicalUrl);
  upsertMeta('name', 'twitter:title', meta.title);
  upsertMeta('name', 'twitter:description', meta.description);
  upsertCanonical(canonicalUrl);
  upsertBreadcrumbLd(meta, canonicalUrl, origin);
}
