import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { deduplicateWpPosts } from '../scripts/migrate-wp/dedup.ts';
import {
  auditConvertedMarkdown,
  convertWordPressHtmlToMarkdown,
} from '../scripts/migrate-wp/html-to-md.ts';
import { runWordPressMigration } from '../scripts/migrate-wp/index.ts';
import { ASCII_KEBAB_RE, normalizeWpSlug } from '../scripts/migrate-wp/slug-map.ts';
import { parseWxrXml } from '../scripts/migrate-wp/wxr-parser.ts';

describe('WordPress WXR parser', () => {
  it('parses only published posts and decodes titles, slugs, languages, and dates', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:wp="http://wordpress.org/export/1.2/">
<channel>
  <item>
    <title><![CDATA[Hello &amp; World]]></title>
    <dc:creator><![CDATA[XGN]]></dc:creator>
    <content:encoded><![CDATA[<h1>Hi</h1>]]></content:encoded>
    <wp:post_id>101</wp:post_id>
    <wp:post_date><![CDATA[2021-04-19 19:31:00]]></wp:post_date>
    <wp:post_name><![CDATA[%e4%b8%ad%e6%96%87-slug]]></wp:post_name>
    <wp:status><![CDATA[publish]]></wp:status>
    <wp:post_type><![CDATA[post]]></wp:post_type>
    <category domain="post_tag" nicename="chinese"><![CDATA[chinese]]></category>
    <category domain="post_tag" nicename="japanese"><![CDATA[japanese]]></category>
  </item>
  <item>
    <title><![CDATA[Draft Item]]></title>
    <wp:post_id>102</wp:post_id>
    <wp:status><![CDATA[draft]]></wp:status>
    <wp:post_type><![CDATA[post]]></wp:post_type>
  </item>
  <item>
    <title><![CDATA[Attachment Item]]></title>
    <wp:post_id>103</wp:post_id>
    <wp:status><![CDATA[inherit]]></wp:status>
    <wp:post_type><![CDATA[attachment]]></wp:post_type>
  </item>
</channel>
</rss>`;

    const posts = parseWxrXml(xml);
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({
      postId: '101',
      creator: 'XGN',
      title: 'Hello & World',
      wpSlug: '中文-slug',
      customTime: '2021-04-19T19:31:00+08:00',
      languages: ['中文', '日本語'],
    });
  });
});

describe('WordPress HTML -> Markdown conversion', () => {
  it('preserves raw unescaped C++ headers inside <pre><code>', () => {
    const html = `<pre><code class="language-cpp line-numbers">#include <bits/stdc++.h>\nvector<int> a;\nif (a < b) return;\n</code></pre>`;
    const res = convertWordPressHtmlToMarkdown(html);
    expect(res.markdown).toBe(
      '```cpp\n#include <bits/stdc++.h>\nvector<int> a;\nif (a < b) return;\n```',
    );
    expect(res.warnings).toEqual([]);
  });

  it('repairs <em> inside inline math without swallowing prose between math spans (#254 & #388)', () => {
    const html =
      'Formula: $\\sum</em>{j=1}^{len_i}{x_i}<em>j=y_i$ and later $x$ can be <em>hit</em> by a weapon at $y$ with $1\\leq i&lt;n$.';
    const res = convertWordPressHtmlToMarkdown(html);
    expect(res.markdown).toContain('$\\sum_{j=1}^{len_i}{x_i}_j=y_i$');
    expect(res.markdown).toContain('$x$ can be *hit* by a weapon at $y$');
    expect(res.markdown).toContain('$1\\leq i<n$');
    expect(res.warnings).toEqual([]);
  });

  it('converts headerless Gutenberg tables to valid GFM pipe tables (#63)', () => {
    const html = `<!-- wp:table --><table class="wp-block-table"><tbody><tr><td>Name</td><td>Score</td></tr><tr><td>XGN</td><td>60<br /></td></tr><tr><td>ZKY</td><td>60</td></tr></tbody></table><!-- /wp:table -->`;
    const res = convertWordPressHtmlToMarkdown(html);
    expect(res.markdown).toBe(
      ['| Name | Score |', '| --- | --- |', '| XGN | 60 |', '| ZKY | 60 |'].join('\n'),
    );
    expect(res.warnings).toEqual([]);
  });

  it('converts Gutenberg javascript:alert buttons safely with zero javascript: links (#63)', () => {
    const html = `<!-- wp:button -->
<div class="wp-block-button"><a class="wp-block-button__link" href="javascript:alert(&quot;秘密信息1&quot;)">神秘信息1</a></div>
<!-- /wp:button -->
<!-- wp:button -->
<div class="wp-block-button"><a class="wp-block-button__link" href="javascript:alert(&quot;橘猫不怕人(●'◡'●)&quot;)">神秘信息2</a></div>
<!-- /wp:button -->`;
    const res = convertWordPressHtmlToMarkdown(html);
    expect(res.markdown).toBe('> **神秘信息1**：秘密信息1\n\n> **神秘信息2**：橘猫不怕人(●\'◡\'●)');
    expect(res.warnings).toEqual([]);
  });

  it('converts Highcharts <script> blocks into score tables and strips container div (#159)', () => {
    const html = `<h1>得点</h1>
<div id="container" style="min-width: 400px"></div>
<script src="https://code.highcharts.com.cn/highcharts/highcharts.js"></script>
<script>
Highcharts.chart('container', {
  xAxis: { categories: ['剧情', '难度', '音乐'] },
  series: [
    { name: '本作', data: [4, 7, 8] },
    { name: '平均', data: [6, 6, 7] }
  ]
});
</script>`;
    const res = convertWordPressHtmlToMarkdown(html);
    expect(res.markdown).toContain('| 项目 | 本作 | 平均 |');
    expect(res.markdown).toContain('| 剧情 | 4 | 6 |');
    expect(res.markdown).toContain('| 音乐 | 8 | 7 |');
    expect(res.markdown).not.toContain('<script');
    expect(res.markdown).not.toContain('<div');
    expect(res.warnings).toEqual([]);
  });

  it('converts <audio>, YouTube <iframe>, linked <img>, nested lists, and obfuscated mailto', () => {
    const html = `
<audio controls><source src="https://upload.thwiki.cc/9/94/th17_13.mp3" type="audio/mpeg"></audio>
<iframe src="https://www.youtube.com/embed/poKI_MY0Bkw" allowfullscreen></iframe>
<a href="https://example.com/view"><img src="https://i.loli.net/test.png" alt="pic" /></a>
<ul><li>top<ul><li>nested</li></ul></li></ul>
<ol><li>$L=I+2$</p></li><li><p>second</p></li></ol>
<a href="&#x6d;&#x61;&#x69;&#x6c;&#x74;&#x6f;&#x3a;a&#64;b.com">email</a>
`;
    const res = convertWordPressHtmlToMarkdown(html);
    expect(res.markdown).toContain('🎵 Audio: [th17_13.mp3](https://upload.thwiki.cc/9/94/th17_13.mp3)');
    expect(res.markdown).toContain('🔗 Embed: [https://www.youtube.com/watch?v=poKI_MY0Bkw](https://www.youtube.com/watch?v=poKI_MY0Bkw)');
    expect(res.markdown).toContain('![pic](https://i.loli.net/test.png)');
    expect(res.imageUrls).toEqual(['https://i.loli.net/test.png']);
    expect(res.markdown).toContain('- top\n  - nested');
    expect(res.markdown).toContain('1. $L=I+2$\n2. second');
    expect(res.markdown).toContain('[email](mailto:a@b.com)');
    expect(res.warnings).toEqual([]);
    expect(auditConvertedMarkdown(res.markdown)).toEqual([]);
  });

  it('separates prose immediately before and after HTML lists with blank lines', () => {
    const html = 'Before list:<ul><li>one</li><li>two</li></ul>After list.';
    const res = convertWordPressHtmlToMarkdown(html);
    expect(res.markdown).toBe('Before list:\n\n- one\n- two\n\nAfter list.');
    expect(res.warnings).toEqual([]);
  });
});

