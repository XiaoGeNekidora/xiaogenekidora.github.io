import { getCollection, type CollectionEntry } from 'astro:content';

export type PostEntry = CollectionEntry<'posts'>;

export function getPostSlug(post: PostEntry): string {
  return post.data.slug || post.id;
}

export async function getSortedPosts(): Promise<PostEntry[]> {
  const posts = await getCollection('posts');
  return posts.sort(
    (a, b) => b.data.publishedAt.getTime() - a.data.publishedAt.getTime(),
  );
}

/**
 * CJK + Latin aware reading time estimator (minutes).
 */
export function estimateReadingMinutes(markdownBody: string | undefined): number {
  if (!markdownBody) return 1;
  const cleaned = markdownBody
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_~\-[\]()!]/g, ' ');

  const cjkChars = (cleaned.match(/[\u4e00-\u9fa5]/g) ?? []).length;
  const latinWords = cleaned
    .replace(/[\u4e00-\u9fa5]/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;

  const minutes = cjkChars / 350 + latinWords / 200;
  return Math.max(1, Math.round(minutes));
}

export function groupPostsByYear(
  posts: PostEntry[],
): Array<{ year: number; posts: PostEntry[] }> {
  const map = new Map<number, PostEntry[]>();
  for (const post of posts) {
    const year = post.data.publishedAt.getFullYear();
    const list = map.get(year) ?? [];
    list.push(post);
    map.set(year, list);
  }
  return [...map.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([year, items]) => ({ year, posts: items }));
}

export function collectTags(
  posts: PostEntry[],
): Array<{ tag: string; count: number }> {
  const counts = new Map<string, number>();
  for (const post of posts) {
    for (const tag of post.data.tags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-CN'));
}

export function getPostLanguages(post: PostEntry): string[] {
  if (post.data.languages && post.data.languages.length > 0) {
    return post.data.languages;
  }
  return post.data.language ? [post.data.language] : [];
}

export function collectLanguages(
  posts: PostEntry[],
): Array<{ language: string; count: number }> {
  const counts = new Map<string, number>();
  for (const post of posts) {
    for (const lang of getPostLanguages(post)) {
      counts.set(lang, (counts.get(lang) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([language, count]) => ({ language, count }))
    .sort((a, b) => b.count - a.count || a.language.localeCompare(b.language, 'zh-CN'));
}
