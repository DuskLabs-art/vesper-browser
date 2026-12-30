import React, { useEffect } from 'react';
import { X, Pause, Play, Folder, Download as DownloadIcon, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useBrowserStore } from '../../store/browserStore';
import { openInFileExplorer, getDefaultDownloadPath } from '../../lib/electronBridge';
import { isRustShell, hasNativeDownloadControls } from '../../lib/rustShell';

export const DownloadsDrawer: React.FC = () => {
  const {
    downloadsDrawerOpen,
    setDownloadsDrawerOpen,
    downloads,
    pauseDownload,
    resumeDownload,
    cancelDownload,
    clearCompletedDownloads,
  } = useBrowserStore();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && downloadsDrawerOpen) {
        setDownloadsDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [downloadsDrawerOpen, setDownloadsDrawerOpen]);

  if (!downloadsDrawerOpen) return null;

  const limitedDownloads = isRustShell() && !hasNativeDownloadControls();
  const activeItem = downloads.find((d) => d.state === 'progressing') ||
    downloads.find((d) => d.state === 'paused') || downloads[0] || null;
  const recentItems = downloads.filter(item => item.id !== activeItem?.id);
  const progressPercent = activeItem?.totalBytes
    ? Math.min(100, Math.round((activeItem.receivedBytes / activeItem.totalBytes) * 100))
    : 0;
  const transferSpeed = activeItem
    ? activeItem.speedBytesPerSec ?? activeItem.receivedBytes / Math.max(1, (Date.now() - activeItem.startTime) / 1000)
    : 0;
  const statsText = activeItem
    ? `${(activeItem.receivedBytes / (1024 * 1024)).toFixed(1)} MB${activeItem.totalBytes ? ` / ${(activeItem.totalBytes / (1024 * 1024)).toFixed(1)} MB` : ''} · ${formatTransferRate(transferSpeed)}`
    : '';

  const isPaused = activeItem?.state === 'paused';

  const handleOpenFolder = () => {
    const downloadPath = useBrowserStore.getState().settings.downloadPath;
    if (downloadPath) {
      void openInFileExplorer(downloadPath);
    } else {
      void getDefaultDownloadPath().then((p) => {
        if (p) void openInFileExplorer(p);
      });
    }
  };

  return (
    <>
      {/* Invisible backdrop to dismiss when clicking outside */}
      <div
        className="fixed inset-0 z-40 bg-transparent"
        onClick={() => setDownloadsDrawerOpen(false)}
      />

      {/* Active Downloads Popover / Flyout (Pixel-Anchored) */}
      <div
        className="vesper-downloads-drawer absolute top-[60px] right-7 w-[380px] bg-[#181920]/95 backdrop-blur-xl border border-purple-500/30 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.7),0_0_30px_rgba(147,51,234,0.18)] p-4 z-50 text-xs flex flex-col select-none animate-entrance"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header: "Downloads • 1 file" + "Show folder" link + close button (✕) */}
        <div className="flex items-center justify-between pb-3 border-b border-white/5">
          <div className="flex items-center gap-2"><span className="font-semibold text-white tracking-normal text-sm">Downloads</span><span className="rounded-full border border-purple-500/30 bg-purple-600/20 px-2 py-0.5 text-[11px] font-medium text-purple-300">{downloads.length} file{downloads.length === 1 ? '' : 's'}</span></div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleOpenFolder}
              className="text-purple-300 hover:text-purple-200 hover:underline cursor-pointer flex items-center gap-1"
            >
              <Folder className="w-3 h-3" />
              <span>Show folder</span>
            </button>
            <span className="text-neutral-600">•</span>
            <button
              type="button"
              onClick={() => setDownloadsDrawerOpen(false)}
              className="p-1 text-neutral-400 hover:text-white rounded hover:bg-white/10 transition-colors cursor-pointer flex items-center justify-center"
              title="Close (Esc)"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {activeItem ? <div key={activeItem.id} className={`mt-3 p-3 rounded-xl bg-[#20212b] border border-purple-500/30 shadow-inner download-current ${activeItem.state === 'completed' ? 'download-current-complete' : ''}`}>
          <div className="flex items-center gap-3">
            <div className="download-orb" style={{ '--download-progress': `${progressPercent}%` } as React.CSSProperties} aria-label={activeItem.state === 'progressing' ? `Downloading, ${progressPercent}%` : activeItem.state}>
              <span className="download-orb-rays" />
              <span className="download-orb-core">{activeItem.state === 'completed' ? <CheckCircle2 /> : activeItem.state === 'interrupted' ? <AlertTriangle /> : <DownloadIcon />}</span>
            </div>
            <div className="truncate flex-1 min-w-0">
              <p className="font-medium text-white truncate text-[12px] leading-tight">{activeItem.fileName}</p>
              <p className="text-[11px] text-purple-300/80 mt-1 font-normal font-mono">{statsText}</p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {!limitedDownloads && (isPaused ? (
                <button type="button" onClick={() => activeItem && resumeDownload(activeItem.id)} className="p-1 text-purple-300 hover:text-white rounded hover:bg-white/10 transition-colors cursor-pointer" title="Resume"><Play className="w-3.5 h-3.5" /></button>
              ) : activeItem.state === 'progressing' ? (
                <button type="button" onClick={() => activeItem && pauseDownload(activeItem.id)} className="p-1 text-neutral-400 hover:text-white rounded hover:bg-white/10 transition-colors cursor-pointer" title="Pause"><Pause className="w-3.5 h-3.5" /></button>
              ) : null)}
              {!limitedDownloads && (activeItem.state === 'progressing' || isPaused) && <button type="button" onClick={() => cancelDownload(activeItem.id)} className="flex items-center gap-1 px-1.5 py-1 text-neutral-400 hover:text-rose-400 rounded hover:bg-white/10 transition-colors cursor-pointer" title="Cancel download"><X className="w-3.5 h-3.5" /> Cancel</button>}
            </div>
          </div>
          {activeItem.state === 'progressing' && <div className="mt-3 w-full bg-[#14151b] h-1.5 rounded-full overflow-hidden download-progress-track"><div className={`h-full bg-gradient-to-r from-purple-500 via-fuchsia-400 to-indigo-300 rounded-full transition-all duration-300 download-progress-fill ${limitedDownloads ? 'animate-pulse' : ''}`} style={{ width: limitedDownloads ? '40%' : `${progressPercent}%` }} /></div>}
          <div className="mt-2 text-[10px] text-neutral-400 download-status-label">{limitedDownloads && activeItem.state === 'progressing' ? 'Downloading…' : downloadStatus(activeItem.state, progressPercent)}</div>
        </div> : <div className="download-empty-state mt-3">
          <span className="download-empty-orb"><DownloadIcon /></span>
          <span><strong>Ready when you are</strong><small>Your downloads will appear here with live progress.</small></span>
        </div>}

        {recentItems.length > 0 && <div className="download-recent-list">
          <p>RECENT DOWNLOADS</p>
          {recentItems.slice(0, 4).map(item => <div key={item.id} className="download-recent-item"><span className={`download-recent-dot state-${item.state}`} /><span title={item.fileName}>{item.fileName}</span><small>{downloadStatus(item.state, item.totalBytes ? Math.round(item.receivedBytes / item.totalBytes * 100) : 0)}</small>{!limitedDownloads && (item.state === 'progressing' || item.state === 'paused') && <button type="button" title="Cancel download" aria-label={`Cancel ${item.fileName}`} onClick={() => cancelDownload(item.id)}><X size={14} /></button>}</div>)}
        </div>}

        {/* Footer info */}
        <div className="mt-3 pt-2.5 border-t border-white/5 flex items-center justify-between text-[11px] text-neutral-400">
          <div className="flex items-center gap-1.5 font-normal"><span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-pulse" /><span className="text-neutral-300">{activeItem ? 'Saved in your download folder' : 'Private and on this device'}</span></div>
          {downloads.some(item => item.state !== 'progressing' && item.state !== 'paused') ? (
            <button type="button" onClick={clearCompletedDownloads} className="text-purple-300 hover:underline" title="Clear finished entries from the list">Clear history</button>
          ) : <span className="text-[10px] text-neutral-500 font-mono">Esc to dismiss</span>}
        </div>
      </div>
    </>
  );
};

function formatTransferRate(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return 'Starting…';
  return bytesPerSecond >= 1024 * 1024 ? `${(bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s` : `${(bytesPerSecond / 1024).toFixed(0)} KB/s`;
}

function downloadStatus(state: string, progress: number): string {
  if (state === 'completed') return 'Download complete';
  if (state === 'paused') return 'Paused';
  if (state === 'cancelled') return 'Cancelled';
  if (state === 'interrupted') return 'Download interrupted';
  return `Downloading · ${progress}%`;
}

export default DownloadsDrawer;
