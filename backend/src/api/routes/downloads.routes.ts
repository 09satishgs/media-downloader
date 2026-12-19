import { NextFunction, Request, Response, Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { DownloadManagerClient } from '../../clients/DownloadManagerClient';
import { ProwlarrClient } from '../../clients/ProwlarrClient';
import { HttpError } from '../../utils/errors';
import { normalizeSubpath } from '../../utils/subpath';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const httpsSchema = z.object({
  url: z.string().url(),
  subpath: z.string().optional(),
  filename: z.string().min(1).max(255).optional(),
});

const magnetSchema = z.object({
  magnetUri: z.string().min(1).refine((v) => v.startsWith('magnet:?'), {
    message: 'Must be a valid magnet:? URI',
  }),
  subpath: z.string().optional(),
  expectedSizeBytes: z.number().nonnegative().optional(),
});

const torrentFromUrlSchema = z.object({
  downloadUrl: z.string().min(1),
  subpath: z.string().optional(),
  filename: z.string().min(1).max(255).optional(),
  expectedSizeBytes: z.number().nonnegative().optional(),
});

export function createDownloadsRouter(
  downloadManagerClient: DownloadManagerClient,
  prowlarrClient: ProwlarrClient,
): Router {
  const router = Router();

  router.post('/downloads/https', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = httpsSchema.parse(req.body);
      const subpath = normalizeSubpath(body.subpath);
      const job = await downloadManagerClient.submitHttpsDownload({
        url: body.url,
        subpath,
        filename: body.filename,
      });
      res.status(201).json({ data: job });
    } catch (err) {
      next(err);
    }
  });

  router.post('/downloads/magnet', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = magnetSchema.parse(req.body);
      const subpath = normalizeSubpath(body.subpath);
      const job = await downloadManagerClient.submitMagnet({
        magnetUri: body.magnetUri,
        subpath,
        expectedSizeBytes: body.expectedSizeBytes,
      });
      res.status(201).json({ data: job });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/downloads/torrent',
    upload.single('file'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (req.file) {
          const subpath = normalizeSubpath(
            typeof req.body?.subpath === 'string' ? req.body.subpath : undefined,
          );
          const job = await downloadManagerClient.submitTorrentFile({
            buffer: req.file.buffer,
            filename: req.file.originalname || 'upload.torrent',
            subpath,
          });
          res.status(201).json({ data: job });
          return;
        }

        const body = torrentFromUrlSchema.parse(req.body);
        const subpath = normalizeSubpath(body.subpath);
        const fetched = await prowlarrClient.fetchTorrentFile(body.downloadUrl);

        if (fetched.kind === 'magnet') {
          const job = await downloadManagerClient.submitMagnet({
            magnetUri: fetched.magnetUri,
            subpath,
            expectedSizeBytes: body.expectedSizeBytes,
          });
          res.status(201).json({ data: job });
          return;
        }

        const job = await downloadManagerClient.submitTorrentFile({
          buffer: fetched.buffer,
          filename: body.filename ?? fetched.filename,
          subpath,
        });
        res.status(201).json({ data: job });
      } catch (err) {
        if (err instanceof HttpError || err instanceof z.ZodError) {
          next(err);
          return;
        }
        next(err);
      }
    },
  );

  return router;
}
