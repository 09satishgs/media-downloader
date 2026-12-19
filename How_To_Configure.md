# How to Configure `media-downloader`

This guide walks through configuring **Prowlarr**, **Gluetun VPN**, **Seedr.cc / `media-download-manager`**, and **`media-downloader`** in the `home-media-manager` stack (as well as standalone local development).

---

## 1. Architecture Overview

When running via Docker Compose (`--profile downloader`):

- **`gluetun`** (`hmm-gluetun`): WireGuard VPN container + HTTP proxy (`:8888`).
- **`prowlarr`** (`hmm-prowlarr`): Shares `gluetun`'s network (`network_mode: "service:gluetun"`), so all indexer queries go through the VPN and Prowlarr is reachable on `http://gluetun:9696` inside Docker (or `http://localhost:9696` from the host).
- **`media-download-manager`** (`hmm-media-download-manager`): Orchestrates direct HTTPS downloads (`aria2c`) and torrent/magnet downloads (`Seedr.cc` → `aria2c`), reachable at `http://media-download-manager:3003`.
- **`media-downloader`** (`hmm-media-downloader`): Web UI and API gateway on port `3002`, connecting to Prowlarr and `media-download-manager`.

---

## 2. Configure `home-media-manager/.env`

All Docker Compose environment variables are centralized in the parent repository's `.env` file. If you haven't created it yet:

```bash
# From the home-media-manager root directory
cp .env.example .env
```

Fill in the relevant sections in `home-media-manager/.env`:

### 2.1 Gluetun VPN (Required for Prowlarr)
```env
VPN_SERVICE_PROVIDER=surfshark
VPN_TYPE=wireguard
WIREGUARD_PRIVATE_KEY=your_wireguard_private_key
WIREGUARD_ADDRESSES=10.14.0.2/16
SERVER_COUNTRIES=Netherlands
FIREWALL_OUTBOUND_SUBNETS=192.168.0.0/16,10.0.0.0/8,172.16.0.0/12
```

### 2.2 `media-downloader` Variables
```env
MEDIA_DOWNLOADER_PORT=3002
PROWLARR_URL=http://gluetun:9696
PROWLARR_API_KEY=                  # Fill this in after Step 3
DOWNLOAD_MANAGER_URL=http://media-download-manager:3003
```

### 2.3 `media-download-manager` Variables (aria2c + Seedr.cc)
```env
MEDIA_DOWNLOAD_MANAGER_PORT=3003
BASE_DOWNLOAD_DIR=/media
ARIA2_RPC_PORT=6800
ARIA2_RPC_SECRET=change_me_aria2_secret
ARIA2_MAX_CONNECTIONS=16

# Seedr.cc credentials (used for torrents/magnets <= 5 GB)
SEEDR_CLIENT_ID=
SEEDR_CLIENT_SECRET=
SEEDR_USERNAME=
SEEDR_PASSWORD=
```

> **Note:** On the Seedr free tier, torrents are capped at **5 GiB** (`5,368,709,120` bytes). `media-downloader` automatically flags releases larger than 5 GiB with a `> 5 GB` warning and offers **Copy Magnet** / **Get .torrent** buttons instead of queuing them to Seedr.

---

## 3. Set Up Prowlarr & Get the API Key

1. **Start the downloader profile** (from `home-media-manager/`):
   ```bash
   docker compose -f compose.yml -f compose.dev.yml --profile downloader up -d --build
   ```
   *(In production, use `compose.prod.yml` instead of `compose.dev.yml`.)*

2. **Open the Prowlarr Web UI:**
   Navigate to `http://localhost:9696` (or the `PROWLARR_PORT` you configured).

3. **Complete Initial Authentication Setup:**
   - Prowlarr will prompt you to choose an authentication method (e.g. **Forms (Login Page)**) and create a username/password.
   - Save and log in.

4. **Copy Your Prowlarr API Key:**
   - Go to **Settings → General**.
   - Under **Security**, copy the **API Key**.
   - Paste it into `home-media-manager/.env`:
     ```env
     PROWLARR_API_KEY=your_copied_prowlarr_api_key
     ```
   - Recreate `media-downloader` so it picks up the new environment variable:
     ```bash
     docker compose -f compose.yml -f compose.dev.yml --profile downloader up -d media-downloader
     ```

5. **Add Indexers in Prowlarr:**
   - Go to **Indexers → Add Indexer**.
   - Search for and add the torrent indexers you want to use (e.g., 1337x, Nyaa, YTS, EZTV, etc.).
   - Click **Test** on each indexer to confirm it can reach the site through the Gluetun VPN, then click **Save**.
   - Only **enabled** indexers appear in `media-downloader`'s indexer dropdown.

---

## 4. Verify Everything Works

1. **Check the Health Endpoint:**
   Open `http://localhost:3002/api/health` in your browser or run:
   ```bash
   curl http://localhost:3002/api/health
   ```
   Expected response when both Prowlarr and `media-download-manager` are reachable:
   ```json
   {
     "status": "ok",
     "service": "media-downloader",
     "dependencies": {
       "prowlarr": { "reachable": true },
       "downloadManager": { "reachable": true }
     }
   }
   ```

2. **Open the Web UI:**
   - Direct access (dev): `http://localhost:3002`
   - In the header, verify both **`Prowlarr`** and **`DM`** status badges are green.
   - Try searching on **Search Indexers**, select a destination subpath (`movies/`, `tv/`, `anime/`, `other/`, or a custom relative path like `movies/2026/`), and click **Download** on a `< 5 GB` release.
   - Open the **Transfers** drawer in the top-right to watch live progress via SSE.

---

## 5. Standalone Local Development (Outside Docker)

If you want to run `media-downloader` directly on your host machine while Prowlarr and `media-download-manager` are running (either in Docker with exposed ports or locally):

1. Create `media-downloader/.env` (ignored by git):
   ```env
   PORT=3002
   PROWLARR_URL=http://localhost:9696
   PROWLARR_API_KEY=your_copied_prowlarr_api_key
   DOWNLOAD_MANAGER_URL=http://localhost:3003
   ```

2. Install dependencies and start the dev servers from `media-downloader/`:
   ```bash
   npm install

   # Terminal 1: Backend (Express + tsx watch on :3002)
   npm run dev:backend

   # Terminal 2: Frontend (Vite dev server on :5173, proxies /api -> :3002)
   npm run dev:frontend
   ```

3. Run typechecks, tests, and production build:
   ```bash
   npm run typecheck
   npm test
   npm run build
   ```

---

## 6. Troubleshooting

| Symptom | Likely Cause | Fix |
| :--- | :--- | :--- |
| `Prowlarr` badge is red / `HTTP 401` | Missing or wrong `PROWLARR_API_KEY` | Copy the key from Prowlarr **Settings → General**, update `home-media-manager/.env`, and recreate `media-downloader`. |
| `Prowlarr` badge is red / connection refused | `gluetun` / `prowlarr` not running or VPN failed to connect | Check `docker logs hmm-gluetun` and `docker logs hmm-prowlarr`. Verify WireGuard keys and `SERVER_COUNTRIES`. |
| `DM` badge is red | `media-download-manager` is still starting or down | Check `docker logs hmm-media-download-manager` and verify `DOWNLOAD_MANAGER_URL=http://media-download-manager:3003`. |
| Search returns `0` results | No indexers enabled in Prowlarr | Add and test indexers in Prowlarr (**Indexers → Add Indexer**). |
| Torrent download fails in Seedr | Seedr credentials missing/expired or release > 5 GB | Verify `SEEDR_*` variables in `.env` and check `media-download-manager` logs. |
