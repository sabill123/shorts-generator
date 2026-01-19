/**
 * Workspaces Page
 *
 * Displays user's workspaces and allows creating new ones.
 * Each workspace contains multiple projects.
 */

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/auth-store';
import { gradients, cx } from '../styles/glassmorphism';
import {
  Film,
  Plus,
  Folder,
  Settings,
  LogOut,
  Search,
  Clock,
  Loader2,
  Palette,
  Trash2,
  ChevronRight,
} from 'lucide-react';
import { toast } from 'sonner';

const WORKSPACE_COLORS = [
  { name: 'violet', value: 'from-violet-500 to-purple-600' },
  { name: 'blue', value: 'from-blue-500 to-cyan-600' },
  { name: 'emerald', value: 'from-emerald-500 to-teal-600' },
  { name: 'orange', value: 'from-orange-500 to-amber-600' },
  { name: 'pink', value: 'from-pink-500 to-rose-600' },
  { name: 'slate', value: 'from-slate-500 to-zinc-600' },
];

export function WorkspacesPage() {
  const navigate = useNavigate();
  const {
    user,
    isAdmin,
    logout,
    workspaces,
    fetchWorkspaces,
    createWorkspace,
    deleteWorkspace,
    selectWorkspace,
    isLoading,
  } = useAuthStore();

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState('');
  const [newWorkspaceDescription, setNewWorkspaceDescription] = useState('');
  const [selectedColor, setSelectedColor] = useState(WORKSPACE_COLORS[0].value);
  const [searchQuery, setSearchQuery] = useState('');

  // Redirect if not authenticated
  useEffect(() => {
    if (!user) {
      navigate('/login');
    } else if (isAdmin) {
      // Admin goes directly to welcome page (existing flow)
      navigate('/');
    }
  }, [user, isAdmin, navigate]);

  // Fetch workspaces on mount
  useEffect(() => {
    if (user && !isAdmin) {
      fetchWorkspaces();
    }
  }, [user, isAdmin, fetchWorkspaces]);

  // Handle logout
  const handleLogout = () => {
    logout();
    toast.info('로그아웃되었습니다.');
    navigate('/login');
  };

  // Handle create workspace
  const handleCreateWorkspace = async () => {
    if (!newWorkspaceName.trim()) {
      toast.error('워크스페이스 이름을 입력해주세요.');
      return;
    }

    const workspace = await createWorkspace({
      name: newWorkspaceName.trim(),
      description: newWorkspaceDescription.trim() || undefined,
      color: selectedColor,
    });

    if (workspace) {
      toast.success('워크스페이스가 생성되었습니다!');
      setShowCreateModal(false);
      setNewWorkspaceName('');
      setNewWorkspaceDescription('');
      setSelectedColor(WORKSPACE_COLORS[0].value);
    }
  };

  // Handle open workspace
  const handleOpenWorkspace = (workspaceId: string) => {
    selectWorkspace(workspaceId);
    navigate(`/workspace/${workspaceId}`);
  };

  // Handle delete workspace
  const handleDeleteWorkspace = async (workspaceId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('정말로 이 워크스페이스를 삭제하시겠습니까? 모든 프로젝트가 함께 삭제됩니다.')) {
      return;
    }

    const success = await deleteWorkspace(workspaceId);
    if (success) {
      toast.success('워크스페이스가 삭제되었습니다.');
    } else {
      toast.error('워크스페이스 삭제에 실패했습니다.');
    }
  };

  // Filter workspaces by search query
  const filteredWorkspaces = workspaces.filter((w) =>
    w.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className={cx('min-h-screen text-white font-sans', gradients.bgPrimary)}>
      {/* Navigation Bar */}
      <nav className="h-16 border-b border-white/5 bg-[#09090b]/80 backdrop-blur-md flex items-center justify-between px-8 sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-gradient-to-br from-violet-600 to-indigo-600 rounded-lg flex items-center justify-center shadow-lg shadow-violet-500/20">
            <Film className="w-5 h-5 text-white" />
          </div>
          <span className="font-bold text-xl tracking-tight text-white">
            Make<span className="text-violet-400">Shorts</span>
          </span>
        </div>

        <div className="flex items-center gap-4">
          <div className="relative group">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="워크스페이스 검색..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-[#18181b] border border-white/10 rounded-full py-2 pl-10 pr-4 text-sm w-64 focus:outline-none focus:border-violet-500/50 text-zinc-300 placeholder:text-zinc-600"
            />
          </div>

          <button className="p-2.5 hover:bg-white/5 rounded-full text-zinc-400 hover:text-white transition-colors">
            <Settings className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-3 pl-3 border-l border-white/10">
            <div className="text-right">
              <p className="text-sm font-medium text-white">{user?.name}</p>
              <p className="text-xs text-zinc-500">{user?.email}</p>
            </div>
            <button
              onClick={handleLogout}
              className="p-2 hover:bg-red-500/10 rounded-full text-zinc-400 hover:text-red-400 transition-colors"
              title="로그아웃"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </nav>

      <main className="max-w-6xl mx-auto p-8 pt-12">
        {/* Header */}
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-white">내 워크스페이스</h1>
            <p className="text-zinc-500 mt-1">프로젝트를 워크스페이스별로 관리하세요</p>
          </div>
          <button
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-semibold shadow-lg shadow-violet-500/25 transition-all"
          >
            <Plus className="w-5 h-5" />
            새 워크스페이스
          </button>
        </div>

        {/* Workspaces Grid */}
        {isLoading ? (
          <div className="flex h-64 items-center justify-center">
            <Loader2 className="w-8 h-8 text-violet-500 animate-spin" />
          </div>
        ) : filteredWorkspaces.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredWorkspaces.map((workspace) => (
              <div
                key={workspace.id}
                onClick={() => handleOpenWorkspace(workspace.id)}
                className="group bg-[#18181b] border border-white/5 rounded-xl overflow-hidden hover:border-white/20 transition-all cursor-pointer hover:shadow-2xl hover:shadow-black/50"
              >
                {/* Color Banner */}
                <div
                  className={`h-24 bg-gradient-to-r ${workspace.color || WORKSPACE_COLORS[0].value} relative`}
                >
                  <div className="absolute inset-0 bg-black/30" />
                  <div className="absolute bottom-4 left-4 flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center">
                      <Folder className="w-6 h-6 text-white" />
                    </div>
                  </div>
                  <button
                    onClick={(e) => handleDeleteWorkspace(workspace.id, e)}
                    className="absolute top-3 right-3 p-2 rounded-lg bg-black/30 hover:bg-red-500/50 opacity-0 group-hover:opacity-100 transition-all"
                  >
                    <Trash2 className="w-4 h-4 text-white" />
                  </button>
                </div>

                {/* Info */}
                <div className="p-5">
                  <div className="flex items-start justify-between mb-2">
                    <h3 className="font-semibold text-white text-lg group-hover:text-violet-300 transition-colors">
                      {workspace.name}
                    </h3>
                    <ChevronRight className="w-5 h-5 text-zinc-500 group-hover:text-violet-400 group-hover:translate-x-1 transition-all" />
                  </div>
                  {workspace.description && (
                    <p className="text-sm text-zinc-500 mb-4 line-clamp-2">
                      {workspace.description}
                    </p>
                  )}
                  <div className="flex items-center gap-4 text-xs text-zinc-500">
                    <span className="flex items-center gap-1.5">
                      <Film className="w-3.5 h-3.5" />
                      {workspace.projectCount}개 프로젝트
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      {new Date(workspace.updatedAt).toLocaleDateString('ko-KR')}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex h-64 flex-col items-center justify-center gap-4 border border-dashed border-white/10 rounded-xl bg-white/5">
            <Folder className="w-12 h-12 text-zinc-700" />
            <div className="text-center">
              <p className="text-zinc-400 font-medium">아직 워크스페이스가 없습니다</p>
              <p className="text-zinc-600 text-sm mt-1">
                새 워크스페이스를 만들어 프로젝트를 정리해보세요!
              </p>
            </div>
            <button
              onClick={() => setShowCreateModal(true)}
              className="mt-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium transition-colors"
            >
              워크스페이스 만들기
            </button>
          </div>
        )}
      </main>

      {/* Create Workspace Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setShowCreateModal(false)}
          />
          <div className="relative bg-[#18181b] border border-white/10 rounded-2xl p-8 w-full max-w-md shadow-2xl">
            <h2 className="text-xl font-bold text-white mb-6">새 워크스페이스</h2>

            <div className="space-y-5">
              {/* Name */}
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-2">
                  이름 <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={newWorkspaceName}
                  onChange={(e) => setNewWorkspaceName(e.target.value)}
                  placeholder="내 워크스페이스"
                  className="w-full bg-[#27272a] border border-white/10 rounded-xl py-3 px-4 text-white placeholder:text-zinc-600 focus:outline-none focus:border-violet-500/50"
                  autoFocus
                />
              </div>

              {/* Description */}
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-2">
                  설명 (선택)
                </label>
                <textarea
                  value={newWorkspaceDescription}
                  onChange={(e) => setNewWorkspaceDescription(e.target.value)}
                  placeholder="이 워크스페이스에 대한 간단한 설명..."
                  rows={3}
                  className="w-full bg-[#27272a] border border-white/10 rounded-xl py-3 px-4 text-white placeholder:text-zinc-600 focus:outline-none focus:border-violet-500/50 resize-none"
                />
              </div>

              {/* Color */}
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-2">
                  <Palette className="w-4 h-4 inline mr-1" />
                  테마 색상
                </label>
                <div className="flex gap-3">
                  {WORKSPACE_COLORS.map((color) => (
                    <button
                      key={color.name}
                      onClick={() => setSelectedColor(color.value)}
                      className={`w-10 h-10 rounded-full bg-gradient-to-r ${color.value} transition-all ${
                        selectedColor === color.value
                          ? 'ring-2 ring-white ring-offset-2 ring-offset-[#18181b] scale-110'
                          : 'hover:scale-105'
                      }`}
                    />
                  ))}
                </div>
              </div>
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
                onClick={handleCreateWorkspace}
                disabled={isLoading}
                className="flex-1 py-3 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-semibold transition-all disabled:opacity-50"
              >
                {isLoading ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : '만들기'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
