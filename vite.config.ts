// Vite configuration for @loadscript/provider.
//
// DEPLOYMENT SHAPE: same as @loadscript/chat — the dev server (:4700) proxies
// the monitor route `/providers` to the typecrate provider's listener on
// http://localhost:8800 so same-origin `yarn dev` works; on a STATIC host
// (GitHub Pages) there is no API on the page's origin, so the UI resolves the
// provider base URL from the settings input (persisted in localStorage) and an
// empty base falls back to the same-origin relative route (which the dev proxy
// serves). `base: './'` keeps the built bundle servable from any path prefix,
// including the Pages subpath, WITHOUT a build-time `--base` flag.
//
// PORT 4700 IS STRICT and unused by siblings (chat :4500, create-storyline
// :4510, workspace :4600, comfy-dashboard :8100, bench :8200, nexus :8300).
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The typecrate provider's default listener port (its env PORT overrides). Kept
// as an explicit constant so the one value the dev proxy must target is
// greppable. Override per-run with PROVIDER_DEV_TARGET when testing against a
// non-default provider port.
export const PROVIDER_DEFAULT_PORT = 8800;
export const PROVIDER_DEV_TARGET = process.env.PROVIDER_DEV_TARGET?.trim() || `http://localhost:${PROVIDER_DEFAULT_PORT}`;

export const PROVIDER_DEV_PORT = 4700;

export default defineConfig({
    plugins: [react()],
    // Relative assets keep the build servable from any path, including a host
    // that mounts the UI under a prefix (GitHub Pages project sites).
    base: './',
    server: {
        port: PROVIDER_DEV_PORT,
        // Fail loudly when the port is busy instead of falling forward: the dev
        // origin is part of the same-origin dev contract above.
        strictPort: true,
        // THE DEV PROXY: `/providers` is the one root the monitor dials (the
        // SSE route `/providers/private/v1/monitor` rides plain HTTP — no
        // `ws` upgrade needed), so proxying it makes `yarn dev` on :4700
        // same-origin with the provider on :8800.
        proxy: {
            '/providers': {
                target: PROVIDER_DEV_TARGET,
                changeOrigin: true
            }
        }
    },
    // Preview inherits server.strictPort when unset (vite resolvePreviewOptions);
    // keep preview's fall-forward behavior explicit so `yarn preview` is not
    // strict on the default :4173.
    preview: {
        strictPort: false
    },
    build: {
        outDir: 'dist'
    }
});