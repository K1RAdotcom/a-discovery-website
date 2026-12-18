import express from 'express';
import * as dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  discoverTitles,
  getAllMoodsWithCounts,
  getSurprisePicks,
  getTitleDetail,
  getTrendingSpotlight,
  getWowOverviewStats,
  runScoreBatchPipeline,
  searchTitles,
  submitUserRecommendation,
} from './src/db/queries.ts';
import { getOrCreateUser } from './src/db/users.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import type { ContentType } from './src/lib/wow/constants.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '1mb' }));

  // -------------------------------------------------------------------------
  // Public Discovery & Search APIs
  // -------------------------------------------------------------------------
  app.get('/api/moods', async (req, res) => {
    try {
      const type = (req.query.type as 'all' | ContentType) ?? 'all';
      const cartoonAudience =
        req.query.cartoonAudience === 'kids' ? 'kids' : 'adult';
      const list = await getAllMoodsWithCounts(type, cartoonAudience);
      res.json({ moods: list });
    } catch (error) {
      console.error('GET /api/moods error:', error);
      res.status(500).json({ error: 'Unable to load moods right now.' });
    }
  });

  app.get('/api/trending', async (_req, res) => {
    try {
      const trending = await getTrendingSpotlight();
      res.json(trending);
    } catch (error) {
      console.error('GET /api/trending error:', error);
      res.status(500).json({ error: 'Unable to load trending spotlight.' });
    }
  });

  app.get('/api/discover', async (req, res) => {
    try {
      const mood = (req.query.mood as string) || 'all';
      const type = (req.query.type as 'all' | ContentType) || 'all';
      const cartoonAudience =
        req.query.cartoonAudience === 'kids' ? 'kids' : 'adult';
      const eraMin = req.query.eraMin
        ? Number.parseInt(String(req.query.eraMin), 10)
        : 1950;
      const eraMax = req.query.eraMax
        ? Number.parseInt(String(req.query.eraMax), 10)
        : 2026;
      const length =
        (req.query.length as 'any' | 'quick' | 'short-series' | 'long-run') || 'any';
      const offset = req.query.offset
        ? Number.parseInt(String(req.query.offset), 10)
        : 0;
      const limit = req.query.limit
        ? Number.parseInt(String(req.query.limit), 10)
        : 24;

      const data = await discoverTitles({
        mood,
        type,
        cartoonAudience,
        eraMin: Number.isNaN(eraMin) ? 1950 : eraMin,
        eraMax: Number.isNaN(eraMax) ? 2026 : eraMax,
        length,
        offset: Number.isNaN(offset) ? 0 : offset,
        limit: Number.isNaN(limit) ? 24 : limit,
      });

      res.json(data);
    } catch (error) {
      console.error('GET /api/discover error:', error);
      res.status(500).json({ error: 'Unable to load curated discovery titles.' });
    }
  });

  app.get('/api/discover/surprise', async (req, res) => {
    try {
      const type = (req.query.type as 'all' | ContentType) || 'all';
      const cartoonAudience =
        req.query.cartoonAudience === 'kids' ? 'kids' : 'adult';
      const count = req.query.count
        ? Number.parseInt(String(req.query.count), 10)
        : 4;
      const items = await getSurprisePicks({
        type,
        cartoonAudience,
        count: Number.isNaN(count) ? 4 : count,
      });
      res.json({ items });
    } catch (error) {
      console.error('GET /api/discover/surprise error:', error);
      res.status(500).json({ error: 'Unable to load surprise picks.' });
    }
  });

  app.get('/api/search', async (req, res) => {
    try {
      const q = String(req.query.q ?? '');
      const cartoonAudience =
        req.query.cartoonAudience === 'kids'
          ? 'kids'
          : req.query.cartoonAudience === 'adult'
            ? 'adult'
            : 'all';
      const results = await searchTitles(q, cartoonAudience);
      res.json({ results });
    } catch (error) {
      console.error('GET /api/search error:', error);
      res.status(500).json({ error: 'Search failed. Please try again.' });
    }
  });

  app.get('/api/titles/:slug', async (req, res) => {
    try {
      const detail = await getTitleDetail(req.params.slug);
      if (!detail) {
        res.status(404).json({ error: 'Title not found.' });
        return;
      }
      res.json({ title: detail });
    } catch (error) {
      console.error('GET /api/titles/:slug error:', error);
      res.status(500).json({ error: 'Unable to load title details.' });
    }
  });

  app.get('/api/wow/overview', async (_req, res) => {
    try {
      const overview = await getWowOverviewStats();
      res.json(overview);
    } catch (error) {
      console.error('GET /api/wow/overview error:', error);
      res.status(500).json({ error: 'Unable to load Wow Engine overview.' });
    }
  });

  // -------------------------------------------------------------------------
  // Protected Write & Gemini Scoring Endpoints (Firebase ID Token Required)
  // -------------------------------------------------------------------------
  app.post('/api/wow/comment', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName = req.user!.name ?? undefined;
      await getOrCreateUser(uid, email, displayName);

      const { titleId, text, source, isUnprompted } = req.body as {
        titleId?: number;
        text?: string;
        source?: string;
        isUnprompted?: boolean;
      };

      if (!titleId || !text || text.trim().length < 10) {
        res.status(400).json({
          error: 'Please select a title and write at least 10 characters explaining why it floored you.',
        });
        return;
      }

      const handle = displayName || email.split('@')[0] || 'member';
      const result = await submitUserRecommendation({
        titleId: Number(titleId),
        authorHandle: handle,
        source: source?.trim() || 'WOW Community',
        text: text.trim().slice(0, 500),
        isUnprompted: Boolean(isUnprompted ?? true),
      });

      res.json(result);
    } catch (error: unknown) {
      console.error('POST /api/wow/comment error:', error);
      const message =
        error instanceof Error
          ? error.message
          : 'Failed to evaluate recommendation comment.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/wow/score-batch', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      await getOrCreateUser(uid, email, req.user!.name ?? undefined);

      const result = await runScoreBatchPipeline();
      res.json(result);
    } catch (error: unknown) {
      console.error('POST /api/wow/score-batch error:', error);
      const message =
        error instanceof Error
          ? error.message
          : 'Batch scoring failed. Check Gemini API secret configuration.';
      res.status(500).json({ error: message });
    }
  });

  // -------------------------------------------------------------------------
  // Vite Dev Middleware or Production Static Serving
  // -------------------------------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WOW server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start WOW server:', err);
  process.exit(1);
});
