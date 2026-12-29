export interface MagnetExtractInput {
  indexer: string;
  indexerId?: number | string | null;
  title?: string | null;
  raw: Record<string, unknown>;
}

export interface IMagnetExtractor {
  readonly name: string;
  matches(indexer: string): boolean;
  extract(input: MagnetExtractInput): Promise<string>;
}
