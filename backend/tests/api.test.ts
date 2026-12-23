import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/api/app';
import { DownloadManagerClient } from '../src/clients/DownloadManagerClient';
import { ProwlarrClient, SEEDR_LIMIT_BYTES } from '../src/clients/ProwlarrClient';
import { HttpError } from '../src/utils/errors';
import { normalizeSubpath } from '../src/utils/subpath';

describe('normalizeSubpath', () => {
  it('normalizes relative subpaths and strips trailing slashes', () => {
    expect(normalizeSubpath('movies/2026/')).toBe('movies/2026');
    expect(normalizeSubpath('  tv//season1/ ')).toBe('tv/season1');
    expect(normalizeSubpath('')).toBe('');
    expect(normalizeSubpath(undefined)).toBe('');
  });

  it('rejects leading slashes and path traversal', () => {
    expect(() => normalizeSubpath('/movies')).toThrow();
    expect(() => normalizeSubpath('../secret')).toThrow();
    expect(() => normalizeSubpath('movies/../tv')).toThrow();
  });
});

describe('ProwlarrClient.normalizeSearchItem', () => {
  it('computes fitsSeedrLimit accurately around 5 GiB', () => {
    const exact = ProwlarrClient.normalizeSearchItem({
      guid: '1',
      title: 'Exact 5GiB',
      size: SEEDR_LIMIT_BYTES,
      seeders: 10,
      leechers: 2,
      indexer: '1337x',
      magnetUrl: 'magnet:?xt=urn:btih:abc',
    });
    expect(exact.fitsSeedrLimit).toBe(true);

    const over = ProwlarrClient.normalizeSearchItem({
      guid: '2',
      title: 'Over 5GiB',
      size: SEEDR_LIMIT_BYTES + 1,
      seeders: 5,
      leechers: 1,
      indexer: 'Nyaa',
      downloadUrl: 'http://gluetun:9696/1/download?apikey=secret',
    });
    expect(over.fitsSeedrLimit).toBe(false);
    expect(over.downloadUrl).toBe('http://gluetun:9696/1/download?apikey=secret');
  });

  it('promotes magnet downloadUrl into magnetUrl', () => {
    const item = ProwlarrClient.normalizeSearchItem({
      title: 'Magnet in downloadUrl',
      size: 1024,
      downloadUrl: 'magnet:?xt=urn:btih:12345',
    });
    expect(item.magnetUrl).toBe('magnet:?xt=urn:btih:12345');
    expect(item.downloadUrl).toBeNull();
  });
});

