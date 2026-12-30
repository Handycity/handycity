// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { writeShopSummary } from './scripts/shop-summary.mjs';

const base = process.env.PUBLIC_SITE_BASE || '/';

export default defineConfig({
  site: 'https://handycity.at',
  base,
  // "preserve" builds src/pages/kundenkarte.astro as kundenkarte.html, which
  // GitHub Pages serves at /kundenkarte with a 200. The default "directory"
  // format would make /kundenkarte a 301 to /kundenkarte/, and that is the URL
  // printed on posters. Pages that should stay directories live in
  // src/pages/<name>/index.astro (impressum, datenschutz), so their URLs did
  // not change.
  build: {
    format: 'preserve'
  },
  integrations: [
    // Replace the static fallback in the build output only.
    { name: 'shop-summary', hooks: { 'astro:build:done': writeShopSummary } },
    sitemap({
      // Impressum and Datenschutz are served with <meta name="robots"
      // content="noindex">; listing them would contradict that.
      filter: (page) => !/\/(impressum|datenschutz)\/?$/.test(page)
    })
  ],
  vite: {
    plugins: [tailwindcss()],
    server: {
      watch: {
        ignored: ['**/dist/**', '**/.git/**']
      }
    }
  }
});
