import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/api/app';
import { DownloadManagerClient } from '../src/clients/DownloadManagerClient';
import { ProwlarrClient, SEEDR_LIMIT_BYTES } from '../src/clients/ProwlarrClient';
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
      submitHttpsDownload: vi.fn().mockResolvedValue({ id: 'job-1', status: 'queued' }),
      submitMagnet: vi.fn().mockResolvedValue({ id: 'tor-1', status: 'queued' }),
      submitTorrentFile: vi.fn().mockResolvedValue({ id: 'tor-2', status: 'queued' }),
      getActiveDownloads: vi.fn().mockResolvedValue([{ id: 'job-1', status: 'active' }]),
      getTorrents: vi.fn().mockResolvedValue([{ id: 'tor-1', status: 'seedr_downloading' }]),
      controlDownload: vi.fn().mockResolvedValue({ id: 'job-1', status: 'paused' }),
      cancelTorrent: vi.fn().mockResolvedValue({ id: 'tor-1', status: 'cancelled' }),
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
    expect(active.body.data.torrents).toHaveLength(1);

    const pause = await request(app).post('/api/transfers/job-1/pause');
    expect(pause.status).toBe(200);
    expect(pause.body.data.status).toBe('paused');

    const badAction = await request(app).post('/api/transfers/job-1/explode');
    expect(badAction.status).toBe(400);
  });
});
