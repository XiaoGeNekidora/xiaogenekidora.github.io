import { decodeHtmlEntities, type WxrPost } from './wxr-parser.ts';

export interface ExistingNotionPageRef {
  id?: string;
  title: string;
  slug: string;
  status?: string;
  date?: string;
  bodyText?: string;
}

export interface DedupMatch {
  tier: 'exact' | 'likely';
  reason: string;
  matched: ExistingNotionPageRef;
}

export interface DedupResult {
  excluded: Array<{ post: WxrPost; reason: string }>;
  exactDuplicates: Array<{ post: WxrPost; match: DedupMatch }>;
  likelyDuplicates: Array<{ post: WxrPost; match: DedupMatch }>;
  unique: WxrPost[];
}

export const DEFAULT_EXCLUDED_WP_REASONS: Record<string, string> = {
  '2060': 'Notion redirect & PDF embed duplicate (truly-asia-exp)',
  '7': 'Test Article',
  '121': '10-char stub ("期中考试不更新 :)")',
  '308': 'Link-only stub pointing to #169',
  '518': 'External Hexo redirect stub (OBCYSIO Ep.41-43)',
  '528': '69-char one-liner announcement',
};

export const DEFAULT_EXCLUDED_WP_IDS = new Set(Object.keys(DEFAULT_EXCLUDED_WP_REASONS));

