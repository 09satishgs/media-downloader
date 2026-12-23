import { ProwlarrClient } from '../../clients/ProwlarrClient';
import { HttpError } from '../../utils/errors';
import { torrentBufferToMagnet } from '../../utils/torrentToMagnet';
import { IMagnetExtractor, MagnetExtractInput } from './types';

function asNonEmptyString(val: unknown): string | null {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
}

/**
 * Limetorrents magnet extractor:
 * Reads `raw.downloadUrl` (the Prowlarr/Gluetun proxy URL) from the untouched
 * Prowlarr object, fetches the magnet link on demand (or converts `.torrent` bytes).
 */
export class LimetorrentsMagnetExtractor implements IMagnetExtractor {
  public readonly name = 'limetorrents';

  constructor(private readonly prowlarrClient: ProwlarrClient) {}

  public matches(indexer: string): boolean {
    return indexer.trim().toLowerCase().includes('limetorrents');
  }

  public async extract(input: MagnetExtractInput): Promise<string> {
    const downloadUrl = asNonEmptyString(input.raw.downloadUrl);
    if (!downloadUrl) {
      const fallback = asNonEmptyString(input.raw.magnetUrl);
      if (fallback && fallback.startsWith('magnet:?')) {
        return fallback;
      }
      throw new HttpError(
        422,
        'MAGNET_NOT_FOUND',
        `Limetorrents item "${input.title ?? 'unknown'}" is missing raw.downloadUrl`,
      );
    }

    const fetched = await this.prowlarrClient.fetchTorrentFile(downloadUrl);
    if (fetched.kind === 'magnet') {
      return fetched.magnetUri;
    }

    return torrentBufferToMagnet(fetched.buffer, input.title ?? undefined);
  }
}
