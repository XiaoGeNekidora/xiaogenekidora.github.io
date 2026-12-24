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
  title: 'XiaoGeNekidora\'s Blog',
  subtitle: 'Interest-motivated programmer',
  description: '3rd generation XGN blog that fetches from Notion',
  author: 'XGN',
  lang: 'zh-CN',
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
