/**
 * Vite build settings.
 *
 * Two entry points: the game (`index.html`) and the measurement page
 * (`bench.html`), so both are reachable on the published site.
 *
 * `base` is the sub-path the site is served from. GitHub Pages puts a project
 * site under `/<repo>/`, so a root-absolute URL would miss every asset. Dev
 * keeps `/` so `npm run dev` still opens at the root.
 */

import { defineConfig } from 'vite';
import { resolve } from 'node:path';

/** This file's own folder, in a form both native and bundled config loaders accept. */
const root = import.meta.dirname;

export default defineConfig(({ command }) => ({
    base: command === 'build' ? '/USTClash/' : '/',

    build: {
        rollupOptions: {
            input: {
                main: resolve(root, 'index.html'),
                bench: resolve(root, 'bench.html'),
            },
        },
    },
}));
