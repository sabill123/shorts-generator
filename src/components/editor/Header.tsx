/**
 * Header - 상단 헤더 바
 *
 * 기능:
 * - 로고 & 앱 이름
 * - 메뉴 바 (File, Edit, View)
 * - 프로젝트 이름 표시
 * - Undo/Redo 버튼
 * - Export 버튼
 */

import { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Film,
  Save,
  FolderOpen,
  Download,
  Undo2,
  Redo2,
  Keyboard,
  ZoomIn,
  ZoomOut,
  Maximize2,
  X,
  FilePlus,
  Upload,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useEditorStore } from '../../stores/editor-store';
import { cn } from '../../lib/utils';
import { toast } from 'sonner';
import { saveProject, loadProject } from '../../services/project';

export function Header() {
  const navigate = useNavigate();
  const project = useEditorStore((s) => s.project);
  const isDirty = useEditorStore((s) => s.isDirty);
  const canUndo = useEditorStore((s) => s.canUndo());
  const canRedo = useEditorStore((s) => s.canRedo());
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const setActivePanel = useEditorStore((s) => s.setActivePanel);
  const zoomIn = useEditorStore((s) => s.zoomIn);
  const zoomOut = useEditorStore((s) => s.zoomOut);
  const zoomToFit = useEditorStore((s) => s.zoomToFit);
  const createProject = useEditorStore((s) => s.createProject);

  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showNewProjectModal, setShowNewProjectModal] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectAspectRatio, setNewProjectAspectRatio] = useState<'9:16' | '16:9' | '1:1'>('9:16');

  // Opening/Closing settings
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);
  const [openingEnabled, setOpeningEnabled] = useState(false);
  const [openingDuration, setOpeningDuration] = useState(3);
  const [openingLogoFile, setOpeningLogoFile] = useState<File | null>(null);
  const [openingLogoPreview, setOpeningLogoPreview] = useState<string | null>(null);
  const [closingEnabled, setClosingEnabled] = useState(false);
  const [closingDuration, setClosingDuration] = useState(2);
  const [closingLogoFile, setClosingLogoFile] = useState<File | null>(null);
  const [closingLogoPreview, setClosingLogoPreview] = useState<string | null>(null);

  const closeMenu = () => setActiveMenu(null);

  const handleSave = useCallback(async () => {
    if (!project) return;
    try {
      await saveProject(project);
      toast.success('프로젝트가 저장되었습니다');
    } catch {
      toast.error('저장 실패');
    }
    closeMenu();
  }, [project]);

  const handleOpen = useCallback(async () => {
    try {
      const result = await loadProject();
      if (result) {
        useEditorStore.getState().loadProject(result.project, result.path);
        toast.success('프로젝트를 불러왔습니다');
      }
    } catch {
      toast.error('불러오기 실패');
    }
    closeMenu();
  }, []);

  const handleExport = () => {
    setActivePanel('export');
    closeMenu();
  };

  const handleOpenNewProjectModal = useCallback(() => {
    if (isDirty) {
      const confirmed = window.confirm('저장되지 않은 변경사항이 있습니다. 새 프로젝트를 생성하시겠습니까?');
      if (!confirmed) {
        closeMenu();
        return;
      }
    }
    // Reset all new project settings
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
    setShowNewProjectModal(true);
    closeMenu();
  }, [isDirty]);

  // Handle logo file selection
  const handleLogoFileSelect = useCallback((type: 'opening' | 'closing', file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const preview = e.target?.result as string;
      if (type === 'opening') {
        setOpeningLogoFile(file);
        setOpeningLogoPreview(preview);
      } else {
        setClosingLogoFile(file);
        setClosingLogoPreview(preview);
      }
    };
    reader.readAsDataURL(file);
  }, []);

  const handleCreateNewProject = useCallback(async () => {
    const name = newProjectName.trim() || '제목 없는 프로젝트';

    // Upload logo files if provided and get URLs
    let openingLogoSrc: string | undefined;
    let closingLogoSrc: string | undefined;

    // TODO: Upload logo files to server and get URLs
    // For now, use preview URLs (will need backend support for actual upload)
    if (openingLogoFile && openingLogoPreview) {
      openingLogoSrc = openingLogoPreview; // Temporary: use base64 preview
    }
    if (closingLogoFile && closingLogoPreview) {
      closingLogoSrc = closingLogoPreview; // Temporary: use base64 preview
    }

    // Create project with opening/closing settings
    createProject(
      name,
      newProjectAspectRatio,
      '1080p',
      openingEnabled ? {
        enabled: true,
        duration: openingDuration,
        title: name,
        logoSrc: openingLogoSrc,
      } : undefined,
      closingEnabled ? {
        enabled: true,
        duration: closingDuration,
        title: name,
        logoSrc: closingLogoSrc,
      } : undefined
    );

    toast.success('새 프로젝트가 생성되었습니다');
    setShowNewProjectModal(false);
    setNewProjectName('');
  }, [
    newProjectName,
    newProjectAspectRatio,
    createProject,
    openingEnabled,
    openingDuration,
    openingLogoFile,
    openingLogoPreview,
    closingEnabled,
    closingDuration,
    closingLogoFile,
    closingLogoPreview,
  ]);

  return (
    <>
      <header className="h-10 flex items-center px-2 bg-[#0d0d0f] border-b border-white/5 relative z-50">
        {/* Logo */}
        <button
          onClick={() => navigate('/')}
          className="flex items-center gap-2 px-2 mr-2 hover:opacity-80 transition-opacity"
        >
          <div className="w-6 h-6 rounded bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center">
            <Film className="w-3.5 h-3.5 text-white" />
          </div>
          <span className="font-semibold text-[13px] text-white">Make Short</span>
        </button>

        {/* Divider */}
        <div className="w-px h-4 bg-white/10 mr-1" />

        {/* Menu Bar */}
        <div className="flex items-center">
          <MenuButton
            label="File"
            isOpen={activeMenu === 'file'}
            onClick={() => setActiveMenu(activeMenu === 'file' ? null : 'file')}
          />
          <MenuButton
            label="Edit"
            isOpen={activeMenu === 'edit'}
            onClick={() => setActiveMenu(activeMenu === 'edit' ? null : 'edit')}
          />
          <MenuButton
            label="View"
            isOpen={activeMenu === 'view'}
            onClick={() => setActiveMenu(activeMenu === 'view' ? null : 'view')}
          />
        </div>

        {/* Dropdown Menus */}
        <AnimatePresence>
          {activeMenu && (
            <>
              <div className="fixed inset-0 z-[100]" onClick={closeMenu} />
              <motion.div
                initial={{ opacity: 0, y: 2 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 2 }}
                transition={{ duration: 0.1 }}
                className={cn(
                  'absolute top-full mt-0.5 z-[101]',
                  activeMenu === 'file' && 'left-[100px]',
                  activeMenu === 'edit' && 'left-[140px]',
                  activeMenu === 'view' && 'left-[180px]'
                )}
              >
                <div className="bg-[#1a1a1e] border border-white/10 rounded-lg shadow-2xl py-1 min-w-[200px]">
                  {activeMenu === 'file' && (
                    <>
                      <MenuItem icon={FilePlus} label="New Project" shortcut="⌘N" onClick={handleOpenNewProjectModal} />
                      <MenuItem icon={FolderOpen} label="Open Project" shortcut="⌘O" onClick={handleOpen} />
                      <MenuItem icon={Save} label="Save" shortcut="⌘S" onClick={handleSave} />
                      <MenuDivider />
                      <MenuItem icon={Download} label="Export Video" shortcut="⌘E" onClick={handleExport} />
                    </>
                  )}
                  {activeMenu === 'edit' && (
                    <>
                      <MenuItem icon={Undo2} label="Undo" shortcut="⌘Z" onClick={() => { undo(); closeMenu(); }} disabled={!canUndo} />
                      <MenuItem icon={Redo2} label="Redo" shortcut="⇧⌘Z" onClick={() => { redo(); closeMenu(); }} disabled={!canRedo} />
                      <MenuDivider />
                      <MenuItem icon={Keyboard} label="Keyboard Shortcuts" shortcut="?" onClick={() => { setShowShortcuts(true); closeMenu(); }} />
                    </>
                  )}
                  {activeMenu === 'view' && (
                    <>
                      <MenuItem icon={ZoomIn} label="Zoom In" shortcut="⌘=" onClick={() => { zoomIn(); closeMenu(); }} />
                      <MenuItem icon={ZoomOut} label="Zoom Out" shortcut="⌘-" onClick={() => { zoomOut(); closeMenu(); }} />
                      <MenuItem icon={Maximize2} label="Fit to Window" shortcut="⌘0" onClick={() => { zoomToFit(); closeMenu(); }} />
                    </>
                  )}
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>

        {/* Center - Project Name & Aspect Ratio */}
        <div className="flex-1 flex justify-center">
          <div className="flex items-center gap-3">
            <span className="text-[13px] text-zinc-400">{project?.name}</span>
            {isDirty && (
              <span className="w-2 h-2 rounded-full bg-amber-500" title="Unsaved changes" />
            )}
            {/* Aspect Ratio Selector */}
            {project && (
              <AspectRatioSelector
                value={project.aspectRatio}
                onChange={(ratio) => useEditorStore.getState().setAspectRatio(ratio)}
              />
            )}
          </div>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-1">
          {/* Undo/Redo */}
          <div className="flex items-center gap-0.5 mr-2">
            <IconButton
              icon={Undo2}
              onClick={undo}
              disabled={!canUndo}
              title="Undo (⌘Z)"
            />
            <IconButton
              icon={Redo2}
              onClick={redo}
              disabled={!canRedo}
              title="Redo (⇧⌘Z)"
            />
          </div>

          {/* Export Button */}
          <button
            onClick={handleExport}
            className="h-7 px-3 bg-violet-600 hover:bg-violet-500 rounded text-[12px] font-medium text-white transition-colors"
          >
            Export
          </button>
        </div>
      </header>

      {/* Keyboard Shortcuts Modal */}
      <ShortcutsModal isOpen={showShortcuts} onClose={() => setShowShortcuts(false)} />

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
                  프로젝트 이름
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
    </>
  );
}

// ============================================
// Sub Components
// ============================================

function MenuButton({ label, isOpen, onClick }: { label: string; isOpen: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'px-2.5 py-1 text-[12px] rounded transition-colors',
        isOpen ? 'bg-white/10 text-white' : 'text-zinc-400 hover:text-white hover:bg-white/5'
      )}
    >
      {label}
    </button>
  );
}

