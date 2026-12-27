import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { config } from './config.js';
import { seedIfEmpty } from './db/seed.js';
import { attachAuth } from './middleware/auth.js';
import { authRouter } from './routes/auth.js';
import { catalogRouter } from './routes/catalog.js';
import { publicRouter } from './routes/public.js';
import { patientRouter } from './routes/patient.js';
import { providersRouter } from './routes/providers.js';
import { adminRouter } from './routes/admin.js';

// Initialize SQLite schema & seed clearly labeled [DEMO] data on first run
const seeded = seedIfEmpty();
if (seeded) console.log('[ShasthoLink] Seeded initial [DEMO] database.');

export const app = express();

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: config.corsOrigin, credentials: true }));
app.use(express.json({ limit: '2mb' }));

// Global rate limit
app.use('/api', rateLimit({ windowMs: 60_000, max: 300, standardHeaders: true, legacyHeaders: false }));
app.use('/api/v1/auth/otp', rateLimit({ windowMs: 60_000, max: 10 }));

app.use(attachAuth);

app.get('/api/health', (_req, res) => {
  res.json({
    service: 'ShasthoLink API',
    status: 'OK',
    environment: config.nodeEnv,
    database: 'SQLite (node:sqlite) — PostgreSQL DDL available in database/001_initial_schema.sql',
    demoData: true,
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/v1/auth', authRouter);
app.use('/api/v1', catalogRouter);
app.use('/api/v1', publicRouter);
app.use('/api/v1', patientRouter);
app.use('/api/v1', providersRouter);
app.use('/api/v1', adminRouter);

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[API Error]', err);
  res.status(500).json({ error: 'Internal server error' });
});

if (process.env.NO_LISTEN !== 'true') {
  app.listen(config.port, () => {
    console.log(`[ShasthoLink API] running at http://localhost:${config.port}`);
  });
}
