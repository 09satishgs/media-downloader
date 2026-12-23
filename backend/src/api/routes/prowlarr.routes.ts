import { NextFunction, Request, Response, Router } from 'express';
import { z } from 'zod';
import { ProwlarrClient } from '../../clients/ProwlarrClient';
import { MagnetExtractorRegistry } from '../../services/magnetExtractors/MagnetExtractorRegistry';
import { HttpError } from '../../utils/errors';

const resolveMagnetSchema = z
  .object({
    indexer: z.string().min(1),
    title: z.string().nullable().optional(),
    raw: z.record(z.unknown()),
  })
  .passthrough();

function parseNumberList(raw: unknown): number[] | undefined {
  if (typeof raw !== 'string' || !raw.trim()) {
    return undefined;
  }
  const nums = raw
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
  return nums.length > 0 ? nums : undefined;
}

export function createProwlarrRouter(
  prowlarrClient: ProwlarrClient,
  magnetExtractorRegistry: MagnetExtractorRegistry = MagnetExtractorRegistry.createDefault(
    prowlarrClient,
  ),
): Router {
  const router = Router();

  router.get('/prowlarr/indexers', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const indexers = await prowlarrClient.getIndexers();
      res.json({ data: indexers });
    } catch (err) {
      next(err);
    }
  });

  router.get('/prowlarr/search', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (!q) {
        throw new HttpError(400, 'MISSING_QUERY', 'Query parameter "q" is required');
      }

      const indexerIds = parseNumberList(req.query.indexerIds);
      const categories = parseNumberList(req.query.categories);

      const results = await prowlarrClient.search(q, { indexerIds, categories });
      res.json({ data: results });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/prowlarr/resolve-magnet',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const body = resolveMagnetSchema.parse(req.body);
        const resolved = await magnetExtractorRegistry.resolveMagnet(body);
        res.json({ data: resolved });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get('/prowlarr/torrent-file', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const url = typeof req.query.url === 'string' ? req.query.url.trim() : '';
      if (!url) {
        throw new HttpError(400, 'MISSING_URL', 'Query parameter "url" is required');
      }

      const fetched = await prowlarrClient.fetchTorrentFile(url);
      if (fetched.kind === 'magnet') {
        res.redirect(302, fetched.magnetUri);
        return;
      }

      const safeFilename = fetched.filename.replace(/["\r\n]/g, '_');
      res.setHeader('Content-Type', fetched.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      res.send(fetched.buffer);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
