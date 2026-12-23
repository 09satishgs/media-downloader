import { NextFunction, Request, Response, Router } from 'express';
import { z } from 'zod';
import {
  DownloadControlAction,
  DownloadManagerClient,
  UpstreamDownloadJob,
  UpstreamTorrentJob,
} from '../../clients/DownloadManagerClient';
import {
  ArchivedTransferSnapshot,
  ArchiveItemInput,
  IArchiveRepository,
} from '../../repositories/ArchiveRepository';
import { HttpError } from '../../utils/errors';

const ALLOWED_ACTIONS = new Set<DownloadControlAction>(['pause', 'resume', 'cancel']);
const TERMINAL_STATUSES = new Set(['completed', 'failed', 'cancelled']);

const archiveBatchSchema = z.object({
  statuses: z.array(z.enum(['completed', 'failed', 'cancelled'])).optional(),
});

const archiveSingleSchema = z.object({
  type: z.enum(['torrent', 'https']).optional(),
});

function torrentToSnapshot(t: UpstreamTorrentJob): ArchivedTransferSnapshot {
  return {
    id: t.id,
    kind: 'torrent',
    name: t.name,
    sourceType: t.sourceType,
    magnetUri: t.magnetUri ?? null,
    torrentFileBase64: t.torrentFileBase64 ?? null,
    torrentFilename: t.torrentFilename ?? null,
    subpath: t.subpath,
    sizeBytes: t.resolvedSizeBytes ?? t.expectedSizeBytes ?? null,
    status: t.status,
    errorMessage: t.errorMessage ?? null,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

function downloadToSnapshot(d: UpstreamDownloadJob): ArchivedTransferSnapshot {
  return {
    id: d.id,
    kind: 'https',
    name: d.filename || d.url,
    sourceType: 'https',
    url: d.url,
    filename: d.filename,
    subpath: d.subpath,
    sizeBytes: d.totalBytes > 0 ? d.totalBytes : null,
    status: d.status,
    errorMessage: d.errorMessage ?? null,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}

export function createTransfersRouter(
  downloadManagerClient: DownloadManagerClient,
  archiveRepo: IArchiveRepository,
): Router {
  const router = Router();

  router.get('/transfers/active', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const [activeDownloads, torrents, archivedIds] = await Promise.all([
        downloadManagerClient.getActiveDownloads(),
        downloadManagerClient.getTorrents({ limit: 200 }),
        archiveRepo.listArchivedIds(),
      ]);

      res.json({
        data: {
          activeDownloads: activeDownloads.filter((d) => !archivedIds.has(d.id)),
          torrents: torrents.filter((t) => !archivedIds.has(t.id)),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/transfers/history', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const [torrents, downloads, archivedRecords] = await Promise.all([
        downloadManagerClient.getTorrents({ limit: 200 }),
        downloadManagerClient.getDownloads({ limit: 200 }),
        archiveRepo.listArchived(),
      ]);

      const archivedMap = new Map(archivedRecords.map((r) => [r.id, r]));
      const itemsById = new Map<
        string,
        ArchivedTransferSnapshot & { archived: boolean; archivedAt: string | null }
      >();

      for (const t of torrents) {
        const arch = archivedMap.get(t.id);
        itemsById.set(t.id, {
          ...torrentToSnapshot(t),
          archived: Boolean(arch),
          archivedAt: arch?.archivedAt ?? null,
        });
      }

      // Include standalone HTTPS downloads (exclude child jobs spawned by torrents)
      for (const d of downloads) {
        if (d.torrentId) continue;
        const arch = archivedMap.get(d.id);
        itemsById.set(d.id, {
          ...downloadToSnapshot(d),
          archived: Boolean(arch),
          archivedAt: arch?.archivedAt ?? null,
        });
      }

      // Include any archived items that might have fallen outside upstream's limit window
      for (const arch of archivedRecords) {
        if (!itemsById.has(arch.id)) {
          itemsById.set(arch.id, {
            ...arch.snapshot,
            archived: true,
            archivedAt: arch.archivedAt,
          });
        }
      }

      const history = Array.from(itemsById.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );

      res.json({ data: history });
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

  router.post(
    '/transfers/archive-batch',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const body = archiveBatchSchema.parse(req.body ?? {});
        const targetStatuses = new Set(body.statuses ?? ['completed', 'failed']);

        const [torrents, archivedIds] = await Promise.all([
          downloadManagerClient.getTorrents({ limit: 200 }),
          archiveRepo.listArchivedIds(),
        ]);

        const toArchive: ArchiveItemInput[] = torrents
          .filter((t) => targetStatuses.has(t.status) && !archivedIds.has(t.id))
          .map((t) => ({
            id: t.id,
            kind: 'torrent',
            snapshot: torrentToSnapshot(t),
          }));

        const archivedCount = await archiveRepo.archive(toArchive);
        res.json({
          data: {
            archivedCount,
            archivedIds: toArchive.map((item) => item.id),
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post('/transfers/:id/archive', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const body = archiveSingleSchema.parse(req.body ?? {});

      let item: ArchiveItemInput | null = null;

      if (body.type !== 'https') {
        try {
          const t = await downloadManagerClient.getTorrent(id);
          if (!TERMINAL_STATUSES.has(t.status)) {
            throw new HttpError(
              409,
              'TRANSFER_NOT_TERMINAL',
              `Cannot archive torrent in status '${t.status}'`,
            );
          }
          item = { id: t.id, kind: 'torrent', snapshot: torrentToSnapshot(t) };
        } catch (err) {
          if (err instanceof HttpError && err.statusCode !== 404) {
            throw err;
          }
        }
      }

      if (!item && body.type !== 'torrent') {
        try {
          const d = await downloadManagerClient.getDownload(id);
          if (!TERMINAL_STATUSES.has(d.status)) {
            throw new HttpError(
              409,
              'TRANSFER_NOT_TERMINAL',
              `Cannot archive download in status '${d.status}'`,
            );
          }
          item = { id: d.id, kind: 'https', snapshot: downloadToSnapshot(d) };
        } catch (err) {
          if (err instanceof HttpError && err.statusCode !== 404) {
            throw err;
          }
        }
      }

      if (!item) {
        throw new HttpError(404, 'NOT_FOUND', `Transfer '${id}' not found`);
      }

      await archiveRepo.archive([item]);
      res.json({ data: { id: item.id, archived: true } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/transfers/:id/retry', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const archivedRecord = await archiveRepo.getArchivedById(id);

      let snapshot: ArchivedTransferSnapshot | null = archivedRecord?.snapshot ?? null;

      if (!snapshot) {
        try {
          const t = await downloadManagerClient.getTorrent(id);
          snapshot = torrentToSnapshot(t);
        } catch (err) {
          if (err instanceof HttpError && err.statusCode !== 404) {
            throw err;
          }
        }
      }

      if (!snapshot) {
        try {
          const d = await downloadManagerClient.getDownload(id);
          snapshot = downloadToSnapshot(d);
        } catch (err) {
          if (err instanceof HttpError && err.statusCode !== 404) {
            throw err;
          }
        }
      }

      if (!snapshot) {
        throw new HttpError(404, 'NOT_FOUND', `Transfer '${id}' not found in history`);
      }

      if (snapshot.sourceType === 'magnet') {
        if (!snapshot.magnetUri) {
          throw new HttpError(400, 'MISSING_MAGNET', 'Magnet URI is not available for retry');
        }
        const job = await downloadManagerClient.submitMagnet({
          magnetUri: snapshot.magnetUri,
          subpath: snapshot.subpath,
          expectedSizeBytes: snapshot.sizeBytes ?? undefined,
        });
        res.status(201).json({ data: job });
        return;
      }

      if (snapshot.sourceType === 'torrent_file') {
        if (!snapshot.torrentFileBase64) {
          throw new HttpError(
            400,
            'MISSING_TORRENT_FILE',
            'Original .torrent file bytes are not available for retry',
          );
        }
        const buffer = Buffer.from(snapshot.torrentFileBase64, 'base64');
        const job = await downloadManagerClient.submitTorrentFile({
          buffer,
          filename: snapshot.torrentFilename || `${snapshot.name}.torrent`,
          subpath: snapshot.subpath,
        });
        res.status(201).json({ data: job });
        return;
      }

      if (!snapshot.url) {
        throw new HttpError(400, 'MISSING_URL', 'Download URL is not available for retry');
      }
      const job = await downloadManagerClient.submitHttpsDownload({
        url: snapshot.url,
        subpath: snapshot.subpath,
        filename: snapshot.filename ?? undefined,
      });
      res.status(201).json({ data: job });
    } catch (err) {
      next(err);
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
