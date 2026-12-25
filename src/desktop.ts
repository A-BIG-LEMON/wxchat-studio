// Desktop bridge. In the Tauri EXE all file IO goes through Rust commands after
// native dialogs; in a normal browser (development / Playwright) we fall back to
// standard file input and download anchors so the exact same UI can be tested.
import { invoke } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import { pngFileName, projectFileName } from './model/exportGeometry';

export interface OpenedProjectFile {
  path: string;
  contents: string;
  bytes: number;
}

export interface SavedFileResult {
  path: string;
  bytes: number;
  fileName: string;
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function baseName(path: string): string {
  const pieces = path.split(/[\\/]/).filter(Boolean);
  return pieces[pieces.length - 1] ?? path;
}

export function ensureExtension(path: string, extension: string): string {
  return path.toLowerCase().endsWith(extension.toLowerCase()) ? path : `${path}${extension}`;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function inputFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.style.position = 'fixed';
    input.style.left = '-10000px';
    input.setAttribute('aria-hidden', 'true');
    document.body.appendChild(input);
    let settled = false;
    const finish = (file: File | null) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(file);
    };
    input.addEventListener('change', () => finish(input.files && input.files[0] ? input.files[0] : null));
    input.addEventListener('cancel', () => finish(null));
    input.click();
  });
}

export async function openProjectFileDialog(): Promise<OpenedProjectFile | null> {
  if (isTauriRuntime()) {
    const picked = await open({
      title: '打开微聊工坊项目',
      multiple: false,
      directory: false,
      filters: [{ name: '微聊工坊项目 (*.wxchat)', extensions: ['wxchat'] }],
    });
    if (!picked || Array.isArray(picked)) return null;
    return await invoke<OpenedProjectFile>('read_project', { path: picked });
  }
  const file = await inputFile('.wxchat,application/json');
  if (!file) return null;
  const contents = await file.text();
  return { path: file.name, contents, bytes: file.size };
}

export async function persistProjectFile(
  contents: string,
  suggestedName: string,
  existingPath: string | null,
  saveAs: boolean,
): Promise<SavedFileResult | null> {
  if (isTauriRuntime()) {
    let path: string;
    if (existingPath && !saveAs) {
      path = existingPath;
    } else {
      const picked = await save({
        title: saveAs ? '项目另存为' : '保存微聊工坊项目',
        defaultPath: suggestedName,
        filters: [{ name: '微聊工坊项目 (*.wxchat)', extensions: ['wxchat'] }],
      });
      if (!picked) return null;
      path = ensureExtension(picked, '.wxchat');
    }
    const saved = await invoke<{ path: string; bytes: number }>('write_project', { path, contents });
    return { ...saved, fileName: baseName(saved.path) };
  }
  const blob = new Blob([contents], { type: 'application/json;charset=utf-8' });
  downloadBlob(blob, suggestedName);
  return {
    path: existingPath && !saveAs ? existingPath : suggestedName,
    bytes: new TextEncoder().encode(contents).length,
    fileName: suggestedName,
  };
}

export async function persistPngFile(
  base64: string,
  blob: Blob,
  projectName: string,
): Promise<SavedFileResult | null> {
  const suggestedName = pngFileName(projectName);
  if (isTauriRuntime()) {
    const picked = await save({
      title: '导出微信聊天 PNG',
      defaultPath: suggestedName,
      filters: [{ name: 'PNG 图片 (*.png)', extensions: ['png'] }],
    });
    if (!picked) return null;
    const path = ensureExtension(picked, '.png');
    const saved = await invoke<{ path: string; bytes: number }>('write_png', { path, data: base64 });
    return { ...saved, fileName: baseName(saved.path) };
  }
  downloadBlob(blob, suggestedName);
  return { path: suggestedName, bytes: blob.size, fileName: suggestedName };
}

export function suggestedProjectName(projectName: string): string {
  return projectFileName(projectName);
}
