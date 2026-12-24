import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { SITE } from '../site.config';
import { getPostSlug, getSortedPosts } from '../utils/posts';

export async function GET(context: APIContext) {
  const posts = await getSortedPosts();
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');

  return rss({
    title: SITE.title,
    description: SITE.description,
    site: context.site ?? 'https://example.github.io',
    items: posts.map((post) => ({
      title: post.data.title,
      pubDate: post.data.publishedAt,
      description: post.data.summary ?? '',
      link: `${base}/posts/${getPostSlug(post)}/`,
    })),
  });
}
