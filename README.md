# Media Downloader

A self-hosted LAN application for searching and downloading media from torrents, public download sites, and direct user-provided URLs directly to the home server's storage.

## Tech Stack

- **Backend:** Node.js with TypeScript
- **Frontend:** React.js with TypeScript

## Planned Features

- **Torrent Explorer (Prowlarr Integration):**
  - Search for torrents across indexers powered by **Prowlarr**.
  - **Torrent/Magnet Fetch Pipeline:** Download `.torrent` files or resolve magnet links from Prowlarr results.
  - **Torrent Content Download Pipeline:** Hand off fetched torrents/magnets to **Media Download Manager** to download the actual media contents to server storage.
- **Public Download Sites Explorer:**
  - Curated set of supported public download sites that users can search and browse from within the UI.
  - **Direct/Site Download Pipeline:** Extract/resolve download links from supported sites and download files to server storage.
- **Paste & Download URL:**
  - Allow users to paste any direct URL and trigger a download directly into the home server's storage.
- **Download Engine Integration:**
  - All download pipelines (torrent and regular HTTP/HTTPS downloads) use **Media Download Manager** internally for optimized, resumable, and managed transfers.

## Part of Home Media Manager

This repository is a connected app submodule of the [Home Media Manager](https://github.com/09satishgs/home-media-manager) gateway repository.
