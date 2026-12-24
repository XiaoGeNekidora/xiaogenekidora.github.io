import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  DiffPlan,
  ManifestPageEntry,
  NotionPageMeta,
  SlugConflict,
  SyncManifest,
  SyncMode,
} from './types.ts';

export const MANIFEST_FILENAME = '.notion-sync-manifest.json';

/**
 * Strip volatile query parameters (such as AWS S3 pre-signed token params)
 * so expiring signatures never cause false-positive URL or hash changes.
 */
export function stripVolatileQuery(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (isExpiringNotionUrl(rawUrl)) {
      return `${parsed.origin}${parsed.pathname}`;
    }
    return rawUrl;
  } catch {
    return rawUrl;
  }
}

export function isExpiringNotionUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return (
      host.includes('prod-files-secure.s3') ||
      host.includes('secure.notion-static.com') ||
      (host.endsWith('.amazonaws.com') &&
        (parsed.pathname.includes('secure.notion-static.com') ||
          parsed.searchParams.has('X-Amz-Signature'))) ||
      host === 'file.notion.so' ||
      host.endsWith('.file.notion.so')
    );
  } catch {
    return false;
  }
}

export function computeMetaHash(meta: NotionPageMeta): string {
  const normalized = {
    title: meta.title,
    slug: meta.slug,
    status: meta.status,
    publishedAt: meta.publishedAt,
    updatedAt: meta.updatedAt ?? null,
    tags: [...meta.tags].sort(),
    languages: [...meta.languages].sort(),
    category: meta.category ?? null,
    summary: meta.summary ?? null,
    coverUrl: meta.coverUrl ? stripVolatileQuery(meta.coverUrl) : null,
  };
  return createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
}

export function createEmptyManifest(): SyncManifest {
  return {
    schemaVersion: 1,
    lastRunAt: null,
    pages: {},
  };
}

export async function loadManifest(manifestPath: string): Promise<SyncManifest> {
  try {
    const raw = await fs.readFile(manifestPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<SyncManifest>;
    if (
      parsed &&
      parsed.schemaVersion === 1 &&
      parsed.pages &&
      typeof parsed.pages === 'object'
    ) {
      return {
        schemaVersion: 1,
        lastRunAt: typeof parsed.lastRunAt === 'string' ? parsed.lastRunAt : null,
        dataSourceId:
          typeof parsed.dataSourceId === 'string' ? parsed.dataSourceId : undefined,
        pages: parsed.pages as Record<string, ManifestPageEntry>,
      };
    }
    return createEmptyManifest();
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return createEmptyManifest();
    }
    throw error;
  }
}

export async function saveManifest(
  manifestPath: string,
  manifest: SyncManifest,
): Promise<void> {
  const sortedPages: Record<string, ManifestPageEntry> = {};
  for (const key of Object.keys(manifest.pages).sort()) {
    sortedPages[key] = {
      ...manifest.pages[key],
      assets: [...manifest.pages[key].assets].sort(),
    };
  }
  const output: SyncManifest = {
    schemaVersion: 1,
    lastRunAt: manifest.lastRunAt,
    ...(manifest.dataSourceId ? { dataSourceId: manifest.dataSourceId } : {}),
    pages: sortedPages,
  };
  await fs.writeFile(manifestPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
}

export interface ComputeDiffOptions {
  mode: SyncMode;
  rootDir: string;
  singlePageMode: boolean;
  /** Optional synchronous or precomputed file existence predicate. */
  fileExists: (absPath: string) => boolean;
}

export function detectSlugConflicts(remotePages: NotionPageMeta[]): SlugConflict[] {
  const bySlug = new Map<string, string[]>();
  for (const page of remotePages) {
    const list = bySlug.get(page.slug) ?? [];
    list.push(page.pageId);
    bySlug.set(page.slug, list);
  }
  const conflicts: SlugConflict[] = [];
  for (const [slug, pageIds] of bySlug.entries()) {
    if (pageIds.length > 1) {
      conflicts.push({ slug, pageIds });
    }
  }
  return conflicts;
}

export function computeDiff(
  remotePages: NotionPageMeta[],
  manifest: SyncManifest,
  options: ComputeDiffOptions,
): DiffPlan {
  const slugConflicts = detectSlugConflicts(remotePages);
  const conflictingIds = new Set(slugConflicts.flatMap((c) => c.pageIds));

  const toCreate: NotionPageMeta[] = [];
  const toUpdate: Array<{ meta: NotionPageMeta; previous: ManifestPageEntry }> = [];
  const toDelete: ManifestPageEntry[] = [];
  const unchanged: ManifestPageEntry[] = [];

  const seenIds = new Set<string>();

  for (const meta of remotePages) {
    seenIds.add(meta.pageId);
    if (conflictingIds.has(meta.pageId)) {
      continue;
    }

    const previous = manifest.pages[meta.pageId];
    if (!previous) {
      toCreate.push(meta);
      continue;
    }

    const metaHash = computeMetaHash(meta);
    const localFilePath = path.resolve(options.rootDir, previous.filePath);
    const localExists = options.fileExists(localFilePath);

    if (
      options.mode === 'incremental' &&
      !previous.isDemo &&
      previous.lastEditedTime === meta.lastEditedTime &&
      previous.metaHash === metaHash &&
      previous.slug === meta.slug &&
      localExists
    ) {
      unchanged.push(previous);
    } else {
      toUpdate.push({ meta, previous });
    }
  }

  if (!options.singlePageMode) {
    for (const [pageId, entry] of Object.entries(manifest.pages)) {
      if (!seenIds.has(pageId)) {
        toDelete.push(entry);
      }
    }
  }

  return {
    toCreate,
    toUpdate,
    toDelete,
    unchanged,
    slugConflicts,
  };
}
