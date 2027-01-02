import dotenv from 'dotenv';
import express from 'express';
import path from 'node:path';
import { app } from './server/app.ts';
import { validateAiConfiguration } from './server/aiProvider.ts';
import { hydrateStoreIfConfigured } from './server/persistentStore.ts';

dotenv.config();

async function startServer() {
  await hydrateStoreIfConfigured();

  const aiCheck = validateAiConfiguration();
  if (aiCheck.warnings.length > 0) {
    console.warn('[ai-config]', aiCheck.warnings.join(' | '));
  }
  if (!aiCheck.ok && aiCheck.activeProvider !== 'none') {
    console.warn('[ai-config] Active AI provider model configuration is incomplete:', aiCheck.configError);
  }

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`ESTSETUP server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

export { app };
