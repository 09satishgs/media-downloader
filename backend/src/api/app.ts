import express, { Express, Router } from 'express';
import fs from 'fs';
import path from 'path';
import { DownloadManagerClient } from '../clients/DownloadManagerClient';
import { ProwlarrClient } from '../clients/ProwlarrClient';
import { errorHandler } from './middleware/errorHandler';
import { createDownloadsRouter } from './routes/downloads.routes';
import { createHealthRouter } from './routes/health.routes';
import { createProwlarrRouter } from './routes/prowlarr.routes';
import { createTransfersRouter } from './routes/transfers.routes';

export interface AppDependencies {
  prowlarrClient: ProwlarrClient;
  downloadManagerClient: DownloadManagerClient;
  publicDir?: string;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();

  app.set('trust proxy', true);
  app.use(express.json({ limit: '2mb' }));

  const apiRouter = Router();
  apiRouter.use(createHealthRouter(deps.prowlarrClient, deps.downloadManagerClient));
  apiRouter.use(createProwlarrRouter(deps.prowlarrClient));
  apiRouter.use(createDownloadsRouter(deps.downloadManagerClient, deps.prowlarrClient));
  apiRouter.use(createTransfersRouter(deps.downloadManagerClient));

  app.use('/api', apiRouter);
  app.use('/api/downloader/api', apiRouter);

  const resolvedPublicDir = deps.publicDir
    ? path.resolve(deps.publicDir)
    : path.resolve(__dirname, '../../frontend/dist');

  if (fs.existsSync(resolvedPublicDir)) {
    app.use(express.static(resolvedPublicDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.join(resolvedPublicDir, 'index.html'));
    });
  }

  app.use(errorHandler);

  return app;
}
