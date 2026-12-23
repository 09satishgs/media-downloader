import { HttpError } from '../../utils/errors';
import { IMagnetExtractor, MagnetExtractInput } from './types';

function asNonEmptyString(val: unknown): string | null {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
}

/**
 * Nyaa.si magnet extractor:
 * Reads `guid` (or `magnetUrl`) from the untouched Prowlarr `raw` object.
 */
export class NyaaMagnetExtractor implements IMagnetExtractor {
  public readonly name = 'nyaa';

  public matches(indexer: string): boolean {
    return indexer.trim().toLowerCase().includes('nyaa');
  }

  public async extract(input: MagnetExtractInput): Promise<string> {
    const guid = asNonEmptyString(input.raw.guid);
    if (guid && guid.startsWith('magnet:?')) {
      return guid;
    }

    const magnetUrl = asNonEmptyString(input.raw.magnetUrl);
    if (magnetUrl && magnetUrl.startsWith('magnet:?')) {
      return magnetUrl;
    }

    if (guid) {
      return guid;
    }

    throw new HttpError(
      422,
      'MAGNET_NOT_FOUND',
      `Nyaa.si item "${input.title ?? 'unknown'}" did not include a magnet URI in raw.guid`,
    );
  }
}