function normalizeTitle(s: string): string {
  return decodeHtmlEntities(s)
    .toLowerCase()
    .replace(/[\s\u3000\-_—–:：\[\]()（）「」『』【】《》,.，。!?！？~·•#"'`‘’“”&]+/g, '');
}

function extractNumbers(s: string): string {
  return (decodeHtmlEntities(s).match(/\d+(?:\.\d+)?/g) ?? []).join(',');
}

function normalizeBodyForNgrams(s: string): string {
  return decodeHtmlEntities(s)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/[\s\p{P}]+/gu, '')
    .toLowerCase();
}

function buildNgrams(text: string, n: number): Set<string> {
  const set = new Set<string>();
  if (text.length < n) return set;
  for (let i = 0; i <= text.length - n; i += 1) {
    set.add(text.slice(i, i + n));
  }
  return set;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  const [small, big] = a.size < b.size ? [a, b] : [b, a];
  for (const x of small) if (big.has(x)) inter += 1;
  return inter / (a.size + b.size - inter);
}

function overlapCoeff(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  const [small, big] = a.size < b.size ? [a, b] : [b, a];
  for (const x of small) if (big.has(x)) inter += 1;
  return inter / small.size;
}

function dayDifference(dateA: string | undefined, dateB: string | undefined): number {
  if (!dateA || !dateB) return 9999;
  const a = Date.parse(dateA.slice(0, 10));
  const b = Date.parse(dateB.slice(0, 10));
  if (Number.isNaN(a) || Number.isNaN(b)) return 9999;
  return Math.abs(a - b) / 86_400_000;
}

/**
 * 3-tier deduplication comparing WordPress posts against existing Notion pages
 * using slug match, normalized title match, and body 8-gram similarity.
 */
export function deduplicateWpPosts(
  wpPosts: WxrPost[],
  existingPages: ExistingNotionPageRef[],
  options?: {
    excludedIds?: Set<string>;
    excludedReasons?: Record<string, string>;
    getNormalizedSlug?: (post: WxrPost) => string;
  },
): DedupResult {
  const excludedIds = options?.excludedIds ?? DEFAULT_EXCLUDED_WP_IDS;
  const excludedReasons = options?.excludedReasons ?? DEFAULT_EXCLUDED_WP_REASONS;

  const preparedExisting = existingPages.map((page) => ({
    raw: page,
    slugLower: page.slug.trim().toLowerCase(),
    normTitle: normalizeTitle(page.title),
    titleBigrams: buildNgrams(normalizeTitle(page.title), 2),
    nums: extractNumbers(page.title),
    bodyNgrams: page.bodyText
      ? buildNgrams(normalizeBodyForNgrams(page.bodyText).slice(0, 8000), 8)
      : new Set<string>(),
    date: page.date?.slice(0, 10),
  }));

  const result: DedupResult = {
    excluded: [],
    exactDuplicates: [],
    likelyDuplicates: [],
    unique: [],
  };

  for (const post of wpPosts) {
    if (excludedIds.has(post.postId)) {
      result.excluded.push({
        post,
        reason: excludedReasons[post.postId] ?? 'Excluded by policy',
      });
      continue;
    }

    const wpSlugLower = post.wpSlug.trim().toLowerCase();
    const normSlugLower = options?.getNormalizedSlug
      ? options.getNormalizedSlug(post).trim().toLowerCase()
      : '';
    const normTitle = normalizeTitle(post.title);
    const titleBigrams = buildNgrams(normTitle, 2);
    const nums = extractNumbers(post.title);
    const bodyNgrams = buildNgrams(normalizeBodyForNgrams(post.rawHtml).slice(0, 8000), 8);
    const wpDate = post.customTime?.slice(0, 10) ?? post.postDate.slice(0, 10);

    let best: { tier: 'exact' | 'likely'; reason: string; score: number; matched: ExistingNotionPageRef } | null = null;

    for (const np of preparedExisting) {
      const slugMatch = Boolean(
        np.slugLower && (wpSlugLower === np.slugLower || (normSlugLower && normSlugLower === np.slugLower)),
      );
      const titleMatch = Boolean(normTitle && np.normTitle && normTitle === np.normTitle);
      const tSim = jaccard(titleBigrams, np.titleBigrams);
      const bJac = jaccard(bodyNgrams, np.bodyNgrams);
      const bOvl = overlapCoeff(bodyNgrams, np.bodyNgrams);
      const dDiff = dayDifference(wpDate, np.date);
      const numbersConflict = Boolean(nums && np.nums && nums !== np.nums);

      let tier: 'exact' | 'likely' | null = null;
      let reason = '';

      if (slugMatch || titleMatch) {
        tier = 'exact';
        reason = `${slugMatch && titleMatch ? 'slug+title' : slugMatch ? 'slug' : 'title'}(bJac=${bJac.toFixed(2)},bOvl=${bOvl.toFixed(2)},d=${Math.round(dDiff)})`;
      } else if (bodyNgrams.size >= 40 && (bJac >= 0.35 || bOvl >= 0.55)) {
        tier = 'exact';
        reason = `body(bJac=${bJac.toFixed(2)},bOvl=${bOvl.toFixed(2)},d=${Math.round(dDiff)})`;
      } else if (
        (bodyNgrams.size >= 30 && bJac >= 0.12) ||
        (bodyNgrams.size >= 30 && bOvl >= 0.25) ||
        (!numbersConflict && tSim >= 0.55) ||
        (dDiff <= 3 && !numbersConflict && tSim >= 0.25)
      ) {
        tier = 'likely';
        reason = `tSim=${tSim.toFixed(2)},bJac=${bJac.toFixed(2)},bOvl=${bOvl.toFixed(2)},d=${Math.round(dDiff)}`;
      }

      if (tier) {
        const tierRank = tier === 'exact' ? 20 : 10;
        const score = tierRank + Math.max(bJac * 2, bOvl, tSim);
        if (!best || score > best.score) {
          best = { tier, reason, score, matched: np.raw };
        }
      }
    }

    if (!best) {
      result.unique.push(post);
    } else if (best.tier === 'exact') {
      result.exactDuplicates.push({
        post,
        match: { tier: best.tier, reason: best.reason, matched: best.matched },
      });
    } else {
      result.likelyDuplicates.push({
        post,
        match: { tier: best.tier, reason: best.reason, matched: best.matched },
      });
    }
  }

  return result;
}
