export interface AppConfig {
  port: number;
  prowlarrUrl: string;
  prowlarrApiKey: string;
  downloadManagerUrl: string;
  databaseUrl: string;
  publicDir: string;
}

export function loadConfig(): AppConfig {
  const port = Number(process.env.PORT ?? 3002);
  return {
    port: Number.isFinite(port) && port > 0 ? port : 3002,
    prowlarrUrl: (process.env.PROWLARR_URL ?? 'http://gluetun:9696').replace(/\/+$/, ''),
    prowlarrApiKey: process.env.PROWLARR_API_KEY ?? '',
    downloadManagerUrl: (process.env.DOWNLOAD_MANAGER_URL ?? 'http://media-download-manager:3003').replace(/\/+$/, ''),
    databaseUrl: process.env.DATABASE_URL ?? '',
    publicDir: process.env.PUBLIC_DIR ?? '',
  };
}
