import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  cleanupOrphanAssets,
  localizeAsset,
  removeSlugAssetsDir,
} from './assets.ts';
import {
  MANIFEST_FILENAME,
  computeDiff,
  computeMetaHash,
  loadManifest,
  saveManifest,
} from './diff.ts';
import {
  buildFrontmatter,
  normalizeNotionId,
  transformNotionMarkdown,
} from './markdown.ts';
import { NotionRestClient } from './notion-client.ts';
import type {
  ApiCounters,
  NotionPageMeta,
  SyncConfig,
  SyncLogger,
  SyncMode,
  SyncOptions,
  SyncReport,
} from './types.ts';

const POSTS_REL_DIR = path.join('src', 'content', 'posts');
const ASSETS_REL_DIR = path.join('src', 'assets', 'posts');

const defaultLogger: SyncLogger = {
  info: (msg) => console.log(`[notion-sync] ${msg}`),
  warn: (msg) => console.warn(`[notion-sync] WARN: ${msg}`),
  error: (msg) => console.error(`[notion-sync] ERROR: ${msg}`),
};

async function loadDotEnv(rootDir: string): Promise<void> {
  const envPath = path.join(rootDir, '.env');
  let raw: string;
  try {
    raw = await fs.readFile(envPath, 'utf8');
  } catch {
    return;
  }
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let value = trimmed.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

export async function loadSyncConfig(rootDir: string): Promise<SyncConfig> {
  const configPath = path.join(rootDir, 'notion.config.json');
  const raw = await fs.readFile(configPath, 'utf8');
  return JSON.parse(raw) as SyncConfig;
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  const safeLimit = Math.max(1, limit);
  let nextIndex = 0;
  const runners = Array.from(
    { length: Math.min(safeLimit, items.length) },
    async () => {
      while (true) {
        const current = nextIndex;
        nextIndex += 1;
        if (current >= items.length) return;
        await worker(items[current]);
      }
    },
  );
  await Promise.all(runners);
}

export async function runSync(options: SyncOptions): Promise<SyncReport> {
  const logger = options.logger ?? defaultLogger;
  const config = options.config ?? (await loadSyncConfig(options.rootDir));
  const fetchImpl = options.fetchImpl ?? fetch;

  const token = options.notionToken ?? process.env.NOTION_TOKEN;
  if (!token) {
    throw new Error('Missing NOTION_TOKEN. Set it in .env or GitHub Repository Secrets.');
  }

  const counters: ApiCounters = {
    metadataQueries: 0,
    pageRetrieves: 0,
    markdownFetches: 0,
    databaseResolves: 0,
    retries: 0,
    assetDownloads: 0,
    assetCacheHits: 0,
  };

  const warnings: string[] = [];
  const wrappedLogger: SyncLogger = {
    info: logger.info,
    warn: (msg) => {
      warnings.push(msg);
      logger.warn(msg);
    },
    error: logger.error,
  };

  const client = new NotionRestClient({
    token,
    config,
    baseUrl: options.apiBaseUrl,
    fetchImpl,
    sleepImpl: options.sleepImpl,
    counters,
    logger: wrappedLogger,
  });

  const manifestPath = path.join(options.rootDir, MANIFEST_FILENAME);
  const postsDir = path.join(options.rootDir, POSTS_REL_DIR);
  const assetsRootDir = path.join(options.rootDir, ASSETS_REL_DIR);

  const manifest = await loadManifest(manifestPath);

  let dataSourceId =
    options.dataSourceId ??
    process.env.NOTION_DATA_SOURCE_ID ??
    manifest.dataSourceId;
  const databaseId = options.databaseId ?? process.env.NOTION_DATABASE_ID;

  let remotePages: NotionPageMeta[] = [];
  const singlePageMode = Boolean(options.pageId);

  if (singlePageMode && options.pageId) {
    logger.info(`Single-page sync mode: retrieving page ${options.pageId}`);
    const pageMeta = await client.retrieveSinglePage(options.pageId);
    if (!pageMeta.inTrash && pageMeta.status === config.publishedStatus) {
      remotePages = [pageMeta];
    } else {
      logger.info(
        `Page ${options.pageId} is not published (status="${pageMeta.status}", inTrash=${pageMeta.inTrash}).`,
      );
      if (manifest.pages[pageMeta.pageId]) {
        remotePages = [];
      }
    }
  } else {
    if (!dataSourceId) {
      if (!databaseId) {
        throw new Error(
          'Missing NOTION_DATA_SOURCE_ID or NOTION_DATABASE_ID. Set one in .env or GitHub Repository Secrets.',
        );
      }
      logger.info(`Resolving data_source_id from database ${databaseId}...`);
      dataSourceId = await client.resolveDataSourceId(databaseId);
      logger.info(`Resolved data_source_id: ${dataSourceId}`);
    }

    logger.info(`Querying published pages from data source ${dataSourceId}...`);
    remotePages = await client.queryPublishedPages(dataSourceId);
    logger.info(`Found ${remotePages.length} published page(s) in Notion.`);
  }

  const diff = computeDiff(remotePages, manifest, {
    mode: options.mode,
    rootDir: options.rootDir,
    singlePageMode,
    fileExists: (absPath) => fsSync.existsSync(absPath),
  });

  // In single-page mode, if the target page became Draft/trashed, delete only that entry.
  if (singlePageMode && options.pageId) {
    const normalizedTarget = normalizeNotionId(options.pageId);
    for (const [id, entry] of Object.entries(manifest.pages)) {
      if (normalizeNotionId(id) === normalizedTarget) {
        const stillPublished = remotePages.some(
          (p) => normalizeNotionId(p.pageId) === normalizedTarget,
        );
        if (!stillPublished) {
          diff.toDelete.push(entry);
        }
      }
    }
  }

  for (const conflict of diff.slugConflicts) {
    wrappedLogger.error(
      `Slug conflict detected: "${conflict.slug}" is used by pages [${conflict.pageIds.join(', ')}]. Skipping conflicting pages.`,
    );
  }

  const report: SyncReport = {
    mode: options.mode,
    dryRun: options.dryRun,
    singlePageId: options.pageId,
    counters,
    created: [],
    updated: [],
    deleted: [],
    skipped: diff.unchanged.map((p) => p.slug),
    failed: [],
    slugConflicts: diff.slugConflicts,
    warnings,
    hasChanges: false,
  };

  // Build map of published page IDs -> slugs for internal Notion link rewriting
  const publishedSlugByPageId = new Map<string, string>();
  for (const entry of Object.values(manifest.pages)) {
    publishedSlugByPageId.set(normalizeNotionId(entry.pageId), entry.slug);
  }
  for (const meta of remotePages) {
    publishedSlugByPageId.set(normalizeNotionId(meta.pageId), meta.slug);
  }

  const workItems: Array<{
    kind: 'create' | 'update';
    meta: NotionPageMeta;
    previousSlug?: string;
    previousFilePath?: string;
  }> = [
    ...diff.toCreate.map((meta) => ({ kind: 'create' as const, meta })),
    ...diff.toUpdate.map(({ meta, previous }) => ({
      kind: 'update' as const,
      meta,
      previousSlug: previous.slug,
      previousFilePath: previous.filePath,
    })),
  ];

  if (workItems.length === 0 && diff.toDelete.length === 0) {
    logger.info(
      `No changes detected (${diff.unchanged.length} unchanged). Early exit.`,
    );
    return report;
  }

  if (!options.dryRun) {
    await fs.mkdir(postsDir, { recursive: true });
    await fs.mkdir(assetsRootDir, { recursive: true });
  }

  const resolveTrackedAsset = async (url: string, slug: string) => {
    const res = await localizeAsset({
      url,
      slug,
      assetsRootDir,
      config: config.image,
      fetchImpl,
      dryRun: options.dryRun,
    });
    if (res.kind === 'local') {
      if (res.cacheHit) {
        counters.assetCacheHits += 1;
      } else {
        counters.assetDownloads += 1;
      }
    }
    return res;
  };

  await runWithConcurrency(workItems, config.concurrency, async (item) => {
    const { meta } = item;
    try {
      const mdResult = await client.fetchPageMarkdown(meta.pageId);
      if (mdResult.truncated && mdResult.unknownBlockIds.length > 0) {
        wrappedLogger.warn(
          `[${meta.slug}] Page markdown was truncated (${mdResult.unknownBlockIds.length} unknown block id(s)).`,
        );
      }

      const coverAsset = meta.coverUrl
        ? await resolveTrackedAsset(meta.coverUrl, meta.slug)
        : null;

      const transformed = await transformNotionMarkdown(mdResult.markdown, {
        slug: meta.slug,
        publishedSlugByPageId,
        resolveAsset: (url) => resolveTrackedAsset(url, meta.slug),
        warn: (msg) => wrappedLogger.warn(msg),
      });

      const referencedAssets = new Set<string>(transformed.assetRelKeys);
      if (coverAsset?.kind === 'local') {
        referencedAssets.add(coverAsset.assetRelKey);
      }

      const fileRelPath = path.posix.join('src', 'content', 'posts', `${meta.slug}.md`);
      const fileAbsPath = path.join(options.rootDir, fileRelPath);
      const fullContent = `${buildFrontmatter(meta, coverAsset)}${transformed.markdown}`;

      if (!options.dryRun) {
        await fs.writeFile(fileAbsPath, fullContent, 'utf8');
        await cleanupOrphanAssets(assetsRootDir, meta.slug, referencedAssets);

        // If slug changed, remove old markdown file and old asset folder
        if (item.previousSlug && item.previousSlug !== meta.slug) {
          if (item.previousFilePath) {
            await fs.rm(path.join(options.rootDir, item.previousFilePath), {
              force: true,
            });
          }
          await removeSlugAssetsDir(assetsRootDir, item.previousSlug);
        }

        manifest.pages[meta.pageId] = {
          pageId: meta.pageId,
          slug: meta.slug,
          filePath: fileRelPath,
          lastEditedTime: meta.lastEditedTime,
          metaHash: computeMetaHash(meta),
          assets: [...referencedAssets],
        };
      }

      if (item.kind === 'create') {
        report.created.push(meta.slug);
        logger.info(`Created: ${meta.slug}`);
      } else {
        report.updated.push(meta.slug);
        logger.info(`Updated: ${meta.slug}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      report.failed.push({ pageId: meta.pageId, slug: meta.slug, error: message });
      wrappedLogger.error(
        `Failed to sync page "${meta.slug}" (${meta.pageId}): ${message}. Keeping previous manifest entry for retry.`,
      );
    }
  });

  // Delete unpublished / trashed entries
  for (const entry of diff.toDelete) {
    if (!options.dryRun) {
      await fs.rm(path.join(options.rootDir, entry.filePath), { force: true });
      await removeSlugAssetsDir(assetsRootDir, entry.slug);
      delete manifest.pages[entry.pageId];
    }
    report.deleted.push(entry.slug);
    logger.info(`Deleted: ${entry.slug}`);
  }

  report.hasChanges =
    report.created.length > 0 ||
    report.updated.length > 0 ||
    report.deleted.length > 0;

  if (!options.dryRun && report.hasChanges) {
    manifest.lastRunAt = new Date().toISOString();
    if (dataSourceId) {
      manifest.dataSourceId = dataSourceId;
    }
    await saveManifest(manifestPath, manifest);
  }

  logger.info(
    `Summary: +${report.created.length} created, ~${report.updated.length} updated, -${report.deleted.length} deleted, =${report.skipped.length} unchanged, !${report.failed.length} failed | API: ${counters.metadataQueries} query, ${counters.pageRetrieves} retrieve, ${counters.markdownFetches} markdown, ${counters.retries} retries | Assets: ${counters.assetDownloads} downloaded, ${counters.assetCacheHits} cache-hit`,
  );

  return report;
}

function parseCliArgs(argv: string[]): {
  mode: SyncMode;
  pageId?: string;
  dryRun: boolean;
} {
  let mode: SyncMode = 'incremental';
  let pageId: string | undefined;
  let dryRun = false;

  for (const arg of argv) {
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg.startsWith('--mode=')) {
      const value = arg.slice('--mode='.length);
      if (value === 'full' || value === 'incremental') {
        mode = value;
      } else {
        throw new Error(`Invalid --mode value: "${value}". Use "incremental" or "full".`);
      }
    } else if (arg.startsWith('--page-id=')) {
      const value = arg.slice('--page-id='.length).trim();
      if (value) pageId = value;
    }
  }

  return { mode, pageId, dryRun };
}

async function main(): Promise<void> {
  const rootDir = process.cwd();
  await loadDotEnv(rootDir);
  const cli = parseCliArgs(process.argv.slice(2));
  const report = await runSync({
    mode: cli.mode,
    pageId: cli.pageId,
    dryRun: cli.dryRun,
    rootDir,
  });

  if (report.slugConflicts.length > 0 || report.failed.length > 0) {
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main().catch((error) => {
    console.error(`[notion-sync] FATAL: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}
