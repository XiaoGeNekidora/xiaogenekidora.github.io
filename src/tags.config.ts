import { withBase } from './utils/url';

/**
 * Single kill-switch for experimental monochrome tag watermark patterns.
 * Set to `false` to cleanly hide all stamp patterns while keeping tag colors.
 */
export const ENABLE_TAG_PATTERNS = true;

export const DEFAULT_TAG_COLOR = '#64748b';

export interface TagMeta {
  /** Accent hex color used for tag pills, badges, and monochrome watermark tinting. */
  color: string;
  /** Optional filename inside `public/tag-patterns/` (SVG or transparent alpha-mask PNG). */
  pattern?: string;
}

export const TAG_META: Record<string, TagMeta> = {
  Kotlin: { color: '#7F52FF', pattern: 'kotlin.svg' },
  Gamedev: { color: '#E11D48', pattern: 'gamedev.png' },
  Japanese: { color: '#C84B31', pattern: 'japanese.png' },
  Journey: { color: '#0D9488', pattern: 'journey.png' },
  Linguistic: { color: '#D97706', pattern: 'linguistic.svg' },
  Test: { color: '#4F46E5' },
};

export function getTagMeta(tag: string): TagMeta {
  const exact = TAG_META[tag];
  if (exact) return exact;

  const lower = tag.toLowerCase();
  for (const [key, value] of Object.entries(TAG_META)) {
    if (key.toLowerCase() === lower) {
      return value;
    }
  }

  return { color: DEFAULT_TAG_COLOR };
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
