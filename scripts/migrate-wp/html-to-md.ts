import { decodeHtmlEntities } from './wxr-parser.ts';

export interface ConvertResult {
  markdown: string;
  imageUrls: string[];
  warnings: string[];
}

function parseHtmlAttr(attrStr: string, name: string): string {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = attrStr.match(re);
  return (m?.[1] ?? m?.[2] ?? '').trim();
}

function cleanUrl(raw: string): string {
  return decodeHtmlEntities(raw).replaceAll('&#37;', '%').trim();
}

function escapeTableCell(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\|/g, '\\|');
}

function parseHighchartsToMarkdown(scriptBody: string): string | null {
  if (!/Highcharts\.chart\s*\(/i.test(scriptBody)) return null;

  const catMatch = scriptBody.match(/categories\s*:\s*\[([\s\S]*?)\]/);
  if (!catMatch) return null;

  const categories = [...catMatch[1].matchAll(/['"]([^'"]*)['"]/g)].map((m) => m[1].trim());
  if (categories.length === 0) return null;

  const seriesBlockMatch = scriptBody.match(/series\s*:\s*\[([\s\S]*?)\]\s*\}\s*\)\s*;?/);
  if (!seriesBlockMatch) return null;

  const seriesRows: Array<{ name: string; data: string[] }> = [];
  const objRe = /\{([^{}]*name\s*:\s*['"][^'"]*['"][^{}]*data\s*:\s*\[[^\]]*\][^{}]*)\}/g;
  for (const m of seriesBlockMatch[1].matchAll(objRe)) {
    const chunk = m[1];
    const nameMatch = chunk.match(/name\s*:\s*['"]([^'"]*)['"]/);
    const dataMatch = chunk.match(/data\s*:\s*\[([^\]]*)\]/);
    if (!nameMatch || !dataMatch) continue;
    const values = dataMatch[1]
      .split(',')
      .map((v) => v.trim().replace(/^['"]|['"]$/g, ''))
      .filter(Boolean);
    if (values.length > 0) {
      seriesRows.push({ name: nameMatch[1].trim(), data: values });
    }
  }

  if (seriesRows.length === 0) return null;

  const header = ['项目', ...seriesRows.map((s) => escapeTableCell(s.name))];
  const sep = header.map(() => '---');
  const lines = [
    `| ${header.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
  ];

  for (let i = 0; i < categories.length; i += 1) {
    const row = [
      escapeTableCell(categories[i]),
      ...seriesRows.map((s) => escapeTableCell(s.data[i] ?? '')),
    ];
    lines.push(`| ${row.join(' | ')} |`);
  }

  return lines.join('\n');
}

function wrapInlineMarker(marker: string, inner: string): string {
  if (!inner.trim()) return '';
  const lead = inner.match(/^\s*/)?.[0] ?? '';
  const trail = inner.match(/\s*$/)?.[0] ?? '';
  const core = inner.trim();
  return `${lead}${marker}${core}${marker}${trail}`;
}

function convertInlineHtml(
  input: string,
  imageUrls: Set<string>,
  stashInlineCode: (code: string) => string,
): string {
  let text = input;

  // Unwrap linked images inline if any appear inside paragraphs/lists
  text = text.replace(
    /<a\b[^>]*>\s*<img\b([^>]*)>\s*<\/a>/gi,
    (_full, attrs: string) => {
      const src = cleanUrl(parseHtmlAttr(attrs, 'src'));
      const alt = decodeHtmlEntities(parseHtmlAttr(attrs, 'alt')).trim();
      if (/^https?:\/\//i.test(src)) imageUrls.add(src);
      return src ? `\n\n![${alt}](${src})\n\n` : '';
    },
  );

  // Standalone <img>
  text = text.replace(/<img\b([^>]*)>/gi, (_full, attrs: string) => {
    const src = cleanUrl(parseHtmlAttr(attrs, 'src'));
    const alt = decodeHtmlEntities(parseHtmlAttr(attrs, 'alt')).trim();
    if (/^https?:\/\//i.test(src)) imageUrls.add(src);
    return src ? `\n\n![${alt}](${src})\n\n` : '';
  });

  // Inline <code>
  text = text.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_full, inner: string) => {
    const decoded = decodeHtmlEntities(inner);
    const fence = decoded.includes('`') ? '``' : '`';
    const padded = decoded.startsWith('`') || decoded.endsWith('`') ? ` ${decoded} ` : decoded;
    return stashInlineCode(`${fence}${padded}${fence}`);
  });

  // Anchor tags
  text = text.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_full, attrs: string, inner: string) => {
    const rawHref = parseHtmlAttr(attrs, 'href');
    const href = cleanUrl(rawHref);
    const labelHtml = inner.replace(/<br\s*\/?>/gi, ' ').replace(/\r?\n/g, ' ');
    const labelText = convertInlineHtml(labelHtml, imageUrls, stashInlineCode)
      .replace(/\s+/g, ' ')
      .trim();

    if (/^javascript:/i.test(href)) {
      const jsPayload = href.slice('javascript:'.length);
      const alertMatch = jsPayload.match(/alert\s*\(\s*(["'])([\s\S]*?)\1\s*\)/i);
      if (alertMatch) {
        return `**${labelText || 'Note'}**：${alertMatch[2].trim()}`;
      }
      return labelText ? `**${labelText}**` : '';
    }

    if (/^(?:https?:|mailto:)/i.test(href)) {
      return `[${labelText || href}](${href})`;
    }
    return labelText;
  });

  // Bold / italic / strikethrough (repeat to handle light nesting)
  for (let pass = 0; pass < 2; pass += 1) {
    text = text.replace(/<(?:strong|b)\b[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, (_m, inner: string) =>
      wrapInlineMarker('**', inner),
    );
    text = text.replace(/<(?:em|i)\b[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, (_m, inner: string) =>
      wrapInlineMarker('*', inner),
    );
    text = text.replace(/<(?:del|s)\b[^>]*>([\s\S]*?)<\/(?:del|s)>/gi, (_m, inner: string) =>
      wrapInlineMarker('~~', inner),
    );
  }

  // Strip benign inline wrappers
  text = text.replace(/<\/?(?:span|cite|center|u|sup|sub)\b[^>]*>/gi, '');

  return text;
}

function protectInlineMathLine(
  line: string,
  stashMath: (expr: string) => string,
): string {
  // Strictly scan left-to-right per line so prose between two math spans
  // like "$x$ can be <em>hit</em> by a weapon at $y$" is NEVER swallowed.
  let out = '';
  let i = 0;

  while (i < line.length) {
    if (line[i] === '$' && (i === 0 || line[i - 1] !== '\\')) {
      const next = line[i + 1];
      // Skip $$ or opening $ followed by whitespace
      if (next !== undefined && next !== '$' && next !== ' ' && next !== '\t') {
        let j = i + 1;
        let found = -1;
        while (j < line.length) {
          if (line[j] === '$' && line[j - 1] !== '\\' && line[j + 1] !== '$') {
            const prev = line[j - 1];
            if (prev !== ' ' && prev !== '\t') {
              found = j;
              break;
            }
          }
          j += 1;
        }
        if (found !== -1) {
          const innerRaw = line.slice(i + 1, found);
          // Avoid swallowing across clear HTML block tags or long prose fragments containing closing </em> after a space-separated word
          const hasNonMathTag = /<(?!\/?em\b)[a-zA-Z!/][^>]*>/.test(innerRaw);
          if (!hasNonMathTag) {
            const repaired = innerRaw
              .replace(/<\/?em\b[^>]*>/gi, '_')
              .replace(/&lt;/g, '<')
              .replace(/&gt;/g, '>')
              .replace(/&amp;/g, '&');
            out += stashMath(`$${repaired}$`);
            i = found + 1;
            continue;
          }
        }
      }
    }
    out += line[i];
    i += 1;
  }

  return out;
}

function convertHtmlTable(
  tableHtml: string,
  imageUrls: Set<string>,
  stashInlineCode: (code: string) => string,
): string {
  const rowMatches = [...tableHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
  if (rowMatches.length === 0) return '';

  const rows: string[][] = [];
  for (const rowMatch of rowMatches) {
    const cellMatches = [...rowMatch[1].matchAll(/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi)];
    if (cellMatches.length === 0) continue;
    const cells = cellMatches.map((cm) => {
      const converted = convertInlineHtml(cm[2], imageUrls, stashInlineCode);
      return escapeTableCell(decodeHtmlEntities(converted));
    });
    rows.push(cells);
  }

  if (rows.length === 0) return '';
  const colCount = Math.max(...rows.map((r) => r.length));
  if (colCount === 0) return '';

  const padRow = (r: string[]) => {
    const copy = r.slice();
    while (copy.length < colCount) copy.push('');
    return copy;
  };

  // Promote row 0 to GFM header row even when original table had no <thead>/<th>
  const header = padRow(rows[0]);
  const sep = Array.from({ length: colCount }, () => '---');
  const lines = [
    `| ${header.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...rows.slice(1).map((r) => `| ${padRow(r).join(' | ')} |`),
  ];

  return `\n\n${lines.join('\n')}\n\n`;
}

function convertHtmlLists(
  html: string,
  imageUrls: Set<string>,
  stashInlineCode: (code: string) => string,
): string {
  // Tokenize <ul>, <ol>, </ul>, </ol>, <li>, </li> to properly handle arbitrary nesting.
  const tokenRe = /<\/?(?:ul|ol|li)\b[^>]*>/gi;
  let result = '';
  let lastIndex = 0;

  interface ListFrame {
    type: 'ul' | 'ol';
    index: number;
    hasOpenItem: boolean;
  }

  const stack: ListFrame[] = [];

  const flushText = (chunk: string) => {
    if (stack.length === 0) {
      result += chunk;
      return;
    }
    // Strip stray <p> and </p> inside list items (e.g., WP #2088: <li>$L=I+2$</p></li>)
    const cleaned = chunk.replace(/<\/?p\b[^>]*>/gi, '');
    const converted = convertInlineHtml(cleaned, imageUrls, stashInlineCode);
    const lines = converted
      .replace(/<br\s*\/?>/gi, '\n')
      .split('\n');
    const indent = '  '.repeat(stack.length);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (!line.trim()) continue;
      if (i === 0 && stack[stack.length - 1].hasOpenItem) {
        result += line.trimStart();
      } else {
        result += `\n${indent}${line.trimStart()}`;
      }
    }
  };

  for (const match of html.matchAll(tokenRe)) {
    const pos = match.index ?? 0;
    flushText(html.slice(lastIndex, pos));
    lastIndex = pos + match[0].length;

    const tagRaw = match[0].toLowerCase();
    const isClose = tagRaw.startsWith('</');
    const tagName = tagRaw.replace(/^<\/?/, '').split(/[\s>/]/)[0];

    if (tagName === 'ul' || tagName === 'ol') {
      if (!isClose) {
        if (stack.length === 0) result += '\n\n';
        stack.push({ type: tagName, index: 0, hasOpenItem: false });
      } else {
        stack.pop();
        if (stack.length === 0) result += '\n\n';
      }
    } else if (tagName === 'li') {
      const top = stack[stack.length - 1];
      if (!isClose && top) {
        top.index += 1;
        top.hasOpenItem = true;
        const indent = '  '.repeat(Math.max(0, stack.length - 1));
        const marker = top.type === 'ol' ? `${top.index}. ` : '- ';
        result += `\n${indent}${marker}`;
      } else if (isClose && top) {
        top.hasOpenItem = false;
      }
    }
  }

  flushText(html.slice(lastIndex));
  return result;
}

export function auditConvertedMarkdown(markdown: string): string[] {
  const warnings: string[] = [];
  // Strip fenced code blocks and inline code before scanning for leaked HTML/JS
  const withoutFences = markdown.replace(/```[\s\S]*?```/g, '');
  const withoutCode = withoutFences.replace(/`[^`\n]+`/g, '');

  const checks: Array<{ re: RegExp; label: string }> = [
    { re: /<script\b/i, label: 'leaked <script> tag' },
    { re: /<iframe\b/i, label: 'leaked <iframe> tag' },
    { re: /<audio\b/i, label: 'leaked <audio> tag' },
    { re: /<table\b/i, label: 'leaked <table> tag' },
    { re: /<tr\b/i, label: 'leaked <tr> tag' },
    { re: /<td\b/i, label: 'leaked <td> tag' },
    { re: /<div\b/i, label: 'leaked <div> tag' },
    { re: /<pre\b/i, label: 'leaked <pre> tag' },
    { re: /<!--\s*\/?wp:/i, label: 'leaked Gutenberg comment' },
    { re: /\]\(\s*javascript:/i, label: 'leaked javascript: link' },
    { re: /WP(?:CODEBLOCK|MATHSPAN|INLINECODE)\d+END/, label: 'unrestored placeholder token' },
  ];

  for (const { re, label } of checks) {
    if (re.test(withoutCode)) {
      warnings.push(label);
    }
  }
  return warnings;
}

/**
 * Convert WordPress / WP-Editor.md / Gutenberg HTML into clean Notion-ready Markdown.
 */
export function convertWordPressHtmlToMarkdown(rawHtml: string): ConvertResult {
  const imageUrls = new Set<string>();
  const codeBlocks: string[] = [];
  const mathSpans: string[] = [];
  const inlineCodes: string[] = [];

  const stashCodeBlock = (block: string): string => {
    const token = `WPCODEBLOCK${codeBlocks.length}END`;
    codeBlocks.push(block);
    return `\n\n${token}\n\n`;
  };

  const stashMath = (expr: string): string => {
    const token = `WPMATHSPAN${mathSpans.length}END`;
    mathSpans.push(expr);
    return token;
  };

  const stashInlineCode = (code: string): string => {
    const token = `WPINLINECODE${inlineCodes.length}END`;
    inlineCodes.push(code);
    return token;
  };

  let html = rawHtml.replace(/\r\n/g, '\n');

  // 1. Strip Gutenberg comments
  html = html.replace(/<!--\s*\/?wp:[\s\S]*?-->/gi, '');

  // 2. Pre-extract <pre><code> and bare <pre> BEFORE any HTML tag processing
  //    so raw unescaped C++ headers like #include <bits/stdc++.h> stay intact.
  html = html.replace(
    /<pre\b[^>]*>\s*<code\b([^>]*)>([\s\S]*?)<\/code>\s*<\/pre>/gi,
    (_full, attrs: string, codeInner: string) => {
      const classAttr = parseHtmlAttr(attrs, 'class');
      const langMatch = classAttr.match(/\blanguage-([a-zA-Z0-9_+-]+)/i);
      const lang = langMatch ? langMatch[1].toLowerCase() : '';
      const decoded = decodeHtmlEntities(codeInner).replace(/\n$/, '');
      const fence = decoded.includes('```') ? '````' : '```';
      return stashCodeBlock(`${fence}${lang}\n${decoded}\n${fence}`);
    },
  );

  html = html.replace(
    /<pre\b[^>]*>([\s\S]*?)<\/pre>/gi,
    (_full, preInner: string) => {
      const decoded = decodeHtmlEntities(preInner).replace(/\n$/, '');
      const fence = decoded.includes('```') ? '````' : '```';
      return stashCodeBlock(`${fence}\n${decoded}\n${fence}`);
    },
  );

  // 3. Convert Highcharts <script> blocks into Markdown tables and strip other <script>
  html = html.replace(/<script\b[^>]*>([\s\S]*?)<\/script>/gi, (_full, body: string) => {
    const table = parseHighchartsToMarkdown(body);
    if (table) {
      return `\n\n${table}\n\n`;
    }
    if (/Highcharts\.chart\s*\(/i.test(body)) {
      return `\n\n> *(原页面包含 Highcharts 评分图表)*\n\n`;
    }
    return '';
  });

  // Remove empty Highcharts container divs
  html = html.replace(/<div\b[^>]*\bid=["']container["'][^>]*>\s*<\/div>/gi, '');

  // 4. Handle Gutenberg javascript: button blocks & standalone javascript: links
  //    Match double-quoted and single-quoted href separately so apostrophes inside double quotes (e.g. "(●'◡'●)") stay intact.
  html = html.replace(
    /<div\b[^>]*class=["'][^"']*wp-block-button[^"']*["'][^>]*>\s*<a\b[^>]*href=(?:"javascript:([^"]*)"|'javascript:([^']*)')[^>]*>([\s\S]*?)<\/a>\s*<\/div>/gi,
    (_full, jsDq: string | undefined, jsSq: string | undefined, labelHtml: string) => {
      const decodedJs = decodeHtmlEntities(jsDq ?? jsSq ?? '');
      const label = decodeHtmlEntities(labelHtml.replace(/<[^>]+>/g, '')).trim() || 'Note';
      const alertMatch = decodedJs.match(/alert\s*\(\s*(["'])([\s\S]*?)\1\s*\)/i);
      if (alertMatch) {
        return `\n\n> **${label}**：${alertMatch[2].trim()}\n\n`;
      }
      return `\n\n**${label}**\n\n`;
    },
  );

  html = html.replace(
    /<a\b[^>]*href=(?:"javascript:([^"]*)"|'javascript:([^']*)')[^>]*>([\s\S]*?)<\/a>/gi,
    (_full, jsDq: string | undefined, jsSq: string | undefined, labelHtml: string) => {
      const decodedJs = decodeHtmlEntities(jsDq ?? jsSq ?? '');
      const label = decodeHtmlEntities(labelHtml.replace(/<[^>]+>/g, '')).trim() || 'Note';
      const alertMatch = decodedJs.match(/alert\s*\(\s*(["'])([\s\S]*?)\1\s*\)/i);
      if (alertMatch) {
        return `**${label}**：${alertMatch[2].trim()}`;
      }
      return `**${label}**`;
    },
  );

  // 5. Handle <audio> and <iframe>
  html = html.replace(/<audio\b([^>]*)>([\s\S]*?)<\/audio>/gi, (_full, attrs: string, inner: string) => {
    const sourceMatch = inner.match(/<source\b[^>]*\bsrc=["']([^"']+)["']/i);
    const src = cleanUrl(sourceMatch?.[1] ?? parseHtmlAttr(attrs, 'src'));
    if (!src) return '';
    let label = src;
    try {
      const parts = new URL(src).pathname.split('/').filter(Boolean);
      if (parts.length > 0) label = decodeURIComponent(parts[parts.length - 1]);
    } catch {
      // keep raw src
    }
    return `\n\n🎵 Audio: [${label}](${src})\n\n`;
  });

  html = html.replace(/<iframe\b([^>]*)>[\s\S]*?<\/iframe>/gi, (_full, attrs: string) => {
    let src = cleanUrl(parseHtmlAttr(attrs, 'src'));
    if (!src) return '';
    const ytMatch = src.match(/youtube\.com\/embed\/([A-Za-z0-9_-]+)/i);
    if (ytMatch) {
      src = `https://www.youtube.com/watch?v=${ytMatch[1]}`;
    }
    return `\n\n🔗 Embed: [${src}](${src})\n\n`;
  });

  // 6. Protect inline math $...$ strictly left-to-right per line
  html = html
    .split('\n')
    .map((line) => protectInlineMathLine(line, stashMath))
    .join('\n');

  // 7. Convert tables
  html = html.replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, (tableHtml) =>
    convertHtmlTable(tableHtml, imageUrls, stashInlineCode),
  );

  // 8. Convert linked images & standalone images at block level
  html = html.replace(
    /<a\b[^>]*>\s*<img\b([^>]*)>\s*<\/a>/gi,
    (_full, attrs: string) => {
      const src = cleanUrl(parseHtmlAttr(attrs, 'src'));
      const alt = decodeHtmlEntities(parseHtmlAttr(attrs, 'alt')).trim();
      if (/^https?:\/\//i.test(src)) imageUrls.add(src);
      return src ? `\n\n![${alt}](${src})\n\n` : '';
    },
  );

  html = html.replace(/<img\b([^>]*)>/gi, (_full, attrs: string) => {
    const src = cleanUrl(parseHtmlAttr(attrs, 'src'));
    const alt = decodeHtmlEntities(parseHtmlAttr(attrs, 'alt')).trim();
    if (/^https?:\/\//i.test(src)) imageUrls.add(src);
    return src ? `\n\n![${alt}](${src})\n\n` : '';
  });

  // 9. Headings (Notion supports levels 1-3 cleanly)
  html = html.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_full, lvlStr: string, inner: string) => {
    const level = Math.min(3, Number(lvlStr));
    const converted = convertInlineHtml(inner.replace(/<br\s*\/?>/gi, ' '), imageUrls, stashInlineCode)
      .replace(/\r?\n/g, ' ')
      .trim();
    return converted ? `\n\n${'#'.repeat(level)} ${converted}\n\n` : '';
  });

  // 10. Blockquotes
  html = html.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_full, inner: string) => {
    let body = inner.replace(/<cite\b[^>]*>([\s\S]*?)<\/cite>/gi, '\n— $1');
    body = body.replace(/<\/?p\b[^>]*>/gi, '\n');
    body = body.replace(/<br\s*\/?>/gi, '\n');
    body = convertInlineHtml(body, imageUrls, stashInlineCode);
    const lines = body
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return '';
    return `\n\n${lines.map((l) => `> ${l}`).join('\n')}\n\n`;
  });

  // 11. Lists (supports arbitrary nesting and stray </p> inside <li>)
  html = convertHtmlLists(html, imageUrls, stashInlineCode);

  // 12. Horizontal rules, paragraphs, line breaks
  html = html.replace(/<hr\s*\/?>/gi, '\n\n---\n\n');
  html = html.replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, '\n\n$1\n\n');
  html = html.replace(/<\/?p\b[^>]*>/gi, '\n\n');
  html = html.replace(/<br\s*\/?>/gi, '\n');

  // 13. Inline tags for remaining prose
  html = convertInlineHtml(html, imageUrls, stashInlineCode);

  // 14. Strip benign wrapper divs/centers left over
  html = html.replace(/<\/?(?:div|center|figure|figcaption)\b[^>]*>/gi, '\n');

  // 15. Decode remaining HTML entities in prose
  html = decodeHtmlEntities(html);

  // 16. Restore stashed inline code, math spans, and fenced code blocks
  html = html.replace(/WPINLINECODE(\d+)END/g, (_m, idx: string) => inlineCodes[Number(idx)] ?? '');
  html = html.replace(/WPMATHSPAN(\d+)END/g, (_m, idx: string) => mathSpans[Number(idx)] ?? '');
  html = html.replace(/WPCODEBLOCK(\d+)END/g, (_m, idx: string) => codeBlocks[Number(idx)] ?? '');

  // Clean up whitespace
  const markdown = html
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const warnings = auditConvertedMarkdown(markdown);

  return {
    markdown,
    imageUrls: [...imageUrls],
    warnings,
  };
}
