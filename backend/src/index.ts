import 'dotenv/config';
import { createApp } from './api/app';
import { DownloadManagerClient } from './clients/DownloadManagerClient';
import { ProwlarrClient } from './clients/ProwlarrClient';
import { loadConfig } from './config/env';
import {
  IArchiveRepository,
  InMemoryArchiveRepository,
  PostgresArchiveRepository,
} from './repositories/ArchiveRepository';

async function main(): Promise<void> {
  const config = loadConfig();

  const prowlarrClient = new ProwlarrClient(config.prowlarrUrl, config.prowlarrApiKey);
  const downloadManagerClient = new DownloadManagerClient(config.downloadManagerUrl);

  let archiveRepository: IArchiveRepository;
  if (config.databaseUrl) {
    archiveRepository = new PostgresArchiveRepository(config.databaseUrl);
  } else {
    console.warn('[media-downloader] DATABASE_URL not set; using in-memory archive store');
    archiveRepository = new InMemoryArchiveRepository();
  }
  await archiveRepository.init();

  const app = createApp({
    prowlarrClient,
    downloadManagerClient,
    archiveRepository,
    publicDir: config.publicDir || undefined,
  });

  app.listen(config.port, () => {
    console.log(`[media-downloader] listening on port ${config.port}`);
    console.log(`[media-downloader] Prowlarr: ${config.prowlarrUrl}`);
    console.log(`[media-downloader] Download Manager: ${config.downloadManagerUrl}`);
  });
}

main().catch((err) => {
  console.error('[media-downloader] failed to start:', err);
  process.exit(1);
});
