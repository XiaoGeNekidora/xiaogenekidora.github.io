import { withBase } from './utils/url';

/**
 * Single kill-switch for experimental monochrome tag watermark patterns.
 * Set to `false` to cleanly hide all stamp patterns while keeping tag colors.
 */
export const ENABLE_TAG_PATTERNS = true;

export const DEFAULT_TAG_COLOR = '#64748b';

/**
 * Curated fallback palette for any future Notion tags not yet listed in TAG_META.
 * Colors are chosen deterministically by hashing the lowercased tag name.
 */
const FALLBACK_TAG_COLORS = [
  '#3B82F6',
  '#C84B31',
  '#D97706',
  '#EC4899',
  '#10B981',
  '#8B5CF6',
  '#0D9488',
  '#06B6D4',
  '#F97316',
  '#7F52FF',
  '#E11D48',
  '#4F46E5',
];

export interface TagMeta {
  /** Accent hex color used for tag pills, badges, and monochrome watermark tinting. */
  color: string;
  /** Optional filename inside `public/tag-patterns/` (SVG or transparent alpha-mask PNG). */
  pattern?: string;
}

export const TAG_META: Record<string, TagMeta> = {
  Diary: { color: '#3B82F6', pattern: 'diary.png' },
  Japanese: { color: '#C84B31', pattern: 'japanese.png' },
  Linguistic: { color: '#D97706', pattern: 'linguistic.svg' },
  OC: { color: '#EC4899', pattern: 'oc.svg' },
  Review: { color: '#10B981', pattern: 'review.png' },
  Literature: { color: '#8B5CF6', pattern: 'literature.png' },
  Journey: { color: '#0D9488', pattern: 'journey.png' },
  'Release Note': { color: '#06B6D4', pattern: 'release-note.svg' },
  PL: { color: '#A855F7', pattern: 'pl.svg' },
  Lecture: { color: '#2563EB', pattern: 'lecture.svg' },
  Develop: { color: '#059669', pattern: 'develop.svg' },
  Algorithm: { color: '#0284C7', pattern: 'algorithm.svg' },
  OBCYSIO: { color: '#F97316', pattern: 'obcysio.png' },
  Kotlin: { color: '#7F52FF', pattern: 'kotlin.svg' },
  Gamedev: { color: '#E11D48', pattern: 'gamedev.png' },
  CP: { color: '#DC2626', pattern: 'cp.svg' },
  'For the fun!': { color: '#D946EF', pattern: 'for-the-fun.svg' },
  'Other Tech': { color: '#65A30D', pattern: 'other-tech.svg' },
  Test: { color: '#4F46E5', pattern: 'test.svg' },
};

function pickFallbackColor(tag: string): string {
  const lower = tag.toLowerCase();
  let hash = 0;
  for (let i = 0; i < lower.length; i += 1) {
    hash = (hash * 31 + lower.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_TAG_COLORS[hash % FALLBACK_TAG_COLORS.length] ?? DEFAULT_TAG_COLOR;
}

export function getTagMeta(tag: string): TagMeta {
  const exact = TAG_META[tag];
  if (exact) return exact;

  const lower = tag.toLowerCase();
  for (const [key, value] of Object.entries(TAG_META)) {
    if (key.toLowerCase() === lower) {
      return value;
    }
  }

  return { color: pickFallbackColor(tag) };
}

export function getTagPatternUrl(tag: string): string | undefined {
  if (!ENABLE_TAG_PATTERNS) return undefined;
  const meta = getTagMeta(tag);
  if (!meta.pattern) return undefined;
  return withBase(`/tag-patterns/${meta.pattern}`);
}

export function getPrimaryTag(
  tags: string[],
): { tag: string; meta: TagMeta; patternUrl?: string } | undefined {
  const first = tags[0];
  if (!first) return undefined;
  return {
    tag: first,
    meta: getTagMeta(first),
    patternUrl: getTagPatternUrl(first),
  };
}
