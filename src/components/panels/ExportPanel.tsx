import { useState, useCallback, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import {
  Download,
  Settings,
  Loader2,
  CheckCircle,
  AlertCircle,
  Smartphone,
  Monitor,
  Square,
  Eye,
} from 'lucide-react';
import { useEditorStore } from '../../stores/editor-store';
import { cn } from '../../lib/utils';
import { exportApi, mediaApi } from '../../services/api';
import { toast } from 'sonner';
import { glass, gradients, bento, glow } from '../../styles/glassmorphism';

interface ExportPreset {
  id: string;
  name: string;
  description: string;
  icon: React.ReactNode;
  resolution: { width: number; height: number };
  fps: number;
  bitrate: string;
  format: string;
}

const EXPORT_PRESETS: ExportPreset[] = [
  {
    id: 'tiktok',
    name: 'TikTok / Reels',
    description: '9:16 vertical, 1080x1920',
    icon: <Smartphone className="w-5 h-5" />,
    resolution: { width: 1080, height: 1920 },
    fps: 30,
    bitrate: '8M',
    format: 'mp4',
  },
  {
    id: 'youtube-shorts',
    name: 'YouTube Shorts',
    description: '9:16 vertical, 1080x1920',
    icon: <Smartphone className="w-5 h-5 rotate-180" />,
    resolution: { width: 1080, height: 1920 },
    fps: 30,
    bitrate: '10M',
    format: 'mp4',
  },
  {
    id: 'youtube',
    name: 'YouTube',
    description: '16:9 landscape, 1920x1080',
    icon: <Monitor className="w-5 h-5" />,
    resolution: { width: 1920, height: 1080 },
    fps: 30,
    bitrate: '15M',
    format: 'mp4',
  },
  {
    id: 'instagram-square',
    name: 'Instagram Square',
    description: '1:1 square, 1080x1080',
    icon: <Square className="w-5 h-5" />,
    resolution: { width: 1080, height: 1080 },
    fps: 30,
    bitrate: '8M',
    format: 'mp4',
  },
  {
    id: 'custom',
    name: 'Custom',
    description: 'Configure manually',
    icon: <Settings className="w-5 h-5" />,
    resolution: { width: 1920, height: 1080 },
    fps: 30,
    bitrate: '10M',
    format: 'mp4',
  },
];

type ExportStatus = 'idle' | 'preparing' | 'exporting' | 'processing' | 'complete' | 'error';

export function ExportPanel() {
  const [selectedPreset, setSelectedPreset] = useState(EXPORT_PRESETS[0]);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [exportStatus, setExportStatus] = useState<ExportStatus>('idle');
  const [exportProgress, setExportProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Custom settings
  const [customSettings, setCustomSettings] = useState({
    width: 1080,
    height: 1920,
    fps: 30,
    bitrate: '10M',
    format: 'mp4',
    audioCodec: 'aac',
    audioBitrate: '192k',
    includeSubtitles: true,
    burnSubtitles: true,
  });

  const project = useEditorStore((s) => s.project);
  const getProjectDuration = useEditorStore((s) => s.getProjectDuration);
  const play = useEditorStore((s) => s.play);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);

  const duration = getProjectDuration();

  // Download URL state
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

  // Handle preview export - plays the video from start
  const handlePreviewExport = useCallback(() => {
    setCurrentTime(0);
    play();
    toast.info('Preview started', {
      description: 'Playing from the beginning',
    });
  }, [setCurrentTime, play]);

  // Handle download
  const handleDownload = useCallback((url: string) => {
    // Create a download link
    const link = document.createElement('a');
    link.href = url;
    link.download = `${project?.name || 'export'}_${new Date().toISOString().slice(0, 10)}.mp4`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [project?.name]);
  const exportTaskIdRef = useRef<string | null>(null);
  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }
    };
  }, []);

  // Poll export status
  const pollExportStatus = useCallback(async (taskId: string) => {
    try {
      const status = await exportApi.getStatus(taskId);

      if (status.status === 'processing') {
        setExportProgress(status.progress);
      } else if (status.status === 'completed') {
        setExportStatus('complete');
        setExportProgress(100);
        setDownloadUrl(status.output_url || null);

        if (pollIntervalRef.current) {
          clearInterval(pollIntervalRef.current);
          pollIntervalRef.current = null;
        }

        toast.success('Export 완료!', {
          description: '비디오가 준비되었습니다.',
          action: status.output_url ? {
            label: '다운로드',
            onClick: () => handleDownload(status.output_url!),
          } : undefined,
        });
      } else if (status.status === 'failed') {
        setExportStatus('error');
        setErrorMessage(status.error || 'Export failed');

        if (pollIntervalRef.current) {
          clearInterval(pollIntervalRef.current);
          pollIntervalRef.current = null;
        }

        toast.error('Export failed', {
          description: status.error,
        });
      }
    } catch (error) {
      console.error('Failed to poll export status:', error);
    }
  }, []);

  // Start export
  const handleExport = useCallback(async () => {
    if (!project) {
      toast.error('No project to export');
      return;
    }

    try {
      setExportStatus('preparing');
      setExportProgress(0);
      setErrorMessage(null);

      // Find and upload blob URLs to server
      const blobUrlClips: { trackId: string; clipId: string; url: string; type: string }[] = [];
      project.tracks.forEach(track => {
        track.clips.forEach(clip => {
          const data = clip.data as { src?: string; url?: string };
          const src = data.src || data.url;
          if (src && src.startsWith('blob:')) {
            blobUrlClips.push({
              trackId: track.id,
              clipId: clip.id,
              url: src,
              type: clip.type,
            });
          }
        });
      });

      // Upload blob URLs to server
      const urlReplacements: Record<string, string> = {};
      if (blobUrlClips.length > 0) {
        toast.info(`${blobUrlClips.length}개의 로컬 파일을 서버에 업로드 중...`);

        for (let i = 0; i < blobUrlClips.length; i++) {
          const item = blobUrlClips[i];
          setExportProgress((i / blobUrlClips.length) * 0.3); // 0-30% for uploads

          try {
            const response = await fetch(item.url);
            const blob = await response.blob();
            const ext = item.type === 'audio' ? 'wav' : item.type === 'video' ? 'mp4' : 'jpg';
            const filename = `export_${item.clipId}.${ext}`;
            const file = new File([blob], filename, { type: blob.type });

            const uploadResult = await mediaApi.upload(file);
            urlReplacements[item.url] = uploadResult.url;
          } catch (uploadError) {
            console.error(`Failed to upload blob: ${item.url}`, uploadError);
            toast.error(`파일 업로드 실패: ${item.type}`, {
              description: '해당 클립은 Export에서 제외됩니다.',
            });
          }
        }
      }

      toast.info('Export 시작...', {
        description: '몇 분 정도 소요될 수 있습니다.',
      });

      // Prepare project data for export with replaced URLs
      const projectData = {
        id: project.id,
        name: project.name,
        aspectRatio: project.aspectRatio,
        resolution: project.resolution,
        fps: project.fps,
        duration: getProjectDuration(),
        // Include opening/closing scene settings from project
        opening: project.opening,
        closing: project.closing,
        tracks: project.tracks.map(track => ({
          id: track.id,
          type: track.type,
          name: track.name,
          // Preserve track-level states for export
          muted: track.muted,
          visible: track.visible,
          locked: track.locked,
          clips: track.clips.map(clip => {
            // Null check for clip.data
            if (!clip.data) {
              console.warn(`[ExportPanel] Clip ${clip.id} has no data, skipping data export`);
              return {
                id: clip.id,
                type: clip.type,
                startTime: clip.startTime,
                duration: clip.duration,
                sourceStart: clip.sourceStart,
                sourceDuration: clip.sourceDuration,
                effects: clip.effects,
                transitionIn: clip.transitionIn,
                transitionOut: clip.transitionOut,
                keyframes: clip.keyframes,
                data: {},
              };
            }

            const data = clip.data as unknown as { src?: string; url?: string; [key: string]: unknown };
            const originalSrc = data.src || data.url;
            const newSrc = originalSrc && urlReplacements[originalSrc] ? urlReplacements[originalSrc] : originalSrc;

            return {
              id: clip.id,
              type: clip.type,
              startTime: clip.startTime,
              duration: clip.duration,
              sourceStart: clip.sourceStart,
              sourceDuration: clip.sourceDuration,
              effects: clip.effects, // Include VFX effects
              transitionIn: clip.transitionIn,
              transitionOut: clip.transitionOut,
              keyframes: clip.keyframes, // Include keyframe animations
              data: {
                ...data, // Preserves transform, filters, style, and all other nested properties
                src: newSrc,
                url: newSrc,
              },
            };
          }),
        })),
      };

      // Get resolution from preset
      const resolution = selectedPreset.id === 'custom'
        ? `${customSettings.width}x${customSettings.height}` as '1080p'
        : selectedPreset.resolution.height === 1080 ? '1080p' : selectedPreset.resolution.height === 720 ? '720p' : '1080p';

      // Start export job
      const result = await exportApi.startExport(projectData, {
        format: 'mp4',
        resolution,
        fps: selectedPreset.fps,
        quality: customSettings.bitrate === '15M' || customSettings.bitrate === '20M' ? 'high' : 'medium',
        include_subtitles: customSettings.includeSubtitles,
        burn_subtitles: customSettings.burnSubtitles,
      });

      exportTaskIdRef.current = result.task_id;
      setExportStatus('exporting');

      // Start polling for status
      pollIntervalRef.current = setInterval(() => {
        if (exportTaskIdRef.current) {
          pollExportStatus(exportTaskIdRef.current);
        }
      }, 2000);

    } catch (error) {
      setExportStatus('error');
      setErrorMessage(error instanceof Error ? error.message : 'Export failed');
      toast.error('Failed to start export', {
        description: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }, [project, selectedPreset, customSettings, pollExportStatus, getProjectDuration]);

  // Cancel export
  const handleCancelExport = useCallback(async () => {
    if (exportTaskIdRef.current) {
      try {
        await exportApi.cancel(exportTaskIdRef.current);
        toast.info('Export cancelled');
      } catch (error) {
        console.error('Failed to cancel export:', error);
      }
    }

    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }

    setExportStatus('idle');
    setExportProgress(0);
    exportTaskIdRef.current = null;
  }, []);

  // Reset export status
  const resetExport = () => {
    setExportStatus('idle');
    setExportProgress(0);
    setErrorMessage(null);
  };

  // Compute display resolution
  const displayResolution = selectedPreset.id === 'custom'
    ? { width: customSettings.width, height: customSettings.height }
    : selectedPreset.resolution;
  const displayFps = selectedPreset.id === 'custom' ? customSettings.fps : selectedPreset.fps;
  const displayFormat = selectedPreset.id === 'custom' ? customSettings.format : selectedPreset.format;
  const displayBitrate = selectedPreset.id === 'custom' ? customSettings.bitrate : selectedPreset.bitrate;

  return (
    <div className="h-full flex flex-col">
      {/* Export Status */}
      {exportStatus !== 'idle' && (
        <div className="p-4 border-b border-zinc-800">
          <div
            className={cn(
              'p-4 rounded-lg',
              exportStatus === 'complete' && 'bg-green-900/30 border border-green-500/30',
              exportStatus === 'error' && 'bg-red-900/30 border border-red-500/30',
              ['preparing', 'exporting', 'processing'].includes(exportStatus) &&
                'bg-blue-900/30 border border-blue-500/30'
            )}
          >
            <div className="flex items-center gap-3">
              {exportStatus === 'complete' && (
                <CheckCircle className="w-6 h-6 text-green-500" />
              )}
              {exportStatus === 'error' && <AlertCircle className="w-6 h-6 text-red-500" />}
              {['preparing', 'exporting', 'processing'].includes(exportStatus) && (
                <Loader2 className="w-6 h-6 text-blue-500 animate-spin" />
              )}
              <div className="flex-1">
                <p className="text-sm font-medium text-white">
                  {exportStatus === 'preparing' && 'Preparing export...'}
                  {exportStatus === 'exporting' && `Exporting... ${exportProgress}%`}
                  {exportStatus === 'processing' && 'Processing video...'}
                  {exportStatus === 'complete' && 'Export complete!'}
                  {exportStatus === 'error' && 'Export failed'}
                </p>
                {errorMessage && <p className="text-xs text-red-400 mt-1">{errorMessage}</p>}
              </div>
              {exportStatus === 'complete' && (
                <button
                  onClick={resetExport}
                  className="px-3 py-1 bg-green-600 hover:bg-green-500 text-white rounded text-sm"
                >
                  Done
                </button>
              )}
              {['preparing', 'exporting', 'processing'].includes(exportStatus) && (
                <button
                  onClick={handleCancelExport}
                  className="px-3 py-1 bg-zinc-700 hover:bg-zinc-600 text-white rounded text-sm"
                >
                  Cancel
                </button>
              )}
            </div>
            {['exporting'].includes(exportStatus) && (
              <div className="mt-3">
                <div className="h-2 bg-zinc-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-500 transition-all duration-300"
                    style={{ width: `${exportProgress}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Presets - Bento Grid */}
      <div className="p-4 border-b border-white/5">
        <p className="text-xs text-zinc-500 uppercase tracking-wider mb-3">Platform</p>
        <div className={bento.grid2}>
          {EXPORT_PRESETS.slice(0, 4).map((preset) => (
            <motion.button
              key={preset.id}
              onClick={() => setSelectedPreset(preset)}
              className={cn(
                'relative p-3 rounded-xl text-left transition-all',
                'bg-gradient-to-br from-white/5 to-white/0',
                'border hover:border-white/20',
                selectedPreset.id === preset.id
                  ? 'border-violet-500/50 shadow-lg shadow-violet-500/10'
                  : 'border-white/10'
              )}
              whileHover={{ scale: 1.02, y: -2 }}
              whileTap={{ scale: 0.98 }}
            >
              {/* Active indicator */}
              {selectedPreset.id === preset.id && (
                <motion.div
                  layoutId="activePreset"
                  className="absolute inset-0 rounded-xl bg-violet-600/10 border border-violet-500/30"
                  transition={{ type: 'spring', bounce: 0.2, duration: 0.4 }}
                />
              )}

              <div className="relative z-10">
                <div
                  className={cn(
                    'w-10 h-10 rounded-xl flex items-center justify-center mb-2',
                    selectedPreset.id === preset.id
                      ? gradients.iconViolet
                      : 'bg-white/10'
                  )}
                >
                  {preset.icon}
                </div>
                <p className="text-sm font-medium text-white truncate">{preset.name}</p>
                <p className="text-xs text-zinc-500 truncate">{preset.description}</p>
              </div>

              {/* Selection dot */}
              {selectedPreset.id === preset.id && (
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  className="absolute top-2 right-2 w-2 h-2 rounded-full bg-violet-500"
                />
              )}
            </motion.button>
          ))}
        </div>

        {/* Custom option */}
        <motion.button
          onClick={() => setSelectedPreset(EXPORT_PRESETS[4])}
          className={cn(
            'w-full mt-3 p-3 rounded-xl text-left transition-all',
            'bg-gradient-to-br from-white/5 to-white/0',
            'border hover:border-white/20 flex items-center gap-3',
            selectedPreset.id === 'custom'
              ? 'border-violet-500/50'
              : 'border-white/10'
          )}
          whileHover={{ scale: 1.01 }}
          whileTap={{ scale: 0.99 }}
        >
          <div className={cn(
            'w-10 h-10 rounded-xl flex items-center justify-center',
            selectedPreset.id === 'custom' ? gradients.iconViolet : 'bg-white/10'
          )}>
            <Settings className="w-5 h-5" />
          </div>
          <div className="flex-1">
            <p className="text-sm font-medium text-white">Custom Settings</p>
            <p className="text-xs text-zinc-500">Configure manually</p>
          </div>
          {selectedPreset.id === 'custom' && (
            <div className="w-2 h-2 rounded-full bg-violet-500" />
          )}
        </motion.button>
      </div>

      {/* Settings */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Video Info - Glass Card */}
        <div className={cn('p-4 rounded-xl', glass.card)}>
          <p className="text-xs text-zinc-500 uppercase tracking-wider mb-3">Output Details</p>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col">
              <span className="text-xs text-zinc-500">Resolution</span>
              <span className="text-sm font-medium text-white">
                {displayResolution.width}x{displayResolution.height}
              </span>
            </div>
            <div className="flex flex-col">
              <span className="text-xs text-zinc-500">Frame Rate</span>
              <span className="text-sm font-medium text-white">{displayFps} fps</span>
            </div>
            <div className="flex flex-col">
              <span className="text-xs text-zinc-500">Duration</span>
              <span className="text-sm font-medium text-white">{formatDuration(duration)}</span>
            </div>
            <div className="flex flex-col">
              <span className="text-xs text-zinc-500">Format</span>
              <span className="text-sm font-medium text-white">{displayFormat.toUpperCase()}</span>
            </div>
          </div>
        </div>

        {/* Advanced Settings Toggle */}
        <button
          onClick={() => setShowAdvanced(!showAdvanced)}
          className="w-full flex items-center justify-between p-2 text-sm text-zinc-400 hover:text-white"
        >
          <span>Advanced Settings</span>
          <Settings className={cn('w-4 h-4 transition-transform', showAdvanced && 'rotate-90')} />
        </button>

        {/* Advanced Settings */}
        {showAdvanced && (
          <div className="space-y-3 p-3 bg-zinc-800/30 rounded-lg">
            {/* Video Bitrate */}
            <div>
              <label className="text-xs text-zinc-500 block mb-1">Video Bitrate</label>
              <select
                value={customSettings.bitrate}
                onChange={(e) => setCustomSettings((s) => ({ ...s, bitrate: e.target.value }))}
                className="w-full px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded text-sm text-white"
              >
                <option value="5M">5 Mbps (Small)</option>
                <option value="8M">8 Mbps (Standard)</option>
                <option value="10M">10 Mbps (Good)</option>
                <option value="15M">15 Mbps (High)</option>
                <option value="20M">20 Mbps (Very High)</option>
              </select>
            </div>

            {/* Audio Settings */}
            <div>
              <label className="text-xs text-zinc-500 block mb-1">Audio Bitrate</label>
              <select
                value={customSettings.audioBitrate}
                onChange={(e) => setCustomSettings((s) => ({ ...s, audioBitrate: e.target.value }))}
                className="w-full px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded text-sm text-white"
              >
                <option value="128k">128 kbps</option>
                <option value="192k">192 kbps</option>
                <option value="256k">256 kbps</option>
                <option value="320k">320 kbps</option>
              </select>
            </div>

            {/* Subtitle Options */}
            <div>
              <label className="text-xs text-zinc-500 block mb-2">Subtitles</label>
              <div className="space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={customSettings.includeSubtitles}
                    onChange={(e) =>
                      setCustomSettings((s) => ({ ...s, includeSubtitles: e.target.checked }))
                    }
                    className="rounded"
                  />
                  <span className="text-sm text-white">Include subtitles</span>
                </label>
                {customSettings.includeSubtitles && (
                  <label className="flex items-center gap-2 cursor-pointer ml-4">
                    <input
                      type="checkbox"
                      checked={customSettings.burnSubtitles}
                      onChange={(e) =>
                        setCustomSettings((s) => ({ ...s, burnSubtitles: e.target.checked }))
                      }
                      className="rounded"
                    />
                    <span className="text-sm text-zinc-300">Burn into video (hardcoded)</span>
                  </label>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Estimated File Size */}
        <div className={cn('p-4 rounded-xl', glass.card)}>
          <div className="flex items-center justify-between">
            <span className="text-sm text-zinc-400">Estimated file size</span>
            <span className="text-sm text-white font-medium px-2 py-1 bg-white/10 rounded-lg">
              {estimateFileSize(duration, displayBitrate)}
            </span>
          </div>
        </div>
      </div>

      {/* Export Button */}
      <div className="p-4 border-t border-white/5">
        <motion.button
          onClick={handleExport}
          disabled={exportStatus !== 'idle' || duration === 0}
          className={cn(
            'w-full flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl text-white font-medium transition-all',
            exportStatus !== 'idle' || duration === 0
              ? 'bg-zinc-700 cursor-not-allowed opacity-50'
              : cn(gradients.btnPrimary, glow.violet, 'hover:brightness-110')
          )}
          whileHover={exportStatus === 'idle' && duration > 0 ? { scale: 1.02 } : {}}
          whileTap={exportStatus === 'idle' && duration > 0 ? { scale: 0.98 } : {}}
        >
          {['preparing', 'exporting', 'processing'].includes(exportStatus) ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              Exporting...
            </>
          ) : (
            <>
              <Download className="w-5 h-5" />
              Export Video
            </>
          )}
        </motion.button>

        {/* Download Button - shown when export is complete */}
        {exportStatus === 'complete' && downloadUrl && (
          <motion.button
            onClick={() => handleDownload(downloadUrl)}
            className={cn(
              'w-full flex items-center justify-center gap-2 mt-3 px-4 py-3.5 rounded-xl text-white font-medium transition-all',
              'bg-gradient-to-r from-green-500 to-emerald-600 hover:brightness-110',
              glow.green
            )}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <Download className="w-5 h-5" />
            다운로드
          </motion.button>
        )}

        {/* New Export Button - shown after completion */}
        {exportStatus === 'complete' && (
          <motion.button
            onClick={() => {
              setExportStatus('idle');
              setExportProgress(0);
              setDownloadUrl(null);
            }}
            className={cn(
              "w-full flex items-center justify-center gap-2 mt-3 px-4 py-2.5 text-sm rounded-xl border transition-all",
              "text-zinc-400 hover:text-white border-white/10 hover:border-white/20 hover:bg-white/5"
            )}
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.99 }}
          >
            새로 Export
          </motion.button>
        )}

        {/* Preview Button */}
        <motion.button
          onClick={handlePreviewExport}
          disabled={duration === 0}
          className={cn(
            "w-full flex items-center justify-center gap-2 mt-3 px-4 py-2.5 text-sm rounded-xl border transition-all",
            duration === 0
              ? "text-zinc-600 border-white/5 cursor-not-allowed"
              : "text-zinc-400 hover:text-white border-white/10 hover:border-white/20 hover:bg-white/5"
          )}
          whileHover={duration > 0 ? { scale: 1.01 } : {}}
          whileTap={duration > 0 ? { scale: 0.99 } : {}}
        >
          <Eye className="w-4 h-4" />
          Preview Export
        </motion.button>
      </div>
    </div>
  );
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function estimateFileSize(duration: number, bitrate: string): string {
  const bitrateNum = parseInt(bitrate) * 1000000; // Convert to bits
  const sizeBytes = (bitrateNum * duration) / 8;
  const sizeMB = sizeBytes / (1024 * 1024);

  if (sizeMB < 1000) {
    return `~${Math.round(sizeMB)} MB`;
  }
  return `~${(sizeMB / 1024).toFixed(1)} GB`;
}
