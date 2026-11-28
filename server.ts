import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { initDatabase } from './server/db.ts';
import { apiRouter, cleanupExpiredWhatsAppProposals, startWhatsAppBackgroundWorkers, startWhatsAppProposalCleanup } from './server/routes.ts';
import { whatsappManager } from './server/whatsapp.ts';

async function startServer() {
  await initDatabase();
  await cleanupExpiredWhatsAppProposals();
  startWhatsAppProposalCleanup();
  try {
    const restore = await whatsappManager.restoreAfterRestart();
    if (restore.restored) startWhatsAppBackgroundWorkers();
  } catch (error) {
    console.error('WhatsApp-sessie kon niet worden hersteld:', error);
  }

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  const httpServer = http.createServer(app);
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '25mb' }));
  app.use('/api', apiRouter);
  app.use('/api', (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[OptiGrid API Error]', err?.message || err);
    if (res.headersSent) return;
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      res.status(413).json({ error: 'Ingevoerde gegevens zijn te groot.' });
      return;
    }
    if (err?.type === 'entity.parse.failed' || err?.status === 400) {
      res.status(400).json({ error: 'Ongeldige JSON-aanvraag.' });
      return;
    }
    res.status(500).json({ error: 'Interne serverfout.' });
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build niet gevonden.');
      }
    });
  }

  httpServer.listen(PORT, '127.0.0.1', () => {
    console.log(`OptiGrid server draait op http://127.0.0.1:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fout bij opstarten van OptiGrid server:', err);
  process.exit(1);
});