function MenuItem({
  icon: Icon,
  label,
  shortcut,
  onClick,
  disabled,
}: {
  icon: React.ElementType;
  label: string;
  shortcut?: string;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'w-full flex items-center gap-3 px-3 py-1.5 text-[12px] transition-colors',
        disabled ? 'text-zinc-600 cursor-not-allowed' : 'text-zinc-300 hover:bg-white/5 hover:text-white'
      )}
    >
      <Icon className={cn('w-4 h-4', disabled ? 'text-zinc-700' : 'text-zinc-500')} />
      <span className="flex-1 text-left">{label}</span>
      {shortcut && (
        <span className={cn('text-[11px]', disabled ? 'text-zinc-700' : 'text-zinc-500')}>
          {shortcut}
        </span>
      )}
    </button>
  );
}

function MenuDivider() {
  return <div className="h-px bg-white/10 my-1 mx-2" />;
}

function IconButton({
  icon: Icon,
  onClick,
  disabled,
  title,
}: {
  icon: React.ElementType;
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        'w-7 h-7 flex items-center justify-center rounded transition-colors',
        disabled ? 'text-zinc-600 cursor-not-allowed' : 'text-zinc-400 hover:text-white hover:bg-white/5'
      )}
    >
      <Icon className="w-4 h-4" />
    </button>
  );
}

function ShortcutsModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  if (!isOpen) return null;

  const shortcuts = [
    { category: 'Playback', items: [
      { label: 'Play / Pause', shortcut: 'Space' },
      { label: 'Step Forward', shortcut: '→' },
      { label: 'Step Backward', shortcut: '←' },
      { label: 'Go to Start', shortcut: 'Home' },
      { label: 'Go to End', shortcut: 'End' },
    ]},
    { category: 'Editing', items: [
      { label: 'Undo', shortcut: '⌘Z' },
      { label: 'Redo', shortcut: '⇧⌘Z' },
      { label: 'Delete Clip', shortcut: 'Delete' },
      { label: 'Split Clip', shortcut: '⌘B' },
      { label: 'Select All', shortcut: '⌘A' },
    ]},
    { category: 'View', items: [
      { label: 'Zoom In', shortcut: '⌘=' },
      { label: 'Zoom Out', shortcut: '⌘-' },
      { label: 'Fit to Window', shortcut: '⌘0' },
    ]},
    { category: 'Tools', items: [
      { label: 'Select Tool', shortcut: 'V' },
      { label: 'Cut Tool', shortcut: 'C' },
      { label: 'Text Tool', shortcut: 'T' },
    ]},
  ];

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[200] flex items-center justify-center"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          className="w-[500px] max-h-[70vh] bg-[#1a1a1e] border border-white/10 rounded-xl shadow-2xl overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
            <h2 className="text-[15px] font-semibold text-white">Keyboard Shortcuts</h2>
            <button
              onClick={onClose}
              className="w-7 h-7 flex items-center justify-center rounded text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Content */}
          <div className="p-5 overflow-y-auto max-h-[55vh] space-y-5">
            {shortcuts.map((section) => (
              <div key={section.category}>
                <h3 className="text-[11px] text-zinc-500 uppercase tracking-wider font-medium mb-2">
                  {section.category}
                </h3>
                <div className="space-y-0.5">
                  {section.items.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between py-1.5 px-2 rounded hover:bg-white/5"
                    >
                      <span className="text-[13px] text-zinc-300">{item.label}</span>
                      <kbd className="px-2 py-0.5 text-[11px] text-zinc-400 bg-white/5 border border-white/10 rounded">
                        {item.shortcut}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

// Aspect Ratio Selector Component
function AspectRatioSelector({
  value,
  onChange,
}: {
  value: string;
  onChange: (ratio: '9:16' | '16:9' | '1:1' | '4:5') => void;
}) {
  const [isOpen, setIsOpen] = useState(false);

  const ratioOptions = [
    { value: '9:16', label: '9:16', desc: '숏츠/릴스' },
    { value: '16:9', label: '16:9', desc: '유튜브' },
    { value: '1:1', label: '1:1', desc: '정사각형' },
    { value: '4:5', label: '4:5', desc: '인스타그램' },
  ] as const;

  const currentRatio = ratioOptions.find(r => r.value === value) || ratioOptions[0];

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1.5 px-2 py-1 rounded bg-white/5 border border-white/10 hover:border-white/20 transition-colors"
      >
        <span className="text-[11px] font-medium text-violet-400">{currentRatio.label}</span>
        <ChevronDown className={cn(
          "w-3 h-3 text-zinc-500 transition-transform",
          isOpen && "rotate-180"
        )} />
      </button>

      <AnimatePresence>
        {isOpen && (
          <>
            <div className="fixed inset-0 z-[100]" onClick={() => setIsOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.1 }}
              className="absolute top-full mt-1 left-0 z-[101] bg-[#1a1a1e] border border-white/10 rounded-lg shadow-2xl py-1 min-w-[140px]"
            >
              {ratioOptions.map((option) => (
                <button
                  key={option.value}
                  onClick={() => {
                    onChange(option.value);
                    setIsOpen(false);
                  }}
                  className={cn(
                    'w-full flex items-center justify-between px-3 py-2 text-left transition-colors',
                    value === option.value
                      ? 'bg-violet-500/10 text-violet-300'
                      : 'text-zinc-400 hover:bg-white/5 hover:text-white'
                  )}
                >
                  <div>
                    <div className="text-[12px] font-medium">{option.label}</div>
                    <div className="text-[10px] text-zinc-500">{option.desc}</div>
                  </div>
                  {value === option.value && (
                    <div className="w-1.5 h-1.5 rounded-full bg-violet-500" />
                  )}
                </button>
              ))}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
