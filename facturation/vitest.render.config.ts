import { defineConfig } from 'vitest/config';
import base from './vitest.config';

// `npm run thumbnails` : génère les vignettes des modèles (scripts/templates.render.tsx).
export default defineConfig({
  ...base,
  test: { ...base.test, include: ['scripts/*.render.tsx'] },
});
