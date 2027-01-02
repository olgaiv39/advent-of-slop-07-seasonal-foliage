import { defineConfig } from 'vite';

const revision = process.env.BUILD_REVISION ?? process.env.GITHUB_SHA ?? '';

export default defineConfig({
  base: './',
  define: {
    __FOREST_EXPORT_IDENTITY__: JSON.stringify({
      applicationRevision: /^[a-f0-9]{40}$/.test(revision) && /[1-9a-f]/.test(revision) ? revision : null,
    }),
  },
});