describe('Slug normalization & deduplication', () => {
  it('normalizes OBCYSIO, curated, and fallback slugs to pure ASCII kebab-case', () => {
    expect(
      normalizeWpSlug({
        postId: '1897',
        wpSlug: 'orange-boy-can-you-solve-it-out-ep-66-2',
        title: 'Orange Boy Can You Solve It Out? Ep. 67',
      }),
    ).toBe('obcysio-67');

    expect(
      normalizeWpSlug({
        postId: '1399',
        wpSlug: 'orange-boy-can-you-solve-it-out-ep-61',
        title: 'Orange Boy Can You Solve It Out? Ep. 60.5',
      }),
    ).toBe('obcysio-60-5');

    expect(
      normalizeWpSlug({
        postId: '1776',
        wpSlug: '一种基于反向rpc的简易可重连通用的非延迟重视型',
        title: '一种基于反向RPC的简易可重连通用的非延迟重视型单权威服务器客户端架构的多人游戏实现',
      }),
    ).toBe('reverse-rpc-multiplayer-game-architecture');

    expect(
      ASCII_KEBAB_RE.test(
        normalizeWpSlug({
          postId: '9999',
          wpSlug: 'Some_Weird  Slug!!',
          title: 'Whatever',
        }),
      ),
    ).toBe(true);
  });

  it('excludes stubs, skips exact duplicates, and keeps ZJSTG2 Release! (#827)', () => {
    const sharedBody =
      '这是一篇很长的测试文章正文用于检测八元语法重复度。我们在这里写足够多的汉字来触发精确去重算法。欢迎来到地狱洞工作室的博客世界。';
    const posts = [
      {
        postId: '7',
        postType: 'post',
        status: 'publish',
        creator: 'XGN',
        title: 'Test Article',
        wpSlug: 'test-article',
        postDate: '2021-04-13 20:21:20',
        customTime: '2021-04-13T20:21:20+08:00',
        rawHtml: 'test',
        rawTags: ['english'],
        rawCategories: [],
        languages: ['English'],
      },
      {
        postId: '509',
        postType: 'post',
        status: 'publish',
        creator: 'XGN',
        title: '狼与香辛料杂谈',
        wpSlug: 'spice-and-wolf',
        postDate: '2021-02-13 10:00:00',
        customTime: '2021-02-13T10:00:00+08:00',
        rawHtml: sharedBody,
        rawTags: ['chinese'],
        rawCategories: [],
        languages: ['中文'],
      },
      {
        postId: '827',
        postType: 'post',
        status: 'publish',
        creator: 'XGN',
        title: 'ZJSTG2 Release!',
        wpSlug: 'zjstg2-release',
        postDate: '2022-06-30 20:49:45',
        customTime: '2022-06-30T20:49:45+08:00',
        rawHtml: 'After four months of development, here is ZJSTG2 with English release notes!',
        rawTags: ['english'],
        rawCategories: [],
        languages: ['English'],
      },
    ];

    const dedup = deduplicateWpPosts(posts, [
      {
        title: 'Random Diary No. 2 - 狼与香辛料杂谈',
        slug: 'random-diary-2',
        date: '2021-02-13',
        bodyText: sharedBody,
      },
      {
        title: 'ZJSTG2发布后记',
        slug: 'zjstg2-release-note',
        date: '2022-06-30',
        bodyText: '完全不同的中文开发感想和心得体会。',
      },
    ]);

    expect(dedup.excluded.map((e) => e.post.postId)).toEqual(['7']);
    expect(dedup.exactDuplicates.map((e) => e.post.postId)).toEqual(['509']);
    expect(dedup.likelyDuplicates.map((e) => e.post.postId)).toEqual(['827']);
  });
});

