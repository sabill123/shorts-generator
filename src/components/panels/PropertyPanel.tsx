import { useState, useMemo } from 'react';
import { useEditorStore } from '../../stores/editor-store';
import { cn } from '../../lib/utils';
import {
    Type,
    Image as ImageIcon,
    Film,
    Volume2,
    VolumeX,
    AlignLeft,
    AlignCenter,
    AlignRight,
    Move,
    Sliders,
    Timer,
    RotateCcw,
    Palette,
    ChevronDown,
    ChevronUp,
    Bold,
    Italic,
    Zap,
    Layers
} from 'lucide-react';
import type { Clip, ClipData, VideoClipData, ImageClipData, AudioClipData, SubtitleClipData, Transform } from '../../types';

// 사전 정의된 색상 팔레트
const colorPalette = [
    '#FFFFFF', '#000000', '#FF0000', '#00FF00', '#0000FF',
    '#FFFF00', '#FF00FF', '#00FFFF', '#FF6B6B', '#4ECDC4',
    '#45B7D1', '#96CEB4', '#FFEAA7', '#DDA0DD', '#98D8C8'
];

// 애니메이션 옵션
const subtitleAnimations = [
    { id: 'none', label: '없음' },
    { id: 'fade', label: '페이드' },
    { id: 'word-by-word', label: '단어별' },
    { id: 'word-highlight', label: '하이라이트' },
    { id: 'typewriter', label: '타이프라이터' },
    { id: 'bounce', label: '바운스' },
    { id: 'pop', label: '팝' },
    { id: 'karaoke', label: '가라오케' },
];

// 폰트 옵션
const fontOptions = [
    { id: 'Pretendard', label: 'Pretendard' },
    { id: 'Noto Sans KR', label: 'Noto Sans KR' },
    { id: 'Nanum Gothic', label: '나눔고딕' },
    { id: 'Black Han Sans', label: '블랙한산스' },
    { id: 'Jua', label: '주아' },
];

