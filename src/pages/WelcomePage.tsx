import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useEditorStore } from '../stores/editor-store';
import { useAuthStore } from '../stores/auth-store';
import { gradients, cx } from '../styles/glassmorphism';
import { workspaceApi, getMediaUrl, type ProjectSummary } from '../services/api';
import { ProfileMenu } from '../components/common/ProfileMenu';
import { cn } from '../lib/utils';
import { PROJECT_TEMPLATES, type ProjectTemplate } from '../types';
import {
  Plus,
  Film,
  Clock,
  Search,
  MoreVertical,
  LayoutTemplate,
  FolderOpen,
  Sparkles,
  Youtube,
  Loader2,
  ChevronDown,
  ChevronUp,
  Upload,
  BookOpen,
  X,
  Check,
} from 'lucide-react';

export function WelcomePage() {
  const navigate = useNavigate();
  const createProject = useEditorStore((s) => s.createProject);
  const loadProjectFromData = useEditorStore((s) => s.loadProjectFromData);
  const user = useAuthStore((s) => s.user);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isOpening, setIsOpening] = useState(false);

  // New Project Modal State
  const [showNewProjectModal, setShowNewProjectModal] = useState(false);
  const [newProjectName, setNewProjectName] = useState('내 프로젝트');
  const [newProjectAspectRatio, setNewProjectAspectRatio] = useState<'9:16' | '16:9' | '1:1'>('9:16');
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);

  // Opening/Closing settings
  const [openingEnabled, setOpeningEnabled] = useState(false);
  const [openingDuration, setOpeningDuration] = useState(3);
  const [openingLogoFile, setOpeningLogoFile] = useState<File | null>(null);
  const [openingLogoPreview, setOpeningLogoPreview] = useState<string | null>(null);

  const [closingEnabled, setClosingEnabled] = useState(false);
  const [closingDuration, setClosingDuration] = useState(2);
  const [closingLogoFile, setClosingLogoFile] = useState<File | null>(null);
  const [closingLogoPreview, setClosingLogoPreview] = useState<string | null>(null);

  // Template Modal State
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<ProjectTemplate | null>(null);
  const [templateProjectName, setTemplateProjectName] = useState('');

  useEffect(() => {
    const fetchProjects = async () => {
      try {
        const data = await workspaceApi.listProjects();
        setProjects(data.projects);
      } catch (error) {
        console.error('Failed to fetch projects:', error);
      } finally {
        setIsLoading(false);
      }
    };
    fetchProjects();
  }, []);

  // Handle logo file selection
  const handleLogoFileSelect = useCallback((type: 'opening' | 'closing', file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      if (type === 'opening') {
        setOpeningLogoFile(file);
        setOpeningLogoPreview(dataUrl);
      } else {
        setClosingLogoFile(file);
        setClosingLogoPreview(dataUrl);
      }
    };
    reader.readAsDataURL(file);
  }, []);

  // Open new project modal
  const handleOpenNewProjectModal = () => {
    setNewProjectName('내 프로젝트');
    setNewProjectAspectRatio('9:16');
    setShowAdvancedSettings(false);
    setOpeningEnabled(false);
    setOpeningDuration(3);
    setOpeningLogoFile(null);
    setOpeningLogoPreview(null);
    setClosingEnabled(false);
    setClosingDuration(2);
    setClosingLogoFile(null);
    setClosingLogoPreview(null);
    setShowNewProjectModal(true);
  };

  // Create new project with settings
  const handleCreateNewProject = () => {
    const openingConfig = {
      enabled: openingEnabled,
      duration: openingDuration,
      title: newProjectName,
      logoSrc: openingLogoPreview || undefined,
    };

    const closingConfig = {
      enabled: closingEnabled,
      duration: closingDuration,
      title: newProjectName,
      logoSrc: closingLogoPreview || undefined,
    };

    createProject(
      newProjectName || '내 프로젝트',
      newProjectAspectRatio,
      '1080p',
      openingConfig,
      closingConfig
    );

    setShowNewProjectModal(false);
    navigate('/editor');
  };

  // Open template modal
  const handleOpenTemplateModal = () => {
    setSelectedTemplate(null);
    setTemplateProjectName('');
    setShowTemplateModal(true);
  };

  // Create project from template
  const handleCreateFromTemplate = () => {
    if (!selectedTemplate) return;

    const projectName = templateProjectName.trim() || `${selectedTemplate.name} 프로젝트`;

    // Apply template settings with template ID
    createProject(
      projectName,
      selectedTemplate.aspectRatio,
      selectedTemplate.resolution,
      {
        ...selectedTemplate.opening,
        title: projectName,
      },
      {
        ...selectedTemplate.closing,
        title: projectName,
      },
      selectedTemplate.id as 'encyclopedia' | 'blank' | null // Pass template ID
    );

    setShowTemplateModal(false);
    navigate('/editor');
  };

  const handleOpenProject = async (jobId: string) => {
    setIsOpening(true);
    try {
      // 1. 프로젝트 상세 데이터 가져오기 (workspaceApi 사용)
      const data = await workspaceApi.getProject(jobId);

      // 2. 에디터 스토어에 데이터 로드
      loadProjectFromData(data);

      // 3. 에디터 페이지로 이동
      navigate('/editor');
    } catch (error) {
      console.error('Failed to open project:', error);
      alert("프로젝트 데이터를 불러올 수 없습니다. 다시 시도해주세요.");
    } finally {
      setIsOpening(false);
    }
  };

  return (
    <div className={cx("min-h-screen text-white font-sans selection:bg-violet-500/30", gradients.bgPrimary)}>

      {/* Loading Overlay */}
      {isOpening && (
        <div className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-sm flex items-center justify-center flex-col gap-4">
          <Loader2 className="w-10 h-10 text-violet-500 animate-spin" />
          <p className="text-white font-medium">프로젝트 불러오는 중...</p>
        </div>
      )}

      {/* 상단 네비게이션 바 */}
      <nav className="h-16 border-b border-white/5 bg-[#09090b]/80 backdrop-blur-md flex items-center justify-between px-8 sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-gradient-to-br from-violet-600 to-indigo-600 rounded-lg flex items-center justify-center shadow-lg shadow-violet-500/20">
            <Film className="w-5 h-5 text-white" />
          </div>
          <span className="font-bold text-xl tracking-tight text-white">Make<span className="text-violet-400">Shorts</span></span>
        </div>

        <div className="flex items-center gap-4">
          <div className="relative group hidden md:block">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 group-focus-within:text-violet-400 transition-colors" />
            <input
              type="text"
              placeholder="프로젝트 검색..."
              className="bg-[#18181b] border border-white/10 rounded-full py-2 pl-10 pr-4 text-sm w-72 focus:outline-none focus:border-violet-500/50 focus:bg-[#27272a] transition-all text-zinc-300 placeholder:text-zinc-600"
            />
          </div>
          <ProfileMenu />
        </div>
      </nav>

      <main className="max-w-[1400px] mx-auto p-8 pt-12">

        {/* 히어로 섹션 */}
        <div className="mb-12">
          <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-white to-zinc-400 mb-2">
            안녕하세요, {user?.name || '크리에이터'}님!
          </h1>
          <p className="text-zinc-500">
            오늘은 어떤 영상을 만들어볼까요?
          </p>
        </div>

        {/* AI 도구 카드 (빠른 시작) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-16">
          {/* 주요 기능: Topic to Shorts */}
          <div
            onClick={handleOpenNewProjectModal}
            className="group relative h-52 rounded-2xl bg-gradient-to-br from-violet-900/40 to-indigo-900/40 border border-violet-500/20 p-8 hover:border-violet-500/50 hover:from-violet-900/60 hover:to-indigo-900/60 transition-all cursor-pointer overflow-hidden shadow-xl"
          >
            <div className="absolute top-0 right-0 p-8 opacity-10 group-hover:opacity-20 transition-opacity transform group-hover:scale-110 duration-500">
              <Sparkles className="w-32 h-32 text-violet-400" />
            </div>

            <div className="relative z-10 flex flex-col h-full justify-between">
              <div>
                <div className="w-fit px-2 py-0.5 rounded text-[10px] font-bold bg-violet-500 text-white mb-3 shadow-lg shadow-violet-500/30">
                  NEW
                </div>
                <h3 className="text-2xl font-bold text-white mb-2 group-hover:text-violet-100 transition-colors">AI 쇼츠 생성</h3>
                <p className="text-sm text-violet-200/70 leading-relaxed">
                  주제만 입력하세요. 대본 작성부터<br />영상 편집까지 AI가 1분 만에 완성합니다.
                </p>
              </div>
              <div className="flex items-center gap-2 text-sm font-medium text-violet-300 group-hover:text-white transition-colors">
                지금 시작하기 <span className="text-lg">→</span>
              </div>
            </div>
          </div>

          {/* 서브 기능: URL to Video */}
          <div className="group relative h-52 rounded-2xl bg-[#18181b] border border-white/5 p-8 hover:border-emerald-500/30 hover:bg-[#1f1f22] transition-all cursor-pointer overflow-hidden">
            <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity">
              <Youtube className="w-32 h-32 text-emerald-500" />
            </div>

            <div className="relative z-10 flex flex-col h-full justify-between">
              <div>
                <div className="w-fit px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 mb-3">
                  REPURPOSE
                </div>
                <h3 className="text-xl font-bold text-white mb-2 group-hover:text-emerald-100 transition-colors">긴 영상을 숏폼으로</h3>
                <p className="text-sm text-zinc-500 leading-relaxed">
                  영상을 업로드하거나 URL을 붙여넣으세요.<br />AI가 하이라이트를 자동으로 추출합니다.
                </p>
              </div>
            </div>
          </div>

          {/* 서브 기능: 템플릿 */}
          <div
            onClick={handleOpenTemplateModal}
            className="group relative h-52 rounded-2xl bg-[#18181b] border border-white/5 p-8 hover:border-blue-500/30 hover:bg-[#1f1f22] transition-all cursor-pointer overflow-hidden"
          >
            <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity">
              <LayoutTemplate className="w-32 h-32 text-blue-500" />
            </div>

            <div className="relative z-10 flex flex-col h-full justify-between">
              <div>
                <div className="w-fit px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/10 text-blue-400 border border-blue-500/20 mb-3">
                  TEMPLATES
                </div>
                <h3 className="text-xl font-bold text-white mb-2 group-hover:text-blue-100 transition-colors">템플릿 사용하기</h3>
                <p className="text-sm text-zinc-500 leading-relaxed">
                  프리셋 템플릿으로<br />빠르게 제작하세요.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 내 프로젝트 섹션 */}
        <div className="mb-8 flex items-center justify-between">
          <h2 className="text-xl font-bold text-white/90">내 프로젝트</h2>
          <div className="flex gap-3">
            <button
              onClick={() => document.getElementById('project-import')?.click()}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#27272a] hover:bg-[#3f3f46] text-sm font-medium border border-white/5 transition-colors text-zinc-300 hover:text-white"
            >
              <FolderOpen className="w-4 h-4" />
              불러오기
            </button>
            <input type="file" id="project-import" className="hidden" accept=".json" />

            <button
              onClick={handleOpenNewProjectModal}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-white text-black hover:bg-zinc-200 text-sm font-bold shadow-lg shadow-white/5 transition-colors"
            >
              <Plus className="w-4 h-4" />
              새 프로젝트
            </button>
          </div>
        </div>

        {/* 프로젝트 목록 그리드 */}
        {isLoading ? (
          <div className="flex h-64 items-center justify-center">
            <Loader2 className="w-8 h-8 text-violet-500 animate-spin" />
          </div>
        ) : projects.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {projects.map((project) => (
              <div
                key={project.job_id}
                onClick={() => handleOpenProject(project.job_id)}
                className="group bg-[#18181b] border border-white/5 rounded-xl overflow-hidden hover:border-white/20 transition-all cursor-pointer hover:shadow-2xl hover:shadow-black/50 hover:-translate-y-1"
              >
                {/* Thumbnail Area */}
                <div className="aspect-video bg-zinc-800 relative group-hover:bg-zinc-700 transition-colors flex items-center justify-center overflow-hidden">
                  {project.thumbnail_url ? (
                    <img
                      src={getMediaUrl(project.thumbnail_url)}
                      alt={project.title}
                      className="w-full h-full object-cover opacity-70 group-hover:opacity-100 transition-opacity"
                    />
                  ) : (
                    <>
                      <div className="absolute inset-0 opacity-10 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-white to-transparent" />
                      <Film className="w-8 h-8 text-zinc-600 group-hover:text-white/50 transition-colors relative z-10" />
                    </>
                  )}

                  {/* Duration Badge */}
                  <div className="absolute top-3 right-3 bg-black/70 backdrop-blur-sm text-[10px] font-mono px-2 py-0.5 rounded text-white/90 font-medium z-10">
                    {`${Math.floor(project.duration)}s`}
                  </div>
                </div>

                {/* Info Area */}
                <div className="p-4">
                  <div className="flex items-start justify-between mb-2">
                    <h3 className="font-semibold text-zinc-200 truncate pr-2 group-hover:text-white transition-colors">
                      {project.title}
                    </h3>
                    <button className="text-zinc-500 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity">
                      <MoreVertical className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-zinc-500">
                    <span className="flex items-center gap-1.5"><Clock className="w-3 h-3" /> {project.created_at?.split('T')[0] || ''}</span>
                    <span className="w-0.5 h-0.5 rounded-full bg-zinc-600" />
                    <span>{project.aspect_ratio}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex h-64 flex-col items-center justify-center gap-4 border border-dashed border-white/10 rounded-xl bg-white/5">
            <Film className="w-12 h-12 text-zinc-700" />
            <div className="text-center">
              <p className="text-zinc-400 font-medium">아직 생성된 프로젝트가 없습니다.</p>
              <p className="text-zinc-600 text-sm mt-1">새 프로젝트를 만들어 AI 쇼츠를 제작해보세요!</p>
            </div>
            <button
              onClick={handleOpenNewProjectModal}
              className="mt-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium transition-colors"
            >
              지금 만들기
            </button>
          </div>
        )}

      </main>

      {/* New Project Modal */}
      {showNewProjectModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setShowNewProjectModal(false)}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="relative bg-[#18181b] border border-white/10 rounded-2xl p-8 w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <h2 className="text-xl font-bold text-white mb-6">새 프로젝트</h2>

            <div className="space-y-5">
              {/* Name */}
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-2">
                  프로젝트 이름 <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="프로젝트 이름을 입력하세요"
                  className="w-full bg-[#27272a] border border-white/10 rounded-xl py-3 px-4 text-white placeholder:text-zinc-600 focus:outline-none focus:border-violet-500/50"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreateNewProject();
                  }}
                />
              </div>

              {/* Aspect Ratio */}
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-2">화면 비율</label>
                <div className="grid grid-cols-3 gap-3">
                  {(['9:16', '16:9', '1:1'] as const).map((ratio) => (
                    <button
                      key={ratio}
                      onClick={() => setNewProjectAspectRatio(ratio)}
                      className={cn(
                        'py-3 rounded-xl border transition-all',
                        newProjectAspectRatio === ratio
                          ? 'bg-violet-500/20 border-violet-500/50 text-violet-300'
                          : 'bg-[#27272a] border-white/10 text-zinc-400 hover:border-white/20'
                      )}
                    >
                      <div className="font-medium">{ratio}</div>
                      <div className="text-xs mt-1 text-zinc-500">
                        {ratio === '9:16' ? '쇼츠' : ratio === '16:9' ? '와이드' : '정사각형'}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Advanced Settings Toggle */}
              <button
                onClick={() => setShowAdvancedSettings(!showAdvancedSettings)}
                className="w-full flex items-center justify-between py-2 px-3 bg-[#27272a] border border-white/10 rounded-xl text-zinc-400 hover:border-white/20 transition-colors"
              >
                <span className="text-sm font-medium">오프닝/클로징 설정</span>
                {showAdvancedSettings ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {/* Opening/Closing Settings */}
              {showAdvancedSettings && (
                <div className="space-y-4 p-4 bg-[#1f1f23] rounded-xl border border-white/5">
                  {/* Opening Scene */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-sm font-medium text-zinc-300">오프닝 씬</label>
                      <button
                        onClick={() => setOpeningEnabled(!openingEnabled)}
                        className={cn(
                          'w-10 h-5 rounded-full transition-colors relative',
                          openingEnabled ? 'bg-violet-600' : 'bg-zinc-700'
                        )}
                      >
                        <div
                          className={cn(
                            'absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform',
                            openingEnabled ? 'translate-x-5' : 'translate-x-0.5'
                          )}
                        />
                      </button>
                    </div>
                    {openingEnabled && (
                      <div className="space-y-3 pl-2 border-l-2 border-violet-500/30">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-zinc-500 w-16">길이</span>
                          <input
                            type="number"
                            min={1}
                            max={10}
                            value={openingDuration}
                            onChange={(e) => setOpeningDuration(Math.max(1, Math.min(10, parseInt(e.target.value) || 3)))}
                            className="flex-1 bg-[#27272a] border border-white/10 rounded-lg py-1.5 px-2 text-sm text-white focus:outline-none focus:border-violet-500/50"
                          />
                          <span className="text-xs text-zinc-500">초</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-zinc-500 w-16">로고</span>
                          <label className="flex-1 flex items-center gap-2 cursor-pointer">
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) handleLogoFileSelect('opening', file);
                              }}
                            />
                            {openingLogoPreview ? (
                              <div className="flex items-center gap-2 bg-[#27272a] border border-white/10 rounded-lg py-1.5 px-3 flex-1">
                                <img src={openingLogoPreview} alt="Logo" className="w-6 h-6 object-contain rounded" />
                                <span className="text-xs text-zinc-400 truncate">{openingLogoFile?.name}</span>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2 bg-[#27272a] border border-white/10 rounded-lg py-1.5 px-3 text-zinc-500 hover:border-violet-500/30 transition-colors flex-1">
                                <Upload className="w-4 h-4" />
                                <span className="text-xs">이미지 업로드</span>
                              </div>
                            )}
                          </label>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Closing Scene */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-sm font-medium text-zinc-300">클로징 씬</label>
                      <button
                        onClick={() => setClosingEnabled(!closingEnabled)}
                        className={cn(
                          'w-10 h-5 rounded-full transition-colors relative',
                          closingEnabled ? 'bg-violet-600' : 'bg-zinc-700'
                        )}
                      >
                        <div
                          className={cn(
                            'absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform',
                            closingEnabled ? 'translate-x-5' : 'translate-x-0.5'
                          )}
                        />
                      </button>
                    </div>
                    {closingEnabled && (
                      <div className="space-y-3 pl-2 border-l-2 border-violet-500/30">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-zinc-500 w-16">길이</span>
                          <input
                            type="number"
                            min={1}
                            max={10}
                            value={closingDuration}
                            onChange={(e) => setClosingDuration(Math.max(1, Math.min(10, parseInt(e.target.value) || 2)))}
                            className="flex-1 bg-[#27272a] border border-white/10 rounded-lg py-1.5 px-2 text-sm text-white focus:outline-none focus:border-violet-500/50"
                          />
                          <span className="text-xs text-zinc-500">초</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-zinc-500 w-16">로고</span>
                          <label className="flex-1 flex items-center gap-2 cursor-pointer">
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) handleLogoFileSelect('closing', file);
                              }}
                            />
                            {closingLogoPreview ? (
                              <div className="flex items-center gap-2 bg-[#27272a] border border-white/10 rounded-lg py-1.5 px-3 flex-1">
                                <img src={closingLogoPreview} alt="Logo" className="w-6 h-6 object-contain rounded" />
                                <span className="text-xs text-zinc-400 truncate">{closingLogoFile?.name}</span>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2 bg-[#27272a] border border-white/10 rounded-lg py-1.5 px-3 text-zinc-500 hover:border-violet-500/30 transition-colors flex-1">
                                <Upload className="w-4 h-4" />
                                <span className="text-xs">이미지 업로드</span>
                              </div>
                            )}
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="flex gap-3 mt-8">
              <button
                onClick={() => setShowNewProjectModal(false)}
                className="flex-1 py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white font-medium transition-colors"
              >
                취소
              </button>
              <button
                onClick={handleCreateNewProject}
                className="flex-1 py-3 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-semibold transition-all"
              >
                만들기
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Template Selection Modal */}
      {showTemplateModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setShowTemplateModal(false)}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="relative bg-[#18181b] border border-white/10 rounded-2xl p-8 w-full max-w-2xl shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-white">템플릿 선택</h2>
              <button
                onClick={() => setShowTemplateModal(false)}
                className="p-2 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Template Grid */}
            <div className="grid grid-cols-2 gap-4 mb-6">
              {PROJECT_TEMPLATES.map((template) => (
                <div
                  key={template.id}
                  onClick={() => setSelectedTemplate(template)}
                  className={cn(
                    'relative p-4 rounded-xl border-2 cursor-pointer transition-all',
                    selectedTemplate?.id === template.id
                      ? 'border-blue-500 bg-blue-500/10'
                      : 'border-white/10 hover:border-white/30 bg-[#1f1f23]'
                  )}
                >
                  {selectedTemplate?.id === template.id && (
                    <div className="absolute top-3 right-3 w-6 h-6 rounded-full bg-blue-500 flex items-center justify-center">
                      <Check className="w-4 h-4 text-white" />
                    </div>
                  )}

                  <div className="flex items-start gap-3">
                    <div className={cn(
                      'w-12 h-12 rounded-xl flex items-center justify-center shrink-0',
                      template.id === 'encyclopedia' ? 'bg-emerald-500/20' : 'bg-zinc-700/50'
                    )}>
                      {template.id === 'encyclopedia' ? (
                        <BookOpen className="w-6 h-6 text-emerald-400" />
                      ) : (
                        <Film className="w-6 h-6 text-zinc-400" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold text-white mb-1">{template.name}</h3>
                      <p className="text-xs text-zinc-500 leading-relaxed">{template.description}</p>
                    </div>
                  </div>

                  {/* Template Details */}
                  <div className="mt-4 pt-3 border-t border-white/5 flex flex-wrap gap-2">
                    <span className="text-[10px] px-2 py-0.5 rounded bg-white/5 text-zinc-400">
                      {template.aspectRatio}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-white/5 text-zinc-400">
                      {template.resolution}
                    </span>
                    {template.opening.enabled && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400">
                        오프닝 {template.opening.duration}초
                      </span>
                    )}
                    {template.closing.enabled && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-blue-500/10 text-blue-400">
                        클로징 {template.closing.duration}초
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Project Name Input (shown when template selected) */}
            {selectedTemplate && (
              <div className="mb-6">
                <label className="block text-sm font-medium text-zinc-300 mb-2">
                  프로젝트 이름
                </label>
                <input
                  type="text"
                  value={templateProjectName}
                  onChange={(e) => setTemplateProjectName(e.target.value)}
                  placeholder={`${selectedTemplate.name} 프로젝트`}
                  className="w-full bg-[#27272a] border border-white/10 rounded-xl py-3 px-4 text-white placeholder:text-zinc-600 focus:outline-none focus:border-blue-500/50"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreateFromTemplate();
                  }}
                />
              </div>
            )}

            {/* Actions */}
            <div className="flex gap-3">
              <button
                onClick={() => setShowTemplateModal(false)}
                className="flex-1 py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white font-medium transition-colors"
              >
                취소
              </button>
              <button
                onClick={handleCreateFromTemplate}
                disabled={!selectedTemplate}
                className={cn(
                  'flex-1 py-3 rounded-xl font-semibold transition-all',
                  selectedTemplate
                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white'
                    : 'bg-zinc-700 text-zinc-500 cursor-not-allowed'
                )}
              >
                템플릿으로 시작
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
