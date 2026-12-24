/**
 * Tiny rehype plugin that prefixes root-relative internal links (e.g. `/posts/foo`)
 * with Astro's configured `base` path so synced Markdown stays portable across
 * root (`/`) and GitHub Pages subpath (`/Blog/`) deployments.
 *
 * @param {{ base?: string }} [options]
 */
export function rehypeBaseLinks(options = {}) {
  const rawBase = options.base ?? '/';
  const normalizedBase =
    rawBase === '/' ? '' : `/${rawBase.replace(/^\/+|\/+$/g, '')}`;

  /**
   * @param {any} node
   */
  function visit(node) {
    if (!node || typeof node !== 'object') return;

    if (
      node.type === 'element' &&
      node.tagName === 'a' &&
      node.properties &&
      typeof node.properties.href === 'string'
    ) {
      const href = node.properties.href;
      if (
        normalizedBase &&
        href.startsWith('/') &&
        !href.startsWith('//') &&
        href !== normalizedBase &&
        !href.startsWith(`${normalizedBase}/`)
      ) {
        node.properties.href = `${normalizedBase}${href}`;
      }
    }

    if (Array.isArray(node.children)) {
      for (const child of node.children) {
        visit(child);
      }
    }
  }

  return (tree) => {
    visit(tree);
  };
}
