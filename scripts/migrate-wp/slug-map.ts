export interface SlugInput {
  postId: string;
  wpSlug: string;
  title: string;
}

const CURATED_SLUG_OVERRIDES: Record<string, string> = {
  '26': 'jsoi-2019-diary-day-minus-1',
  '30': 'hhsoj-dev-log-2019-04-04',
  '63': 'jsoi-2019-diary-day-1',
  '100': 'hhsoj-is-back-2019-04-11',
  '109': 'hhsoj-dev-log-2019-04-14',
  '115': 'hhl2-ep1-hamburger-turnabout-release',
  '145': 'circle-cycling-circumstance',
  '159': 'detective-pikachu-review',
  '160': 'touhou-8-review-and-comparison',
  '164': 'hhsoj-dev-log-2019-05-19',
  '169': 'thhhs-documentation',
  '213': 'hhs-blog-guide',
  '216': 'dr-jing-lecture-1',
  '220': 'dr-jing-lecture-2',
  '222': 'mutc-2019-diary-round-2',
  '239': 'mutc-2019-diary-round-4',
  '256': 'mutc-2019-diary-round-8',
  '273': 'gbcysio-1',
  '227': 'obrglgcysio-1',
  '292': 'obrglgcysio-2',
  '302': 'touhou-12-mod-spring-shore-player',
  '312': 'csp-s-2019-diary',
  '320': 'github-desktop-vpn-proxy-fix',
  '321': 'rng-58-training-1-diary',
  '329': 'rng-58-training-2-diary',
  '365': 'learn-http-requests-via-coronavirus-data',
  '409': 'rune-factory-4-special-review',
  '526': 'haihua-ai-cup-diary',
  '744': 'bunbunmaru-newspaper-two-articles',
  '777': 'poxiao-afterword-classical-chinese-reading',
  '806': 'remarkable-china-guide',
  '969': 'fake-english-reading-comprehension',
  '973': 'ucas-nju-2023-comprehensive-evaluation-exp',
  '975': 'nju-2023-qiangji-exp',
  '1192': 'obcysio-solutions-announcement',
  '1201': 'gbcysio-2',
  '1221': 'minecraft-multiplayer-server-alternatives',
  '1776': 'reverse-rpc-multiplayer-game-architecture',
  '1895': 'nus-japanese-placement-test-exp',
  '2088': 'nju-2026-qiangji-transfer-exam',
  '2098': 'gbcysio-3',
};

const OBCYSIO_EP_RE = /orange\s+boy\s+can(?:'t)?\s+you\s+solve\s+it\s+out\?\s*ep\.?\s*(\d+(?:\.\d+)?)/i;

export const ASCII_KEBAB_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function sanitizeAsciiKebab(raw: string, fallback: string): string {
  const cleaned = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

/**
 * Normalize a WordPress post into a clean, canonical ASCII kebab-case slug.
 */
export function normalizeWpSlug(post: SlugInput): string {
  const override = CURATED_SLUG_OVERRIDES[post.postId];
  if (override) return override;

  const epMatch = post.title.match(OBCYSIO_EP_RE);
  if (epMatch) {
    return `obcysio-${epMatch[1].replace('.', '-')}`;
  }

  const fallback = `wp-${sanitizeAsciiKebab(post.postId, 'post')}`;
  return sanitizeAsciiKebab(post.wpSlug, fallback);
}
