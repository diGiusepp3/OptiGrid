import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { initDatabase } from './server/db.ts';
import { apiRouter, cleanupExpiredWhatsAppProposals, recoverInterruptedPlanningRuns, startAutomaticWonOfferPlanner, startWhatsAppBackgroundWorkers, startWhatsAppProposalCleanup } from './server/routes.ts';
import { whatsappManager } from './server/whatsapp.ts';
import { requirePasswordChangeComplete, requireSession } from './server/auth.ts';

async function startServer() {
  await initDatabase();
  await recoverInterruptedPlanningRuns();
  startAutomaticWonOfferPlanner();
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
  app.use('/boeken/:token', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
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
  // Keep unknown API URLs out of the SPA fallback. Otherwise Express can
  // fall through from the mounted router and return index.html with HTTP 200.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API-endpoint niet gevonden.' });
  });

  // Demo screens contain synthetic data and run without production APIs. This
  // page-level policy blocks fetch/XHR/WebSocket/beacon traffic from /demo so a
  // demo control can never mutate production records or contact a customer.
  app.use('/demo', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none'");
    next();
  });

  const previewDir = path.resolve(process.cwd(), 'public/preview');
  app.use('/preview', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (!(_req.headers.cookie || '').split(';').some((cookie) => cookie.trim().startsWith('og_session='))) {
      res.redirect(302, '/');
      return;
    }
    next();
  });
  app.use('/preview', requireSession, requirePasswordChangeComplete, express.static(previewDir));
  app.use('/preview', requireSession, requirePasswordChangeComplete, (_req, res) => {
    res.status(404).send('Conceptpagina niet gevonden.');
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

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`OptiGrid server draait op http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fout bij opstarten van OptiGrid server:', err);
  process.exit(1);
});
