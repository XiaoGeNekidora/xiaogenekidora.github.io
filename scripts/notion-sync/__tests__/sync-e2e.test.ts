import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { MANIFEST_FILENAME, loadManifest } from '../diff.ts';
import { runSync } from '../index.ts';
import type { SyncConfig } from '../types.ts';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notion-e2e-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })));
});

const TEST_CONFIG: SyncConfig = {
  notionVersion: '2026-12-01',
  publishedStatus: 'Published',
  properties: {
    title: 'title',
    slug: 'Slug',
    status: 'Status',
    publishedAt: 'CreatedAt',
    lastEditedAt: 'LastEdit',
    customTime: 'CustomTime',
    tags: 'Tag',
    language: 'Language',
  },
  image: {
    maxWidth: 1600,
    webpQuality: 80,
    downloadExternalImages: false,
  },
  concurrency: 2,
};

function makeNotionPage(params: {
  id: string;
  title: string;
  slug: string;
  lastEditedTime: string;
  createdTime?: string;
  status?: string;
  tags?: string[];
  tagType?: 'multi_select' | 'select';
  languages?: string[];
  languageType?: 'multi_select' | 'select';
  customTime?: string | null;
  coverUrl?: string;
}) {
  const createdTime = params.createdTime ?? '2026-12-10T08:00:00.000Z';
  const tags = params.tags ?? ['Test'];
  const tagProp =
    params.tagType === 'select'
      ? { type: 'select', select: { name: tags[0] } }
      : { type: 'multi_select', multi_select: tags.map((name) => ({ name })) };
  const languages = params.languages ?? ['中文'];
  const langProp =
    params.languageType === 'select'
      ? { type: 'select', select: { name: languages[0] } }
      : { type: 'multi_select', multi_select: languages.map((name) => ({ name })) };

  return {
    id: params.id,
    created_time: createdTime,
    last_edited_time: params.lastEditedTime,
    in_trash: false,
    ...(params.coverUrl
      ? { cover: { type: 'file', file: { url: params.coverUrl } } }
      : {}),
    properties: {
      Name: { type: 'title', title: [{ plain_text: params.title }] },
      Slug: { type: 'rich_text', rich_text: [{ plain_text: params.slug }] },
      Status: { type: 'status', status: { name: params.status ?? 'Published' } },
      CreatedAt: { type: 'created_time', created_time: createdTime },
      LastEdit: { type: 'last_edited_time', last_edited_time: params.lastEditedTime },
      CustomTime: {
        type: 'date',
        date: params.customTime ? { start: params.customTime } : null,
      },
      Tag: tagProp,
      Language: langProp,
    },
  };
}

