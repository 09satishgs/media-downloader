import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/api/app';
import { DownloadManagerClient } from '../src/clients/DownloadManagerClient';
import { ProwlarrClient } from '../src/clients/ProwlarrClient';
import { MagnetExtractorRegistry } from '../src/services/magnetExtractors/MagnetExtractorRegistry';
import { torrentBufferToMagnet } from '../src/utils/torrentToMagnet';

function bencodeStr(s: string): Buffer {
  const b = Buffer.from(s, 'utf8');
  return Buffer.concat([Buffer.from(`${b.length}:`), b]);
}

function makeSampleTorrent(): { buffer: Buffer; expectedHash: string } {
  const infoDict = Buffer.concat([
    Buffer.from('d'),
    bencodeStr('name'),
    bencodeStr('Sample.mkv'),
    bencodeStr('piece length'),
    Buffer.from('i16384e'),
    bencodeStr('pieces'),
    bencodeStr('12345678901234567890'),
    Buffer.from('e'),
  ]);
  const expectedHash = crypto.createHash('sha1').update(infoDict).digest('hex');

  const root = Buffer.concat([
    Buffer.from('d'),
    bencodeStr('announce'),
    bencodeStr('udp://tracker.opentrackr.org:1337/announce'),
    bencodeStr('info'),
    infoDict,
    Buffer.from('e'),
  ]);

  return { buffer: root, expectedHash };
}

describe('torrentBufferToMagnet', () => {
  it('computes exact SHA-1 info_hash and magnet URI from a .torrent buffer', () => {
    const { buffer, expectedHash } = makeSampleTorrent();
    const magnet = torrentBufferToMagnet(buffer);
    expect(magnet).toContain(`xt=urn%3Abtih%3A${expectedHash}`);
    expect(magnet).toContain('dn=Sample.mkv');
    expect(magnet).toContain('tr=udp%3A%2F%2Ftracker.opentrackr.org%3A1337%2Fannounce');
  });
});

describe('Per-indexer MagnetExtractorRegistry (using raw Prowlarr payload)', () => {
  it('routes Nyaa.si to NyaaMagnetExtractor reading raw.guid', async () => {
    const prowlarrClient = {} as ProwlarrClient;
    const registry = MagnetExtractorRegistry.createDefault(prowlarrClient);

    const res = await registry.resolveMagnet({
      indexer: 'Nyaa.si',
      title: 'Anime Episode 1',
      raw: {
        guid: 'magnet:?xt=urn:btih:nyaahash123',
        title: 'Anime Episode 1',
        downloadUrl: null,
      },
    });

    expect(res.extractor).toBe('nyaa');
    expect(res.magnetUri).toBe('magnet:?xt=urn:btih:nyaahash123');
  });

  it('routes Limetorrents to LimetorrentsMagnetExtractor fetching raw.downloadUrl', async () => {
    const prowlarrClient = {
      fetchTorrentFile: vi.fn().mockResolvedValue({
        kind: 'magnet',
        magnetUri: 'magnet:?xt=urn:btih:limehash456',
      }),
    } as unknown as ProwlarrClient;

    const registry = MagnetExtractorRegistry.createDefault(prowlarrClient);
    const res = await registry.resolveMagnet({
      indexer: 'LimeTorrents',
      title: 'Movie 2026',
      raw: {
        downloadUrl: 'http://gluetun:9696/2/download?apikey=abc',
      },
    });

    expect(res.extractor).toBe('limetorrents');
    expect(res.magnetUri).toBe('magnet:?xt=urn:btih:limehash456');
    expect(prowlarrClient.fetchTorrentFile).toHaveBeenCalledWith(
      'http://gluetun:9696/2/download?apikey=abc',
    );
  });

  it('routes YTS to YtsMagnetExtractor fetching raw.downloadUrl .torrent and converting to magnet', async () => {
    const { buffer, expectedHash } = makeSampleTorrent();
    const prowlarrClient = {
      fetchTorrentFile: vi.fn().mockResolvedValue({
        kind: 'torrent',
        buffer,
        filename: 'Sample.mkv.torrent',
        contentType: 'application/x-bittorrent',
      }),
    } as unknown as ProwlarrClient;

    const registry = MagnetExtractorRegistry.createDefault(prowlarrClient);
    const res = await registry.resolveMagnet({
      indexer: 'YTS',
      title: 'Sample.mkv',
      raw: {
        downloadUrl: 'http://gluetun:9696/4/download?apikey=yts123',
      },
    });

    expect(res.extractor).toBe('yts');
    expect(res.magnetUri).toContain(`urn%3Abtih%3A${expectedHash}`);
    expect(prowlarrClient.fetchTorrentFile).toHaveBeenCalledWith(
      'http://gluetun:9696/4/download?apikey=yts123',
    );
  });

  it('routes .torrent-based indexers to TorrentFileMagnetExtractor and computes magnet from raw.downloadUrl', async () => {
    const { buffer, expectedHash } = makeSampleTorrent();
    const prowlarrClient = {
      fetchTorrentFile: vi.fn().mockResolvedValue({
        kind: 'torrent',
        buffer,
        filename: 'Sample.mkv.torrent',
        contentType: 'application/x-bittorrent',
      }),
    } as unknown as ProwlarrClient;

    const registry = MagnetExtractorRegistry.createDefault(prowlarrClient);
    const res = await registry.resolveMagnet({
      indexer: '1337x',
      title: 'Sample.mkv',
      raw: {
        downloadUrl: 'http://gluetun:9696/3/download?apikey=xyz',
      },
    });

    expect(res.extractor).toBe('torrent_file');
    expect(res.magnetUri).toContain(`urn%3Abtih%3A${expectedHash}`);
  });

  it('rejects unconfigured indexers with INDEXER_NOT_CONFIGURED', async () => {
    const prowlarrClient = {} as ProwlarrClient;
    const registry = MagnetExtractorRegistry.createDefault(prowlarrClient);

    await expect(
      registry.resolveMagnet({
        indexer: 'UnknownTrackerXYZ',
        title: 'Some Release',
        raw: { magnetUrl: 'magnet:?xt=urn:btih:abc' },
      }),
    ).rejects.toMatchObject({
      statusCode: 422,
      code: 'INDEXER_NOT_CONFIGURED',
    });
  });
});

