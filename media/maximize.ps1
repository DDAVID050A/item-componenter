# Maximizes one window of the running VS Code process: the one whose title contains -Title,
# otherwise the topmost one. Does not touch windows of other processes.
param([Parameter(Mandatory)][uint32]$ProcessId, [Parameter(Mandatory)][string]$Title)
$ErrorActionPreference = 'Stop'
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class CodeWindows {
	delegate bool Callback(IntPtr h, IntPtr l);
	[DllImport("user32.dll")] static extern bool EnumWindows(Callback c, IntPtr l);
	[DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
	[DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
	[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
	[DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
	public static bool Maximize(uint process, string title) {
		IntPtr found = IntPtr.Zero;
		EnumWindows((h, l) => {
			uint pid;
			GetWindowThreadProcessId(h, out pid);
			if (pid != process || !IsWindowVisible(h)) return true;
			var s = new StringBuilder(512);
			if (GetWindowText(h, s, 512) == 0 || !s.ToString().Contains(title)) return true;
			found = h;
			return false;
		}, IntPtr.Zero);
		if (found == IntPtr.Zero) return false;
		ShowWindow(found, 3);
		return true;
	}
}
"@
for ($i = 0; $i -lt 15; $i++) {
	if ([CodeWindows]::Maximize($ProcessId, $Title)) { exit 0 }
	Start-Sleep -Milliseconds 100
}
if ([CodeWindows]::Maximize($ProcessId, '')) { exit 0 }
exit 1
