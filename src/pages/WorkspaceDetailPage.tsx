/**
 * Workspace Detail Page
 *
 * Displays projects within a workspace and allows creating new projects.
 */

import { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuthStore } from '../stores/auth-store';
import { useEditorStore } from '../stores/editor-store';
import { gradients, cx } from '../styles/glassmorphism';
import { cn } from '../lib/utils';
import { PROJECT_TEMPLATES, type ProjectTemplate } from '../types';
import {
  Film,
  Plus,
  ArrowLeft,
  MoreVertical,
  Settings,
  Search,
  Clock,
  Loader2,
  Sparkles,
  FolderOpen,
  ChevronDown,
  ChevronUp,
  Upload,
  LayoutTemplate,
  BookOpen,
  X,
  Check,
} from 'lucide-react';
import { toast } from 'sonner';

export function WorkspaceDetailPage() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const navigate = useNavigate();

  const {
    user,
    isAdmin,
    currentWorkspace,
    workspaces,
    selectWorkspace,
    workspaceProjects,
    fetchWorkspaceProjects,
    createWorkspaceProject,
    isLoading,
  } = useAuthStore();

  const createEditorProject = useEditorStore((s) => s.createProject);

  const [searchQuery, setSearchQuery] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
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

  // Redirect if not authenticated
  useEffect(() => {
    if (!user) {
      navigate('/login');
    } else if (isAdmin) {
      navigate('/');
    }
  }, [user, isAdmin, navigate]);

  // Select workspace and fetch projects
  useEffect(() => {
    if (workspaceId && !currentWorkspace) {
      selectWorkspace(workspaceId);
    }
  }, [workspaceId, currentWorkspace, selectWorkspace]);

  useEffect(() => {
    if (workspaceId) {
      fetchWorkspaceProjects(workspaceId);
    }
  }, [workspaceId, fetchWorkspaceProjects]);

  // Get current workspace
  const workspace = currentWorkspace || workspaces.find((w) => w.id === workspaceId);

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

  // Open create modal with reset state
  const handleOpenCreateModal = () => {
    setNewProjectName('');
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
    setShowCreateModal(true);
  };

  // Handle create project
  const handleCreateProject = async () => {
    if (!newProjectName.trim()) {
      toast.error('프로젝트 이름을 입력해주세요.');
      return;
    }

    if (!workspaceId) {
      toast.error('워크스페이스 ID가 없습니다.');
      return;
    }

    // Create project in backend (S3)
    const createdProject = await createWorkspaceProject(
      workspaceId,
      newProjectName.trim(),
      newProjectAspectRatio
    );

    if (!createdProject) {
      toast.error('프로젝트 생성에 실패했습니다.');
      return;
    }

    // Build opening/closing config
    const openingConfig = {
      enabled: openingEnabled,
      duration: openingDuration,
      title: newProjectName.trim(),
      logoSrc: openingLogoPreview || undefined,
    };

    const closingConfig = {
      enabled: closingEnabled,
      duration: closingDuration,
      title: newProjectName.trim(),
      logoSrc: closingLogoPreview || undefined,
    };

    // Also create in editor store for immediate editing with opening/closing config
    createEditorProject(newProjectName.trim(), newProjectAspectRatio, '1080p', openingConfig, closingConfig);

    // Navigate to editor with workspace context
    toast.success('프로젝트가 생성되었습니다!');
    setShowCreateModal(false);
    navigate(`/editor/${createdProject.id}`);
  };

  // Open template modal
  const handleOpenTemplateModal = () => {
    setSelectedTemplate(null);
    setTemplateProjectName('');
    setShowTemplateModal(true);
  };

  // Create project from template
  const handleCreateFromTemplate = async () => {
    if (!selectedTemplate || !workspaceId) return;

    const projectName = templateProjectName.trim() || `${selectedTemplate.name} 프로젝트`;

    // Create project in backend (S3)
    const createdProject = await createWorkspaceProject(
      workspaceId,
      projectName,
      selectedTemplate.aspectRatio
    );

    if (!createdProject) {
      toast.error('프로젝트 생성에 실패했습니다.');
      return;
    }

    // Apply template settings with template ID
    createEditorProject(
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

    toast.success('프로젝트가 생성되었습니다!');
    setShowTemplateModal(false);
    navigate(`/editor/${createdProject.id}`);
  };

  // Handle open project
  const handleOpenProject = (projectId: string) => {
    // TODO: Load project data and navigate
    navigate(`/editor/${projectId}`);
  };

  // Filter projects by search
  const filteredProjects = workspaceProjects.filter((p) =>
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  if (!workspace) {
    return (
      <div className={cx('min-h-screen flex items-center justify-center', gradients.bgPrimary)}>
        <Loader2 className="w-8 h-8 text-violet-500 animate-spin" />
      </div>
    );
  }

  return (
    <div className={cx('min-h-screen text-white font-sans', gradients.bgPrimary)}>
      {/* Navigation Bar */}
      <nav className="h-16 border-b border-white/5 bg-[#09090b]/80 backdrop-blur-md flex items-center justify-between px-8 sticky top-0 z-50">
        <div className="flex items-center gap-4">
          <button
            onClick={() => navigate('/workspaces')}
            className="p-2 hover:bg-white/5 rounded-lg text-zinc-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 bg-gradient-to-r ${workspace.color || 'from-violet-500 to-purple-600'} rounded-lg flex items-center justify-center`}
            >
              <FolderOpen className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="font-bold text-lg text-white">{workspace.name}</h1>
              {workspace.description && (
                <p className="text-xs text-zinc-500">{workspace.description}</p>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="프로젝트 검색..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-[#18181b] border border-white/10 rounded-full py-2 pl-10 pr-4 text-sm w-64 focus:outline-none focus:border-violet-500/50 text-zinc-300 placeholder:text-zinc-600"
            />
          </div>
          <button className="p-2.5 hover:bg-white/5 rounded-full text-zinc-400 hover:text-white transition-colors">
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </nav>

      <main className="max-w-6xl mx-auto p-8 pt-12">
        {/* Quick Actions */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
          {/* AI 쇼츠 생성 */}
          <div
            onClick={handleOpenCreateModal}
            className="group relative h-40 rounded-2xl bg-gradient-to-br from-violet-900/40 to-indigo-900/40 border border-violet-500/20 p-6 hover:border-violet-500/50 hover:from-violet-900/60 hover:to-indigo-900/60 transition-all cursor-pointer overflow-hidden"
          >
            <div className="absolute top-0 right-0 p-6 opacity-10 group-hover:opacity-20 transition-opacity">
              <Sparkles className="w-24 h-24 text-violet-400" />
            </div>
            <div className="relative z-10 flex flex-col h-full justify-between">
              <div>
                <div className="w-fit px-2 py-0.5 rounded text-[10px] font-bold bg-violet-500 text-white mb-2">
                  AI
                </div>
                <h3 className="text-xl font-bold text-white">AI 쇼츠 생성</h3>
                <p className="text-sm text-violet-200/70">주제만 입력하면 AI가 영상을 만들어줍니다</p>
              </div>
            </div>
          </div>

          {/* 템플릿 사용하기 */}
          <div
            onClick={handleOpenTemplateModal}
            className="group relative h-40 rounded-2xl bg-[#18181b] border border-white/5 p-6 hover:border-blue-500/30 hover:bg-[#1f1f22] transition-all cursor-pointer overflow-hidden"
          >
            <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity">
              <LayoutTemplate className="w-24 h-24 text-blue-500" />
            </div>
            <div className="relative z-10 flex flex-col h-full justify-between">
              <div>
                <div className="w-fit px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/10 text-blue-400 border border-blue-500/20 mb-2">
                  TEMPLATES
                </div>
                <h3 className="text-xl font-bold text-white">템플릿 사용하기</h3>
                <p className="text-sm text-zinc-500">프리셋 템플릿으로 빠르게 제작</p>
              </div>
            </div>
          </div>

          {/* 빈 프로젝트 */}
          <div
            onClick={handleOpenCreateModal}
            className="group relative h-40 rounded-2xl bg-[#18181b] border border-white/5 p-6 hover:border-white/20 transition-all cursor-pointer overflow-hidden"
          >
            <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity">
              <Film className="w-24 h-24 text-white" />
            </div>
            <div className="relative z-10 flex flex-col h-full justify-between">
              <div>
                <div className="w-fit px-2 py-0.5 rounded text-[10px] font-bold bg-white/10 text-zinc-400 border border-white/10 mb-2">
                  NEW
                </div>
                <h3 className="text-xl font-bold text-white">빈 프로젝트</h3>
                <p className="text-sm text-zinc-500">직접 영상을 편집해보세요</p>
              </div>
            </div>
          </div>
        </div>

        {/* Projects Header */}
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">프로젝트 ({filteredProjects.length})</h2>
          <button
            onClick={handleOpenCreateModal}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-sm font-medium transition-colors"
          >
            <Plus className="w-4 h-4" />
            새 프로젝트
          </button>
        </div>

        {/* Projects Grid */}
        {isLoading ? (
          <div className="flex h-64 items-center justify-center">
            <Loader2 className="w-8 h-8 text-violet-500 animate-spin" />
          </div>
        ) : filteredProjects.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProjects.map((project) => (
              <div
                key={project.id}
                onClick={() => handleOpenProject(project.id)}
                className="group bg-[#18181b] border border-white/5 rounded-xl overflow-hidden hover:border-white/20 transition-all cursor-pointer hover:shadow-2xl hover:-translate-y-1"
              >
                {/* Thumbnail */}
                <div className="aspect-video bg-zinc-800 relative flex items-center justify-center">
                  {project.thumbnail ? (
                    <img
                      src={project.thumbnail}
                      alt={project.name}
                      className="w-full h-full object-cover opacity-70 group-hover:opacity-100 transition-opacity"
                    />
                  ) : (
                    <Film className="w-8 h-8 text-zinc-600 group-hover:text-zinc-500 transition-colors" />
                  )}

                  {/* Status Badge */}
                  <div
                    className={`absolute top-3 left-3 px-2 py-0.5 rounded text-[10px] font-bold ${
                      project.status === 'completed'
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : project.status === 'processing'
                        ? 'bg-yellow-500/20 text-yellow-400'
                        : 'bg-zinc-500/20 text-zinc-400'
                    }`}
                  >
                    {project.status === 'completed'
                      ? '완료'
                      : project.status === 'processing'
                      ? '처리중'
                      : '초안'}
                  </div>

                  {/* Duration */}
                  <div className="absolute bottom-3 right-3 bg-black/70 text-[10px] font-mono px-2 py-0.5 rounded text-white/90">
                    {Math.floor(project.duration)}s
                  </div>
                </div>

                {/* Info */}
                <div className="p-4">
                  <div className="flex items-start justify-between mb-2">
                    <h3 className="font-semibold text-zinc-200 truncate pr-2">{project.name}</h3>
                    <button
                      onClick={(e) => e.stopPropagation()}
                      className="text-zinc-500 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-zinc-500">
                    <span className="flex items-center gap-1.5">
                      <Clock className="w-3 h-3" />
                      {new Date(project.updatedAt).toLocaleDateString('ko-KR')}
                    </span>
                    <span>{project.aspectRatio}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex h-64 flex-col items-center justify-center gap-4 border border-dashed border-white/10 rounded-xl bg-white/5">
            <Film className="w-12 h-12 text-zinc-700" />
            <div className="text-center">
              <p className="text-zinc-400 font-medium">프로젝트가 없습니다</p>
              <p className="text-zinc-600 text-sm mt-1">새 프로젝트를 만들어보세요!</p>
            </div>
            <button
              onClick={handleOpenCreateModal}
              className="mt-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium transition-colors"
            >
              프로젝트 만들기
            </button>
          </div>
        )}
      </main>

      {/* Create Project Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setShowCreateModal(false)}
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
                  placeholder="내 프로젝트"
                  className="w-full bg-[#27272a] border border-white/10 rounded-xl py-3 px-4 text-white placeholder:text-zinc-600 focus:outline-none focus:border-violet-500/50"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreateProject();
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
                onClick={() => setShowCreateModal(false)}
                className="flex-1 py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white font-medium transition-colors"
              >
                취소
              </button>
              <button
                onClick={handleCreateProject}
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
