import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import sitemap from '@astrojs/sitemap';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { rehypeBaseLinks } from './src/utils/rehype-base-links.mjs';

function normalizeBase(input) {
  if (!input || input === '/') return '/';
  const trimmed = input.replace(/^\/+|\/+$/g, '');
  return trimmed ? `/${trimmed}` : '/';
}

const site = process.env.SITE_URL || 'https://example.github.io';
const base = normalizeBase(process.env.BASE_PATH || '/');

export default defineConfig({
  site,
  base,
  trailingSlash: 'ignore',
  integrations: [sitemap()],
  markdown: {
    processor: unified({
      remarkPlugins: [remarkMath],
      rehypePlugins: [rehypeKatex, [rehypeBaseLinks, { base }]],
    }),
    shikiConfig: {
      themes: {
        light: 'github-light',
        dark: 'github-dark',
      },
      wrap: false,
    },
  },
});
