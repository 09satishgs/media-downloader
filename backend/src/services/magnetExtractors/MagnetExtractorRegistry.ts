import fs from 'node:fs';
import path from 'node:path';
import { ProwlarrClient } from '../../clients/ProwlarrClient';
import defaultVerifiedIndexers from '../../config/verifiedIndexers.json';
import { HttpError } from '../../utils/errors';
import { DefaultMagnetExtractor } from './DefaultMagnetExtractor';
import { LimetorrentsMagnetExtractor } from './LimetorrentsMagnetExtractor';
import { NyaaMagnetExtractor } from './NyaaMagnetExtractor';
import { TorrentFileMagnetExtractor } from './TorrentFileMagnetExtractor';
import { YtsMagnetExtractor } from './YtsMagnetExtractor';
import { IMagnetExtractor, MagnetExtractInput } from './types';
import { TPBMagnetExtractor } from './TPBMagnetExtractor';

export interface ResolvedMagnetResult {
  magnetUri: string;
  extractor: string;
}

export interface MagnetExtractorRegistryOptions {
  defaultExtractor?: IMagnetExtractor;
  verifiedIndexersConfigPath?: string;
  verifiedIndexerIds?: number[];
}

function parseIndexerId(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw > 0) {
    return raw;
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const parsed = Number(raw.trim());
    if (Number.isInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return null;
}

function loadVerifiedIndexerIds(configPath?: string): number[] {
  const candidates = [
    configPath,
    process.env.VERIFIED_INDEXERS_CONFIG_PATH,
    path.resolve(__dirname, '../../config/verifiedIndexers.json'),
  ].filter((p): p is string => Boolean(p && p.trim().length > 0));

  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const content = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) {
        return parsed.map(parseIndexerId).filter((id): id is number => id !== null);
      }
    } catch {
      // Ignore malformed/unreadable config candidate and fall back
    }
  }

  if (Array.isArray(defaultVerifiedIndexers)) {
    return defaultVerifiedIndexers.map(parseIndexerId).filter((id): id is number => id !== null);
  }

  return [];
}

export class MagnetExtractorRegistry {
  private readonly extractors: IMagnetExtractor[];
  private readonly defaultExtractor?: IMagnetExtractor;
  private readonly verifiedIndexersConfigPath?: string;
  private readonly explicitVerifiedIds?: number[];

  constructor(extractors: IMagnetExtractor[], options: MagnetExtractorRegistryOptions = {}) {
    this.extractors = extractors;
    this.defaultExtractor = options.defaultExtractor;
    this.verifiedIndexersConfigPath = options.verifiedIndexersConfigPath;
    this.explicitVerifiedIds = options.verifiedIndexerIds;
  }

  public static createDefault(
    prowlarrClient: ProwlarrClient,
    options: Omit<MagnetExtractorRegistryOptions, 'defaultExtractor'> = {},
  ): MagnetExtractorRegistry {
    return new MagnetExtractorRegistry(
      [
        new NyaaMagnetExtractor(),
        new LimetorrentsMagnetExtractor(prowlarrClient),
        new YtsMagnetExtractor(prowlarrClient),
        new TorrentFileMagnetExtractor(prowlarrClient),
        new TPBMagnetExtractor()
      ],
      {
        ...options,
        defaultExtractor: new DefaultMagnetExtractor(prowlarrClient),
      },
    );
  }

  public async resolveMagnet(input: MagnetExtractInput): Promise<ResolvedMagnetResult> {
    const extractor = this.extractors.find((ext) => ext.matches(input.indexer));
    if (extractor) {
      const magnetUri = await extractor.extract(input);
      return {
        magnetUri,
        extractor: extractor.name,
      };
    }

    const indexerId = parseIndexerId(input.indexerId ?? input.raw.indexerId);
    const verifiedIds =
      this.explicitVerifiedIds ?? loadVerifiedIndexerIds(this.verifiedIndexersConfigPath);

    if (indexerId !== null && verifiedIds.includes(indexerId) && this.defaultExtractor) {
      const magnetUri = await this.defaultExtractor.extract(input);
      return {
        magnetUri,
        extractor: this.defaultExtractor.name,
      };
    }

    throw new HttpError(
      422,
      'INDEXER_NOT_CONFIGURED',
      `Indexer "${input.indexer}" is not configured with the system. Please add a magnet extractor service for this indexer.`,
    );
  }
}
