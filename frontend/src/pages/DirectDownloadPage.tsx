import React, { useRef, useState } from 'react';
import { Download, FileUp, Link2, Upload } from 'lucide-react';
import { SubpathSelector } from '../components/SubpathSelector';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { api } from '../services/api';
import { validateSubpath } from '../utils/format';

export interface DirectDownloadPageProps {
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  onJobSubmitted: () => void;
}

type DirectTab = 'url' | 'torrent';

export const DirectDownloadPage: React.FC<DirectDownloadPageProps> = ({
  onNotify,
  onJobSubmitted,
}) => {
  const [activeTab, setActiveTab] = useState<DirectTab>('url');
  const [subpath, setSubpath] = useState('movies/');

  // URL / Magnet state
  const [uri, setUri] = useState('');
  const [filename, setFilename] = useState('');
  const [submittingUrl, setSubmittingUrl] = useState(false);

  // .torrent file upload state
  const [torrentFile, setTorrentFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [submittingFile, setSubmittingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const subpathCheck = validateSubpath(subpath);
  const trimmedUri = uri.trim();
  const isMagnet = trimmedUri.startsWith('magnet:?');
  const isHttp = trimmedUri.startsWith('http://') || trimmedUri.startsWith('https://');

  const handleSubmitUri = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subpathCheck.valid) {
      onNotify('error', subpathCheck.error ?? 'Invalid subpath');
      return;
    }
    if (!isMagnet && !isHttp) {
      onNotify('error', 'Enter a valid http://, https://, or magnet:? URI');
      return;
    }

    setSubmittingUrl(true);
    try {
      if (isMagnet) {
        await api.submitMagnet({
          magnetUri: trimmedUri,
          subpath: subpathCheck.normalized,
        });
      } else {
        await api.submitHttpsDownload({
          url: trimmedUri,
          subpath: subpathCheck.normalized,
          filename: filename.trim() || undefined,
        });
      }

      onNotify('success', `Download queued to /${subpathCheck.normalized}`);
      setUri('');
      setFilename('');
      onJobSubmitted();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to submit download');
    } finally {
      setSubmittingUrl(false);
    }
  };

  const handleFileSelect = (file: File | null) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.torrent')) {
      onNotify('error', 'Please select a valid .torrent file');
      return;
    }
    setTorrentFile(file);
  };

  const handleSubmitFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subpathCheck.valid) {
      onNotify('error', subpathCheck.error ?? 'Invalid subpath');
      return;
    }
    if (!torrentFile) {
      onNotify('error', 'Select a .torrent file first');
      return;
    }

    setSubmittingFile(true);
    try {
      await api.submitTorrentFile({
        file: torrentFile,
        subpath: subpathCheck.normalized,
      });
      onNotify('success', `Uploaded "${torrentFile.name}" to /${subpathCheck.normalized}`);
      setTorrentFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      onJobSubmitted();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to upload .torrent');
    } finally {
      setSubmittingFile(false);
    }
  };

  return (
    <div className="w-full space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-base font-bold text-white tracking-tight">Direct Download</h1>
        <div className="flex gap-1 p-1 bg-slate-dark border border-gray-border rounded w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('url')}
          className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
            activeTab === 'url'
              ? 'bg-white text-bg-black font-semibold'
              : 'text-gray-muted hover:text-white hover:bg-gray-hover'
          }`}
        >
          <Link2 className="h-3.5 w-3.5" />
          URL / Magnet
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('torrent')}
          className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
            activeTab === 'torrent'
              ? 'bg-white text-bg-black font-semibold'
              : 'text-gray-muted hover:text-white hover:bg-gray-hover'
          }`}
        >
          <FileUp className="h-3.5 w-3.5" />
          .torrent File
        </button>
        </div>
      </div>

      <Card padding="md">
        {activeTab === 'url' ? (
          <form onSubmit={handleSubmitUri} className="space-y-4">
            <Input
              label="HTTP / HTTPS URL or Magnet URI"
              value={uri}
              onChange={(e) => setUri(e.target.value)}
              placeholder="https://... or magnet:?xt=urn:btih:..."
              leftIcon={<Link2 className="h-3.5 w-3.5" />}
              helperText={
                isMagnet
                  ? 'Detected Magnet URI — will be routed through Seedr + aria2'
                  : isHttp
                    ? 'Detected HTTP/HTTPS URL — will be downloaded directly via aria2'
                    : 'Paste a direct file URL or magnet:? link'
              }
            />

            {!isMagnet && (
              <Input
                label="Custom Filename (optional)"
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                placeholder="e.g. Movie.2026.1080p.mkv"
                helperText="Leave blank to use the server's filename"
              />
            )}

            <div className="pt-3 border-t border-gray-border">
              <SubpathSelector value={subpath} onChange={setSubpath} />
            </div>

            <div className="flex justify-end pt-1">
              <Button
                type="submit"
                loading={submittingUrl}
                disabled={!subpathCheck.valid || !trimmedUri}
                icon={<Download className="h-3.5 w-3.5" />}
              >
                Download
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmitFile} className="space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                handleFileSelect(e.dataTransfer.files?.[0] ?? null);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border border-dashed rounded p-6 text-center cursor-pointer transition-colors ${
                dragging
                  ? 'border-white bg-gray-hover'
                  : 'border-gray-border hover:border-gray-muted bg-bg-black'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".torrent,application/x-bittorrent"
                className="hidden"
                onChange={(e) => handleFileSelect(e.target.files?.[0] ?? null)}
              />
              <Upload className="h-6 w-6 text-gray-muted mx-auto mb-2" />
              {torrentFile ? (
                <div>
                  <p className="text-xs font-medium text-white">{torrentFile.name}</p>
                  <p className="text-[11px] text-gray-muted mt-0.5">
                    {(torrentFile.size / 1024).toFixed(1)} KB — click to replace
                  </p>
                </div>
              ) : (
                <div>
                  <p className="text-xs font-medium text-white">
                    Drop a <span className="font-mono text-gray-muted">.torrent</span> file here, or
                    click to browse
                  </p>
                  <p className="text-[11px] text-gray-muted mt-0.5">Max file size: 10 MB</p>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-gray-border">
              <SubpathSelector value={subpath} onChange={setSubpath} />
            </div>

            <div className="flex justify-end pt-1">
              <Button
                type="submit"
                loading={submittingFile}
                disabled={!subpathCheck.valid || !torrentFile}
                icon={<Upload className="h-3.5 w-3.5" />}
              >
                Upload &amp; Download
              </Button>
            </div>
          </form>
        )}
      </Card>
    </div>
  );
};
