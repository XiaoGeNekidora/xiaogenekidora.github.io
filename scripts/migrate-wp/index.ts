import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { MANIFEST_FILENAME, loadManifest } from '../notion-sync/diff.ts';
import { loadSyncConfig } from '../notion-sync/index.ts';
import type { SyncConfig } from '../notion-sync/types.ts';
import {
  bindPendingImagesOnPage,
  buildNotionProperties,
  inspectSchema,
  loadDotEnv,
  notionRequestJson,
  prepareMarkdownWithUploads,
  type MigrateReport,
} from '../migrate-hexo/index.ts';
import { RateLimiter } from '../migrate-hexo/rate-limiter.ts';
import {
  deduplicateWpPosts,
  type DedupResult,
  type ExistingNotionPageRef,
} from './dedup.ts';
import { convertWordPressHtmlToMarkdown, type ConvertResult } from './html-to-md.ts';
import { ASCII_KEBAB_RE, normalizeWpSlug } from './slug-map.ts';
import { parseWxrXml, type WxrPost } from './wxr-parser.ts';

export interface MigrateWpOptions {
  rootDir: string;
  xmlPath: string;
  dryRun: boolean;
  offline: boolean;
  limit?: number;
  ids?: string[];
  author?: string;
  skipLikely?: boolean;
  uploadImages: boolean;
  requestsPerSecond: number;
  notionToken?: string;
  dataSourceId?: string;
  databaseId?: string;
  apiBaseUrl?: string;
  config?: SyncConfig;
  existingPagesOverride?: ExistingNotionPageRef[];
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  nowImpl?: () => number;
  logger?: {
    info: (msg: string) => void;
    warn: (msg: string) => void;
    error: (msg: string) => void;
  };
}

export interface ConvertedWpPost extends WxrPost {
  slug: string;
  markdown: string;
  imageUrls: string[];
  auditWarnings: string[];
}

export interface MigrateWpReport extends MigrateReport {
  excludedCount: number;
  likelyDuplicateCount: number;
  auditWarnings: Array<{ postId: string; slug: string; warnings: string[] }>;
}

const DEFAULT_API_BASE = 'https://api.notion.com';
const DEFAULT_XML_PATH =
  '/Users/wenqingge/Downloads/hellholestudiosblog.WordPress.2026-12-24 (1).xml';

const defaultLogger = {
  info: (msg: string) => console.log(`[migrate-wp] ${msg}`),
  warn: (msg: string) => console.warn(`[migrate-wp] WARN: ${msg}`),
  error: (msg: string) => console.error(`[migrate-wp] ERROR: ${msg}`),
};

function wpImageFallbacks(url: string): string[] {
  if (url.includes('blog.hellholestudios.club')) {
    return [url.replace('blog.hellholestudios.club', 'blog.hellholestudios.top')];
  }
  return [];
}

async function loadLocalBodiesBySlug(rootDir: string): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const dirs = [
    path.join(rootDir, 'src/content/posts'),
    path.resolve(rootDir, '../test-blog-secret/source/_posts'),
    path.resolve(rootDir, '../test-blog-secret/source/_drafts'),
  ];

  for (const dir of dirs) {
    let entries: string[];
    try {
      entries = await fs.readdir(dir);
    } catch {
      continue;
    }
    for (const file of entries) {
      if (!file.endsWith('.md')) continue;
      const slugKey = file.replace(/\.md$/, '').toLowerCase();
      if (map.has(slugKey)) continue;
      try {
        const raw = await fs.readFile(path.join(dir, file), 'utf8');
        const body = raw.replace(/^---[\s\S]*?---\n?/, '');
        map.set(slugKey, body);
      } catch {
        // ignore unreadable file
      }
    }
  }

  return map;
}

function validateUniqueAsciiSlugs(
  posts: ConvertedWpPost[],
  existingSlugs: Set<string>,
): void {
  const seen = new Map<string, string>();
  const errors: string[] = [];

  for (const post of posts) {
    if (!ASCII_KEBAB_RE.test(post.slug)) {
      errors.push(
        `WP #${post.postId} ("${post.title}") produced invalid non-ASCII/non-kebab slug: "${post.slug}"`,
      );
      continue;
    }
    const prev = seen.get(post.slug);
    if (prev) {
      errors.push(`Slug collision "${post.slug}" between WP #${prev} and WP #${post.postId}`);
    } else {
      seen.set(post.slug, post.postId);
    }
    if (existingSlugs.has(post.slug.toLowerCase())) {
      errors.push(
        `Slug collision with existing Notion page: "${post.slug}" (WP #${post.postId} "${post.title}")`,
      );
    }
  }

  if (errors.length > 0) {
    throw new Error(`Slug validation failed:\n  - ${errors.join('\n  - ')}`);
  }
}