describe('runWordPressMigration (mocked Notion API)', () => {
  it('uploads images with .club -> .top fallback, creates Draft pages, and replaces NOTIONIMGSLOT marker', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wp-mig-test-'));
    const xmlPath = path.join(tmpDir, 'export.xml');
    await fs.writeFile(
      xmlPath,
      `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:wp="http://wordpress.org/export/1.2/">
<channel>
  <item>
    <title><![CDATA[Orange Boy Can You Solve It Out? Ep.2]]></title>
    <dc:creator><![CDATA[XGN]]></dc:creator>
    <content:encoded><![CDATA[Problem text <img src="https://blog.hellholestudios.club/wp-content/uploads/a.png" alt="fig1" />]]></content:encoded>
    <wp:post_id>112</wp:post_id>
    <wp:post_date><![CDATA[2019-04-16 12:00:00]]></wp:post_date>
    <wp:post_name><![CDATA[orange-boy-can-you-solve-it-out-ep-2]]></wp:post_name>
    <wp:status><![CDATA[publish]]></wp:status>
    <wp:post_type><![CDATA[post]]></wp:post_type>
    <category domain="post_tag" nicename="english"><![CDATA[english]]></category>
  </item>
</channel>
</rss>`,
    );

    const calls: Array<{ method: string; url: string; body?: unknown }> = [];
    let createdMarkdown = '';
    const fakePng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';
      calls.push({ method, url, body: init?.body });

      if (url === 'https://blog.hellholestudios.club/wp-content/uploads/a.png') {
        return new Response('not found', { status: 404, statusText: 'Not Found' });
      }
      if (url === 'https://blog.hellholestudios.top/wp-content/uploads/a.png') {
        return new Response(fakePng, { status: 200, headers: { 'content-type': 'image/png' } });
      }
      if (method === 'GET' && url.endsWith('/v1/data_sources/ds-1')) {
        return Response.json({
          properties: {
            名称: { type: 'title' },
            Slug: { type: 'rich_text' },
            Status: { type: 'status' },
            Language: { type: 'multi_select' },
            CustomTime: { type: 'date' },
          },
        });
      }
      if (method === 'POST' && url.includes('/v1/data_sources/ds-1/query')) {
        return Response.json({ results: [], has_more: false });
      }
      if (method === 'POST' && url.endsWith('/v1/file_uploads')) {
        return Response.json({ id: 'fu-1', upload_url: 'https://api.notion.com/v1/file_uploads/fu-1/send' });
      }
      if (method === 'POST' && url.endsWith('/v1/file_uploads/fu-1/send')) {
        return Response.json({ id: 'fu-1', status: 'uploaded' });
      }
      if (method === 'POST' && url.endsWith('/v1/pages')) {
        const parsed = JSON.parse(String(init?.body)) as { markdown: string; properties: Record<string, unknown> };
        createdMarkdown = parsed.markdown;
        expect(parsed.properties.Slug).toEqual({
          rich_text: [{ type: 'text', text: { content: 'obcysio-2' } }],
        });
        expect(parsed.properties.Status).toEqual({ status: { name: 'Draft' } });
        expect(parsed.properties.CustomTime).toEqual({ date: { start: '2019-04-16T12:00:00+08:00' } });
        expect(parsed.properties.Language).toEqual({ multi_select: [{ name: 'English' }] });
        return Response.json({ id: 'page-112' });
      }
      if (method === 'GET' && url.includes('/v1/blocks/page-112/children')) {
        return Response.json({
          results: [
            {
              id: 'blk-marker',
              type: 'paragraph',
              paragraph: { rich_text: [{ plain_text: 'NOTIONIMGSLOT0END' }] },
            },
          ],
          has_more: false,
        });
      }
      if (method === 'PATCH' && url.endsWith('/v1/blocks/page-112/children')) {
        return Response.json({ results: [{ id: 'blk-img' }] });
      }
      if (method === 'DELETE' && url.endsWith('/v1/blocks/blk-marker')) {
        return Response.json({ id: 'blk-marker', archived: true });
      }
      throw new Error(`Unexpected fetch: ${method} ${url}`);
    };

    try {
      const report = await runWordPressMigration({
        rootDir: tmpDir,
        xmlPath,
        dryRun: false,
        offline: false,
        uploadImages: true,
        requestsPerSecond: 100,
        notionToken: 'secret',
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
          image: { maxWidth: 1280, webpQuality: 75, downloadExternalImages: true },
          concurrency: 2,
        },
        fetchImpl: mockFetch,
        sleepImpl: async () => {},
        logger: { info: () => {}, warn: () => {}, error: () => {} },
      });

      expect(createdMarkdown).toContain('NOTIONIMGSLOT0END');
      expect(report.created).toEqual(['obcysio-2']);
      expect(report.imagesUploaded).toBe(1);
      expect(report.failed).toEqual([]);
      expect(calls.some((c) => c.method === 'DELETE' && c.url.endsWith('/v1/blocks/blk-marker'))).toBe(true);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
