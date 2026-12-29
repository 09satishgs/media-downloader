import { ProwlarrClient } from '../../clients/ProwlarrClient';
import { HttpError } from '../../utils/errors';
import { torrentBufferToMagnet } from '../../utils/torrentToMagnet';
import { IMagnetExtractor, MagnetExtractInput } from './types';

function asNonEmptyString(val: unknown): string | null {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
}

/**
 * Default magnet extractor for verified indexers:
 * Reads `raw.downloadUrl` from the Prowlarr object, downloads the `.torrent`
 * asynchronously via ProwlarrClient, and converts it to a magnet URI (like YTS).
 */
export class DefaultMagnetExtractor implements IMagnetExtractor {
  public readonly name = 'default';

  constructor(private readonly prowlarrClient: ProwlarrClient) {}

  public matches(_indexer: string): boolean {
    return false;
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
        `Item "${input.title ?? 'unknown'}" is missing raw.downloadUrl`,
      );
    }

    const fetched = await this.prowlarrClient.fetchTorrentFile(downloadUrl);
    if (fetched.kind === 'magnet') {
      return fetched.magnetUri;
    }

    return torrentBufferToMagnet(fetched.buffer, input.title ?? undefined);
  }
}
