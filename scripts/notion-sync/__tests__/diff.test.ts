import { describe, expect, it } from 'vitest';
import {
  computeDiff,
  computeMetaHash,
  stripVolatileQuery,
} from '../diff.ts';
import type { NotionPageMeta, SyncManifest } from '../types.ts';

function makePage(overrides: Partial<NotionPageMeta> = {}): NotionPageMeta {
  return {
    pageId: 'page-1',
    title: 'Hello World',
    slug: 'hello-world',
    status: 'Published',
    publishedAt: '2026-12-20',
    lastEditedTime: '2026-12-20T10:00:00.000Z',
    tags: ['Astro', 'Notion'],
    languages: ['中文'],
    category: 'Tech',
    summary: 'Intro post',
    coverUrl:
      'https://prod-files-secure.s3.us-west-2.amazonaws.com/ws/file/cover.png?X-Amz-Signature=aaa',
    inTrash: false,
    ...overrides,
  };
}

describe('diff engine', () => {
  it('strips expiring S3 signature params before hashing metadata', () => {
    const a = makePage({
      coverUrl:
        'https://prod-files-secure.s3.us-west-2.amazonaws.com/ws/file/cover.png?X-Amz-Signature=sig1&X-Amz-Expires=3600',
    });
    const b = makePage({
      coverUrl:
        'https://prod-files-secure.s3.us-west-2.amazonaws.com/ws/file/cover.png?X-Amz-Signature=sig2&X-Amz-Expires=1200',
    });
    expect(stripVolatileQuery(a.coverUrl!)).toBe(stripVolatileQuery(b.coverUrl!));
    expect(computeMetaHash(a)).toBe(computeMetaHash(b));
  });

  it('changes metaHash when languages or updatedAt changes', () => {
    const zh = makePage({ languages: ['中文'], updatedAt: '2026-12-20T10:00:00.000Z' });
    const bilingual = makePage({ languages: ['中文', 'English'], updatedAt: '2026-12-20T10:00:00.000Z' });
    const edited = makePage({ languages: ['中文'], updatedAt: '2026-12-21T10:00:00.000Z' });

    expect(computeMetaHash(zh)).not.toBe(computeMetaHash(bilingual));
    expect(computeMetaHash(zh)).not.toBe(computeMetaHash(edited));
  });

  it('skips unchanged pages in incremental mode and detects creates/updates/deletes', () => {
    const unchangedPage = makePage({ pageId: 'p1', slug: 'post-1' });
    const editedPage = makePage({
      pageId: 'p2',
      slug: 'post-2',
      lastEditedTime: '2026-12-22T12:00:00.000Z',
    });
    const newPage = makePage({ pageId: 'p3', slug: 'post-3' });

    const manifest: SyncManifest = {
      schemaVersion: 1,
      lastRunAt: '2026-12-21T00:00:00.000Z',
      pages: {
        p1: {
          pageId: 'p1',
          slug: 'post-1',
          filePath: 'src/content/posts/post-1.md',
          lastEditedTime: unchangedPage.lastEditedTime,
          metaHash: computeMetaHash(unchangedPage),
          assets: [],
        },
        p2: {
          pageId: 'p2',
          slug: 'post-2',
          filePath: 'src/content/posts/post-2.md',
          lastEditedTime: '2026-12-20T10:00:00.000Z',
          metaHash: computeMetaHash(makePage({ pageId: 'p2', slug: 'post-2' })),
          assets: [],
        },
        deleted: {
          pageId: 'deleted',
          slug: 'old-post',
          filePath: 'src/content/posts/old-post.md',
          lastEditedTime: '2026-12-01T00:00:00.000Z',
          metaHash: 'old',
          assets: [],
        },
      },
    };

    const diff = computeDiff([unchangedPage, editedPage, newPage], manifest, {
      mode: 'incremental',
      rootDir: '/tmp/blog',
      singlePageMode: false,
      fileExists: () => true,
    });

    expect(diff.unchanged.map((p) => p.slug)).toEqual(['post-1']);
    expect(diff.toUpdate.map((u) => u.meta.slug)).toEqual(['post-2']);
    expect(diff.toCreate.map((c) => c.slug)).toEqual(['post-3']);
    expect(diff.toDelete.map((d) => d.slug)).toEqual(['old-post']);
    expect(diff.slugConflicts).toEqual([]);
  });

  it('marks slug rename as update and does not delete others in single-page mode', () => {
    const renamed = makePage({ pageId: 'p1', slug: 'new-slug' });
    const manifest: SyncManifest = {
      schemaVersion: 1,
      lastRunAt: null,
      pages: {
        p1: {
          pageId: 'p1',
          slug: 'old-slug',
          filePath: 'src/content/posts/old-slug.md',
          lastEditedTime: renamed.lastEditedTime,
          metaHash: computeMetaHash(makePage({ pageId: 'p1', slug: 'old-slug' })),
          assets: [],
        },
        p2: {
          pageId: 'p2',
          slug: 'untouched',
          filePath: 'src/content/posts/untouched.md',
          lastEditedTime: '2026-12-20T10:00:00.000Z',
          metaHash: 'hash',
          assets: [],
        },
      },
    };

    const diff = computeDiff([renamed], manifest, {
      mode: 'incremental',
      rootDir: '/tmp/blog',
      singlePageMode: true,
      fileExists: () => true,
    });

    expect(diff.toUpdate).toHaveLength(1);
    expect(diff.toUpdate[0].previous.slug).toBe('old-slug');
    expect(diff.toUpdate[0].meta.slug).toBe('new-slug');
    expect(diff.toDelete).toHaveLength(0);
  });

  it('detects duplicate slugs and excludes conflicting pages', () => {
    const p1 = makePage({ pageId: 'id-a', slug: 'dup' });
    const p2 = makePage({ pageId: 'id-b', slug: 'dup' });

    const diff = computeDiff([p1, p2], { schemaVersion: 1, lastRunAt: null, pages: {} }, {
      mode: 'incremental',
      rootDir: '/tmp/blog',
      singlePageMode: false,
      fileExists: () => true,
    });

    expect(diff.slugConflicts).toEqual([{ slug: 'dup', pageIds: ['id-a', 'id-b'] }]);
    expect(diff.toCreate).toHaveLength(0);
  });

  it('re-fetches demo entries even if timestamp matches', () => {
    const demo = makePage({ pageId: 'demo-1', slug: 'welcome' });
    const manifest: SyncManifest = {
      schemaVersion: 1,
      lastRunAt: null,
      pages: {
        'demo-1': {
          pageId: 'demo-1',
          slug: 'welcome',
          filePath: 'src/content/posts/welcome.md',
          lastEditedTime: demo.lastEditedTime,
          metaHash: computeMetaHash(demo),
          assets: [],
          isDemo: true,
        },
      },
    };

    const diff = computeDiff([demo], manifest, {
      mode: 'incremental',
      rootDir: '/tmp/blog',
      singlePageMode: false,
      fileExists: () => true,
    });

    expect(diff.unchanged).toHaveLength(0);
    expect(diff.toUpdate).toHaveLength(1);
  });
});
