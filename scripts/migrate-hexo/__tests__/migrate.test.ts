import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { runMigration } from '../index.ts';
import {
  normalizeHexoDate,
  parseHexoPost,
  preprocessHexoMarkdown,
} from '../parser.ts';
import { RateLimiter } from '../rate-limiter.ts';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'hexo-migrate-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })));
});

describe('hexo parser & preprocessor', () => {
  it('normalizes single-digit Hexo dates and handles missing dates as null', () => {
    expect(normalizeHexoDate('2024-3-21 20:17:00')).toBe('2024-03-21T20:17:00+08:00');
    expect(normalizeHexoDate('2021-01-01 00:00:00')).toBe('2021-01-01T00:00:00+08:00');
    expect(normalizeHexoDate('2022-5-9')).toBe('2022-05-09');
    expect(normalizeHexoDate(undefined)).toBeNull();
  });

  it('extracts languages from CRLF frontmatter and ignores non-language tags/categories', () => {
    const raw = [
      '---',
      'title: "Unweekly Report 2021 No. 3"',
      'date: 2021-3-30 18:15:00',
      'categories:',
      '- Diary',
      '- Unweekly',
      'tags:',
      '- OI',
      '- English',
      '- Chinese',
      '- Japanese',
      '---',
      'Hello world!',
    ].join('\r\n');

    const post = parseHexoPost('/tmp/unweekly-3.md', raw, 'post');
    expect(post.slug).toBe('unweekly-3');
    expect(post.title).toBe('Unweekly Report 2021 No. 3');
    expect(post.customTime).toBe('2021-03-30T18:15:00+08:00');
    expect(post.languages).toEqual(['English', '中文', '日本語']);
  });

  it('converts mathjax tags, unwraps linked images, converts html imgs, decodes &#37;, strips more marker, and preserves code blocks', () => {
    const body = [
      'Inline math {% mathjax %} \\alpha + \\beta {% endmathjax %} here.',
      '',
      '{% mathjax %}',
      'x = y^2',
      '{% endmathjax %}',
      '',
      '<!-- more -->',
      '',
      '[![](https://blog.hellholestudios.top/a.jpg)](https://blog.hellholestudios.top/a.jpg)',
      '',
      '<img src="https://blog.hellholestudios.top/b.png" alt="Exam" width="170" />',
      '',
      '[OI-wiki](https://oi-wiki.org/basic/binary/#&#37;E4&#37;B8&#37;89)',
      '',
      '```md',
      '{% mathjax %}keep literal{% endmathjax %}',
      '<img src="https://example.com/skip.png" />',
      '```',
    ].join('\n');

    const res = preprocessHexoMarkdown(body);
    expect(res.markdown).toContain('Inline math $\\alpha + \\beta$ here.');
    expect(res.markdown).toContain('$$\nx = y^2\n$$');
    expect(res.markdown).not.toContain('<!-- more -->');
    expect(res.markdown).toContain('![](https://blog.hellholestudios.top/a.jpg)');
    expect(res.markdown).toContain('![Exam](https://blog.hellholestudios.top/b.png)');
    expect(res.markdown).toContain('[OI-wiki](https://oi-wiki.org/basic/binary/#%E4%B8%89)');
    expect(res.markdown).toContain('{% mathjax %}keep literal{% endmathjax %}');
    expect(res.imageUrls).toEqual([
      'https://blog.hellholestudios.top/a.jpg',
      'https://blog.hellholestudios.top/b.png',
    ]);
  });
});

describe('RateLimiter', () => {
  it('enforces at most 2 requests per second (500ms min spacing)', async () => {
    let clock = 1000;
    const sleeps: number[] = [];
    const limiter = new RateLimiter({
      requestsPerSecond: 2,
      nowImpl: () => clock,
      sleepImpl: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
    });

    await limiter.wait();
    clock += 120; // too early
    await limiter.wait();
    clock += 600; // already waited enough
    await limiter.wait();

    expect(sleeps).toEqual([380]);
    expect(limiter.totalCalls).toBe(3);
  });
});

