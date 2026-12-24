/**
 * Prefix an internal root-relative path with Astro's BASE_URL so links work
 * cleanly on both root domains (`/`) and GitHub Pages subpaths (`/Blog/`).
 */
export function withBase(path: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base === '/' ? '' : base.replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  if (!normalizedBase) {
    return normalizedPath;
  }
  if (normalizedPath === '/') {
    return `${normalizedBase}/`;
  }
  return `${normalizedBase}${normalizedPath}`;
}

export function formatDate(date: Date): string {
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(date)
    .replaceAll('/', '-');
}
