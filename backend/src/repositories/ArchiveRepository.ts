import { Pool } from 'pg';

export type ArchivedTransferKind = 'torrent' | 'https';

export interface ArchivedTransferSnapshot {
  id: string;
  kind: ArchivedTransferKind;
  name: string;
  sourceType: 'magnet' | 'torrent_file' | 'https';
  magnetUri?: string | null;
  torrentFileBase64?: string | null;
  torrentFilename?: string | null;
  url?: string | null;
  filename?: string | null;
  subpath: string;
  sizeBytes: number | null;
  status: string;
  errorMessage?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface ArchivedTransferRecord {
  id: string;
  kind: ArchivedTransferKind;
  archivedAt: string;
  snapshot: ArchivedTransferSnapshot;
}

export interface ArchiveItemInput {
  id: string;
  kind: ArchivedTransferKind;
  snapshot: ArchivedTransferSnapshot;
}

export interface IArchiveRepository {
  init(): Promise<void>;
  archive(items: ArchiveItemInput[]): Promise<number>;
  listArchivedIds(): Promise<Set<string>>;
  listArchived(): Promise<ArchivedTransferRecord[]>;
  getArchivedById(id: string): Promise<ArchivedTransferRecord | null>;
}

export class PostgresArchiveRepository implements IArchiveRepository {
  private readonly pool: Pool;

  constructor(databaseUrl: string) {
    this.pool = new Pool({ connectionString: databaseUrl });
  }

  public async init(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS archived_transfers (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        archived_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        snapshot JSONB NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_archived_transfers_archived_at
        ON archived_transfers(archived_at DESC);
    `);
  }

  public async archive(items: ArchiveItemInput[]): Promise<number> {
    if (items.length === 0) return 0;

    let count = 0;
    for (const item of items) {
      const res = await this.pool.query(
        `INSERT INTO archived_transfers (id, kind, snapshot)
         VALUES ($1, $2, $3::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [item.id, item.kind, JSON.stringify(item.snapshot)],
      );
      count += res.rowCount ?? 0;
    }
    return count;
  }

  public async listArchivedIds(): Promise<Set<string>> {
    const res = await this.pool.query<{ id: string }>('SELECT id FROM archived_transfers');
    return new Set(res.rows.map((r) => r.id));
  }

  public async listArchived(): Promise<ArchivedTransferRecord[]> {
    const res = await this.pool.query<{
      id: string;
      kind: ArchivedTransferKind;
      archived_at: Date;
      snapshot: ArchivedTransferSnapshot;
    }>('SELECT id, kind, archived_at, snapshot FROM archived_transfers ORDER BY archived_at DESC');

    return res.rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      archivedAt: row.archived_at.toISOString(),
      snapshot: row.snapshot,
    }));
  }

  public async getArchivedById(id: string): Promise<ArchivedTransferRecord | null> {
    const res = await this.pool.query<{
      id: string;
      kind: ArchivedTransferKind;
      archived_at: Date;
      snapshot: ArchivedTransferSnapshot;
    }>('SELECT id, kind, archived_at, snapshot FROM archived_transfers WHERE id = $1', [id]);

    const row = res.rows[0];
    if (!row) return null;

    return {
      id: row.id,
      kind: row.kind,
      archivedAt: row.archived_at.toISOString(),
      snapshot: row.snapshot,
    };
  }
}

export class InMemoryArchiveRepository implements IArchiveRepository {
  private readonly records = new Map<string, ArchivedTransferRecord>();

  public async init(): Promise<void> {
    // no-op for in-memory store
  }

  public async archive(items: ArchiveItemInput[]): Promise<number> {
    let count = 0;
    const now = new Date().toISOString();
    for (const item of items) {
      if (!this.records.has(item.id)) {
        this.records.set(item.id, {
          id: item.id,
          kind: item.kind,
          archivedAt: now,
          snapshot: item.snapshot,
        });
        count++;
      }
    }
    return count;
  }

  public async listArchivedIds(): Promise<Set<string>> {
    return new Set(this.records.keys());
  }

  public async listArchived(): Promise<ArchivedTransferRecord[]> {
    return Array.from(this.records.values()).sort(
      (a, b) => new Date(b.archivedAt).getTime() - new Date(a.archivedAt).getTime(),
    );
  }

  public async getArchivedById(id: string): Promise<ArchivedTransferRecord | null> {
    return this.records.get(id) ?? null;
  }
}
