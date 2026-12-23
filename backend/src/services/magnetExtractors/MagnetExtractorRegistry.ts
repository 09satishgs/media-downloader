import { ProwlarrClient } from '../../clients/ProwlarrClient';
import { HttpError } from '../../utils/errors';
import { LimetorrentsMagnetExtractor } from './LimetorrentsMagnetExtractor';
import { NyaaMagnetExtractor } from './NyaaMagnetExtractor';
import { TorrentFileMagnetExtractor } from './TorrentFileMagnetExtractor';
import { YtsMagnetExtractor } from './YtsMagnetExtractor';
import { IMagnetExtractor, MagnetExtractInput } from './types';

export interface ResolvedMagnetResult {
  magnetUri: string;
  extractor: string;
}

export class MagnetExtractorRegistry {
  private readonly extractors: IMagnetExtractor[];

  constructor(extractors: IMagnetExtractor[]) {
    this.extractors = extractors;
  }

  public static createDefault(prowlarrClient: ProwlarrClient): MagnetExtractorRegistry {
    return new MagnetExtractorRegistry([
      new NyaaMagnetExtractor(),
      new LimetorrentsMagnetExtractor(prowlarrClient),
      new YtsMagnetExtractor(prowlarrClient),
      new TorrentFileMagnetExtractor(prowlarrClient),
    ]);
  }

  public async resolveMagnet(input: MagnetExtractInput): Promise<ResolvedMagnetResult> {
    const extractor = this.extractors.find((ext) => ext.matches(input.indexer));
    if (!extractor) {
      throw new HttpError(
        422,
        'INDEXER_NOT_CONFIGURED',
        `Indexer "${input.indexer}" is not configured with the system. Please add a magnet extractor service for this indexer.`,
      );
    }

    const magnetUri = await extractor.extract(input);
    return {
      magnetUri,
      extractor: extractor.name,
    };
  }
}
