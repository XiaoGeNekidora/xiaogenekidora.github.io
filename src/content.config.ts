import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const posts = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/posts' }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      slug: z.string(),
      publishedAt: z.coerce.date(),
      updatedAt: z.coerce.date().optional(),
      tags: z.array(z.string()).default([]),
      languages: z.array(z.string()).default([]),
      language: z.string().optional(),
      category: z.string().optional(),
      summary: z.string().optional(),
      notionId: z.string().optional(),
      cover: image().optional(),
      coverUrl: z.url().optional(),
    }),
});

export const collections = { posts };
