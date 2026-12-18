// Vitest configuration for @loadscript/provider — happy-dom because the package
// contains a React monitor UI (mirrors @loadscript/chat; the workspace package
// uses jsdom, chat + this package use happy-dom).
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Keep test discovery scoped to this package so a run started from the monorepo
// root cannot pick up sibling suites (same scoping as @loadscript/chat).
export default defineConfig({
    // Vite 8 transforms JSX with oxc and reads the runtime from the tsconfig at
    // the config root. Pin the automatic runtime here (chat does the same) so a
    // classic transform never demands a `React` binding in every test file.
    oxc: {
        jsx: {
            runtime: 'automatic',
            importSource: 'react'
        }
    },
    test: {
        environment: 'happy-dom',
        // The suite runs as the PROVIDER DEV ORIGIN (:4700), the port vite.config.ts
        // serves — relative same-origin URLs in tests resolve exactly as in dev.
        environmentOptions: {
            happyDOM: {
                url: 'http://localhost:4700/'
            }
        },
        globals: true,
        // Depth-independent: the setup file sits beside this config, so the
        // same path works in the monorepo and when this package is the
        // standalone loadscript/provider repo root (../../../ would overshoot).
        setupFiles: [fileURLToPath(new URL('./vitest.setup.ts', import.meta.url))],
        include: ['src/**/*.{test,spec}.{ts,tsx}']
    }
});