import { ProwlarrClient } from '../../clients/ProwlarrClient';
import { HttpError } from '../../utils/errors';
import { torrentBufferToMagnet } from '../../utils/torrentToMagnet';
import { IMagnetExtractor, MagnetExtractInput } from './types';

function asNonEmptyString(val: unknown): string | null {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
}

/**
 * Example `.torrent`-based magnet extractor:
 * Reads `raw.downloadUrl` from the untouched Prowlarr object, fetches the `.torrent`
 * file via Prowlarr, and computes `magnet:?xt=urn:btih:...` from its `info` dict.
 */
export class TorrentFileMagnetExtractor implements IMagnetExtractor {
  public readonly name = 'torrent_file';

  constructor(
    private readonly prowlarrClient: ProwlarrClient,
    private readonly indexerKeywords: string[] = ['1337x', 'torrentgalaxy', 'torrent_file'],
  ) {}

  public matches(indexer: string): boolean {
    const lower = indexer.trim().toLowerCase();
    return this.indexerKeywords.some((kw) => lower.includes(kw));
  }

  public async extract(input: MagnetExtractInput): Promise<string> {
    const magnetUrl = asNonEmptyString(input.raw.magnetUrl);
    if (magnetUrl && magnetUrl.startsWith('magnet:?')) {
      return magnetUrl;
    }

    const downloadUrl = asNonEmptyString(input.raw.downloadUrl);
    if (!downloadUrl) {
      throw new HttpError(
        422,
        'MAGNET_NOT_FOUND',
        `Item "${input.title ?? 'unknown'}" has no raw.downloadUrl to compute magnet URI`,
      );
    }

    const fetched = await this.prowlarrClient.fetchTorrentFile(downloadUrl);
    if (fetched.kind === 'magnet') {
      return fetched.magnetUri;
    }

    return torrentBufferToMagnet(fetched.buffer, input.title ?? undefined);
  }
}
