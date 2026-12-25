param(
  [Parameter(Mandatory = $true)][string]$ProjectPath,
  [Parameter(Mandatory = $true)][string]$PngPath,
  [Parameter(Mandatory = $true)][string]$StopFile,
  [Parameter(Mandatory = $true)][string]$LogPath,
  [int]$TimeoutSeconds = 120
)

# Fills the filename box and confirms the *native* Windows dialogs that the
# packaged WebView2 app opens. Only used by the automated release smoke test.
# Win32 control messages work without stealing desktop focus: WM_SETTEXT on the
# filename Edit (id 1001), readback verification, then BM_CLICK on Button id 1.
$ErrorActionPreference = 'Stop'
Add-Type @'
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class NativeDialog {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  static extern IntPtr FindWindow(string lpClassName, string lpWindowName);
  [DllImport("user32.dll")]
  static extern bool EnumChildWindows(IntPtr hWndParent, EnumProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll")]
  static extern int GetDlgCtrlID(IntPtr hWnd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, string lParam);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, StringBuilder lParam);
  [DllImport("user32.dll")]
  static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

  public static IntPtr Find(string title) {
    return FindWindow(null, title);
  }

  static IntPtr FindChild(IntPtr root, string wantedClass, int wantedId) {
    IntPtr found = IntPtr.Zero;
    EnumChildWindows(root, (h, l) => {
      var cls = new StringBuilder(128);
      GetClassName(h, cls, cls.Capacity);
      if (cls.ToString() == wantedClass && GetDlgCtrlID(h) == wantedId) {
        found = h;
        return false;
      }
      return true;
    }, IntPtr.Zero);
    return found;
  }

  public static bool FillAndClick(IntPtr dialog, string fullPath) {
    IntPtr edit = FindChild(dialog, "Edit", 1001);
    // Modern Open dialogs number the filename edit 1148 (Save uses 1001).
    if (edit == IntPtr.Zero) edit = FindChild(dialog, "Edit", 1148);
    IntPtr button = FindChild(dialog, "Button", 1);
    if (edit == IntPtr.Zero || button == IntPtr.Zero) return false;
    SendMessage(edit, 0x000C, IntPtr.Zero, fullPath);
    System.Threading.Thread.Sleep(450);
    var current = new StringBuilder(2048);
    SendMessage(edit, 0x000D, new IntPtr(current.Capacity), current);
    if (!String.Equals(current.ToString(), fullPath, StringComparison.Ordinal)) return false;
    PostMessage(button, 0x00F5, IntPtr.Zero, IntPtr.Zero);
    return true;
  }
}
'@

"$(Get-Date -Format o) helper ready" | Set-Content -LiteralPath $LogPath -Encoding UTF8
$targets = @(
  @{ Title = '保存微聊工坊项目'; Path = $ProjectPath },
  @{ Title = '项目另存为'; Path = $ProjectPath },
  @{ Title = '打开微聊工坊项目'; Path = $ProjectPath },
  @{ Title = '导出微信聊天 PNG'; Path = $PngPath }
)
$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
while ((Get-Date) -lt $deadline -and -not (Test-Path -LiteralPath $StopFile)) {
  foreach ($target in $targets) {
    $dialog = [NativeDialog]::Find($target.Title)
    if ($dialog -ne [IntPtr]::Zero) {
      # Let the common dialog finish initializing its filename box first; an
      # early write can otherwise be replaced by the default filename.
      Start-Sleep -Milliseconds 900
      $requested = [NativeDialog]::FillAndClick($dialog, $target.Path)
      Add-Content -LiteralPath $LogPath -Value "$(Get-Date -Format o) $($target.Title) -> $($target.Path) requested=$requested" -Encoding UTF8
      if ($requested) {
        # Wait for the dialog to close so it is never confirmed twice.
        for ($i = 0; $i -lt 35 -and [NativeDialog]::Find($target.Title) -ne [IntPtr]::Zero; $i++) {
          Start-Sleep -Milliseconds 100
        }
      }
      Start-Sleep -Milliseconds 350
    }
  }
  Start-Sleep -Milliseconds 120
}
"$(Get-Date -Format o) helper stopped" | Add-Content -LiteralPath $LogPath -Encoding UTF8
