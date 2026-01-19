/**
 * Authentication Store
 *
 * Manages user authentication state and workspace/project data.
 * Supports two modes:
 * - Admin Mode: Access to all existing projects (projects/{job_id}/)
 * - User Mode: Access to user-specific workspaces and projects
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type {
  User,
  Workspace,
  WorkspaceProject,
  LoginRequest,
  SignupRequest,
  CreateWorkspaceRequest,
} from '../types/auth';

interface AuthStore {
  // Auth state
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isLoading: boolean;
  error: string | null;

  // Workspace state
  workspaces: Workspace[];
  currentWorkspace: Workspace | null;
  workspaceProjects: WorkspaceProject[];

  // Auth actions
  login: (request: LoginRequest) => Promise<boolean>;
  signup: (request: SignupRequest) => Promise<boolean>;
  loginAsAdmin: () => void;
  logout: () => void;
  clearError: () => void;

  // Workspace actions
  fetchWorkspaces: () => Promise<void>;
  createWorkspace: (request: CreateWorkspaceRequest) => Promise<Workspace | null>;
  selectWorkspace: (workspaceId: string) => void;
  deleteWorkspace: (workspaceId: string) => Promise<boolean>;

  // Project actions (within workspace)
  fetchWorkspaceProjects: (workspaceId: string) => Promise<void>;
  createWorkspaceProject: (workspaceId: string, name: string, aspectRatio: string) => Promise<WorkspaceProject | null>;
  deleteWorkspaceProject: (workspaceId: string, projectId: string) => Promise<boolean>;

  // Utility
  getStorageBasePath: () => string;
}

export const useAuthStore = create<AuthStore>()(
  persist(
    (set, get) => ({
      // Initial state
      user: null,
      token: null,
      isAuthenticated: false,
      isAdmin: false,
      isLoading: false,
      error: null,
      workspaces: [],
      currentWorkspace: null,
      workspaceProjects: [],

      // Login with email/password
      login: async (request: LoginRequest) => {
        set({ isLoading: true, error: null });

        try {
          // TODO: Replace with actual API call
          // For now, simulate login
          const response = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(request),
          });

          if (!response.ok) {
            throw new Error('로그인에 실패했습니다.');
          }

          const data = await response.json();

          set({
            user: data.user,
            token: data.token,
            isAuthenticated: true,
            isAdmin: data.user.role === 'admin',
            isLoading: false,
          });

          return true;
        } catch (error) {
          set({
            error: error instanceof Error ? error.message : '로그인 중 오류가 발생했습니다.',
            isLoading: false,
          });
          return false;
        }
      },

      // Signup
      signup: async (request: SignupRequest) => {
        set({ isLoading: true, error: null });

        try {
          // TODO: Replace with actual API call
          const response = await fetch('/api/auth/signup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(request),
          });

          if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.message || '회원가입에 실패했습니다.');
          }

          const data = await response.json();

          set({
            user: data.user,
            token: data.token,
            isAuthenticated: true,
            isAdmin: false,
            isLoading: false,
          });

          return true;
        } catch (error) {
          set({
            error: error instanceof Error ? error.message : '회원가입 중 오류가 발생했습니다.',
            isLoading: false,
          });
          return false;
        }
      },

      // Login as admin (uses existing S3 structure)
      loginAsAdmin: () => {
        const adminUser: User = {
          id: 'admin',
          email: 'admin@makeshorts.local',
          name: '관리자',
          role: 'admin',
          createdAt: new Date().toISOString(),
        };

        set({
          user: adminUser,
          token: 'admin-local-token',
          isAuthenticated: true,
          isAdmin: true,
          isLoading: false,
          error: null,
        });
      },

      // Logout
      logout: () => {
        set({
          user: null,
          token: null,
          isAuthenticated: false,
          isAdmin: false,
          workspaces: [],
          currentWorkspace: null,
          workspaceProjects: [],
          error: null,
        });
      },

      // Clear error
      clearError: () => set({ error: null }),

      // Fetch user's workspaces
      fetchWorkspaces: async () => {
        const { isAuthenticated, isAdmin, token } = get();
        if (!isAuthenticated || isAdmin) return;

        set({ isLoading: true });

        try {
          const response = await fetch('/api/auth/workspaces', {
            headers: {
              'Authorization': `Bearer ${token}`,
            },
          });
          if (!response.ok) throw new Error('워크스페이스를 불러올 수 없습니다.');

          const data = await response.json();
          set({ workspaces: data.workspaces, isLoading: false });
        } catch (error) {
          set({
            error: error instanceof Error ? error.message : '워크스페이스 로드 실패',
            isLoading: false,
          });
        }
      },

      // Create new workspace
      createWorkspace: async (request: CreateWorkspaceRequest) => {
        const { token, workspaces } = get();
        if (!token) return null;

        set({ isLoading: true });

        try {
          const response = await fetch('/api/auth/workspaces', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`,
            },
            body: JSON.stringify(request),
          });

          if (!response.ok) throw new Error('워크스페이스 생성 실패');

          const createdWorkspace = await response.json();

          set({
            workspaces: [...workspaces, createdWorkspace],
            isLoading: false,
          });

          return createdWorkspace;
        } catch (error) {
          set({
            error: error instanceof Error ? error.message : '워크스페이스 생성 실패',
            isLoading: false,
          });
          return null;
        }
      },

      // Select workspace
      selectWorkspace: (workspaceId: string) => {
        const { workspaces } = get();
        const workspace = workspaces.find((w) => w.id === workspaceId) || null;
        set({ currentWorkspace: workspace });
      },

      // Delete workspace
      deleteWorkspace: async (workspaceId: string) => {
        const { workspaces, currentWorkspace, token } = get();

        try {
          await fetch(`/api/auth/workspaces/${workspaceId}`, {
            method: 'DELETE',
            headers: {
              'Authorization': `Bearer ${token}`,
            },
          });

          set({
            workspaces: workspaces.filter((w) => w.id !== workspaceId),
            currentWorkspace: currentWorkspace?.id === workspaceId ? null : currentWorkspace,
          });

          return true;
        } catch {
          return false;
        }
      },

      // Fetch projects in a workspace
      fetchWorkspaceProjects: async (workspaceId: string) => {
        const { token } = get();
        if (!token) return;

        set({ isLoading: true });

        try {
          const response = await fetch(
            `/api/auth/workspaces/${workspaceId}/projects`,
            {
              headers: {
                'Authorization': `Bearer ${token}`,
              },
            }
          );
          if (!response.ok) throw new Error('프로젝트를 불러올 수 없습니다.');

          const data = await response.json();
          set({ workspaceProjects: data.projects, isLoading: false });
        } catch (error) {
          set({
            error: error instanceof Error ? error.message : '프로젝트 로드 실패',
            isLoading: false,
          });
        }
      },

      // Create project in workspace
      createWorkspaceProject: async (workspaceId: string, name: string, aspectRatio: string) => {
        const { token, workspaceProjects } = get();
        if (!token) return null;

        set({ isLoading: true });

        try {
          const response = await fetch(
            `/api/auth/workspaces/${workspaceId}/projects`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`,
              },
              body: JSON.stringify({ name, aspectRatio, resolution: '1080p' }),
            }
          );

          if (!response.ok) throw new Error('프로젝트 생성 실패');

          const createdProject = await response.json();

          set({
            workspaceProjects: [...workspaceProjects, createdProject],
            isLoading: false,
          });

          return createdProject;
        } catch (error) {
          set({
            error: error instanceof Error ? error.message : '프로젝트 생성 실패',
            isLoading: false,
          });
          return null;
        }
      },

      // Delete project from workspace
      deleteWorkspaceProject: async (workspaceId: string, projectId: string) => {
        const { token, workspaceProjects } = get();
        if (!token) return false;

        try {
          const response = await fetch(
            `/api/auth/workspaces/${workspaceId}/projects/${projectId}`,
            {
              method: 'DELETE',
              headers: {
                'Authorization': `Bearer ${token}`,
              },
            }
          );

          if (!response.ok) throw new Error('프로젝트 삭제 실패');

          set({
            workspaceProjects: workspaceProjects.filter((p) => p.id !== projectId),
          });

          return true;
        } catch {
          return false;
        }
      },

      // Get storage base path based on mode
      getStorageBasePath: () => {
        const { isAdmin, user, currentWorkspace } = get();

        if (isAdmin) {
          return 'projects';
        }

        if (user && currentWorkspace) {
          return `users/${user.id}/workspaces/${currentWorkspace.id}/projects`;
        }

        return 'projects'; // fallback
      },
    }),
    {
      name: 'auth-storage',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        user: state.user,
        token: state.token,
        isAuthenticated: state.isAuthenticated,
        isAdmin: state.isAdmin,
        currentWorkspace: state.currentWorkspace,
      }),
    }
  )
);

// Selectors for common usage
export const selectIsLoggedIn = (state: AuthStore) => state.isAuthenticated;
export const selectIsAdmin = (state: AuthStore) => state.isAdmin;
export const selectUser = (state: AuthStore) => state.user;
export const selectCurrentWorkspace = (state: AuthStore) => state.currentWorkspace;
