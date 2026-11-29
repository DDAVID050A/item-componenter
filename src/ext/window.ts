// Opens editor windows. VS Code has no public API for this: a placeholder document is opened through the
// internal `_workbench.open` command, callers must handle `undefined` (not supported).
import { execFile } from 'node:child_process';
import * as path from 'node:path';
import * as vscode from 'vscode';

const SCHEME = 'item-componenter';
const AUX_WINDOW_GROUP = -3;
/** VS Code's mode for new windows; 1.148 ignores it on Windows, see `maximize` */
const MAXIMIZED = 0;

export function registerPlaceholder(): vscode.Disposable {
	return vscode.workspace.registerTextDocumentContentProvider(SCHEME, { provideTextDocumentContent: () => '' });
}

const nativeMaximize = () => process.platform === 'win32' && !!process.env.VSCODE_PID;

/**
 * Opens an empty editor window. Close the placeholder once something else was opened in `viewColumn`:
 * a window without editors closes itself.
 */
export async function openWindow(maximized: boolean): Promise<{ viewColumn: vscode.ViewColumn; close(): Promise<void> } | undefined> {
	const uri = vscode.Uri.from({ scheme: SCHEME, path: `/아이템 컴포넌트 ${Date.now()}` });
	const before = vscode.window.tabGroups.all.length;
	const find = () => vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((t) => t.input instanceof vscode.TabInputText && t.input.uri.toString() === uri.toString());
	const close = async () => {
		const t = find();
		if (t) await vscode.window.tabGroups.close(t);
	};
	// Oversized bounds are limited to the screen: the closest to maximized without native help
	const bounds = nativeMaximize() ? undefined : { x: 0, y: 0, width: 20000, height: 20000 };
	try {
		await vscode.commands.executeCommand('_workbench.open', uri, [AUX_WINDOW_GROUP, { preview: false, auxiliary: maximized ? { mode: MAXIMIZED, bounds } : undefined }]);
	} catch {
		await close();
		return undefined;
	}
	// The tab model is updated asynchronously
	for (let i = 0; i < 40; i++) {
		// The new group is not necessarily the active one
		const group = find()?.group;
		if (group && vscode.window.tabGroups.all.length > before) return { viewColumn: group.viewColumn, close };
		await new Promise((r) => setTimeout(r, 25));
	}
	await close();
	return undefined;
}

/** Maximizes the window showing an editor with the given title (Windows only). */
export function maximize(extensionPath: string, title: string): void {
	if (!nativeMaximize()) return;
	const powershell = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
	execFile(powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(extensionPath, 'media', 'maximize.ps1'), '-ProcessId', process.env.VSCODE_PID!, '-Title', title], { windowsHide: true, timeout: 15000 },
		(e) => { if (e) console.warn('[Item ComponentER] could not maximize the window', e); });
}