describe('POST /api/prowlarr/resolve-magnet', () => {
  it('resolves magnet URI via the matching extractor service and rejects unconfigured indexers', async () => {
    const prowlarrClient = {
      fetchTorrentFile: vi.fn().mockResolvedValue({
        kind: 'magnet',
        magnetUri: 'magnet:?xt=urn:btih:resolved999',
      }),
    } as unknown as ProwlarrClient;
    const downloadManagerClient = {} as DownloadManagerClient;
    const app = createApp({ prowlarrClient, downloadManagerClient });

    const okRes = await request(app)
      .post('/api/prowlarr/resolve-magnet')
      .send({
        indexer: 'Limetorrents',
        title: 'Test Release',
        raw: {
          downloadUrl: 'http://gluetun:9696/5/download?id=1',
          customField: 'preserved',
        },
      });

    expect(okRes.status).toBe(200);
    expect(okRes.body.data).toEqual({
      magnetUri: 'magnet:?xt=urn:btih:resolved999',
      extractor: 'limetorrents',
    });

    const errRes = await request(app)
      .post('/api/prowlarr/resolve-magnet')
      .send({
        indexer: 'UnconfiguredIndexer',
        title: 'Test Release',
        raw: {},
      });

    expect(errRes.status).toBe(422);
    expect(errRes.body.error.code).toBe('INDEXER_NOT_CONFIGURED');
    expect(errRes.body.error.message).toContain('not configured with the system');
  });
});

describe('DefaultMagnetExtractor & verifiedIndexers config fallback', () => {
  it('uses DefaultMagnetExtractor when indexerId is in verifiedIndexers config file and throws otherwise', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'md-verified-'));
    const configPath = path.join(tmpDir, 'verifiedIndexers.json');
    await fs.writeFile(configPath, JSON.stringify([42, 99]), 'utf8');

    try {
      const { buffer, expectedHash } = makeSampleTorrent();
      const prowlarrClient = {
        fetchTorrentFile: vi.fn().mockResolvedValue({
          kind: 'torrent',
          buffer,
          filename: 'Sample.mkv.torrent',
          contentType: 'application/x-bittorrent',
        }),
      } as unknown as ProwlarrClient;

      const registry = MagnetExtractorRegistry.createDefault(prowlarrClient, {
        verifiedIndexersConfigPath: configPath,
      });

      const okRes = await registry.resolveMagnet({
        indexer: 'CustomVerifiedIndexer',
        title: 'Sample.mkv',
        raw: {
          indexerId: 42,
          downloadUrl: 'http://gluetun:9696/42/download?apikey=abc',
        },
      });

      expect(okRes.extractor).toBe('default');
      expect(okRes.magnetUri).toContain(`urn%3Abtih%3A${expectedHash}`);
      expect(prowlarrClient.fetchTorrentFile).toHaveBeenCalledWith(
        'http://gluetun:9696/42/download?apikey=abc',
      );

      await expect(
        registry.resolveMagnet({
          indexer: 'UnverifiedIndexer',
          title: 'Sample.mkv',
          raw: {
            indexerId: 777,
            downloadUrl: 'http://gluetun:9696/777/download?apikey=abc',
          },
        }),
      ).rejects.toMatchObject({
        statusCode: 422,
        code: 'INDEXER_NOT_CONFIGURED',
      });
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
