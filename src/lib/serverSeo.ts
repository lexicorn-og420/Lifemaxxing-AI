import { PUBLIC_ROUTES, ROUTE_SEO_MAP, normalizePathname } from './seo.ts';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function resolveBaseUrl(req: { protocol: string; get: (h: string) => string | undefined }): string {
  const configured = process.env['APP_URL']?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
  const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
  return `${proto}://${host}`;
}

export function buildSitemapXml(baseUrl: string): string {
  const today = new Date().toISOString().slice(0, 10);
  const urls = PUBLIC_ROUTES.map((route) => {
    const loc = `${baseUrl}${route.path === '/' ? '/' : route.path}`;
    return [
      '  <url>',
      `    <loc>${escapeHtml(loc)}</loc>`,
      `    <lastmod>${today}</lastmod>`,
      `    <changefreq>${route.changefreq}</changefreq>`,
      `    <priority>${route.priority}</priority>`,
      '  </url>',
    ].join('\n');
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function buildRobotsTxt(baseUrl: string): string {
  return [
    'User-agent: *',
    'Allow: /',
    'Allow: /privacy',
    'Allow: /terms',
    'Allow: /dpdp-compliance',
    'Allow: /google-api-disclosure',
    'Allow: /data-deletion',
    'Allow: /security',
    'Allow: /sitemap',
    'Disallow: /api/',
    'Disallow: /app',
    'Disallow: /workspace',
    '',
    `Sitemap: ${baseUrl}/sitemap.xml`,
    '',
  ].join('\n');
}

export function injectRouteSeoIntoHtml(html: string, pathname: string, baseUrl: string): string {
  const normalized = normalizePathname(pathname);
  const isPrivatePath =
    normalized.startsWith('/app') || normalized.startsWith('/workspace');
  const meta = ROUTE_SEO_MAP.get(normalized) ?? ROUTE_SEO_MAP.get('/')!;
  const canonicalUrl = `${baseUrl}${meta.path === '/' ? '/' : meta.path}`;
  const robots = isPrivatePath || meta.noindex ? 'noindex, nofollow' : 'index, follow';

  let out = html;
  out = out.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(meta.title)}</title>`);
  out = out.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`
  );
  out = out.replace(
    /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="robots" content="${robots}" />`
  );
  if (/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i.test(out)) {
    out = out.replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
      `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`
    );
  } else {
    out = out.replace(
      '</head>',
      `    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />\n  </head>`
    );
  }
  out = out.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`
  );
  return out;
}
