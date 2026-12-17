import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { authAndCatalogRouter } from './src/server/routes/authAndCatalogRoutes.ts';
import { repositoryRouter } from './src/server/routes/repositoryRoutes.ts';
import { aiAssistantRouter } from './src/server/routes/aiAssistantRoutes.ts';
import { projectAndSupervisionRouter } from './src/server/routes/projectAndSupervisionRoutes.ts';
import { integrityAndAdminRouter } from './src/server/routes/integrityAndAdminRoutes.ts';

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Health probe
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', platform: 'NWU Research Hub' });
  });

  // Mount API routes
  app.use('/api', authAndCatalogRouter);
  app.use('/api', repositoryRouter);
  app.use('/api', aiAssistantRouter);
  app.use('/api', projectAndSupervisionRouter);
  app.use('/api', integrityAndAdminRouter);

  // API 404 handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NWU Research Hub server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NWU Research Hub server:', err);
  process.exit(1);
});
