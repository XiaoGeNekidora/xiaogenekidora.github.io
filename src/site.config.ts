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
  pageSize: number;
  nav: NavItem[];
  social: {
    github?: string;
    email?: string;
  };
}

export const SITE: SiteConfig = {
  title: 'XiaoGeNekidora\'s Blog',
  subtitle: 'Interest-motivated programmer',
  description: '3rd generation XGN blog that fetches from Notion',
  author: 'XGN',
  lang: 'zh-CN',
  pageSize: 10,
  nav: [
    { label: 'Home', href: '/' },
    { label: 'Archive', href: '/archive' },
    { label: 'Tags', href: '/tags' },
    { label: 'About', href: '/about' },
  ],
  social: {
    github: 'https://github.com/XiaoGeNekidora',
  },
};
