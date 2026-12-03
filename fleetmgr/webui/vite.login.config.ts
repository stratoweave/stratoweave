import { fileURLToPath } from 'node:url';

import { defineConfig, type Plugin } from 'vite';

// Builds src/login.html to build/login.html, the login page of the fleetmgr
// top. The top serves that page without a login, and every other file of the
// build needs the login, so the CSS goes into the page and the fonts and the
// logo into the CSS as data: URIs. Runs after the SvelteKit build, into the
// same build/.
export default defineConfig({
  root: fileURLToPath(new URL('./src', import.meta.url)),
  publicDir: false,
  build: {
    outDir: fileURLToPath(new URL('./build', import.meta.url)),
    emptyOutDir: false,
    assetsInlineLimit: () => true,
    rollupOptions: {
      input: fileURLToPath(new URL('./src/login.html', import.meta.url))
    }
  },
  plugins: [inlineCss()]
});

/** Replaces the page's links to its CSS files with the CSS itself. */
function inlineCss(): Plugin {
  return {
    name: 'login-inline-css',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const page of Object.values(bundle)) {
        if (page.type !== 'asset' || !page.fileName.endsWith('.html')) continue;
        for (const [name, css] of Object.entries(bundle)) {
          if (css.type !== 'asset' || !name.endsWith('.css')) continue;
          const href = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const link = new RegExp(`<link[^>]*href="/${href}"[^>]*>`);
          page.source = String(page.source).replace(link, () => `<style>${String(css.source)}</style>`);
          delete bundle[name];
        }
      }
    }
  };
}
