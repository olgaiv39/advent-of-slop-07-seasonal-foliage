import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const sha256 = (name: string) => createHash('sha256')
  .update(readFileSync(new URL(name, import.meta.url))).digest('hex');
const revision = process.env.BUILD_REVISION ?? process.env.GITHUB_SHA ?? '';

export default defineConfig({
  base: './',
  define: {
    __FOREST_EXPORT_IDENTITY__: JSON.stringify({
      applicationRevision: /^[a-f0-9]{40}$/.test(revision) && /[1-9a-f]/.test(revision) ? revision : null,
      manifestSha256: sha256('./public/data/provenance.json'),
      coefficientsSha256: sha256('./public/data/model/coefficients.json'),
    }),
  },
});
