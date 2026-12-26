import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { getDb, runMigrations } from './db/database.js';
import { seedDemoData } from './db/seed.js';
import { attachUser } from './middleware/auth.js';
import { adminRouter } from './routes/adminRoutes.js';
import { authRouter } from './routes/authRoutes.js';
import { coordinatorRouter } from './routes/coordinatorRoutes.js';
import { familyRouter } from './routes/familyRoutes.js';
import { invitationRouter } from './routes/invitationRoutes.js';
import { submissionRouter } from './routes/submissionRoutes.js';
import { uploadRouter } from './routes/uploadRoutes.js';
import { ensureUploadDirs, isBlobStorageConfigured } from './services/imageService.js';

let initPromise: Promise<void> | null = null;

/**
 * Ensures migrations and initial demo/settings seeding run once per server or serverless cold start.
 */
export function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const db = getDb();
      await runMigrations(db);
      await seedDemoData(db);
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export function createApp() {
  ensureUploadDirs();
  const app = express();

  if (env.isProd || env.isVercel) {
    app.set('trust proxy', 1);
  }

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false,
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const allowed = new Set([
          env.clientOrigin,
          'http://127.0.0.1:5173',
          'http://localhost:5173',
        ]);
        if (process.env.VERCEL_URL) {
          allowed.add(`https://${process.env.VERCEL_URL}`);
        }
        if (allowed.has(origin) || /\.vercel\.app$/i.test(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  // Ensure DB schema is initialized before any API request (critical for Vercel serverless cold starts)
  app.use('/api', (_req, _res, next) => {
    ensureInitialized().then(() => next(), next);
  });

  app.use(attachUser);

  if (!isBlobStorageConfigured() && !env.isVercel) {
    app.use('/uploads', express.static(env.uploadDir));
  }

  app.get('/api/health', (_req, res) => {
    const db = getDb();
    res.json({
      ok: true,
      application: 'Roots & Branches',
      dialect: db.dialect,
      storage: isBlobStorageConfigured() ? 'vercel-blob' : 'local-disk',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/invitations', invitationRouter);
  app.use('/api/coordinator', coordinatorRouter);
  app.use('/api/family', familyRouter);
  app.use('/api/submissions', submissionRouter);
  app.use('/api/uploads', uploadRouter);
  app.use('/api/admin', adminRouter);

  if (!env.isVercel) {
    const clientDistDir = path.join(env.projectRoot, 'dist', 'client');
    if (fs.existsSync(clientDistDir)) {
      app.use(express.static(clientDistDir));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
          return next();
        }
        res.sendFile(path.join(clientDistDir, 'index.html'));
      });
    }
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[Roots & Branches API Error]', err);
    if (res.headersSent) return;
    res.status(500).json({
      error: 'We could not complete your request right now. Please try again in a moment.',
    });
  });

  return app;
}