function convertPost(post: WxrPost): ConvertedWpPost {
  const converted: ConvertResult = convertWordPressHtmlToMarkdown(post.rawHtml);
  return {
    ...post,
    slug: normalizeWpSlug(post),
    markdown: converted.markdown,
    imageUrls: converted.imageUrls,
    auditWarnings: converted.warnings,
  };
}

function printDedupSummary(
  dedup: DedupResult,
  logger: NonNullable<MigrateWpOptions['logger']>,
): void {
  logger.info(
    `Dedup summary: ${dedup.excluded.length} excluded, ${dedup.exactDuplicates.length} exact duplicates skipped, ${dedup.likelyDuplicates.length} likely duplicates, ${dedup.unique.length} unique WP posts.`,
  );
  if (dedup.excluded.length > 0) {
    for (const ex of dedup.excluded) {
      logger.info(`  [EXCLUDE] #${ex.post.postId} "${ex.post.title}" — ${ex.reason}`);
    }
  }
  if (dedup.likelyDuplicates.length > 0) {
    for (const ld of dedup.likelyDuplicates) {
      logger.warn(
        `  [LIKELY-DUP] #${ld.post.postId} "${ld.post.title}" <-> Notion "${ld.match.matched.slug}" "${ld.match.matched.title}" (${ld.match.reason})`,
      );
    }
  }
}

async function queryExistingNotionPages(params: {
  apiBase: string;
  dataSourceId: string;
  token: string;
  config: SyncConfig;
  rateLimiter: RateLimiter;
  fetchImpl: typeof fetch;
  sleepImpl: (ms: number) => Promise<void>;
  localBodies: Map<string, string>;
}): Promise<ExistingNotionPageRef[]> {
  const p = params.config.properties;
  const filterProps = [
    'title',
    p.slug,
    p.status,
    ...(p.customTime ? [p.customTime] : []),
    p.publishedAt,
  ];
  const qs = filterProps.map((prop) => `filter_properties[]=${encodeURIComponent(prop)}`).join('&');

  const pages: ExistingNotionPageRef[] = [];
  let cursor: string | undefined;

  while (true) {
    const qRes = await notionRequestJson<{
      results?: Array<{
        id?: string;
        in_trash?: boolean;
        created_time?: string;
        properties?: Record<
          string,
          {
            type?: string;
            title?: Array<{ plain_text?: string }>;
            rich_text?: Array<{ plain_text?: string }>;
            status?: { name?: string };
            select?: { name?: string };
            date?: { start?: string };
            created_time?: string;
          }
        >;
      }>;
      has_more?: boolean;
      next_cursor?: string | null;
    }>(
      'POST',
      `${params.apiBase}/v1/data_sources/${params.dataSourceId}/query?${qs}`,
      params.token,
      params.config.notionVersion,
      params.rateLimiter,
      params.fetchImpl,
      params.sleepImpl,
      { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) },
    );

    for (const page of qRes.results ?? []) {
      if (page.in_trash) continue;
      const props = page.properties ?? {};
      const titleProp = Object.values(props).find((v) => v?.type === 'title');
      const title = (titleProp?.title ?? []).map((t) => t.plain_text ?? '').join('').trim();
      const slug = (props[p.slug]?.rich_text ?? []).map((t) => t.plain_text ?? '').join('').trim();
      const statusProp = props[p.status];
      const status = statusProp?.status?.name ?? statusProp?.select?.name ?? '';
      const customTime = p.customTime ? props[p.customTime]?.date?.start ?? '' : '';
      const createdAt = props[p.publishedAt]?.created_time ?? page.created_time ?? '';
      pages.push({
        id: page.id,
        title,
        slug,
        status,
        date: (customTime || createdAt).slice(0, 10),
        bodyText: slug ? params.localBodies.get(slug.toLowerCase()) : undefined,
      });
    }

    if (qRes.has_more && qRes.next_cursor) {
      cursor = qRes.next_cursor;
    } else {
      break;
    }
  }

  return pages;
}

