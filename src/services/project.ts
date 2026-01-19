/**
 * Project save/load service
 * Handles persisting projects to disk and loading them back
 * Also supports saving to S3 via backend API
 */

import type { Project } from '../types';
import { workspaceApi } from './api';

const PROJECT_EXTENSION = '.mkshort';
const PROJECT_VERSION = '1.0.0';

interface ProjectFile {
  version: string;
  createdAt: string;
  updatedAt: string;
  project: Project;
}

// Helper to check if Electron API is available
function isElectronAvailable(): boolean {
  return typeof window !== 'undefined' && !!window.electronAPI;
}

/**
 * Save project to S3/backend storage
 * This is the primary save method for web-based editing
 */
export async function saveProjectToS3(project: Project): Promise<boolean> {
  try {
    // Serialize project for storage
    const serializedProject = {
      ...project,
      createdAt: project.createdAt instanceof Date ? project.createdAt.toISOString() : project.createdAt,
      updatedAt: new Date().toISOString(),
    };

    const result = await workspaceApi.saveProject(project.id, serializedProject);
    console.log(`Project saved to ${result.storage}: ${project.id}`);
    return true;
  } catch (error) {
    console.error('Failed to save project to S3:', error);
    return false;
  }
}

/**
 * Save a project to a file (local)
 */
