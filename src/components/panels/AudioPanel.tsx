import { useState, useCallback, useEffect, useRef } from 'react';
import {
  Music,
  Mic,
  Volume2,
  VolumeX,
  Play,
  Pause,
  Upload,
  Wand2,
  Search,
  Plus,
  Loader2,
  Sliders,
} from 'lucide-react';
import { useEditorStore } from '../../stores/editor-store';
import { cn } from '../../lib/utils';
import { ttsApi } from '../../services/api';
import { toast } from 'sonner';
import type { AudioClipData } from '../../types';

interface AudioTrack {
  id: string;
  name: string;
  type: 'bgm' | 'sfx' | 'tts' | 'voiceover';
  url: string;
  duration: number;
  preview?: string;
}

interface TTSVoice {
  id: string;
  name: string;
  language: string;
  preview?: string;
}

const TTS_VOICES: TTSVoice[] = [
  { id: 'alloy', name: 'Alloy', language: 'English' },
  { id: 'echo', name: 'Echo', language: 'English' },
  { id: 'fable', name: 'Fable', language: 'English' },
  { id: 'onyx', name: 'Onyx', language: 'English' },
  { id: 'nova', name: 'Nova', language: 'English' },
  { id: 'shimmer', name: 'Shimmer', language: 'English' },
];

// S3 BGM Library - Pre-generated BGM files
const S3_BGM_BASE_URL = 'https://make-short-assets.s3.ap-northeast-2.amazonaws.com/bgms';

interface BGMCategory {
  id: string;
  name: string;
  description: string;
  tracks: AudioTrack[];
}

// Duration은 로드 시 자동 감지 (0은 unknown을 의미)
const BGM_CATEGORIES: BGMCategory[] = [
  {
    id: 'education-bright',
    name: '밝은 교육',
    description: '자연, 농업, 생활 정보에 적합',
    tracks: Array.from({ length: 10 }, (_, i) => ({
      id: `education-bright-${String(i + 1).padStart(3, '0')}`,
      name: `Education Bright ${i + 1}`,
      type: 'bgm' as const,
      url: `${S3_BGM_BASE_URL}/education-bright-${String(i + 1).padStart(3, '0')}.mp3`,
      duration: 0, // Auto-detect on load
    })),
  },
  {
    id: 'historical-korean',
    name: '한국 역사',
    description: '역사 인물, 사건 콘텐츠에 적합',
    tracks: Array.from({ length: 15 }, (_, i) => ({
      id: `historical-korean-${String(i + 1).padStart(3, '0')}`,
      name: `Historical Korean ${i + 1}`,
      type: 'bgm' as const,
      url: `${S3_BGM_BASE_URL}/historical-korean-${String(i + 1).padStart(3, '0')}.mp3`,
      duration: 0,
    })),
  },
  {
    id: 'modern-news',
    name: '모던 뉴스',
    description: '경제, 사회, 건강 이슈에 적합',
    tracks: Array.from({ length: 9 }, (_, i) => ({
      id: `modern-news-${String(i + 1).padStart(3, '0')}`,
      name: `Modern News ${i + 1}`,
      type: 'bgm' as const,
      url: `${S3_BGM_BASE_URL}/modern-news-${String(i + 1).padStart(3, '0')}.mp3`,
      duration: 0,
    })),
  },
  {
    id: 'classic-academic',
    name: '클래식 학술',
    description: '미술, 역사, 문화 콘텐츠에 적합',
    tracks: Array.from({ length: 3 }, (_, i) => ({
      id: `classic-academic-${String(i + 1).padStart(3, '0')}`,
      name: `Classic Academic ${i + 1}`,
      type: 'bgm' as const,
      url: `${S3_BGM_BASE_URL}/classic-academic-${String(i + 1).padStart(3, '0')}.mp3`,
      duration: 0,
    })),
  },
  {
    id: 'lofi-ambient',
    name: '로파이 앰비언트',
    description: '힐링, 자연 다큐, DIY에 적합',
    tracks: Array.from({ length: 3 }, (_, i) => ({
      id: `lofi-ambient-${String(i + 1).padStart(3, '0')}`,
      name: `Lofi Ambient ${i + 1}`,
      type: 'bgm' as const,
      url: `${S3_BGM_BASE_URL}/lofi-ambient-${String(i + 1).padStart(3, '0')}.mp3`,
      duration: 0,
    })),
  },
  {
    id: 'modern-tech',
    name: '모던 테크',
    description: 'IT, 기술, 혁신 콘텐츠에 적합',
    tracks: Array.from({ length: 2 }, (_, i) => ({
      id: `modern-tech-${String(i + 1).padStart(3, '0')}`,
      name: `Modern Tech ${i + 1}`,
      type: 'bgm' as const,
      url: `${S3_BGM_BASE_URL}/modern-tech-${String(i + 1).padStart(3, '0')}.mp3`,
      duration: 0,
    })),
  },
  {
    id: 'korean-traditional',
    name: '한국 전통',
    description: '전통 마을, 문화재 콘텐츠에 적합',
    tracks: Array.from({ length: 3 }, (_, i) => ({
      id: `korean-traditional-${String(i + 1).padStart(3, '0')}`,
      name: `Korean Traditional ${i + 1}`,
      type: 'bgm' as const,
      url: `${S3_BGM_BASE_URL}/korean-traditional-${String(i + 1).padStart(3, '0')}.mp3`,
      duration: 0,
    })),
  },
  {
    id: 'world-festival',
    name: '월드 페스티벌',
    description: '해외 문화, 축제 콘텐츠에 적합',
    tracks: Array.from({ length: 3 }, (_, i) => ({
      id: `world-festival-${String(i + 1).padStart(3, '0')}`,
      name: `World Festival ${i + 1}`,
      type: 'bgm' as const,
      url: `${S3_BGM_BASE_URL}/world-festival-${String(i + 1).padStart(3, '0')}.mp3`,
      duration: 0,
    })),
  },
];