describe('runMigration end-to-end (mocked Notion API)', () => {
  it('skips existing slugs, uploads valid images via file_uploads, falls back on dead links, sets Draft & CustomTime, and omits Tag', async () => {
    const rootDir = await makeTempDir();
    const sourceDir = path.join(rootDir, 'source');
    await fs.mkdir(path.join(sourceDir, '_posts'), { recursive: true });
    await fs.mkdir(path.join(sourceDir, '_drafts'), { recursive: true });

    await fs.writeFile(
      path.join(sourceDir, '_posts', 'already-there.md'),
      '---\ntitle: Existing\ndate: 2023-1-1 00:00:00\ntags:\n- Chinese\n---\nOld content',
    );
    await fs.writeFile(
      path.join(sourceDir, '_posts', 'new-post.md'),
      [
        '---',
        'title: New Migrated Post',
        'date: 2024-5-17 18:33:00',
        'tags:',
        '- OI',
        '- Chinese',
        '---',
        'Live img:',
        '',
        '![](https://img.example.com/ok.png)',
        '',
        'Dead img:',
        '',
        '![Dead](https://img.example.com/missing.png)',
      ].join('\n'),
    );

    const pngBuffer = await sharp({
      create: { width: 10, height: 10, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 1 } },
    })
      .png()
      .toBuffer();

    const createdPayloads: Array<Record<string, unknown>> = [];
    const blockCalls: Array<{ method: string; url: string; body?: Record<string, unknown> }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url === 'https://img.example.com/ok.png') {
        return new Response(new Uint8Array(pngBuffer), {
          status: 200,
          headers: { 'content-type': 'image/png' },
        });
      }
      if (url === 'https://img.example.com/missing.png') {
        return new Response('Not Found', { status: 404, statusText: 'Not Found' });
      }
      if (url.endsWith('/v1/data_sources/ds-1')) {
        return new Response(
          JSON.stringify({
            properties: {
              Name: { type: 'title' },
              Slug: { type: 'rich_text' },
              Status: { type: 'status' },
              Language: { type: 'multi_select' },
              CustomTime: { type: 'date' },
              Tag: { type: 'multi_select' },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('/v1/data_sources/ds-1/query')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                in_trash: false,
                properties: {
                  Slug: { type: 'rich_text', rich_text: [{ plain_text: 'already-there' }] },
                },
              },
            ],
            has_more: false,
            next_cursor: null,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.endsWith('/v1/file_uploads')) {
        return new Response(
          JSON.stringify({
            id: 'upload-uuid-1',
            upload_url: 'https://api.notion.com/v1/file_uploads/upload-uuid-1/send',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.endsWith('/v1/file_uploads/upload-uuid-1/send')) {
        return new Response(JSON.stringify({ id: 'upload-uuid-1', status: 'uploaded' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.endsWith('/v1/pages') && method === 'POST') {
        createdPayloads.push(JSON.parse(String(init?.body ?? '{}')));
        return new Response(JSON.stringify({ id: 'new-page-id' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/v1/blocks/new-page-id/children') && method === 'GET') {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 'marker-block-1',
                type: 'paragraph',
                has_children: false,
                paragraph: { rich_text: [{ plain_text: 'NOTIONIMGSLOT0END' }] },
              },
            ],
            has_more: false,
            next_cursor: null,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.endsWith('/v1/blocks/new-page-id/children') && method === 'PATCH') {
        blockCalls.push({ method, url, body: JSON.parse(String(init?.body ?? '{}')) });
        return new Response(JSON.stringify({ results: [{ id: 'real-img-1' }] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.endsWith('/v1/blocks/marker-block-1') && method === 'DELETE') {
        blockCalls.push({ method, url });
        return new Response(JSON.stringify({ id: 'marker-block-1', in_trash: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      throw new Error(`Unexpected fetch URL: ${method} ${url}`);
    };

    const report = await runMigration({
      rootDir,
      sourceDir,
      dryRun: false,
      offline: false,
      uploadImages: true,
      requestsPerSecond: 2,
      notionToken: 'ntn_test',
      dataSourceId: 'ds-1',
      config: {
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
        image: { maxWidth: 1600, webpQuality: 80, downloadExternalImages: false },
        concurrency: 2,
      },
      fetchImpl: mockFetch,
      sleepImpl: async () => {},
      logger: { info: () => {}, warn: () => {}, error: () => {} },
    });

    expect(report.skippedExisting).toBe(1);
    expect(report.created).toEqual(['new-post']);
    expect(report.imagesUploaded).toBe(1);
    expect(report.imagesDeadFallback).toHaveLength(1);
    expect(report.imagesDeadFallback[0].url).toBe('https://img.example.com/missing.png');

    expect(createdPayloads).toHaveLength(1);
    const payload = createdPayloads[0] as {
      parent: { data_source_id: string };
      properties: Record<string, unknown>;
      markdown: string;
    };
    expect(payload.parent.data_source_id).toBe('ds-1');
    expect(payload.properties.Status).toEqual({ status: { name: 'Draft' } });
    expect(payload.properties.Language).toEqual({ multi_select: [{ name: '中文' }] });
    expect(payload.properties.CustomTime).toEqual({
      date: { start: '2024-05-17T18:33:00+08:00' },
    });
    expect(payload.properties.Tag).toBeUndefined();
    expect(payload.markdown).toContain('NOTIONIMGSLOT0END');
    expect(payload.markdown).not.toContain('__NOTION_UPLOAD');
    expect(payload.markdown).not.toContain('file-upload://');
    expect(payload.markdown).toContain('![Dead](https://img.example.com/missing.png)');

    expect(blockCalls).toHaveLength(2);
    expect(blockCalls[0].method).toBe('PATCH');
    expect(blockCalls[0].body).toEqual({
      children: [
        {
          object: 'block',
          type: 'image',
          image: {
            type: 'file_upload',
            file_upload: { id: 'upload-uuid-1' },
            caption: [],
          },
        },
      ],
      position: {
        type: 'after_block',
        after_block: { id: 'marker-block-1' },
      },
    });
    expect(blockCalls[1]).toEqual({
      method: 'DELETE',
      url: 'https://api.notion.com/v1/blocks/marker-block-1',
    });
  });

  it('inserts file_upload image after marker block and deletes marker directly', async () => {
    const calls: Array<{ method: string; url: string; body?: unknown }> = [];
    const { attachImageToBlock } = await import('../index.ts');
    const limiter = new RateLimiter({
      requestsPerSecond: 1000,
      nowImpl: () => 0,
      sleepImpl: async () => {},
    });

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = (init?.method ?? 'GET').toUpperCase();
      calls.push({
        method,
        url,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });

      if (method === 'PATCH' && url.endsWith('/v1/blocks/parent-page/children')) {
        return new Response(JSON.stringify({ results: [{ id: 'new-img' }] }), { status: 200 });
      }
      if (method === 'DELETE' && url.endsWith('/v1/blocks/marker-1')) {
        return new Response(JSON.stringify({ id: 'marker-1', in_trash: true }), { status: 200 });
      }
      throw new Error(`Unexpected: ${method} ${url}`);
    };

    const mode = await attachImageToBlock({
      blockId: 'marker-1',
      parentBlockId: 'parent-page',
      fileUploadId: 'fu-999',
      caption: '啊啊啊',
      apiBase: 'https://api.notion.com',
      token: 'ntn_test',
      notionVersion: '2026-12-01',
      rateLimiter: limiter,
      fetchImpl: mockFetch,
      sleepImpl: async () => {},
    });

    expect(mode).toBe('replaced');
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'PATCH https://api.notion.com/v1/blocks/parent-page/children',
      'DELETE https://api.notion.com/v1/blocks/marker-1',
    ]);
    expect(calls[0].body).toEqual({
      children: [
        {
          object: 'block',
          type: 'image',
          image: {
            type: 'file_upload',
            file_upload: { id: 'fu-999' },
            caption: [{ type: 'text', text: { content: '啊啊啊' } }],
          },
        },
      ],
      position: {
        type: 'after_block',
        after_block: { id: 'marker-1' },
      },
    });
  });
});