export async function saveProject(project: Project, filePath?: string): Promise<string | null> {
  // Always try to save to S3 first (for web mode)
  if (!isElectronAvailable()) {
    // Try S3 save first
    const s3Result = await saveProjectToS3(project);

    // Also save to localStorage as backup
    const projectFile: ProjectFile = {
      version: PROJECT_VERSION,
      createdAt: project.createdAt instanceof Date
        ? project.createdAt.toISOString()
        : project.createdAt,
      updatedAt: new Date().toISOString(),
      project: {
        ...project,
        updatedAt: new Date(),
      },
    };
    localStorage.setItem(`project_${project.id}`, JSON.stringify(projectFile));

    return s3Result ? project.id : null;
  }

  try {
    // Get save path if not provided
    let savePath: string | undefined = filePath;
    if (!savePath) {
      const result = await window.electronAPI!.saveFile({
        defaultPath: `${project.name}${PROJECT_EXTENSION}`,
        filters: [
          { name: 'MakeShort Project', extensions: ['mkshort'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      });
      savePath = result ?? undefined;
    }

    if (!savePath) return null;

    // Prepare project file data
    const projectFile: ProjectFile = {
      version: PROJECT_VERSION,
      createdAt: project.createdAt instanceof Date
        ? project.createdAt.toISOString()
        : project.createdAt,
      updatedAt: new Date().toISOString(),
      project: {
        ...project,
        updatedAt: new Date(),
      },
    };

    // Convert to JSON and save
    const jsonData = JSON.stringify(projectFile, null, 2);
    const buffer = Buffer.from(jsonData, 'utf-8');

    const result = await window.electronAPI!.writeFile(savePath, buffer);

    if (!result.success) {
      throw new Error(result.error || 'Failed to save project');
    }

    return savePath;
  } catch (error) {
    console.error('Failed to save project:', error);
    throw error;
  }
}

/**
 * Load a project from a file
 */
export async function loadProject(filePath?: string): Promise<{ project: Project; path: string } | null> {
  if (!isElectronAvailable()) {
    // Web fallback - not supported without Electron
    console.warn('Load from file not supported in web mode');
    return null;
  }

  try {
    // Get file path if not provided
    let loadPath: string | undefined = filePath;
    if (!loadPath) {
      const result = await window.electronAPI!.openFile({
        filters: [
          { name: 'MakeShort Project', extensions: ['mkshort'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      });
      loadPath = result ?? undefined;
    }

    if (!loadPath) return null;

    // Read file
    const result = await window.electronAPI!.readFile(loadPath);

    if (!result.success || !result.data) {
      throw new Error(result.error || 'Failed to read project file');
    }

    // Parse JSON
    const projectFile: ProjectFile = JSON.parse(result.data);

    // Validate version
    if (!projectFile.version) {
      throw new Error('Invalid project file: missing version');
    }

    // Convert date strings back to Date objects
    const project: Project = {
      ...projectFile.project,
      createdAt: new Date(projectFile.project.createdAt),
      updatedAt: new Date(projectFile.project.updatedAt),
    };

    return { project, path: loadPath };
  } catch (error) {
    console.error('Failed to load project:', error);
    throw error;
  }
}

/**
 * Export project as JSON (for sharing without media)
 */
export async function exportProjectAsJSON(project: Project): Promise<string | null> {
  if (!isElectronAvailable()) {
    // Web fallback - download as file
    const jsonData = JSON.stringify(project, null, 2);
    const blob = new Blob([jsonData], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name}.json`;
    a.click();
    URL.revokeObjectURL(url);
    return project.name + '.json';
  }

  try {
    const savePath = await window.electronAPI!.saveFile({
      defaultPath: `${project.name}.json`,
      filters: [
        { name: 'JSON', extensions: ['json'] },
      ],
    });

    if (!savePath) return null;

    const jsonData = JSON.stringify(project, null, 2);
    const buffer = Buffer.from(jsonData, 'utf-8');

    const result = await window.electronAPI!.writeFile(savePath, buffer);

    if (!result.success) {
      throw new Error(result.error || 'Failed to export project');
    }

    return savePath;
  } catch (error) {
    console.error('Failed to export project:', error);
    throw error;
  }
}

/**
 * Get list of recent projects from local storage
 */
export function getRecentProjects(): { name: string; path: string; lastOpened: string }[] {
  try {
    const stored = localStorage.getItem('recentProjects');
    if (!stored) return [];
    return JSON.parse(stored);
  } catch {
    return [];
  }
}

/**
 * Add a project to recent projects list
 */
export function addToRecentProjects(name: string, path: string): void {
  try {
    const recent = getRecentProjects();

    // Remove if already exists
    const filtered = recent.filter(p => p.path !== path);

    // Add to beginning
    filtered.unshift({
      name,
      path,
      lastOpened: new Date().toISOString(),
    });

    // Keep only last 10
    const trimmed = filtered.slice(0, 10);

    localStorage.setItem('recentProjects', JSON.stringify(trimmed));
  } catch (error) {
    console.error('Failed to update recent projects:', error);
  }
}

/**
 * Remove a project from recent projects list
 */
export function removeFromRecentProjects(path: string): void {
  try {
    const recent = getRecentProjects();
    const filtered = recent.filter(p => p.path !== path);
    localStorage.setItem('recentProjects', JSON.stringify(filtered));
  } catch (error) {
    console.error('Failed to remove from recent projects:', error);
  }
}

/**
 * Clear all recent projects
 */
export function clearRecentProjects(): void {
  try {
    localStorage.removeItem('recentProjects');
  } catch (error) {
    console.error('Failed to clear recent projects:', error);
  }
}

/**
 * Auto-save project to temp location
 */
export async function autoSaveProject(project: Project): Promise<void> {
  if (!isElectronAvailable()) {
    // Web fallback - save to localStorage
    localStorage.setItem(`autosave_${project.id}`, JSON.stringify(project));
    return;
  }

  try {
    const tempPath = await window.electronAPI!.getPath('temp');
    const autoSavePath = `${tempPath}/makeshort_autosave_${project.id}.json`;

    const jsonData = JSON.stringify(project, null, 2);
    const buffer = Buffer.from(jsonData, 'utf-8');

    await window.electronAPI!.writeFile(autoSavePath, buffer);
  } catch (error) {
    console.error('Auto-save failed:', error);
  }
}

/**
 * Check for auto-saved project
 */
export async function checkAutoSave(projectId: string): Promise<Project | null> {
  if (!isElectronAvailable()) {
    // Web fallback - check localStorage
    const stored = localStorage.getItem(`autosave_${projectId}`);
    if (!stored) return null;
    try {
      const project: Project = JSON.parse(stored);
      return {
        ...project,
        createdAt: new Date(project.createdAt),
        updatedAt: new Date(project.updatedAt),
      };
    } catch {
      return null;
    }
  }

  try {
    const tempPath = await window.electronAPI!.getPath('temp');
    const autoSavePath = `${tempPath}/makeshort_autosave_${projectId}.json`;

    const exists = await window.electronAPI!.fileExists(autoSavePath);
    if (!exists) return null;

    const result = await window.electronAPI!.readFile(autoSavePath);
    if (!result.success || !result.data) return null;

    const project: Project = JSON.parse(result.data);
    return {
      ...project,
      createdAt: new Date(project.createdAt),
      updatedAt: new Date(project.updatedAt),
    };
  } catch {
    return null;
  }
}

/**
 * Clear auto-save for a project
 */
export async function clearAutoSave(projectId: string): Promise<void> {
  if (!isElectronAvailable()) {
    // Web fallback - remove from localStorage
    localStorage.removeItem(`autosave_${projectId}`);
    return;
  }

  try {
    const tempPath = await window.electronAPI!.getPath('temp');
    const autoSavePath = `${tempPath}/makeshort_autosave_${projectId}.json`;

    // Write empty file to clear (or implement delete in electron)
    const buffer = Buffer.from('', 'utf-8');
    await window.electronAPI!.writeFile(autoSavePath, buffer);
  } catch (error) {
    console.error('Failed to clear auto-save:', error);
  }
}
