/**
 * Authentication & Workspace Types
 *
 * Defines types for user authentication, workspaces, and project management.
 * - Admin Mode: Uses existing S3 folder structure (projects/{job_id}/)
 * - User Mode: Uses user-specific S3 folder structure (users/{userId}/workspaces/{workspaceId}/)
 */

// User types
export interface User {
  id: string;
  email: string;
  name: string;
  avatar?: string;
  role: UserRole;
  createdAt: string;
  lastLoginAt?: string;
}

export type UserRole = 'admin' | 'user';

// Auth state
export interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isLoading: boolean;
  error: string | null;
}

// Workspace types
export interface Workspace {
  id: string;
  name: string;
  description?: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  projectCount: number;
  thumbnail?: string;
  color?: string; // UI theme color for workspace
}

export interface WorkspaceProject {
  id: string;
  workspaceId: string;
  name: string;
  description?: string;
  thumbnail?: string;
  aspectRatio: string;
  duration: number;
  createdAt: string;
  updatedAt: string;
  status: ProjectStatus;
}

export type ProjectStatus = 'draft' | 'processing' | 'completed' | 'error';

// Asset types (for AI-generated content)
export interface Asset {
  id: string;
  type: AssetType;
  name: string;
  url: string;
  thumbnailUrl?: string;
  projectId?: string;
  workspaceId?: string;
  metadata: AssetMetadata;
  createdAt: string;
  source: AssetSource;
}

export type AssetType = 'image' | 'video' | 'audio' | 'subtitle';

export interface AssetMetadata {
  width?: number;
  height?: number;
  duration?: number;
  size?: number;
  format?: string;
  prompt?: string; // AI generation prompt
  model?: string; // AI model used
}

export type AssetSource =
  | 'upload'
  | 'ai-image'
  | 'ai-video'
  | 'ai-audio'
  | 'ai-tts'
  | 'import';

// Storage path types
export interface StoragePath {
  // Admin mode: projects/{job_id}/...
  // User mode: users/{userId}/workspaces/{workspaceId}/projects/{projectId}/...
  basePath: string;
  assetsPath: string;
  imagesPath: string;
  audioPath: string;
  videoPath: string;
  finalPath: string;
}

// API Request/Response types
export interface LoginRequest {
  email: string;
  password: string;
}

export interface SignupRequest {
  email: string;
  password: string;
  name: string;
}

export interface AuthResponse {
  user: User;
  token: string;
  refreshToken?: string;
}

export interface CreateWorkspaceRequest {
  name: string;
  description?: string;
  color?: string;
}

export interface CreateProjectRequest {
  workspaceId: string;
  name: string;
  aspectRatio: string;
  resolution: string;
}

// S3 folder structure for different modes
export const STORAGE_PATHS = {
  // Admin mode - existing structure
  admin: {
    projects: 'projects',
    getProjectPath: (jobId: string) => `projects/${jobId}`,
    getAssetsPath: (jobId: string) => `projects/${jobId}/assets`,
    getImagesPath: (jobId: string) => `projects/${jobId}/assets/images`,
    getAudioPath: (jobId: string) => `projects/${jobId}/assets/audio`,
    getVideoPath: (jobId: string) => `projects/${jobId}/assets/video`,
    getFinalPath: (jobId: string) => `projects/${jobId}/final`,
    getBGMPath: (jobId: string) => `projects/${jobId}/bgm`,
  },
  // User mode - new structure
  user: {
    users: 'users',
    getUserPath: (userId: string) => `users/${userId}`,
    getWorkspacesPath: (userId: string) => `users/${userId}/workspaces`,
    getWorkspacePath: (userId: string, workspaceId: string) =>
      `users/${userId}/workspaces/${workspaceId}`,
    getProjectsPath: (userId: string, workspaceId: string) =>
      `users/${userId}/workspaces/${workspaceId}/projects`,
    getProjectPath: (userId: string, workspaceId: string, projectId: string) =>
      `users/${userId}/workspaces/${workspaceId}/projects/${projectId}`,
    getAssetsPath: (userId: string, workspaceId: string, projectId: string) =>
      `users/${userId}/workspaces/${workspaceId}/projects/${projectId}/assets`,
    getImagesPath: (userId: string, workspaceId: string, projectId: string) =>
      `users/${userId}/workspaces/${workspaceId}/projects/${projectId}/assets/images`,
    getAudioPath: (userId: string, workspaceId: string, projectId: string) =>
      `users/${userId}/workspaces/${workspaceId}/projects/${projectId}/assets/audio`,
    getVideoPath: (userId: string, workspaceId: string, projectId: string) =>
      `users/${userId}/workspaces/${workspaceId}/projects/${projectId}/assets/video`,
    getFinalPath: (userId: string, workspaceId: string, projectId: string) =>
      `users/${userId}/workspaces/${workspaceId}/projects/${projectId}/final`,
  },
} as const;
