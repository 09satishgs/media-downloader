import { NextFunction, Request, Response, Router } from 'express';
import {
  DownloadControlAction,
  DownloadManagerClient,
} from '../../clients/DownloadManagerClient';
import { HttpError } from '../../utils/errors';

const ALLOWED_ACTIONS = new Set<DownloadControlAction>(['pause', 'resume', 'cancel']);

export function createTransfersRouter(downloadManagerClient: DownloadManagerClient): Router {
  const router = Router();

  router.get('/transfers/active', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const [activeDownloads, torrents] = await Promise.all([
        downloadManagerClient.getActiveDownloads(),
        downloadManagerClient.getTorrents(),
      ]);

      res.json({
        data: {
          activeDownloads,
          torrents,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/transfers/stream', async (req: Request, res: Response, next: NextFunction) => {
    try {
      await downloadManagerClient.pipeProgressStream(req, res);
    } catch (err) {
      if (!res.headersSent) {
        next(err);
      }
    }
  });

  router.post('/transfers/:id/:action', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const action = String(req.params.action) as DownloadControlAction;
      const type = req.query.type === 'torrent' ? 'torrent' : 'download';

      if (!ALLOWED_ACTIONS.has(action)) {
        throw new HttpError(
          400,
          'INVALID_ACTION',
          `Unsupported action "${action}". Expected pause, resume, or cancel.`,
        );
      }

      if (type === 'torrent') {
        if (action !== 'cancel') {
          throw new HttpError(400, 'INVALID_ACTION', 'Torrents only support cancel action.');
        }
        const result = await downloadManagerClient.cancelTorrent(id);
        res.json({ data: result });
        return;
      }

      const result = await downloadManagerClient.controlDownload(id, action);
      res.json({ data: result });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
