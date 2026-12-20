# server/src/desktop/scripts/browser_tabs.ps1
# Enumerates and optionally switches tabs across open Chromium/Firefox browser windows
# using Windows UI Automation (no extensions or hardcoded paths needed).
# Inputs via env vars (safe against quoting/injection):
#   ARIA_TAB_MODE    = "list" (default) | "switch"
#   ARIA_TAB_QUERY   = substring to match tab title when switching
#   ARIA_TAB_BROWSER    = optional browser filter ("brave", "chrome", "edge", "firefox")
#   ARIA_TAB_BACKGROUND = "1" to select tab without bringing the window to foreground
# Outputs UTF-8 base64 JSON prefixed with ARIA_TABS_B64:.

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes

Add-Type @"
using System;
using System.Runtime.InteropServices;
public class AriaWinTab {
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
}
"@

function Emit-Json($obj) {
    $json = $obj | ConvertTo-Json -Depth 6 -Compress
    Write-Output ("ARIA_TABS_B64:" + [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($json)))
}

function Normalize-Browser([string]$procName) {
    $n = ($procName | Out-String).Trim().ToLower()
    if ($n -eq 'brave') { return 'brave' }
    if ($n -eq 'chrome') { return 'chrome' }
    if ($n -eq 'msedge') { return 'edge' }
    if ($n -eq 'firefox') { return 'firefox' }
    if ($n -eq 'opera') { return 'opera' }
    if ($n -eq 'vivaldi') { return 'vivaldi' }
    return $null
}

$mode = if ($env:ARIA_TAB_MODE) { $env:ARIA_TAB_MODE.Trim().ToLower() } else { 'list' }
$query = if ($env:ARIA_TAB_QUERY) { $env:ARIA_TAB_QUERY.Trim().ToLower() } else { '' }
$browserFilter = if ($env:ARIA_TAB_BROWSER) { $env:ARIA_TAB_BROWSER.Trim().ToLower() } else { '' }
$background = ($env:ARIA_TAB_BACKGROUND -eq '1' -or $env:ARIA_TAB_BACKGROUND -eq 'true')
if ($browserFilter -eq 'msedge') { $browserFilter = 'edge' }
$prevFg = [AriaWinTab]::GetForegroundWindow()

$root = [System.Windows.Automation.AutomationElement]::RootElement
$winCond = New-Object System.Windows.Automation.PropertyCondition(
    [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
    [System.Windows.Automation.ControlType]::Window
)
$tabCond = New-Object System.Windows.Automation.PropertyCondition(
    [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
    [System.Windows.Automation.ControlType]::TabItem
)

$tabs = @()
$switched = $null

$topWindows = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $winCond)
foreach ($win in $topWindows) {
    try {
        $hwnd = [IntPtr]$win.Current.NativeWindowHandle
        if ($hwnd -eq [IntPtr]::Zero) { continue }
        if (-not [AriaWinTab]::IsWindowVisible($hwnd)) { continue }

        [uint32]$procId = 0
        [void][AriaWinTab]::GetWindowThreadProcessId($hwnd, [ref]$procId)
        $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
        if (-not $proc) { continue }

        $browser = Normalize-Browser $proc.ProcessName
        if (-not $browser) { continue }
        if ($browserFilter -and $browser -ne $browserFilter) { continue }

        $winTitle = ($win.Current.Name | Out-String).Trim()
        $isMinimized = [bool][AriaWinTab]::IsIconic($hwnd)
        $isPrivate = ($winTitle -match 'incognito|inprivate|\bprivate\b')
        if (-not $isPrivate -and ($browser -eq 'brave' -or $browser -eq 'chrome' -or $browser -eq 'edge')) {
            try {
                $privCond = New-Object System.Windows.Automation.OrCondition(
                    (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, 'Private')),
                    (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, 'Incognito')),
                    (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, 'InPrivate'))
                )
                $privBadge = $win.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $privCond)
                if ($privBadge) { $isPrivate = $true }
            } catch {}
        }

        $tabItems = $win.FindAll([System.Windows.Automation.TreeScope]::Descendants, $tabCond)
        foreach ($ti in $tabItems) {
            try {
                $name = ($ti.Current.Name | Out-String).Trim()
                if (-not $name) { continue }

                $isSelected = $false
                $selPat = $null
                if ($ti.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$selPat)) {
                    $isSelected = [bool]$selPat.Current.IsSelected
                }

                $r = $ti.Current.BoundingRectangle
                $hasBounds = -not ([double]::IsInfinity($r.Left) -or [double]::IsNaN($r.Left) -or $r.Width -le 2 -or $r.Height -le 2)
                $cx = if ($hasBounds) { [int][Math]::Round($r.Left + $r.Width / 2.0) } else { $null }
                $cy = if ($hasBounds) { [int][Math]::Round($r.Top + $r.Height / 2.0) } else { $null }

                $entry = @{
                    browser = $browser
                    windowTitle = $winTitle
                    hwnd = $hwnd.ToInt64()
                    minimized = $isMinimized
                    isPrivate = $isPrivate
                    name = $name
                    isSelected = $isSelected
                    centerX = $cx
                    centerY = $cy
                }
                $tabs += $entry

                if ($mode -eq 'switch' -and -not $switched -and $query -and $name.ToLower().Contains($query)) {
                    if (-not $background) {
                        if ([AriaWinTab]::IsIconic($hwnd)) {
                            [void][AriaWinTab]::ShowWindow($hwnd, 9) # SW_RESTORE
                            Start-Sleep -Milliseconds 150
                        }
                        [void][AriaWinTab]::BringWindowToTop($hwnd)
                        [void][AriaWinTab]::SetForegroundWindow($hwnd)
                        Start-Sleep -Milliseconds 150
                    }

                    $used = 'none'
                    if ($selPat) {
                        $selPat.Select()
                        $used = 'SelectionItemPattern'
                    } elseif ($hasBounds -and -not $background) {
                        $used = 'bounds'
                    }
                    if ($background -and $prevFg -ne [IntPtr]::Zero -and $prevFg -ne $hwnd) {
                        [void][AriaWinTab]::SetForegroundWindow($prevFg)
                    }
                    $switched = @{
                        ok = ($used -ne 'none')
                        method = $used
                        background = $background
                        browser = $browser
                        windowTitle = $winTitle
                        name = $name
                        centerX = $cx
                        centerY = $cy
                    }
                    break
                }
            } catch {}
        }
        if ($switched) { break }
    } catch {}
}

if ($mode -eq 'switch') {
    if ($switched) {
        Emit-Json @{ ok = $switched.ok; switched = $switched; tabCount = $tabs.Count; tabs = $tabs }
    } else {
        Emit-Json @{ ok = $false; error = "No open tab matching '$query'" + $(if ($browserFilter) { " in $browserFilter" } else { "" }); tabCount = $tabs.Count; tabs = $tabs }
    }
} else {
    Emit-Json @{ ok = $true; tabCount = $tabs.Count; tabs = $tabs }
}