// Flat list of all BGMs for search
const ALL_BGMS: AudioTrack[] = BGM_CATEGORIES.flatMap(cat => cat.tracks);

export function AudioPanel() {
  const [activeTab, setActiveTab] = useState<'library' | 'tts' | 'mixer'>('library');
  const [ttsText, setTtsText] = useState('');
  const [selectedVoice, setSelectedVoice] = useState(TTS_VOICES[0]);
  const [isGeneratingTTS, setIsGeneratingTTS] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [masterVolume, setMasterVolume] = useState(100);
  const [normalizeAudio, setNormalizeAudio] = useState(false);
  const [removeNoise, setRemoveNoise] = useState(false);

  // Duration cache for BGM tracks
  const [bgmDurations, setBgmDurations] = useState<Record<string, number>>({});
  const loadingDurations = useRef<Set<string>>(new Set());

  // Load duration for a single BGM track
  const loadBgmDuration = useCallback((bgm: AudioTrack) => {
    if (bgmDurations[bgm.id] || loadingDurations.current.has(bgm.id)) return;

    loadingDurations.current.add(bgm.id);
    const audio = new Audio(bgm.url);

    audio.addEventListener('loadedmetadata', () => {
      if (audio.duration && !isNaN(audio.duration) && audio.duration !== Infinity) {
        setBgmDurations(prev => ({ ...prev, [bgm.id]: audio.duration }));
      }
      loadingDurations.current.delete(bgm.id);
    });

    audio.addEventListener('error', () => {
      loadingDurations.current.delete(bgm.id);
    });
  }, [bgmDurations]);

  const project = useEditorStore((s) => s.project);
  const addClip = useEditorStore((s) => s.addClip);
  const updateClip = useEditorStore((s) => s.updateClip);
  const updateTrack = useEditorStore((s) => s.updateTrack);
  const currentTime = useEditorStore((s) => s.currentTime);

  // Get audio track
  const audioTrack = project?.tracks.find((t) => t.type === 'audio');

  // Get all audio clips from all tracks
  const audioClips = project?.tracks
    .filter((t) => t.type === 'audio')
    .flatMap((t) => t.clips.filter((c) => c.type === 'audio')) || [];

  // Update clip volume
  const handleClipVolumeChange = useCallback((clipId: string, volume: number) => {
    const clip = audioClips.find(c => c.id === clipId);
    if (clip && clip.data.type === 'audio') {
      updateClip(clipId, {
        data: {
          ...clip.data,
          volume: volume / 100,
        } as AudioClipData,
      });
    }
  }, [audioClips, updateClip]);

  // Update clip fade
  const handleClipFadeChange = useCallback((clipId: string, fadeType: 'fadeIn' | 'fadeOut', value: number) => {
    const clip = audioClips.find(c => c.id === clipId);
    if (clip && clip.data.type === 'audio') {
      updateClip(clipId, {
        data: {
          ...clip.data,
          [fadeType]: value,
        } as AudioClipData,
      });
    }
  }, [audioClips, updateClip]);

  // Toggle track mute
  const handleToggleMute = useCallback((trackId: string) => {
    const track = project?.tracks.find(t => t.id === trackId);
    if (track) {
      updateTrack(trackId, { muted: !track.muted });
    }
  }, [project, updateTrack]);

  // Import audio file
  const handleImportAudio = useCallback(async () => {
    try {
      // Check if running in Electron
      if (window.electronAPI?.openFile) {
        const filePath = await window.electronAPI.openFile({
          filters: [{ name: 'Audio Files', extensions: ['mp3', 'wav', 'aac', 'ogg', 'm4a'] }],
        });

        if (filePath && audioTrack) {
          const fileName = filePath.split('/').pop() || 'Audio';
          addClip(audioTrack.id, {
            type: 'audio',
            startTime: currentTime,
            duration: 30, // Would be detected from file
            data: {
              type: 'audio',
              url: filePath,
              name: fileName,
              volume: 1,
              fadeIn: 0,
              fadeOut: 0,
            },
          });
          toast.success('Audio imported', { description: fileName });
        }
      } else {
        // Fallback for web mode - use file input
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'audio/*';
        input.onchange = async (e) => {
          const file = (e.target as HTMLInputElement).files?.[0];
          if (file && audioTrack) {
            const url = URL.createObjectURL(file);

            // Get audio duration
            const audio = new Audio(url);
            audio.addEventListener('loadedmetadata', () => {
              addClip(audioTrack.id, {
                type: 'audio',
                startTime: currentTime,
                duration: audio.duration || 30,
                data: {
                  type: 'audio',
                  src: url,
                  url: url,
                  name: file.name,
                  volume: 1,
                  fadeIn: 0,
                  fadeOut: 0,
                },
              });
              toast.success('Audio imported', { description: file.name });
            });
          }
        };
        input.click();
      }
    } catch (error) {
      console.error('Failed to import audio:', error);
      toast.error('Failed to import audio');
    }
  }, [audioTrack, addClip, currentTime]);

  // Generate TTS using OpenAI API
  const handleGenerateTTS = useCallback(async () => {
    if (!ttsText.trim() || !audioTrack) return;

    setIsGeneratingTTS(true);
    try {
      toast.info('Generating speech...', {
        description: `Using ${selectedVoice.name} voice`,
      });

      // Call OpenAI TTS API
      const result = await ttsApi.generateOpenAI(ttsText, {
        voice: selectedVoice.id as 'alloy' | 'echo' | 'fable' | 'onyx' | 'nova' | 'shimmer',
        model: 'tts-1-hd',
        speed: 1.0,
      });

      // Add TTS clip to timeline
      addClip(audioTrack.id, {
        type: 'audio',
        startTime: currentTime,
        duration: result.duration,
        data: {
          type: 'audio',
          src: result.audio_url,
          name: `TTS: ${ttsText.slice(0, 30)}${ttsText.length > 30 ? '...' : ''}`,
          volume: 1,
          fadeIn: 0,
          fadeOut: 0,
        },
      });

      toast.success('Speech generated!', {
        description: `Duration: ${result.duration.toFixed(1)}s`,
      });

      setTtsText('');
    } catch (error) {
      console.error('Failed to generate TTS:', error);
      toast.error('Failed to generate speech', {
        description: error instanceof Error ? error.message : 'Unknown error',
      });
    } finally {
      setIsGeneratingTTS(false);
    }
  }, [ttsText, selectedVoice, audioTrack, addClip, currentTime]);

  // Preview TTS (generate without adding to timeline)
  const handlePreviewTTS = useCallback(async () => {
    if (!ttsText.trim()) return;

    setIsGeneratingTTS(true);
    try {
      const result = await ttsApi.generateOpenAI(ttsText.slice(0, 200), {
        voice: selectedVoice.id as 'alloy' | 'echo' | 'fable' | 'onyx' | 'nova' | 'shimmer',
        model: 'tts-1',
        speed: 1.0,
      });

      // Play preview audio
      const audio = new Audio(result.audio_url);
      audio.play();
    } catch (error) {
      console.error('Failed to preview TTS:', error);
      toast.error('Failed to preview voice');
    } finally {
      setIsGeneratingTTS(false);
    }
  }, [ttsText, selectedVoice]);

  // Add BGM to timeline (auto-detect duration)
  const handleAddBGM = useCallback(
    (bgm: AudioTrack) => {
      if (!audioTrack) return;

      // Load audio to get actual duration
      const audio = new Audio(bgm.url);
      audio.addEventListener('loadedmetadata', () => {
        const actualDuration = audio.duration || 60; // Fallback to 60s
        addClip(audioTrack.id, {
          type: 'audio',
          startTime: 0,
          duration: actualDuration,
          data: {
            type: 'audio',
            src: bgm.url,
            url: bgm.url,
            name: bgm.name,
            volume: 0.3,
            fadeIn: 2,
            fadeOut: 2,
            isBGM: true,
          },
        });
        toast.success('BGM added', { description: `${bgm.name} (${formatDuration(actualDuration)})` });
      });
      audio.addEventListener('error', () => {
        // Fallback if loading fails
        addClip(audioTrack.id, {
          type: 'audio',
          startTime: 0,
          duration: 60,
          data: {
            type: 'audio',
            src: bgm.url,
            url: bgm.url,
            name: bgm.name,
            volume: 0.3,
            fadeIn: 2,
            fadeOut: 2,
            isBGM: true,
          },
        });
        toast.warning('BGM added (duration unknown)', { description: bgm.name });
      });
    },
    [audioTrack, addClip]
  );

  // Toggle preview
  const togglePreview = (id: string) => {
    setPlayingId(playingId === id ? null : id);
  };

  const [selectedBGMCategory, setSelectedBGMCategory] = useState<string | null>(null);

  // Filter BGMs based on search query
  const filteredBGM = searchQuery
    ? ALL_BGMS.filter((bgm) =>
        bgm.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        BGM_CATEGORIES.find(cat => cat.tracks.includes(bgm))?.name.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : selectedBGMCategory
    ? BGM_CATEGORIES.find(cat => cat.id === selectedBGMCategory)?.tracks || []
    : [];

  // Load durations when a category is selected or search is performed
  useEffect(() => {
    const tracksToLoad = filteredBGM;
    tracksToLoad.forEach(bgm => loadBgmDuration(bgm));
  }, [selectedBGMCategory, searchQuery, filteredBGM, loadBgmDuration]);

  return (
    <div className="h-full flex flex-col">
      {/* Tabs */}
      <div className="flex border-b border-zinc-800">
        {[
          { id: 'library', label: 'Library', icon: Music },
          { id: 'tts', label: 'Text to Speech', icon: Mic },
          { id: 'mixer', label: 'Mixer', icon: Sliders },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as typeof activeTab)}
            className={cn(
              'flex-1 flex items-center justify-center gap-1.5 py-2 text-xs transition-colors',
              activeTab === tab.id
                ? 'text-white border-b-2 border-blue-500'
                : 'text-zinc-500 hover:text-zinc-300'
            )}
          >
            <tab.icon className="w-3.5 h-3.5" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-hidden">
        {activeTab === 'library' && (
          <div className="h-full flex flex-col">
            {/* Import */}
            <div className="p-3 border-b border-zinc-800">
              <button
                onClick={handleImportAudio}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors"
              >
                <Upload className="w-4 h-4" />
                Import Audio
              </button>
            </div>

            {/* Search */}
            <div className="p-3 border-b border-zinc-800">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                <input
                  type="text"
                  placeholder="Search music..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 bg-zinc-800 border border-zinc-700 rounded text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-zinc-600"
                />
              </div>
            </div>

            {/* BGM List */}
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {/* Category Selection or Back Button */}
              {!searchQuery && !selectedBGMCategory ? (
                // Show categories
                <>
                  <p className="text-xs text-zinc-500 px-2 py-1">BGM Categories ({ALL_BGMS.length} tracks)</p>
                  {BGM_CATEGORIES.map((category) => (
                    <button
                      key={category.id}
                      onClick={() => setSelectedBGMCategory(category.id)}
                      className="w-full flex items-center gap-3 p-2 rounded hover:bg-zinc-800 transition-colors text-left"
                    >
                      <div className="w-10 h-10 bg-gradient-to-br from-blue-600 to-purple-600 rounded-lg flex items-center justify-center shrink-0">
                        <Music className="w-5 h-5 text-white" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-white">{category.name}</p>
                        <p className="text-xs text-zinc-500">{category.tracks.length} tracks · {category.description}</p>
                      </div>
                    </button>
                  ))}
                </>
              ) : (
                // Show tracks
                <>
                  {selectedBGMCategory && !searchQuery && (
                    <button
                      onClick={() => setSelectedBGMCategory(null)}
                      className="flex items-center gap-1 px-2 py-1 text-xs text-blue-400 hover:text-blue-300"
                    >
                      ← Back to categories
                    </button>
                  )}
                  <p className="text-xs text-zinc-500 px-2 py-1">
                    {searchQuery ? `Search results (${filteredBGM.length})` : BGM_CATEGORIES.find(c => c.id === selectedBGMCategory)?.name}
                  </p>
                  {filteredBGM.map((bgm) => {
                    // Use cached duration or show loading indicator
                    const duration = bgmDurations[bgm.id] || bgm.duration;
                    const isLoadingDuration = !bgmDurations[bgm.id] && bgm.duration === 0;

                    return (
                      <div
                        key={bgm.id}
                        className="flex items-center gap-2 p-2 rounded hover:bg-zinc-800 group"
                      >
                        <button
                          onClick={() => togglePreview(bgm.id)}
                          className="w-8 h-8 bg-zinc-700 rounded-full flex items-center justify-center shrink-0 hover:bg-zinc-600 transition-colors"
                        >
                          {playingId === bgm.id ? (
                            <Pause className="w-4 h-4 text-white" />
                          ) : (
                            <Play className="w-4 h-4 text-white" />
                          )}
                        </button>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-white truncate">{bgm.name}</p>
                          <p className="text-xs text-zinc-500">
                            {isLoadingDuration ? (
                              <span className="animate-pulse">Loading...</span>
                            ) : (
                              formatDuration(duration)
                            )}
                          </p>
                        </div>
                        <button
                          onClick={() => handleAddBGM(bgm)}
                          className="p-1.5 bg-blue-600 rounded opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <Plus className="w-3 h-3 text-white" />
                        </button>
                      </div>
                    );
                  })}
                  {filteredBGM.length === 0 && searchQuery && (
                    <p className="text-xs text-zinc-500 text-center py-4">No results found</p>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {activeTab === 'tts' && (
          <div className="h-full flex flex-col p-3 space-y-4">
            {/* Voice Selection */}
            <div>
              <p className="text-xs text-zinc-500 mb-2">Voice</p>
              <div className="grid grid-cols-2 gap-1">
                {TTS_VOICES.map((voice) => (
                  <button
                    key={voice.id}
                    onClick={() => setSelectedVoice(voice)}
                    className={cn(
                      'flex items-center gap-2 p-2 rounded transition-colors',
                      selectedVoice.id === voice.id
                        ? 'bg-blue-600/20 border border-blue-500/50 text-white'
                        : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300'
                    )}
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span className="text-sm">{voice.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Text Input */}
            <div className="flex-1 flex flex-col">
              <p className="text-xs text-zinc-500 mb-2">Text</p>
              <textarea
                value={ttsText}
                onChange={(e) => setTtsText(e.target.value)}
                placeholder="Enter text to convert to speech..."
                className="flex-1 p-3 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-white placeholder-zinc-500 resize-none focus:outline-none focus:border-zinc-600"
              />
              <p className="text-xs text-zinc-500 mt-1 text-right">
                {ttsText.length} characters
              </p>
            </div>

            {/* Generate Buttons */}
            <div className="flex gap-2">
              <button
                onClick={handlePreviewTTS}
                disabled={!ttsText.trim() || isGeneratingTTS}
                className={cn(
                  'flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg transition-colors',
                  !ttsText.trim() || isGeneratingTTS
                    ? 'bg-zinc-700 text-zinc-400 cursor-not-allowed'
                    : 'bg-zinc-700 hover:bg-zinc-600 text-white'
                )}
              >
                <Play className="w-4 h-4" />
                Preview
              </button>
              <button
                onClick={handleGenerateTTS}
                disabled={!ttsText.trim() || isGeneratingTTS}
                className={cn(
                  'flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg transition-colors',
                  !ttsText.trim() || isGeneratingTTS
                    ? 'bg-zinc-700 text-zinc-400 cursor-not-allowed'
                    : 'bg-gradient-to-r from-green-600 to-blue-600 hover:from-green-500 hover:to-blue-500 text-white'
                )}
              >
                {isGeneratingTTS ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Wand2 className="w-4 h-4" />
                )}
                {isGeneratingTTS ? 'Generating...' : 'Generate & Add'}
              </button>
            </div>
          </div>
        )}

        {activeTab === 'mixer' && (
          <div className="h-full flex flex-col p-3 space-y-4 overflow-y-auto">
            {/* Master Volume */}
            <div className="p-3 bg-zinc-800/50 rounded-lg">
              <div className="flex items-center justify-between mb-2">
                <p className="text-sm text-white font-medium">Master Volume</p>
                <span className="text-xs text-zinc-400">{masterVolume}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                value={masterVolume}
                onChange={(e) => setMasterVolume(parseInt(e.target.value))}
                className="w-full h-2 bg-zinc-700 rounded-lg appearance-none cursor-pointer
                  [&::-webkit-slider-thumb]:appearance-none
                  [&::-webkit-slider-thumb]:w-4
                  [&::-webkit-slider-thumb]:h-4
                  [&::-webkit-slider-thumb]:bg-blue-500
                  [&::-webkit-slider-thumb]:rounded-full
                  [&::-webkit-slider-thumb]:cursor-pointer"
              />
            </div>

            {/* Audio Tracks */}
            <div>
              <p className="text-xs text-zinc-500 mb-2">Track Controls</p>
              <div className="space-y-2">
                {project?.tracks
                  .filter((t) => t.type === 'audio')
                  .map((track) => (
                    <div key={track.id} className="p-2 bg-zinc-800/50 rounded-lg">
                      <div className="flex items-center gap-2 mb-2">
                        <button
                          onClick={() => handleToggleMute(track.id)}
                          className={cn(
                            "p-1.5 rounded transition-colors",
                            track.muted ? "bg-red-600/20 text-red-400" : "text-zinc-400 hover:text-white"
                          )}
                        >
                          {track.muted ? (
                            <VolumeX className="w-4 h-4" />
                          ) : (
                            <Volume2 className="w-4 h-4" />
                          )}
                        </button>
                        <span className="text-sm text-white flex-1">{track.name}</span>
                      </div>
                    </div>
                  ))}
              </div>
            </div>

            {/* Audio Clips */}
            {audioClips.length > 0 && (
              <div>
                <p className="text-xs text-zinc-500 mb-2">Clip Mixer</p>
                <div className="space-y-3">
                  {audioClips.map((clip) => {
                    const data = clip.data as AudioClipData;
                    const clipName = 'name' in data ? (data as any).name : 'Audio Clip';
                    const volume = Math.round((data.volume || 1) * 100);
                    const fadeIn = data.fadeIn || 0;
                    const fadeOut = data.fadeOut || 0;

                    return (
                      <div key={clip.id} className="p-3 bg-zinc-800/50 rounded-lg space-y-2">
                        <p className="text-xs text-white truncate">{clipName}</p>

                        {/* Volume */}
                        <div>
                          <div className="flex justify-between text-xs text-zinc-500 mb-1">
                            <span>Volume</span>
                            <span>{volume}%</span>
                          </div>
                          <input
                            type="range"
                            min="0"
                            max="100"
                            value={volume}
                            onChange={(e) => handleClipVolumeChange(clip.id, parseInt(e.target.value))}
                            className="w-full h-1.5 bg-zinc-700 rounded-lg appearance-none cursor-pointer
                              [&::-webkit-slider-thumb]:appearance-none
                              [&::-webkit-slider-thumb]:w-3
                              [&::-webkit-slider-thumb]:h-3
                              [&::-webkit-slider-thumb]:bg-green-500
                              [&::-webkit-slider-thumb]:rounded-full"
                          />
                        </div>

                        {/* Fade In/Out */}
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <div className="flex justify-between text-xs text-zinc-500 mb-1">
                              <span>Fade In</span>
                              <span>{fadeIn.toFixed(1)}s</span>
                            </div>
                            <input
                              type="range"
                              min="0"
                              max="5"
                              step="0.1"
                              value={fadeIn}
                              onChange={(e) => handleClipFadeChange(clip.id, 'fadeIn', parseFloat(e.target.value))}
                              className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer
                                [&::-webkit-slider-thumb]:appearance-none
                                [&::-webkit-slider-thumb]:w-2
                                [&::-webkit-slider-thumb]:h-2
                                [&::-webkit-slider-thumb]:bg-blue-400
                                [&::-webkit-slider-thumb]:rounded-full"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-xs text-zinc-500 mb-1">
                              <span>Fade Out</span>
                              <span>{fadeOut.toFixed(1)}s</span>
                            </div>
                            <input
                              type="range"
                              min="0"
                              max="5"
                              step="0.1"
                              value={fadeOut}
                              onChange={(e) => handleClipFadeChange(clip.id, 'fadeOut', parseFloat(e.target.value))}
                              className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer
                                [&::-webkit-slider-thumb]:appearance-none
                                [&::-webkit-slider-thumb]:w-2
                                [&::-webkit-slider-thumb]:h-2
                                [&::-webkit-slider-thumb]:bg-blue-400
                                [&::-webkit-slider-thumb]:rounded-full"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {audioClips.length === 0 && (
              <div className="flex-1 flex items-center justify-center">
                <p className="text-xs text-zinc-500">No audio clips in timeline</p>
              </div>
            )}

            {/* Audio Processing Options */}
            <div className="border-t border-zinc-700 pt-4">
              <p className="text-xs text-zinc-500 mb-2">Processing</p>
              <label className="flex items-center gap-2 p-2 bg-zinc-800 rounded cursor-pointer">
                <input
                  type="checkbox"
                  checked={normalizeAudio}
                  onChange={(e) => setNormalizeAudio(e.target.checked)}
                  className="rounded bg-zinc-700 border-zinc-600"
                />
                <span className="text-sm text-white">Normalize audio levels</span>
              </label>
              <label className="flex items-center gap-2 p-2 bg-zinc-800 rounded cursor-pointer mt-1">
                <input
                  type="checkbox"
                  checked={removeNoise}
                  onChange={(e) => setRemoveNoise(e.target.checked)}
                  className="rounded bg-zinc-700 border-zinc-600"
                />
                <span className="text-sm text-white">Remove background noise</span>
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
