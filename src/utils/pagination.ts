import { SITE } from '../site.config';

export interface PaginationMeta {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  hasPrev: boolean;
  hasNext: boolean;
}

export function paginateItems<T>(
  items: T[],
  currentPage: number,
  pageSize: number = SITE.pageSize,
): { items: T[]; meta: PaginationMeta } {
  const safePageSize = Math.max(1, Math.floor(pageSize));
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const clampedPage = Math.min(Math.max(1, Math.floor(currentPage)), totalPages);
  const start = (clampedPage - 1) * safePageSize;
  const pageItems = items.slice(start, start + safePageSize);

  return {
    items: pageItems,
    meta: {
      currentPage: clampedPage,
      totalPages,
      totalItems,
      pageSize: safePageSize,
      hasPrev: clampedPage > 1,
      hasNext: clampedPage < totalPages,
    },
  };
}

/**
 * Build a root-relative path for a paginated listing page.
 * Page 1 maps to `basePath` itself; pages >= 2 map to `<basePath>/page/<n>`.
 */
export function buildPageHref(basePath: string, page: number): string {
  const normalizedBase =
    basePath === '/' || basePath === ''
      ? ''
      : (basePath.startsWith('/') ? basePath : `/${basePath}`).replace(/\/+$/, '');

  if (page <= 1) {
    return normalizedBase || '/';
  }
  return `${normalizedBase}/page/${page}`;
}

/**
 * Compute a compact page number window with ellipses for pagination controls.
 */
export function getPaginationWindow(
  currentPage: number,
  totalPages: number,
): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const page = Math.min(Math.max(1, Math.floor(currentPage)), totalPages);
  const pages = new Set<number>([1, totalPages, page]);

  if (page <= 4) {
    for (let p = 2; p <= 5; p += 1) pages.add(p);
  } else if (page >= totalPages - 3) {
    for (let p = totalPages - 4; p < totalPages; p += 1) pages.add(p);
  } else {
    pages.add(page - 1);
    pages.add(page + 1);
  }

  const sorted = [...pages].sort((a, b) => a - b);
  const result: Array<number | 'ellipsis'> = [];

  for (let i = 0; i < sorted.length; i += 1) {
    if (i > 0) {
      const gap = sorted[i] - sorted[i - 1];
      if (gap === 2) {
        result.push(sorted[i - 1] + 1);
      } else if (gap > 2) {
        result.push('ellipsis');
      }
    }
    result.push(sorted[i]);
  }

  return result;
}