describe('runSync end-to-end incremental lifecycle', () => {
  it('handles initial sync, zero-change skip, edit with cached image, delete, 429 retry, and partial failure safely', async () => {
    const rootDir = await makeTempDir();
    const pngBuffer = await sharp({
      create: { width: 20, height: 20, channels: 4, background: { r: 16, g: 185, b: 129, alpha: 1 } },
    })
      .png()
      .toBuffer();

    const sig = { value: 'sig-v1' };
    let pages = [
      makeNotionPage({
        id: '11111111-1111-1111-1111-111111111111',
        title: 'Alpha Post',
        slug: 'alpha-post',
        lastEditedTime: '2026-12-20T10:00:00.000Z',
        coverUrl: `https://prod-files-secure.s3.us-west-2.amazonaws.com/ws/alpha-cover.png?X-Amz-Signature=${sig.value}`,
      }),
      makeNotionPage({
        id: '22222222-2222-2222-2222-222222222222',
        title: 'Beta Post',
        slug: 'beta-post',
        lastEditedTime: '2026-12-20T11:00:00.000Z',
        tags: ['EnglishTag'],
        tagType: 'select',
        languages: ['English', '日本語'],
        languageType: 'multi_select',
        customTime: '2021-03-30T18:15:00+08:00',
      }),
    ];

    let markdownBodies: Record<string, string> = {
      '11111111-1111-1111-1111-111111111111': `Intro\n\n![Shot](https://prod-files-secure.s3.us-west-2.amazonaws.com/ws/alpha-inline.png?X-Amz-Signature=${sig.value})`,
      '22222222-2222-2222-2222-222222222222': 'Beta body with [alpha](https://www.notion.so/Alpha-Post-11111111111111111111111111111111).',
    };

    let return429Once = false;
    let failPageId: string | null = null;
    const observedFilterProps: string[][] = [];
    const silentLogger = { info: () => {}, warn: () => {}, error: () => {} };

    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

      if (url.includes('/v1/databases/db-1')) {
        return new Response(JSON.stringify({ data_sources: [{ id: 'ds-1' }] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      if (url.includes('/v1/data_sources/ds-1/query')) {
        const parsed = new URL(url);
        observedFilterProps.push(parsed.searchParams.getAll('filter_properties'));
        if (return429Once) {
          return429Once = false;
          return new Response(JSON.stringify({ code: 'rate_limited', message: 'Slow down' }), {
            status: 429,
            headers: { 'retry-after': '0', 'content-type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({ results: pages, has_more: false, next_cursor: null }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      const mdMatch = url.match(/\/v1\/pages\/([^/]+)\/markdown/);
      if (mdMatch) {
        const pid = mdMatch[1];
        if (failPageId === pid) {
          return new Response(JSON.stringify({ code: 'internal_server_error', message: 'Boom' }), {
            status: 500,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            object: 'page_markdown',
            page_id: pid,
            markdown: markdownBodies[pid] ?? '',
            truncated: false,
            unknown_block_ids: [],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (url.includes('prod-files-secure.s3.us-west-2.amazonaws.com')) {
        return new Response(new Uint8Array(pngBuffer), {
          status: 200,
          headers: { 'content-type': 'image/png' },
        });
      }

      throw new Error(`Unexpected fetch URL in test: ${url}`);
    };

    const baseOpts = {
      rootDir,
      config: TEST_CONFIG,
      notionToken: 'ntn_test',
      databaseId: 'db-1',
      fetchImpl: mockFetch,
      sleepImpl: async () => {},
      logger: silentLogger,
    };

    // RUN 1: Initial sync (resolves DB -> 1 query -> 2 markdown fetches -> 2 image downloads)
    const run1 = await runSync({ ...baseOpts, mode: 'incremental', dryRun: false });
    expect(run1.hasChanges).toBe(true);
    expect(run1.created.sort()).toEqual(['alpha-post', 'beta-post']);
    expect(run1.counters.databaseResolves).toBe(1);
    expect(run1.counters.metadataQueries).toBe(1);
    expect(run1.counters.markdownFetches).toBe(2);
    expect(run1.counters.assetDownloads).toBe(2);
    expect(run1.counters.assetCacheHits).toBe(0);

    const betaContent = await fs.readFile(
      path.join(rootDir, 'src/content/posts/beta-post.md'),
      'utf8',
    );
    expect(betaContent).toContain('[alpha](/posts/alpha-post)');
    expect(betaContent).toContain('languages:\n  - "English"\n  - "日本語"');
    expect(betaContent).toContain('- "EnglishTag"');
    expect(betaContent).toContain('publishedAt: "2021-03-30T18:15:00+08:00"');
    expect(betaContent).toContain('updatedAt: "2021-03-30T18:15:00+08:00"');

    // Verify alpha-post (CustomTime=null) falls back to CreatedAt and LastEdit
    const alphaContent = await fs.readFile(
      path.join(rootDir, 'src/content/posts/alpha-post.md'),
      'utf8',
    );
    expect(alphaContent).toContain('publishedAt: "2026-12-10T08:00:00.000Z"');
    expect(alphaContent).toContain('updatedAt: "2026-12-20T10:00:00.000Z"');

    // Verify manifest still tracks Notion's authoritative last_edited_time for beta-post
    const run1Manifest = await loadManifest(path.join(rootDir, MANIFEST_FILENAME));
    expect(run1Manifest.pages['22222222-2222-2222-2222-222222222222'].lastEditedTime).toBe(
      '2026-12-20T11:00:00.000Z',
    );

    // Verify filter_properties strictly includes only configured columns
    expect(observedFilterProps[0]).toEqual([
      'title',
      'Slug',
      'Status',
      'CreatedAt',
      'LastEdit',
      'CustomTime',
      'Tag',
      'Language',
    ]);
    expect(observedFilterProps[0]).not.toContain('Category');
    expect(observedFilterProps[0]).not.toContain('Summary');
    expect(observedFilterProps[0]).not.toContain('Cover');

    // RUN 2: No changes -> 0 database resolves (cached in manifest), 1 query, 0 markdown fetches, 0 downloads
    const run2 = await runSync({ ...baseOpts, mode: 'incremental', dryRun: false });
    expect(run2.hasChanges).toBe(false);
    expect(run2.counters.databaseResolves).toBe(0);
    expect(run2.counters.metadataQueries).toBe(1);
    expect(run2.counters.markdownFetches).toBe(0);
    expect(run2.counters.assetDownloads).toBe(0);
    expect(run2.skipped.sort()).toEqual(['alpha-post', 'beta-post']);

    // RUN 3: Edit alpha-post with fresh S3 signatures (same image path), unpublish beta-post
    sig.value = 'sig-v2';
    pages = [
      makeNotionPage({
        id: '11111111-1111-1111-1111-111111111111',
        title: 'Alpha Post v2',
        slug: 'alpha-post',
        lastEditedTime: '2026-12-22T09:00:00.000Z',
        coverUrl: `https://prod-files-secure.s3.us-west-2.amazonaws.com/ws/alpha-cover.png?X-Amz-Signature=${sig.value}`,
      }),
    ];
    markdownBodies['11111111-1111-1111-1111-111111111111'] =
      `Updated intro\n\n![Shot](https://prod-files-secure.s3.us-west-2.amazonaws.com/ws/alpha-inline.png?X-Amz-Signature=${sig.value})`;

    const run3 = await runSync({ ...baseOpts, mode: 'incremental', dryRun: false });
    expect(run3.hasChanges).toBe(true);
    expect(run3.updated).toEqual(['alpha-post']);
    expect(run3.deleted).toEqual(['beta-post']);
    expect(run3.counters.markdownFetches).toBe(1);
    expect(run3.counters.assetDownloads).toBe(0);
    expect(run3.counters.assetCacheHits).toBe(2);
    await expect(
      fs.access(path.join(rootDir, 'src/content/posts/beta-post.md')),
    ).rejects.toThrow();

    // RUN 4: 429 retry on query + persistent 500 on alpha-post -> manifest keeps old timestamp for retry
    return429Once = true;
    failPageId = '11111111-1111-1111-1111-111111111111';
    pages = [
      makeNotionPage({
        id: '11111111-1111-1111-1111-111111111111',
        title: 'Alpha Post v3',
        slug: 'alpha-post',
        lastEditedTime: '2026-12-23T09:00:00.000Z',
      }),
    ];

    const run4 = await runSync({ ...baseOpts, mode: 'incremental', dryRun: false });
    expect(run4.counters.retries).toBeGreaterThanOrEqual(1);
    expect(run4.failed).toHaveLength(1);
    expect(run4.failed[0].slug).toBe('alpha-post');

    const manifestAfterFail = await loadManifest(path.join(rootDir, MANIFEST_FILENAME));
    expect(manifestAfterFail.pages['11111111-1111-1111-1111-111111111111'].lastEditedTime).toBe(
      '2026-12-22T09:00:00.000Z',
    );
  });
});
