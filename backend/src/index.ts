import 'dotenv/config';
import { createApp } from './api/app';
import { DownloadManagerClient } from './clients/DownloadManagerClient';
import { ProwlarrClient } from './clients/ProwlarrClient';
import { loadConfig } from './config/env';

function main(): void {
  const config = loadConfig();

  const prowlarrClient = new ProwlarrClient(config.prowlarrUrl, config.prowlarrApiKey);
  const downloadManagerClient = new DownloadManagerClient(config.downloadManagerUrl);

  const app = createApp({
    prowlarrClient,
    downloadManagerClient,
    publicDir: config.publicDir || undefined,
  });

  app.listen(config.port, () => {
    console.log(`[media-downloader] listening on port ${config.port}`);
    console.log(`[media-downloader] Prowlarr: ${config.prowlarrUrl}`);
    console.log(`[media-downloader] Download Manager: ${config.downloadManagerUrl}`);
  });
}

main();
