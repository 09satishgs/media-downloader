import { NextFunction, Request, Response, Router } from 'express';
import { DownloadManagerClient } from '../../clients/DownloadManagerClient';
import { ProwlarrClient } from '../../clients/ProwlarrClient';

export function createHealthRouter(
  prowlarrClient: ProwlarrClient,
  downloadManagerClient: DownloadManagerClient,
): Router {
  const router = Router();

  router.get('/health', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const [prowlarr, downloadManager] = await Promise.all([
        prowlarrClient.checkHealth(),
        downloadManagerClient.checkHealth(),
      ]);

      const allHealthy = prowlarr.reachable && downloadManager.reachable;
      res.status(200).json({
        status: allHealthy ? 'ok' : 'degraded',
        service: 'media-downloader',
        timestamp: new Date().toISOString(),
        dependencies: {
          prowlarr,
          downloadManager,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