export async function runWordPressMigration(
  options: MigrateWpOptions,
): Promise<MigrateWpReport> {
  const logger = options.logger ?? defaultLogger;
  const config = options.config ?? (await loadSyncConfig(options.rootDir));
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleepImpl =
    options.sleepImpl ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const apiBase = (options.apiBaseUrl ?? DEFAULT_API_BASE).replace(/\/+$/, '');
  const rateLimiter = new RateLimiter({
    requestsPerSecond: options.requestsPerSecond,
    nowImpl: options.nowImpl,
    sleepImpl,
  });

  const xml = await fs.readFile(options.xmlPath, 'utf8');
  const allWpPosts = parseWxrXml(xml, { author: options.author });
  const localBodies = await loadLocalBodiesBySlug(options.rootDir);

  const report: MigrateWpReport = {
    totalParsed: allWpPosts.length,
    excludedCount: 0,
    skippedExisting: 0,
    likelyDuplicateCount: 0,
    created: [],
    failed: [],
    imagesUploaded: 0,
    imagesDeadFallback: [],
    auditWarnings: [],
    totalNotionRequests: 0,
  };

  if (options.offline) {
    // Offline mode compares against local synced posts (src/content/posts + Hexo source if present)
    const localRefs: ExistingNotionPageRef[] = [];
    const postsDir = path.join(options.rootDir, 'src/content/posts');
    try {
      const files = await fs.readdir(postsDir);
      for (const file of files) {
        if (!file.endsWith('.md')) continue;
        const slug = file.replace(/\.md$/, '');
        const raw = await fs.readFile(path.join(postsDir, file), 'utf8');
        const titleMatch = raw.match(/^title:\s*(?:"([^"]*)"|'([^']*)'|(.*))$/m);
        const dateMatch = raw.match(/^publishedAt:\s*['"]?([0-9-]{10})/m);
        const title = (titleMatch?.[1] ?? titleMatch?.[2] ?? titleMatch?.[3] ?? slug).trim();
        const bodyText = raw.replace(/^---[\s\S]*?---\n?/, '');
        localRefs.push({
          title,
          slug,
          date: dateMatch?.[1],
          bodyText,
        });
      }
    } catch {
      // ignore missing local dir
    }

    const dedup = deduplicateWpPosts(allWpPosts, localRefs, {
      getNormalizedSlug: (p) => normalizeWpSlug(p),
    });
    report.excludedCount = dedup.excluded.length;
    report.skippedExisting = dedup.exactDuplicates.length;
    report.likelyDuplicateCount = dedup.likelyDuplicates.length;

    const pool = [...dedup.unique, ...dedup.likelyDuplicates.map((d) => d.post)];
    const converted = pool.map(convertPost);
    const localSlugs = new Set(localRefs.map((r) => r.slug.toLowerCase()));
    validateUniqueAsciiSlugs(converted, localSlugs);

    for (const c of converted) {
      if (c.auditWarnings.length > 0) {
        report.auditWarnings.push({ postId: c.postId, slug: c.slug, warnings: c.auditWarnings });
      }
    }

    const totalImgs = converted.reduce((sum, p) => sum + p.imageUrls.length, 0);
    const withLangs = converted.filter((p) => p.languages.length > 0).length;
    const maxLen = Math.max(0, ...converted.map((p) => p.markdown.length));

    logger.info(`[OFFLINE AUDIT] Parsed ${allWpPosts.length} published WP post(s).`);
    printDedupSummary(dedup, logger);
    logger.info(
      `Converted ${converted.length} candidate post(s): slugs 100% unique ASCII kebab-case | langs=${withLangs}/${converted.length} | imgs=${totalImgs} | maxLen=${maxLen} chars | auditWarnings=${report.auditWarnings.length}`,
    );
    for (const w of report.auditWarnings) {
      logger.warn(`  [AUDIT] #${w.postId} (${w.slug}): ${w.warnings.join(', ')}`);
    }
    if (options.ids && options.ids.length > 0) {
      const idSet = new Set(options.ids);
      for (const c of converted.filter((p) => idSet.has(p.postId))) {
        logger.info(`\n--- PREVIEW #${c.postId} (${c.slug}) "${c.title}" ---\n${c.markdown.slice(0, 1200)}\n`);
      }
    }
    return report;
  }

  const token = options.notionToken ?? process.env.NOTION_TOKEN;
  if (!token) {
    throw new Error('Missing NOTION_TOKEN. Set it in .env or environment.');
  }

  const manifest = await loadManifest(path.join(options.rootDir, MANIFEST_FILENAME));
  let dataSourceId =
    options.dataSourceId ??
    process.env.NOTION_DATA_SOURCE_ID ??
    manifest.dataSourceId;

  if (!dataSourceId) {
    const dbId = options.databaseId ?? process.env.NOTION_DATABASE_ID;
    if (!dbId) {
      throw new Error('Missing NOTION_DATA_SOURCE_ID or NOTION_DATABASE_ID.');
    }
    const dbInfo = await notionRequestJson<{ data_sources?: Array<{ id?: string }> }>(
      'GET',
      `${apiBase}/v1/databases/${dbId}`,
      token,
      config.notionVersion,
      rateLimiter,
      fetchImpl,
      sleepImpl,
    );
    dataSourceId = dbInfo.data_sources?.[0]?.id;
    if (!dataSourceId) {
      throw new Error(`Database ${dbId} returned no data_sources.`);
    }
  }

  // 1. Inspect Notion schema
  const dsInfo = await notionRequestJson<{
    properties?: Record<string, { type?: string }>;
  }>(
    'GET',
    `${apiBase}/v1/data_sources/${dataSourceId}`,
    token,
    config.notionVersion,
    rateLimiter,
    fetchImpl,
    sleepImpl,
  );
  const schema = inspectSchema(dsInfo.properties ?? {}, config);
  logger.info(
    `Schema OK: title="${schema.titlePropName}", status=${schema.statusPropType}, language=${schema.languagePropType ?? 'none'}, slug=${schema.hasSlug}, customTime=${schema.hasCustomTime}`,
  );

  // 2. Query all existing Notion pages for 3-tier dedup + slug collision checks
  const existingPages =
    options.existingPagesOverride ??
    (await queryExistingNotionPages({
      apiBase,
      dataSourceId,
      token,
      config,
      rateLimiter,
      fetchImpl,
      sleepImpl,
      localBodies,
    }));
  logger.info(`Loaded ${existingPages.length} existing Notion page(s) for deduplication.`);

  const existingSlugs = new Set(
    existingPages.map((p) => p.slug.trim().toLowerCase()).filter(Boolean),
  );

  const dedup = deduplicateWpPosts(allWpPosts, existingPages, {
    getNormalizedSlug: (p) => normalizeWpSlug(p),
  });
  report.excludedCount = dedup.excluded.length;
  report.skippedExisting = dedup.exactDuplicates.length;
  report.likelyDuplicateCount = dedup.likelyDuplicates.length;
  printDedupSummary(dedup, logger);

  let queueRaw = options.skipLikely
    ? dedup.unique
    : [...dedup.unique, ...dedup.likelyDuplicates.map((d) => d.post)];

  if (options.ids && options.ids.length > 0) {
    const idSet = new Set(options.ids);
    queueRaw = queueRaw.filter((p) => idSet.has(p.postId));
    const foundIds = new Set(queueRaw.map((p) => p.postId));
    const missing = options.ids.filter((id) => !foundIds.has(id));
    if (missing.length > 0) {
      logger.warn(
        `Requested --ids not in migrate queue (missing, excluded, or duplicate): ${missing.join(', ')}`,
      );
    }
  }

  const convertedQueue = queueRaw.map(convertPost);
  validateUniqueAsciiSlugs(convertedQueue, existingSlugs);

  for (const c of convertedQueue) {
    if (c.auditWarnings.length > 0) {
      report.auditWarnings.push({ postId: c.postId, slug: c.slug, warnings: c.auditWarnings });
      logger.warn(`Audit warning #${c.postId} (${c.slug}): ${c.auditWarnings.join(', ')}`);
    }
  }

  const selected =
    typeof options.limit === 'number'
      ? convertedQueue.slice(0, options.limit)
      : convertedQueue;

  logger.info(
    `Plan: ${selected.length} to create as Draft, ${report.skippedExisting} exact duplicate(s) skipped, ${report.excludedCount} excluded (${options.dryRun ? 'DRY-RUN' : 'LIVE'}, rate<=${options.requestsPerSecond} req/s, uploadImages=${options.uploadImages}).`,
  );

  for (let i = 0; i < selected.length; i += 1) {
    const post = selected[i];
    const tagPrefix = `[${i + 1}/${selected.length}]`;

    if (options.dryRun) {
      logger.info(
        `${tagPrefix} [DRY-RUN] #${post.postId} -> "${post.slug}" | CustomTime=${post.customTime ?? 'null'} | Langs=[${post.languages.join(', ')}] | imgs=${post.imageUrls.length} | "${post.title}"`,
      );
      continue;
    }

    try {
      const prepared = await prepareMarkdownWithUploads({
        markdown: post.markdown,
        uploadImages: options.uploadImages,
        rateLimiter,
        notionToken: token,
        notionVersion: config.notionVersion,
        apiBase,
        fetchImpl,
        sleepImpl,
        logger,
        logPrefix: tagPrefix,
        slug: post.slug,
        report,
        urlFallbacks: wpImageFallbacks,
      });

      const properties = buildNotionProperties(post, schema, config);
      const createdPage = await notionRequestJson<{ id?: string }>(
        'POST',
        `${apiBase}/v1/pages`,
        token,
        config.notionVersion,
        rateLimiter,
        fetchImpl,
        sleepImpl,
        {
          parent: { data_source_id: dataSourceId },
          properties,
          markdown: prepared.markdown,
        },
      );

      let uploadedForPost = 0;
      if (prepared.pending.size > 0 && createdPage.id) {
        const bindRes = await bindPendingImagesOnPage({
          pageId: createdPage.id,
          pending: prepared.pending,
          apiBase,
          token,
          notionVersion: config.notionVersion,
          rateLimiter,
          fetchImpl,
          sleepImpl,
          logger,
          logPrefix: tagPrefix,
          slug: post.slug,
        });
        uploadedForPost = bindRes.bound;
        report.imagesUploaded += bindRes.bound;
        if (bindRes.failed.length > 0) {
          report.failed.push({
            slug: post.slug,
            error: `${bindRes.failed.length} image(s) failed to bind on created page ${createdPage.id}: ${bindRes.failed.map((f) => `${f.marker} (${f.error})`).join('; ')}`,
          });
        }
      }

      report.created.push(post.slug);
      logger.info(
        `${tagPrefix} Created Draft: #${post.postId} -> ${post.slug} (page=${createdPage.id ?? '?'}) | langs=[${post.languages.join(', ')}] | CustomTime=${post.customTime ?? 'null'} | imgs=${uploadedForPost}/${prepared.totalImages}`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      report.failed.push({ slug: post.slug, error: message });
      logger.error(`${tagPrefix} Failed #${post.postId} "${post.slug}": ${message}`);
    }
  }

  report.totalNotionRequests = rateLimiter.totalCalls;
  logger.info(
    `Summary: +${report.created.length} created, =${report.skippedExisting} dup-skipped, -${report.excludedCount} excluded, !${report.failed.length} failed | Images: ${report.imagesUploaded} uploaded, ${report.imagesDeadFallback.length} fallback | Audit warnings: ${report.auditWarnings.length} | Notion API calls: ${report.totalNotionRequests}`,
  );

  return report;
}

function parseCliArgs(argv: string[]) {
  const cwd = process.cwd();
  let xmlPath = DEFAULT_XML_PATH;
  let dryRun = false;
  let offline = false;
  let skipLikely = false;
  let limit: number | undefined;
  let ids: string[] | undefined;
  let author: string | undefined;
  let uploadImages = true;
  let requestsPerSecond = 2;

  for (const arg of argv) {
    if (arg === '--dry-run') dryRun = true;
    else if (arg === '--offline') offline = true;
    else if (arg === '--skip-likely') skipLikely = true;
    else if (arg === '--no-upload-images') uploadImages = false;
    else if (arg.startsWith('--xml=')) xmlPath = path.resolve(arg.slice('--xml='.length));
    else if (arg.startsWith('--author=')) author = arg.slice('--author='.length).trim();
    else if (arg.startsWith('--ids=')) {
      ids = arg
        .slice('--ids='.length)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (arg.startsWith('--limit=')) {
      const n = Number(arg.slice('--limit='.length));
      if (!Number.isInteger(n) || n <= 0) throw new Error(`Invalid --limit="${arg}"`);
      limit = n;
    } else if (arg.startsWith('--rate=')) {
      const r = Number(arg.slice('--rate='.length));
      if (!Number.isFinite(r) || r <= 0) throw new Error(`Invalid --rate="${arg}"`);
      requestsPerSecond = r;
    }
  }

  return {
    rootDir: cwd,
    xmlPath,
    dryRun,
    offline,
    skipLikely,
    limit,
    ids,
    author,
    uploadImages,
    requestsPerSecond,
  };
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  if (!args.offline) {
    await loadDotEnv(args.rootDir);
  }
  const report = await runWordPressMigration(args);
  if (report.failed.length > 0) {
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main().catch((error) => {
    console.error(`[migrate-wp] FATAL: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}