export function PropertyPanel() {
    const selectedClipIds = useEditorStore((s) => s.selectedClipIds);
    const project = useEditorStore((s) => s.project); // project를 구독하여 클립 데이터 변경 시 리렌더링
    const getClipById = useEditorStore((s) => s.getClipById);
    const updateClip = useEditorStore((s) => s.updateClip);

    // 섹션 접힘 상태
    const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
        timing: true,
        transform: true,
        audio: true,
        text: true,
        style: true,
        animation: true,
    });

    const toggleSection = (section: string) => {
        setExpandedSections(prev => ({ ...prev, [section]: !prev[section] }));
    };

    // 선택된 모든 클립 가져오기 (project를 의존성에 추가하여 클립 데이터 변경 시 업데이트)
    const selectedClips = useMemo(() => {
        return selectedClipIds
            .map(id => getClipById(id))
            .filter((c): c is Clip => c !== undefined);
    }, [selectedClipIds, getClipById, project]);

    // 다중 선택 여부
    const isMultiSelect = selectedClips.length > 1;

    // 다중 선택 시 공통 타입 확인
    const commonType = useMemo(() => {
        if (selectedClips.length === 0) return null;
        const firstType = selectedClips[0].type;
        return selectedClips.every(c => c.type === firstType) ? firstType : 'mixed';
    }, [selectedClips]);

    if (selectedClipIds.length === 0) {
        return (
            <div className="h-full flex flex-col items-center justify-center text-zinc-500 gap-4 p-8 text-center">
                <div className="w-16 h-16 rounded-full bg-zinc-900 border border-white/5 flex items-center justify-center">
                    <Sliders className="w-6 h-6 opacity-50" />
                </div>
                <div className="space-y-1">
                    <p className="font-medium text-zinc-400">선택된 클립 없음</p>
                    <p className="text-xs">타임라인에서 클립을 선택하여 속성을 편집하세요</p>
                </div>
            </div>
        );
    }

    // 첫 번째 클립을 기준으로 사용 (단일 선택 또는 다중 선택의 참조용)
    const clipId = selectedClipIds[0];
    const clip = getClipById(clipId);

    if (!clip) return null;

    const updateAllClipsData = (dataUpdates: any) => {
        // Use a synchronous batch update to ensure latest data is used for each clip
        selectedClipIds.forEach(id => {
            // Get fresh clip data right before each update to avoid stale references
            const clipToUpdate = useEditorStore.getState().getClipById(id);
            if (clipToUpdate) {
                updateClip(id, { data: { ...clipToUpdate.data, ...dataUpdates } });
            }
        });
    };

    const updateAllClipsStyle = (styleUpdates: any) => {
        selectedClipIds.forEach(id => {
            // Get fresh clip data right before each update to avoid stale references
            const clipToUpdate = useEditorStore.getState().getClipById(id);
            if (clipToUpdate && 'style' in clipToUpdate.data) {
                updateClip(id, {
                    data: {
                        ...clipToUpdate.data,
                        style: { ...(clipToUpdate.data as any).style, ...styleUpdates }
                    }
                });
            }
        });
    };

    const updateAllClipsTransform = (transformUpdates: Partial<Transform>) => {
        selectedClipIds.forEach(id => {
            // Get fresh clip data right before each update to avoid stale references
            const clipToUpdate = useEditorStore.getState().getClipById(id);
            if (clipToUpdate && (clipToUpdate.type === 'video' || clipToUpdate.type === 'image')) {
                const existingTransform = (clipToUpdate.data as any).transform || { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };
                updateClip(id, {
                    data: {
                        ...clipToUpdate.data,
                        transform: { ...existingTransform, ...transformUpdates }
                    } as any
                });
            }
        });
    };

    const data = clip.data;

    // 핸들러
    const updateData = (updates: any) => {
        // Get the latest clip data to avoid stale reference issues
        const latestClip = getClipById(clipId);
        if (!latestClip) return;
        updateClip(clipId, { data: { ...latestClip.data, ...updates } });
    };

    const updateClipProps = (updates: Partial<typeof clip>) => {
        updateClip(clipId, updates);
    };

    const updateStyle = (styleUpdates: any) => {
        // Get the latest clip data to avoid stale reference issues
        const latestClip = getClipById(clipId);
        if (!latestClip) return;
        const latestData = latestClip.data;

        if ('style' in latestData) {
            updateClip(clipId, {
                data: {
                    ...latestData,
                    style: { ...(latestData as any).style, ...styleUpdates }
                }
            });
        }
    };

    const updateTransform = (transformUpdates: Partial<Transform>) => {
        // Get the latest clip data to avoid stale reference issues
        const latestClip = getClipById(clipId);
        if (!latestClip) return;
        const latestData = latestClip.data;

        if ('transform' in latestData) {
            updateClip(clipId, {
                data: {
                    ...latestData,
                    transform: { ...(latestData as any).transform, ...transformUpdates }
                } as ClipData
            });
        } else {
            updateClip(clipId, {
                data: {
                    ...latestData,
                    transform: {
                        x: 0, y: 0, scale: 1, rotation: 0, opacity: 1,
                        ...transformUpdates
                    }
                } as ClipData
            });
        }
    };

    // 섹션 헤더 컴포넌트
    const SectionHeader = ({ id, icon: Icon, title }: { id: string; icon: any; title: string }) => (
        <button
            onClick={() => toggleSection(id)}
            className="w-full flex items-center justify-between text-xs font-semibold text-zinc-400 uppercase tracking-wider hover:text-zinc-300 transition-colors"
        >
            <span className="flex items-center gap-2">
                <Icon className="w-3 h-3" />
                {title}
            </span>
            {expandedSections[id] ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>
    );

    // 비디오/오디오 클립 데이터
    const videoData = (clip.type === 'video' ? data : null) as VideoClipData | null;
    const audioData = (clip.type === 'audio' ? data : null) as AudioClipData | null;
    const subtitleData = (clip.type === 'subtitle' ? data : null) as SubtitleClipData | null;
    const imageData = (clip.type === 'image' ? data : null) as ImageClipData | null;

    return (
        <div className="h-full flex flex-col bg-[#121213] overflow-y-auto custom-scrollbar">
            {/* Header */}
            <div className="p-4 border-b border-white/5 bg-[#18181b] sticky top-0 z-10">
                {isMultiSelect ? (
                    <>
                        <div className="flex items-center gap-2 mb-1">
                            <Layers className="w-4 h-4 text-violet-400" />
                            <span className="text-sm font-semibold text-white/90">
                                {selectedClips.length}개 클립 선택됨
                            </span>
                        </div>
                        <div className="flex gap-2 text-[10px] text-zinc-500">
                            {commonType === 'mixed' ? (
                                <span className="px-1.5 py-0.5 bg-zinc-800 rounded">다양한 타입</span>
                            ) : (
                                <span className="px-1.5 py-0.5 bg-violet-900/50 text-violet-400 rounded">
                                    {commonType} 클립
                                </span>
                            )}
                            <span className="text-zinc-600">|</span>
                            <span>일괄 편집 모드</span>
                        </div>
                    </>
                ) : (
                    <>
                        <div className="flex items-center gap-2 mb-1">
                            {clip.type === 'video' && <Film className="w-4 h-4 text-violet-400" />}
                            {clip.type === 'audio' && <Volume2 className="w-4 h-4 text-emerald-400" />}
                            {clip.type === 'image' && <ImageIcon className="w-4 h-4 text-blue-400" />}
                            {clip.type === 'subtitle' && <Type className="w-4 h-4 text-amber-400" />}
                            <span className="text-sm font-semibold text-white/90 truncate">
                                {'name' in data ? (data as any).name : '클립 속성'}
                            </span>
                        </div>
                        <div className="flex gap-4 text-[10px] text-zinc-500 font-mono">
                            <span>시작: {clip.startTime.toFixed(2)}s</span>
                            <span>길이: {clip.duration.toFixed(2)}s</span>
                        </div>
                    </>
                )}
            </div>

            <div className="p-4 space-y-5">

                {/* TIMING SECTION - 모든 클립에 공통 */}
                <div className="space-y-3">
                    <SectionHeader id="timing" icon={Timer} title="타이밍" />
                    {expandedSections.timing && (
                        <div className="space-y-3 pl-5">
                            <div className="grid grid-cols-2 gap-2">
                                <div className="space-y-1">
                                    <label className="text-[10px] text-zinc-500">시작 시간 (s)</label>
                                    <input
                                        type="number"
                                        step="0.1"
                                        min="0"
                                        value={clip.startTime}
                                        onChange={(e) => updateClipProps({ startTime: Math.max(0, Number(e.target.value)) })}
                                        className="w-full bg-black/50 border border-white/10 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-violet-500/50"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <label className="text-[10px] text-zinc-500">길이 (s)</label>
                                    <input
                                        type="number"
                                        step="0.1"
                                        min="0.1"
                                        value={clip.duration}
                                        onChange={(e) => updateClipProps({ duration: Math.max(0.1, Number(e.target.value)) })}
                                        className="w-full bg-black/50 border border-white/10 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-violet-500/50"
                                    />
                                </div>
                            </div>

                            {/* 속도 조절 (비디오/오디오만) */}
                            {(clip.type === 'video' || clip.type === 'audio') && (
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <label className="text-[10px] text-zinc-500 flex items-center gap-1">
                                            <Zap className="w-3 h-3" /> 재생 속도
                                        </label>
                                        <span className="text-[10px] font-mono text-violet-400">
                                            {((videoData?.speed ?? audioData?.volume ?? 1) * 100).toFixed(0)}%
                                        </span>
                                    </div>
                                    <input
                                        type="range"
                                        min="0.25"
                                        max="4"
                                        step="0.25"
                                        value={videoData?.speed ?? 1}
                                        onChange={(e) => updateData({ speed: Number(e.target.value) })}
                                        className="w-full h-1.5 bg-zinc-700 rounded-full appearance-none cursor-pointer
                                            [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3
                                            [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-violet-500
                                            [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:cursor-pointer
                                            [&::-webkit-slider-thumb]:hover:bg-violet-400"
                                    />
                                    <div className="flex justify-between text-[9px] text-zinc-600">
                                        <span>0.25x</span>
                                        <span>1x</span>
                                        <span>2x</span>
                                        <span>4x</span>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* VIDEO & IMAGE TRANSFORM */}
                {(clip.type === 'video' || clip.type === 'image') && (
                    <div className="space-y-3">
                        <SectionHeader id="transform" icon={Move} title="변형" />
                        {expandedSections.transform && (
                            <div className="space-y-3 pl-5">
                                <div className="grid grid-cols-2 gap-2">
                                    <div className="space-y-1">
                                        <label className="text-[10px] text-zinc-500">X 위치</label>
                                        <input
                                            type="number"
                                            step="1"
                                            value={(videoData?.transform?.x ?? imageData?.transform?.x ?? 0)}
                                            onChange={(e) => updateTransform({ x: Number(e.target.value) })}
                                            className="w-full bg-black/50 border border-white/10 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-violet-500/50"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[10px] text-zinc-500">Y 위치</label>
                                        <input
                                            type="number"
                                            step="1"
                                            value={(videoData?.transform?.y ?? imageData?.transform?.y ?? 0)}
                                            onChange={(e) => updateTransform({ y: Number(e.target.value) })}
                                            className="w-full bg-black/50 border border-white/10 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-violet-500/50"
                                        />
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <label className="text-[10px] text-zinc-500">크기</label>
                                        <span className="text-[10px] font-mono text-violet-400">
                                            {((videoData?.transform?.scale ?? imageData?.transform?.scale ?? 1) * 100).toFixed(0)}%
                                        </span>
                                    </div>
                                    <input
                                        type="range"
                                        min="0.1"
                                        max="3"
                                        step="0.05"
                                        value={videoData?.transform?.scale ?? imageData?.transform?.scale ?? 1}
                                        onChange={(e) => updateTransform({ scale: Number(e.target.value) })}
                                        className="w-full h-1.5 bg-zinc-700 rounded-full appearance-none cursor-pointer
                                            [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3
                                            [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-violet-500
                                            [&::-webkit-slider-thumb]:appearance-none"
                                    />
                                </div>

                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <label className="text-[10px] text-zinc-500">회전</label>
                                        <span className="text-[10px] font-mono text-violet-400">
                                            {(videoData?.transform?.rotation ?? imageData?.transform?.rotation ?? 0).toFixed(0)}°
                                        </span>
                                    </div>
                                    <input
                                        type="range"
                                        min="-180"
                                        max="180"
                                        step="1"
                                        value={videoData?.transform?.rotation ?? imageData?.transform?.rotation ?? 0}
                                        onChange={(e) => updateTransform({ rotation: Number(e.target.value) })}
                                        className="w-full h-1.5 bg-zinc-700 rounded-full appearance-none cursor-pointer
                                            [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3
                                            [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-violet-500
                                            [&::-webkit-slider-thumb]:appearance-none"
                                    />
                                </div>

                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <label className="text-[10px] text-zinc-500">불투명도</label>
                                        <span className="text-[10px] font-mono text-violet-400">
                                            {((videoData?.transform?.opacity ?? imageData?.transform?.opacity ?? 1) * 100).toFixed(0)}%
                                        </span>
                                    </div>
                                    <input
                                        type="range"
                                        min="0"
                                        max="1"
                                        step="0.01"
                                        value={videoData?.transform?.opacity ?? imageData?.transform?.opacity ?? 1}
                                        onChange={(e) => updateTransform({ opacity: Number(e.target.value) })}
                                        className="w-full h-1.5 bg-zinc-700 rounded-full appearance-none cursor-pointer
                                            [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3
                                            [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-violet-500
                                            [&::-webkit-slider-thumb]:appearance-none"
                                    />
                                </div>

                                <button
                                    onClick={() => {
                                        const resetTransform = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };
                                        if (isMultiSelect) {
                                            updateAllClipsTransform(resetTransform);
                                        } else {
                                            updateTransform(resetTransform);
                                        }
                                    }}
                                    className="w-full mt-2 flex items-center justify-center gap-2 px-3 py-1.5 text-[10px] text-zinc-400 bg-black/30 hover:bg-black/50 border border-white/5 rounded transition-colors"
                                >
                                    <RotateCcw className="w-3 h-3" />
                                    {isMultiSelect ? '모두 초기화' : '초기화'}
                                </button>
                            </div>
                        )}
                    </div>
                )}

                {/* AUDIO PROPERTIES */}
                {(clip.type === 'audio' || clip.type === 'video' || (isMultiSelect && (commonType === 'audio' || commonType === 'video'))) && (
                    <div className="space-y-3">
                        <SectionHeader id="audio" icon={Volume2} title={isMultiSelect ? "오디오 (일괄)" : "오디오"} />
                        {expandedSections.audio && (
                            <div className="space-y-3 pl-5">
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <label className="text-[10px] text-zinc-500">볼륨 {isMultiSelect && <span className="text-violet-400">(모두 적용)</span>}</label>
                                        <span className="text-[10px] font-mono text-emerald-400">
                                            {((videoData?.volume ?? audioData?.volume ?? 1) * 100).toFixed(0)}%
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button
                                            onClick={() => {
                                                const newVolume = (videoData?.volume ?? audioData?.volume ?? 1) > 0 ? 0 : 1;
                                                if (isMultiSelect) {
                                                    updateAllClipsData({ volume: newVolume });
                                                } else {
                                                    updateData({ volume: newVolume });
                                                }
                                            }}
                                            className={cn(
                                                "p-1.5 rounded border transition-colors",
                                                (videoData?.volume ?? audioData?.volume ?? 1) === 0
                                                    ? "bg-red-500/20 border-red-500/30 text-red-400"
                                                    : "bg-black/40 border-white/5 text-zinc-400 hover:bg-black/60"
                                            )}
                                        >
                                            {(videoData?.volume ?? audioData?.volume ?? 1) === 0 ? (
                                                <VolumeX className="w-3 h-3" />
                                            ) : (
                                                <Volume2 className="w-3 h-3" />
                                            )}
                                        </button>
                                        <input
                                            type="range"
                                            min="0"
                                            max="2"
                                            step="0.01"
                                            value={videoData?.volume ?? audioData?.volume ?? 1}
                                            onChange={(e) => {
                                                const newVolume = Number(e.target.value);
                                                if (isMultiSelect) {
                                                    updateAllClipsData({ volume: newVolume });
                                                } else {
                                                    updateData({ volume: newVolume });
                                                }
                                            }}
                                            className="flex-1 h-1.5 bg-zinc-700 rounded-full appearance-none cursor-pointer
                                                [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3
                                                [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-emerald-500
                                                [&::-webkit-slider-thumb]:appearance-none"
                                        />
                                    </div>
                                </div>

                                {/* 오디오 전용 페이드 */}
                                {clip.type === 'audio' && (
                                    <div className="grid grid-cols-2 gap-2">
                                        <div className="space-y-1">
                                            <label className="text-[10px] text-zinc-500">페이드 인 (s)</label>
                                            <input
                                                type="number"
                                                step="0.1"
                                                min="0"
                                                max={clip.duration / 2}
                                                value={audioData?.fadeIn ?? 0}
                                                onChange={(e) => updateData({ fadeIn: Number(e.target.value) })}
                                                className="w-full bg-black/50 border border-white/10 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500/50"
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-[10px] text-zinc-500">페이드 아웃 (s)</label>
                                            <input
                                                type="number"
                                                step="0.1"
                                                min="0"
                                                max={clip.duration / 2}
                                                value={audioData?.fadeOut ?? 0}
                                                onChange={(e) => updateData({ fadeOut: Number(e.target.value) })}
                                                className="w-full bg-black/50 border border-white/10 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500/50"
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {/* SUBTITLE TEXT */}
                {(clip.type === 'subtitle' || (isMultiSelect && commonType === 'subtitle')) && subtitleData && subtitleData.style && (
                    <>
                        <div className="space-y-3">
                            <SectionHeader id="text" icon={Type} title={isMultiSelect ? "텍스트 (개별)" : "텍스트"} />
                            {expandedSections.text && (
                                <div className="space-y-3 pl-5">
                                    <textarea
                                        className="w-full h-20 bg-black/50 border border-white/10 rounded p-2 text-sm text-white focus:outline-none focus:border-amber-500/50 resize-none"
                                        value={subtitleData.text}
                                        onChange={(e) => updateData({ text: e.target.value })}
                                        placeholder="자막 텍스트 입력..."
                                    />
                                </div>
                            )}
                        </div>

                        {/* SUBTITLE STYLE */}
                        <div className="space-y-3">
                            <SectionHeader id="style" icon={Palette} title={isMultiSelect ? "스타일 (일괄)" : "스타일"} />
                            {expandedSections.style && (
                                <div className="space-y-4 pl-5">
                                    {/* 다중 선택 일괄 편집 안내 */}
                                    {isMultiSelect && (
                                        <div className="text-[10px] text-violet-400 bg-violet-500/10 px-2 py-1.5 rounded border border-violet-500/20">
                                            스타일 변경 시 선택된 {selectedClips.length}개 자막에 모두 적용됩니다
                                        </div>
                                    )}
                                    {/* 폰트 선택 */}
                                    <div className="space-y-1">
                                        <label className="text-[10px] text-zinc-500">폰트</label>
                                        <select
                                            value={subtitleData.style.fontFamily || 'Pretendard'}
                                            onChange={(e) => {
                                                if (isMultiSelect) {
                                                    updateAllClipsStyle({ fontFamily: e.target.value });
                                                } else {
                                                    updateStyle({ fontFamily: e.target.value });
                                                }
                                            }}
                                            className="w-full bg-black/50 border border-white/10 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500/50"
                                        >
                                            {fontOptions.map(font => (
                                                <option key={font.id} value={font.id}>{font.label}</option>
                                            ))}
                                        </select>
                                    </div>

                                    {/* 폰트 크기 */}
                                    <div className="space-y-2">
                                        <div className="flex items-center justify-between">
                                            <label className="text-[10px] text-zinc-500">크기</label>
                                            <span className="text-[10px] font-mono text-amber-400">{subtitleData.style.fontSize}px</span>
                                        </div>
                                        <input
                                            type="range"
                                            min="12"
                                            max="120"
                                            value={subtitleData.style.fontSize}
                                            onChange={(e) => {
                                                const fontSize = Number(e.target.value);
                                                if (isMultiSelect) {
                                                    updateAllClipsStyle({ fontSize });
                                                } else {
                                                    updateStyle({ fontSize });
                                                }
                                            }}
                                            className="w-full h-1.5 bg-zinc-700 rounded-full appearance-none cursor-pointer
                                                [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3
                                                [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-amber-500
                                                [&::-webkit-slider-thumb]:appearance-none"
                                        />
                                    </div>

                                    {/* 폰트 굵기 & 스타일 */}
                                    <div className="flex gap-2">
                                        <button
                                            onClick={() => {
                                                const newWeight = subtitleData.style.fontWeight === 700 ? 400 : 700;
                                                if (isMultiSelect) {
                                                    updateAllClipsStyle({ fontWeight: newWeight });
                                                } else {
                                                    updateStyle({ fontWeight: newWeight });
                                                }
                                            }}
                                            className={cn(
                                                "flex-1 p-2 rounded border flex justify-center transition-colors",
                                                subtitleData.style.fontWeight === 700
                                                    ? "bg-amber-600 border-transparent text-white"
                                                    : "bg-black/40 border-white/5 text-zinc-500 hover:bg-black/60"
                                            )}
                                        >
                                            <Bold className="w-4 h-4" />
                                        </button>
                                        <button
                                            onClick={() => {
                                                const newStyle = subtitleData.style.fontStyle === 'italic' ? 'normal' : 'italic';
                                                if (isMultiSelect) {
                                                    updateAllClipsStyle({ fontStyle: newStyle });
                                                } else {
                                                    updateStyle({ fontStyle: newStyle });
                                                }
                                            }}
                                            className={cn(
                                                "flex-1 p-2 rounded border flex justify-center transition-colors",
                                                subtitleData.style.fontStyle === 'italic'
                                                    ? "bg-amber-600 border-transparent text-white"
                                                    : "bg-black/40 border-white/5 text-zinc-500 hover:bg-black/60"
                                            )}
                                        >
                                            <Italic className="w-4 h-4" />
                                        </button>
                                    </div>

                                    {/* 정렬 */}
                                    <div className="flex gap-2">
                                        {[
                                            { id: 'left', icon: AlignLeft },
                                            { id: 'center', icon: AlignCenter },
                                            { id: 'right', icon: AlignRight }
                                        ].map(align => (
                                            <button
                                                key={align.id}
                                                onClick={() => {
                                                    const styleUpdate = { textAlign: align.id, alignment: align.id };
                                                    if (isMultiSelect) {
                                                        updateAllClipsStyle(styleUpdate);
                                                    } else {
                                                        updateStyle(styleUpdate);
                                                    }
                                                }}
                                                className={cn(
                                                    "flex-1 p-2 rounded border flex justify-center transition-colors",
                                                    (subtitleData.style.textAlign || subtitleData.style.alignment) === align.id
                                                        ? "bg-amber-600 border-transparent text-white"
                                                        : "bg-black/40 border-white/5 text-zinc-500 hover:bg-black/60"
                                                )}
                                            >
                                                <align.icon className="w-4 h-4" />
                                            </button>
                                        ))}
                                    </div>

                                    {/* 색상 선택 */}
                                    <div className="space-y-2">
                                        <label className="text-[10px] text-zinc-500">텍스트 색상</label>
                                        <div className="flex flex-wrap gap-1.5">
                                            {colorPalette.map(color => (
                                                <button
                                                    key={color}
                                                    onClick={() => {
                                                        if (isMultiSelect) {
                                                            updateAllClipsStyle({ color });
                                                        } else {
                                                            updateStyle({ color });
                                                        }
                                                    }}
                                                    className={cn(
                                                        "w-6 h-6 rounded border-2 transition-all",
                                                        subtitleData.style.color === color
                                                            ? "border-white scale-110"
                                                            : "border-transparent hover:border-white/50"
                                                    )}
                                                    style={{ backgroundColor: color }}
                                                />
                                            ))}
                                        </div>
                                    </div>

                                    {/* 외곽선 색상 */}
                                    <div className="space-y-2">
                                        <label className="text-[10px] text-zinc-500">외곽선 색상</label>
                                        <div className="flex flex-wrap gap-1.5">
                                            {colorPalette.map(color => (
                                                <button
                                                    key={color}
                                                    onClick={() => {
                                                        const styleUpdate = { outlineColor: color, strokeColor: color };
                                                        if (isMultiSelect) {
                                                            updateAllClipsStyle(styleUpdate);
                                                        } else {
                                                            updateStyle(styleUpdate);
                                                        }
                                                    }}
                                                    className={cn(
                                                        "w-6 h-6 rounded border-2 transition-all",
                                                        (subtitleData.style.outlineColor || subtitleData.style.strokeColor) === color
                                                            ? "border-white scale-110"
                                                            : "border-transparent hover:border-white/50"
                                                    )}
                                                    style={{ backgroundColor: color }}
                                                />
                                            ))}
                                        </div>
                                    </div>

                                    {/* 외곽선 두께 */}
                                    <div className="space-y-2">
                                        <div className="flex items-center justify-between">
                                            <label className="text-[10px] text-zinc-500">외곽선 두께</label>
                                            <span className="text-[10px] font-mono text-amber-400">
                                                {subtitleData.style.outlineWidth ?? subtitleData.style.strokeWidth ?? 0}px
                                            </span>
                                        </div>
                                        <input
                                            type="range"
                                            min="0"
                                            max="10"
                                            value={subtitleData.style.outlineWidth ?? subtitleData.style.strokeWidth ?? 0}
                                            onChange={(e) => updateStyle({ outlineWidth: Number(e.target.value), strokeWidth: Number(e.target.value) })}
                                            className="w-full h-1.5 bg-zinc-700 rounded-full appearance-none cursor-pointer
                                                [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3
                                                [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-amber-500
                                                [&::-webkit-slider-thumb]:appearance-none"
                                        />
                                    </div>

                                    {/* Y 위치 */}
                                    <div className="space-y-2">
                                        <div className="flex items-center justify-between">
                                            <label className="text-[10px] text-zinc-500">Y 위치</label>
                                            <span className="text-[10px] font-mono text-amber-400">{subtitleData.style.yPercent ?? 80}%</span>
                                        </div>
                                        <input
                                            type="range"
                                            min="10"
                                            max="90"
                                            value={subtitleData.style.yPercent ?? 80}
                                            onChange={(e) => updateStyle({ yPercent: Number(e.target.value) })}
                                            className="w-full h-1.5 bg-zinc-700 rounded-full appearance-none cursor-pointer
                                                [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3
                                                [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-amber-500
                                                [&::-webkit-slider-thumb]:appearance-none"
                                        />
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* SUBTITLE ANIMATION */}
                        <div className="space-y-3">
                            <SectionHeader id="animation" icon={Zap} title="애니메이션" />
                            {expandedSections.animation && (
                                <div className="space-y-3 pl-5">
                                    <div className="grid grid-cols-2 gap-1.5">
                                        {subtitleAnimations.map(anim => (
                                            <button
                                                key={anim.id}
                                                onClick={() => updateStyle({ animation: anim.id })}
                                                className={cn(
                                                    "px-2 py-1.5 rounded text-[10px] border transition-colors",
                                                    (subtitleData.style.animation || 'none') === anim.id
                                                        ? "bg-amber-600 border-transparent text-white"
                                                        : "bg-black/40 border-white/5 text-zinc-400 hover:bg-black/60"
                                                )}
                                            >
                                                {anim.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