describe('API routes', () => {
  function makeTestApp() {
    const mockTorrents = [
      {
        id: 'tor-active',
        sourceType: 'magnet' as const,
        magnetUri: 'magnet:?xt=urn:btih:active',
        name: 'Active Torrent',
        subpath: 'movies',
        expectedSizeBytes: 1000,
        resolvedSizeBytes: 1000,
        status: 'seedr_downloading',
        progressPercent: 50,
        seedrDownloadSpeedBytesPerSec: 100,
        errorMessage: null,
        createdAt: '2026-12-20T10:00:00Z',
        updatedAt: '2026-12-20T10:01:00Z',
      },
      {
        id: 'tor-done',
        sourceType: 'magnet' as const,
        magnetUri: 'magnet:?xt=urn:btih:done',
        name: 'Done Torrent',
        subpath: 'movies',
        expectedSizeBytes: 2000,
        resolvedSizeBytes: 2000,
        status: 'completed',
        progressPercent: 100,
        seedrDownloadSpeedBytesPerSec: 0,
        errorMessage: null,
        createdAt: '2026-12-19T10:00:00Z',
        updatedAt: '2026-12-19T10:05:00Z',
      },
      {
        id: 'tor-fail',
        sourceType: 'magnet' as const,
        magnetUri: 'magnet:?xt=urn:btih:fail',
        name: 'Failed Torrent',
        subpath: 'tv',
        expectedSizeBytes: 3000,
        resolvedSizeBytes: null,
        status: 'failed',
        progressPercent: 10,
        seedrDownloadSpeedBytesPerSec: 0,
        errorMessage: 'Seedr timeout',
        createdAt: '2026-12-18T10:00:00Z',
        updatedAt: '2026-12-18T10:02:00Z',
      },
    ];

    const mockDownloads = [
      {
        id: 'job-1',
        torrentId: null,
        type: 'https' as const,
        url: 'https://example.com/file.mkv',
        filename: 'file.mkv',
        subpath: 'movies',
        status: 'active',
        totalBytes: 5000,
        completedBytes: 1000,
        downloadSpeedBytesPerSec: 200,
        activeConnections: 4,
        etaSeconds: 20,
        errorMessage: null,
        createdAt: '2026-12-20T11:00:00Z',
        updatedAt: '2026-12-20T11:01:00Z',
      },
      {
        id: 'job-child',
        torrentId: 'tor-done',
        type: 'torrent_file' as const,
        url: 'https://seedr.cc/file.mkv',
        filename: 'Done Torrent.mkv',
        subpath: 'movies',
        status: 'completed',
        totalBytes: 2000,
        completedBytes: 2000,
        downloadSpeedBytesPerSec: 0,
        activeConnections: 0,
        etaSeconds: 0,
        errorMessage: null,
        createdAt: '2026-12-19T10:02:00Z',
        updatedAt: '2026-12-19T10:05:00Z',
      },
    ];

    const prowlarrClient = {
      checkHealth: vi.fn().mockResolvedValue({ reachable: true }),
      getIndexers: vi.fn().mockResolvedValue([{ id: 1, name: '1337x', categories: [] }]),
      search: vi.fn().mockResolvedValue([
        {
          id: 'res-1',
          title: 'Ubuntu ISO',
          sizeBytes: 1024 * 1024,
          seeders: 50,
          leechers: 5,
          indexer: '1337x',
          indexerId: 1,
          magnetUrl: 'magnet:?xt=urn:btih:ubuntu',
          downloadUrl: null,
          infoUrl: null,
          publishDate: '2026-01-01T00:00:00Z',
          categories: ['Software'],
          fitsSeedrLimit: true,
        },
      ]),
      fetchTorrentFile: vi.fn().mockResolvedValue({
        kind: 'torrent',
        buffer: Buffer.from('d8:announce0:e'),
        filename: 'ubuntu.torrent',
        contentType: 'application/x-bittorrent',
      }),
    } as unknown as ProwlarrClient;

    const downloadManagerClient = {
      checkHealth: vi.fn().mockResolvedValue({ reachable: true }),
      submitHttpsDownload: vi.fn().mockResolvedValue({ id: 'job-new', status: 'queued' }),
      submitMagnet: vi.fn().mockResolvedValue({ id: 'tor-new', status: 'queued' }),
      submitTorrentFile: vi.fn().mockResolvedValue({ id: 'tor-new-file', status: 'queued' }),
      getActiveDownloads: vi.fn().mockResolvedValue([mockDownloads[0]]),
      getDownloads: vi.fn().mockResolvedValue(mockDownloads),
      getDownload: vi.fn().mockImplementation(async (id: string) => {
        const found = mockDownloads.find((d) => d.id === id);
        if (!found) throw new HttpError(404, 'NOT_FOUND', 'Not found');
        return found;
      }),
      getTorrents: vi.fn().mockResolvedValue(mockTorrents),
      getTorrent: vi.fn().mockImplementation(async (id: string) => {
        const found = mockTorrents.find((t) => t.id === id);
        if (!found) throw new HttpError(404, 'NOT_FOUND', 'Not found');
        return found;
      }),
      controlDownload: vi.fn().mockResolvedValue({ id: 'job-1', status: 'paused' }),
      cancelTorrent: vi.fn().mockResolvedValue({ id: 'tor-active', status: 'cancelled' }),
      pipeProgressStream: vi.fn(),
    } as unknown as DownloadManagerClient;

    const app = createApp({ prowlarrClient, downloadManagerClient });
    return { app, prowlarrClient, downloadManagerClient };
  }

  it('GET /api/health returns dependency statuses', async () => {
    const { app } = makeTestApp();
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.dependencies.prowlarr.reachable).toBe(true);
    expect(res.body.dependencies.downloadManager.reachable).toBe(true);
  });

  it('GET /api/prowlarr/search validates query and returns results', async () => {
    const { app } = makeTestApp();
    const bad = await request(app).get('/api/prowlarr/search');
    expect(bad.status).toBe(400);

    const ok = await request(app).get('/api/prowlarr/search?q=ubuntu&indexerIds=1');
    expect(ok.status).toBe(200);
    expect(ok.body.data).toHaveLength(1);
    expect(ok.body.data[0].fitsSeedrLimit).toBe(true);
  });

  it('POST /api/downloads/https and /magnet normalize subpath and forward', async () => {
    const { app, downloadManagerClient } = makeTestApp();

    const httpsRes = await request(app)
      .post('/api/downloads/https')
      .send({ url: 'https://example.com/file.mkv', subpath: 'movies/2026/' });
    expect(httpsRes.status).toBe(201);
    expect(downloadManagerClient.submitHttpsDownload).toHaveBeenCalledWith({
      url: 'https://example.com/file.mkv',
      subpath: 'movies/2026',
      filename: undefined,
    });

    const badSubpath = await request(app)
      .post('/api/downloads/magnet')
      .send({ magnetUri: 'magnet:?xt=urn:btih:abc', subpath: '../bad' });
    expect(badSubpath.status).toBe(400);
  });

  it('POST /api/downloads/torrent handles multipart upload and Prowlarr URL', async () => {
    const { app, downloadManagerClient, prowlarrClient } = makeTestApp();

    const fileRes = await request(app)
      .post('/api/downloads/torrent')
      .field('subpath', 'anime/')
      .attach('file', Buffer.from('d8:announce0:e'), 'ep1.torrent');
    expect(fileRes.status).toBe(201);
    expect(downloadManagerClient.submitTorrentFile).toHaveBeenCalled();

    const urlRes = await request(app)
      .post('/api/downloads/torrent')
      .send({ downloadUrl: '/1/download?id=abc', subpath: 'movies/' });
    expect(urlRes.status).toBe(201);
    expect(prowlarrClient.fetchTorrentFile).toHaveBeenCalledWith('/1/download?id=abc');
  });

  it('GET /api/transfers/active and POST /api/transfers/:id/:action work', async () => {
    const { app } = makeTestApp();
    const active = await request(app).get('/api/transfers/active');
    expect(active.status).toBe(200);
    expect(active.body.data.activeDownloads).toHaveLength(1);
    expect(active.body.data.torrents).toHaveLength(3);

    const pause = await request(app).post('/api/transfers/job-1/pause');
    expect(pause.status).toBe(200);
    expect(pause.body.data.status).toBe('paused');

    const badAction = await request(app).post('/api/transfers/job-1/explode');
    expect(badAction.status).toBe(400);
  });

  it('supports archiving single and batch transfers, filtering active, history, and retry', async () => {
    const { app, downloadManagerClient } = makeTestApp();

    // Reject archiving an active (non-terminal) torrent
    const activeArchive = await request(app).post('/api/transfers/tor-active/archive');
    expect(activeArchive.status).toBe(409);

    // Archive a single completed torrent
    const singleArchive = await request(app).post('/api/transfers/tor-done/archive');
    expect(singleArchive.status).toBe(200);
    expect(singleArchive.body.data.archived).toBe(true);

    // Batch archive remaining completed/failed (tor-fail)
    const batchRes = await request(app).post('/api/transfers/archive-batch').send({});
    expect(batchRes.status).toBe(200);
    expect(batchRes.body.data.archivedCount).toBe(1);
    expect(batchRes.body.data.archivedIds).toEqual(['tor-fail']);

    // Active transfers should now exclude archived torrents
    const activeAfter = await request(app).get('/api/transfers/active');
    expect(activeAfter.status).toBe(200);
    expect(activeAfter.body.data.torrents.map((t: { id: string }) => t.id)).toEqual([
      'tor-active',
    ]);

    // History should include all torrents + standalone HTTPS (excluding child job-child)
    const historyRes = await request(app).get('/api/transfers/history');
    expect(historyRes.status).toBe(200);
    const historyIds = historyRes.body.data.map((h: { id: string }) => h.id);
    expect(historyIds).not.toContain('job-child');
    expect(historyIds).toEqual(['job-1', 'tor-active', 'tor-done', 'tor-fail']);

    const archivedItem = historyRes.body.data.find((h: { id: string }) => h.id === 'tor-fail');
    expect(archivedItem.archived).toBe(true);

    // Retry from history re-submits the magnet as a fresh download
    const retryRes = await request(app).post('/api/transfers/tor-fail/retry');
    expect(retryRes.status).toBe(201);
    expect(downloadManagerClient.submitMagnet).toHaveBeenCalledWith({
      magnetUri: 'magnet:?xt=urn:btih:fail',
      subpath: 'tv',
      expectedSizeBytes: 3000,
    });
  });
});
