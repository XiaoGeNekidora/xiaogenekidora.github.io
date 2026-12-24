import { describe, expect, it } from 'vitest';
import {
  buildPageHref,
  getPaginationWindow,
  paginateItems,
} from '../pagination';

describe('paginateItems', () => {
  it('slices items and computes accurate metadata', () => {
    const items = Array.from({ length: 23 }, (_, i) => i + 1);
    const p1 = paginateItems(items, 1, 10);
    expect(p1.items).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(p1.meta).toEqual({
      currentPage: 1,
      totalPages: 3,
      totalItems: 23,
      pageSize: 10,
      hasPrev: false,
      hasNext: true,
    });

    const p3 = paginateItems(items, 3, 10);
    expect(p3.items).toEqual([21, 22, 23]);
    expect(p3.meta.hasPrev).toBe(true);
    expect(p3.meta.hasNext).toBe(false);
  });

  it('handles empty list and clamps out-of-range page numbers', () => {
    const empty = paginateItems([], 1, 10);
    expect(empty.items).toEqual([]);
    expect(empty.meta.totalPages).toBe(1);
    expect(empty.meta.hasPrev).toBe(false);
    expect(empty.meta.hasNext).toBe(false);

    const clamped = paginateItems([1, 2, 3], 99, 10);
    expect(clamped.meta.currentPage).toBe(1);
    expect(clamped.items).toEqual([1, 2, 3]);
  });
});

describe('buildPageHref', () => {
  it('builds root and nested /page/N URLs without duplicate slashes', () => {
    expect(buildPageHref('/', 1)).toBe('/');
    expect(buildPageHref('/', 2)).toBe('/page/2');
    expect(buildPageHref('/tags/OBCYSIO', 1)).toBe('/tags/OBCYSIO');
    expect(buildPageHref('/tags/OBCYSIO/', 3)).toBe('/tags/OBCYSIO/page/3');
    expect(buildPageHref('/languages/%E4%B8%AD%E6%96%87', 2)).toBe(
      '/languages/%E4%B8%AD%E6%96%87/page/2',
    );
  });
});

describe('getPaginationWindow', () => {
  it('returns all pages when totalPages <= 7', () => {
    expect(getPaginationWindow(1, 1)).toEqual([1]);
    expect(getPaginationWindow(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('collapses middle gaps with ellipses for larger page counts', () => {
    expect(getPaginationWindow(1, 10)).toEqual([1, 2, 3, 4, 5, 'ellipsis', 10]);
    expect(getPaginationWindow(4, 10)).toEqual([1, 2, 3, 4, 5, 'ellipsis', 10]);
    expect(getPaginationWindow(5, 10)).toEqual([1, 'ellipsis', 4, 5, 6, 'ellipsis', 10]);
    expect(getPaginationWindow(8, 10)).toEqual([1, 'ellipsis', 6, 7, 8, 9, 10]);
    expect(getPaginationWindow(10, 10)).toEqual([1, 'ellipsis', 6, 7, 8, 9, 10]);
  });
});
