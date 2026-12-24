import { describe, expect, it } from 'vitest';
import { buildFrontmatter, transformNotionMarkdown } from '../markdown.ts';
import type { NotionPageMeta } from '../types.ts';

describe('markdown transformer', () => {
  it('converts callout, toggle, color span, spacer, and internal Notion links', async () => {
    const raw = [
      '<p />',
      '',
      '<callout icon="💡" color="blue_bg">',
      'Important **note**',
      '</callout>',
      '',
      '<toggle>',
      'Expand me',
      '',
      '- Hidden item 1',
      '- Hidden item 2',
      '</toggle>',
      '',
      'See <span color="orange">highlight</span> and [other post](https://www.notion.so/my-workspace/Other-Post-1234567890abcdef1234567890abcdef).',
      '',
      '```md',
      '<callout icon="x">stay literal inside code block</callout>',
      '```',
      '',
      '<unknown url="https://example.com" alt="embed"/>',
    ].join('\n');

    const warnings: string[] = [];
    const result = await transformNotionMarkdown(raw, {
      slug: 'sample',
      publishedSlugByPageId: new Map([
        ['1234567890abcdef1234567890abcdef', 'other-post'],
      ]),
      resolveAsset: async (url) => ({ kind: 'external', url }),
      warn: (msg) => warnings.push(msg),
    });

    expect(result.markdown).toContain('<aside class="notion-callout" data-color="blue_bg" data-icon="💡">');
    expect(result.markdown).toContain('Important **note**');
    expect(result.markdown).toContain('<details class="notion-toggle">\n<summary>Expand me</summary>');
    expect(result.markdown).toContain('- Hidden item 1');
    expect(result.markdown).toContain('<span class="notion-color-orange">highlight</span>');
    expect(result.markdown).toContain('[other post](/posts/other-post)');
    expect(result.markdown).not.toContain('<p />');
    expect(warnings.some((w) => w.includes('<unknown>'))).toBe(true);
  });

  it('rewrites markdown and HTML images via resolveAsset callback', async () => {
    const raw = [
      '![Diagram](https://prod-files-secure.s3.us-west-2.amazonaws.com/a/b.png?X-Amz-Signature=1)',
      '',
      '<img src="https://prod-files-secure.s3.us-west-2.amazonaws.com/a/b.png?X-Amz-Signature=1" alt="dup" />',
    ].join('\n');

    let calls = 0;
    const result = await transformNotionMarkdown(raw, {
      slug: 'img-post',
      publishedSlugByPageId: new Map(),
      resolveAsset: async () => {
        calls += 1;
        return {
          kind: 'local',
          relativePath: '../../assets/posts/img-post/abc123.webp',
          assetRelKey: 'img-post/abc123.webp',
          cacheHit: false,
        };
      },
      warn: () => {},
    });

    // Same URL inside one post should only call resolveAsset once.
    expect(calls).toBe(1);
    expect(result.assetRelKeys).toEqual(['img-post/abc123.webp']);
    expect(result.markdown).toContain('![Diagram](../../assets/posts/img-post/abc123.webp)');
    expect(result.markdown).toContain('src="../../assets/posts/img-post/abc123.webp"');
  });

  it('rewrites Notion v2 <image>, <columns>, <link-preview>, <quote>, <table-of-contents>, and HTML headings', async () => {
    const raw = [
      '<table-of-contents color="gray" />',
      '',
      '<h2>',
      '必不可少的交通环节',
      '</h2>',
      '',
      '- Bullet with image:',
      '    <image source="https://prod-files-secure.s3.us-west-2.amazonaws.com/ws/bullet.png?X-Amz-Signature=1#notion_record=block.1" />',
      '',
      '<image source="https://prod-files-secure.s3.us-west-2.amazonaws.com/ws/solo.png?X-Amz-Signature=2#notion_record=block.2" />',
      '',
      '<columns>',
      '<column ratio="50">',
      '<image source="https://prod-files-secure.s3.us-west-2.amazonaws.com/ws/left.jpeg?X-Amz-Signature=3#notion_record=block.3">',
      '左边配图 [note]',
      '</image>',
      '</column>',
      '<column ratio="50">',
      '<image source="https://prod-files-secure.s3.us-west-2.amazonaws.com/ws/right.jpeg?X-Amz-Signature=4#notion_record=block.4">',
      '右边配图',
      '</image>',
      '</column>',
      '</columns>',
      '',
      '<quote>',
      'A quoted line.',
      '</quote>',
      '',
      'Ref: <link-preview url="https://app.notion.com/p/abc" source="https://github.com/example/repo" />',
    ].join('\n');

    const resolvedUrls: string[] = [];
    const result = await transformNotionMarkdown(raw, {
      slug: 'v2-post',
      publishedSlugByPageId: new Map(),
      resolveAsset: async (url) => {
        resolvedUrls.push(url);
        const name = new URL(url).pathname.split('/').pop()!.replace(/\.\w+$/, '');
        return {
          kind: 'local',
          relativePath: `../../assets/posts/v2-post/${name}.webp`,
          assetRelKey: `v2-post/${name}.webp`,
          cacheHit: false,
        };
      },
      warn: () => {},
    });

    expect(resolvedUrls).toHaveLength(4);
    expect(result.assetRelKeys).toHaveLength(4);
    expect(result.markdown).not.toContain('<table-of-contents');
    expect(result.markdown).not.toContain('<image ');
    expect(result.markdown).toContain('## 必不可少的交通环节');
    expect(result.markdown).toContain('    ![](../../assets/posts/v2-post/bullet.webp)');
    expect(result.markdown).toContain('![](../../assets/posts/v2-post/solo.webp)');
    expect(result.markdown).toContain('<div class="notion-columns">');
    expect(result.markdown).toContain('<div class="notion-column" style="--col-ratio: 50">');
    expect(result.markdown).toContain(
      '<figure class="notion-figure">\n\n![左边配图 \\[note\\]](../../assets/posts/v2-post/left.webp)\n\n<figcaption>左边配图 [note]</figcaption>\n</figure>',
    );
    expect(result.markdown).toContain(
      '<figure class="notion-figure">\n\n![右边配图](../../assets/posts/v2-post/right.webp)\n\n<figcaption>右边配图</figcaption>\n</figure>',
    );
    expect(result.markdown).toContain('<blockquote class="notion-quote">');
    expect(result.markdown).toContain('[https://github.com/example/repo](https://github.com/example/repo)');
  });

  it('builds safely quoted YAML frontmatter', () => {
    const meta: NotionPageMeta = {
      pageId: 'pid-1',
      title: 'Title: with "quotes" & colon',
      slug: 'safe-title',
      status: 'Published',
      publishedAt: '2026-12-23',
      lastEditedTime: '2026-12-23T08:00:00.000Z',
      tags: ['Astro', '中文标签'],
      language: 'zh-CN',
      updatedAt: '2026-12-24T04:00:00.000Z',
      category: 'Notes',
      summary: 'Line one summary',
      inTrash: false,
    };

    const fm = buildFrontmatter(meta, {
      kind: 'local',
      relativePath: '../../assets/posts/safe-title/cover.webp',
      assetRelKey: 'safe-title/cover.webp',
      cacheHit: false,
    });

    expect(fm).toContain('title: "Title: with \\"quotes\\" & colon"');
    expect(fm).toContain('language: "zh-CN"');
    expect(fm).toContain('updatedAt: "2026-12-24T04:00:00.000Z"');
    expect(fm).toContain('cover: "../../assets/posts/safe-title/cover.webp"');
    expect(fm).toContain('- "中文标签"');
  });
});
