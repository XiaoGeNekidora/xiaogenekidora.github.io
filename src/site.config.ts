export interface NavItem {
  label: string;
  href: string;
}

export interface SiteConfig {
  title: string;
  subtitle: string;
  description: string;
  author: string;
  lang: string;
  nav: NavItem[];
  social: {
    github?: string;
    email?: string;
  };
}

export const SITE: SiteConfig = {
  title: 'My Notion Blog',
  subtitle: 'Write in Notion, publish as fast static HTML.',
  description: '基于 Notion + GitHub Actions + Astro 构建的低负担增量静态博客。',
  author: 'Wenqing',
  lang: 'zh-CN',
  nav: [
    { label: '首页', href: '/' },
    { label: '归档', href: '/archive' },
    { label: '标签', href: '/tags' },
    { label: '关于', href: '/about' },
  ],
  social: {
    github: 'https://github.com',
  },
};
