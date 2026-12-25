import { describe, expect, it } from 'vitest';
import { extractPreviewMarkdown, renderPostPreview } from '../preview.ts';

describe('post preview extractor & renderer', () => {
  it('respects manual <!-- more --> cut marker', () => {
    const body = [
      'Opening intro line.',
      '',
      '<!-- more -->',
      '',
      'Everything after should not appear.',
    ].join('\n');

    const res = extractPreviewMarkdown(body);
    expect(res.truncated).toBe(true);
    expect(res.markdown).toBe('Opening intro line.');
    expect(res.markdown).not.toContain('after should not appear');
  });

  it('skips heavy figure/columns/image blocks and trims trailing orphan heading', () => {
    const body = [
      '# 序',
      '',
      '这是一段简短的开场介绍。',
      '',
      '<div class="notion-columns">',
      '<div class="notion-column">',
      '![photo](../../assets/posts/demo/a.webp)',
      '</div>',
      '</div>',
      '',
      '<figure class="notion-figure">',
      '![photo2](../../assets/posts/demo/b.webp)',
      '<figcaption>Caption</figcaption>',
      '</figure>',
      '',
      '![solo](../../assets/posts/demo/c.webp)',
      '',
      '# 孤立标题',
    ].join('\n');

    const res = extractPreviewMarkdown(body);
    expect(res.truncated).toBe(true);
    expect(res.markdown).toContain('这是一段简短的开场介绍。');
    expect(res.markdown).not.toContain('<figure');
    expect(res.markdown).not.toContain('notion-columns');
    expect(res.markdown).not.toContain('![solo]');
    expect(res.markdown).not.toContain('# 孤立标题');
  });

  it('keeps short code blocks intact and stops before overly long code blocks', () => {
    const shortBody = [
      'Short snippet:',
      '',
      '```kotlin',
      'val x = 1',
      'val y = 2',
      '```',
    ].join('\n');
    const shortRes = extractPreviewMarkdown(shortBody);
    expect(shortRes.truncated).toBe(false);
    expect(shortRes.markdown).toContain('val y = 2');

    const longCode = [
      'Before long code.',
      '',
      '```ts',
      ...Array.from({ length: 15 }, (_, i) => `const v${i} = ${i};`),
      '```',
    ].join('\n');
    const longRes = extractPreviewMarkdown(longCode);
    expect(longRes.truncated).toBe(true);
    expect(longRes.markdown).toBe('Before long code.');
  });

  it('renders sanitized rich HTML with KaTeX math, demoted headings, and clickable links', async () => {
    const body = [
      '# Section Title',
      '',
      'See [docs](https://example.com), [internal](/posts/demo), and $x > 0$.',
      '',
      '> Quoted note',
    ].join('\n');

    const rendered = await renderPostPreview(body);
    expect(rendered.html).toContain('class="preview-heading preview-h1"');
    expect(rendered.html).not.toContain('<h1');
    expect(rendered.html).toMatch(
      /<a\b[^>]*href="https:\/\/example\.com"[^>]*class="preview-link"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>docs<\/a>/,
    );
    expect(rendered.html).toMatch(/<a\b[^>]*href="\/posts\/demo"[^>]*class="preview-link"[^>]*>internal<\/a>/);
    expect(rendered.html).not.toMatch(/href="\/posts\/demo"[^>]*target="_blank"/);
    expect(rendered.html).toContain('class="katex"');
    expect(rendered.html).toContain('<blockquote>');
  });

  it('marks visually tall CJK posts as truncated even below maxChars/maxBlocks', () => {
    const tallCjkBody = Array.from(
      { length: 8 },
      () =>
        '这是一段包含较多汉字的中文段落，用于模拟在固定宽度卡片中会自动换行成两到三行的真实文章内容。',
    ).join('\n\n');
    const tallRes = extractPreviewMarkdown(tallCjkBody);
    expect(tallRes.truncated).toBe(true);

    const shortCjkBody = [
      '第一段很短的中文简介。',
      '',
      '第二段也只有一句话。',
    ].join('\n');
    const shortRes = extractPreviewMarkdown(shortCjkBody);
    expect(shortRes.truncated).toBe(false);
  });
});
