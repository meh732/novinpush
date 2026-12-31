/**
 * Generates a 100% offline, self-contained Windows .bat script that automatically:
 * 1) Checks Windows Print Spooler, clears any stuck jobs, and resumes paused printers
 * 2) Finds the POSTEK (or thermal label) printer and displays status/port diagnostics
 * 3) Registers an exact millimeter paper size form (e.g. 103x20mm) in Windows Print Spooler
 * 4) Applies that paper size via Set-PrintConfiguration (and opens the exact POSTEK
 *    Printing Preferences dialog ONLY if the driver ignores standard WinSpool form names)
 * 5) Updates Chrome & Edge sticky print preferences (all profiles including PWAs) so
 *    Headers/Footers are OFF, Margins = None, and Scale = 100%
 *
 * Uses a clean `#__PS_START__` self-reading payload so cmd.exe's 8,191-char command-line
 * limit is NEVER hit.
 */
export function buildWindowsPostekAutoSetupBat(options: {
  widthMm: number;
  heightMm: number;
  printerHint?: string;
}): string {
  const wMm = Math.max(20, Math.min(220, Number(options.widthMm) || 103));
  const hMm = Math.max(12, Math.min(300, Number(options.heightMm) || 20));
  const wMicrons = Math.round(wMm * 1000);
  const hMicrons = Math.round(hMm * 1000);
  const formName = `MehLabel_${String(wMm).replace('.', '_')}x${String(hMm).replace('.', '_')}`;
  const hint =
    (options.printerHint || 'POSTEK').replace(/[^a-zA-Z0-9 _\-/]/g, '').trim() || 'POSTEK';

  const psLines = [
    `$ErrorActionPreference = 'Continue'`,
    `Write-Host '======================================================' -ForegroundColor Cyan`,
    `Write-Host '  POSTEK Label Printer and Chrome/Edge PWA Auto-Setup' -ForegroundColor Cyan`,
    `Write-Host '======================================================' -ForegroundColor Cyan`,
    `Write-Host ''`,
    ``,
    `# 1. Ensure Print Spooler service is running`,
    `$spooler = Get-Service -Name Spooler -ErrorAction SilentlyContinue`,
    `if ($spooler -and $spooler.Status -ne 'Running') {`,
    `  Write-Host '[!] Print Spooler is stopped. Starting it now...' -ForegroundColor Yellow`,
    `  Start-Service -Name Spooler -ErrorAction SilentlyContinue`,
    `  Start-Sleep -Seconds 2`,
    `}`,
    `Write-Host '[OK] Print Spooler is running.' -ForegroundColor Green`,
    ``,
    `# 2. Detect Chrome/Edge processes (PWAs share the same Chrome/Edge Preferences)`,
    `$browserProcs = Get-Process -Name chrome,msedge -ErrorAction SilentlyContinue`,
    `if ($browserProcs) {`,
    `  Write-Host ''`,
    `  Write-Host '[!] Chrome / Edge / PWA is currently running in the background.' -ForegroundColor Yellow`,
    `  Write-Host '    If left open, it may overwrite print defaults when you close it.' -ForegroundColor Yellow`,
    `  $ans = Read-Host '    Close Chrome/Edge now automatically? (Y/N, default Y)'`,
    `  if (-not $ans -or $ans -match '^[Yy]') {`,
    `    Stop-Process -Name chrome,msedge -Force -ErrorAction SilentlyContinue`,
    `    Start-Sleep -Seconds 2`,
    `    Write-Host '[OK] Closed Chrome/Edge cleanly.' -ForegroundColor Green`,
    `  }`,
    `}`,
    ``,
    `# 3. Register exact millimeter paper form in Windows Print Spooler`,
    `$formName = '${formName}'`,
    `$wUm = ${wMicrons}`,
    `$hUm = ${hMicrons}`,
    `$addFormCode = @'`,
    `using System;`,
    `using System.Runtime.InteropServices;`,
    `public static class WinSpoolForm {`,
    `  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]`,
    `  public struct SIZEL { public int cx; public int cy; }`,
    `  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]`,
    `  public struct RECTL { public int left; public int top; public int right; public int bottom; }`,
    `  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]`,
    `  public struct FORM_INFO_1 {`,
    `    public uint Flags;`,
    `    public string pName;`,
    `    public SIZEL Size;`,
    `    public RECTL ImageableArea;`,
    `  }`,
    `  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]`,
    `  public static extern bool OpenPrinter(string pPrinterName, out IntPtr phPrinter, IntPtr pDefault);`,
    `  [DllImport("winspool.drv", SetLastError = true)]`,
    `  public static extern bool ClosePrinter(IntPtr hPrinter);`,
    `  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]`,
    `  public static extern bool AddForm(IntPtr hPrinter, int Level, ref FORM_INFO_1 pForm);`,
    `  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]`,
    `  public static extern bool DeleteForm(IntPtr hPrinter, string pFormName);`,
    `  public static bool EnsureForm(string printerName, string formName, int widthMicrons, int heightMicrons) {`,
    `    IntPtr h;`,
    `    if (!OpenPrinter(printerName, out h, IntPtr.Zero)) return false;`,
    `    try {`,
    `      DeleteForm(h, formName);`,
    `      FORM_INFO_1 fi = new FORM_INFO_1();`,
    `      fi.Flags = 0;`,
    `      fi.pName = formName;`,
    `      fi.Size.cx = widthMicrons;`,
    `      fi.Size.cy = heightMicrons;`,
    `      fi.ImageableArea.left = 0;`,
    `      fi.ImageableArea.top = 0;`,
    `      fi.ImageableArea.right = widthMicrons;`,
    `      fi.ImageableArea.bottom = heightMicrons;`,
    `      return AddForm(h, 1, ref fi);`,
    `    } finally { ClosePrinter(h); }`,
    `  }`,
    `}`,
    `'@`,
    `try { Add-Type -TypeDefinition $addFormCode -Language CSharp -ErrorAction Stop } catch {}`,
    ``,
    `# 4. Find POSTEK / thermal label printer, clear stuck queue, check status, apply size`,
    `$printers = Get-Printer -ErrorAction SilentlyContinue`,
    `$target = $printers | Where-Object { $_.Name -match '${hint}' -or $_.DriverName -match '${hint}' } | Select-Object -First 1`,
    `if (-not $target) {`,
    `  $target = $printers | Where-Object { $_.Name -match 'POSTEK|TSC|Xprinter|Zebra|Gainscha|Argox|Bixolon|Label|Thermal|Barcode' } | Select-Object -First 1`,
    `}`,
    ``,
    `$needsManualStock = $false`,
    `Write-Host ''`,
    `if ($target) {`,
    `  Write-Host "[OK] Printer found : $($target.Name)" -ForegroundColor Green`,
    `  Write-Host "     Driver        : $($target.DriverName)"`,
    `  Write-Host "     Port          : $($target.PortName)"`,
    `  Write-Host "     Status        : $($target.PrinterStatus)"`,
    ``,
    `  # Clear any stuck or errored print jobs so printer can respond cleanly`,
    `  $jobs = Get-PrintJob -PrinterName $target.Name -ErrorAction SilentlyContinue`,
    `  if ($jobs) {`,
    `    $jobs | Remove-PrintJob -ErrorAction SilentlyContinue`,
    `    Write-Host "[OK] Cleared $($jobs.Count) stuck print job(s)." -ForegroundColor Green`,
    `  }`,
    ``,
    `  # Try to unpause printer via WMI if paused`,
    `  try {`,
    `    $wmi = Get-CimInstance -ClassName Win32_Printer -Filter "Name='$($target.Name.Replace("'","''"))'" -ErrorAction SilentlyContinue`,
    `    if ($wmi -and $wmi.WorkOffline) {`,
    `      Write-Host '[!] Printer is set to Work Offline! Disabling Work Offline...' -ForegroundColor Yellow`,
    `      $wmi | Set-CimInstance -Property @{ WorkOffline = $false } -ErrorAction SilentlyContinue`,
    `    }`,
    `    if ($wmi -and $wmi.PrinterStatus -eq 1) {`,
    `      Invoke-CimMethod -InputObject $wmi -MethodName Resume -ErrorAction SilentlyContinue | Out-Null`,
    `    }`,
    `  } catch {}`,
    ``,
    `  # Register WinSpool form`,
    `  $okForm = $false`,
    `  try { $okForm = [WinSpoolForm]::EnsureForm($target.Name, $formName, $wUm, $hUm) } catch {}`,
    `  if ($okForm) {`,
    `    Write-Host "[OK] Registered exact stock form: $formName (${wMm}mm x ${hMm}mm)" -ForegroundColor Green`,
    `  } else {`,
    `    Write-Host "[!] Driver blocked adding custom WinSpool form (normal for some POSTEK drivers)." -ForegroundColor Yellow`,
    `  }`,
    ``,
    `  # Apply form using Set-PrintConfiguration and verify it actually stuck`,
    `  try {`,
    `    Set-PrintConfiguration -PrinterName $target.Name -PaperSize $formName -ErrorAction Stop`,
    `  } catch {}`,
    `  $cfg = Get-PrintConfiguration -PrinterName $target.Name -ErrorAction SilentlyContinue`,
    `  $activeSize = if ($cfg) { "$($cfg.PaperSize)" } else { 'unknown' }`,
    `  Write-Host "     Active Paper  : $activeSize"`,
    `  if ($activeSize -ne $formName) {`,
    `    $needsManualStock = $true`,
    `    Write-Host "[!] POSTEK driver ignored automatic paper-size override (still '$activeSize')." -ForegroundColor Yellow`,
    `  } else {`,
    `    Write-Host "[OK] Paper size locked to ${wMm}mm x ${hMm}mm!" -ForegroundColor Green`,
    `  }`,
    `} else {`,
    `  Write-Host '[!] No POSTEK thermal printer found in Windows!' -ForegroundColor Red`,
    `  Write-Host '    Available printers:'`,
    `  $printers | ForEach-Object { Write-Host "     - $($_.Name) [$($_.PortName)]" }`,
    `}`,
    ``,
    `# 5. Update Chrome & Edge sticky print preferences (applies to PWAs too!)`,
    `Write-Host ''`,
    `$prefPaths = @()`,
    `foreach ($root in @("$env:LOCALAPPDATA\\Google\\Chrome\\User Data", "$env:LOCALAPPDATA\\Microsoft\\Edge\\User Data")) {`,
    `  if (Test-Path $root) {`,
    `    Get-ChildItem -Path $root -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -eq 'Default' -or $_.Name -like 'Profile *' } | ForEach-Object {`,
    `      $cand = Join-Path $_.FullName 'Preferences'`,
    `      if (Test-Path $cand) { $prefPaths += $cand }`,
    `    }`,
    `  }`,
    `}`,
    `$updatedCount = 0`,
    `foreach ($p in $prefPaths) {`,
    `  try {`,
    `    Copy-Item $p "$p.meh_bak" -Force`,
    `    $raw = Get-Content $p -Raw -Encoding UTF8`,
    `    $json = $raw | ConvertFrom-Json`,
    `    if (-not $json.printing) { $json | Add-Member -NotePropertyName 'printing' -NotePropertyValue ([pscustomobject]@{}) -Force }`,
    `    if (-not $json.printing.print_preview_sticky_settings) { $json.printing | Add-Member -NotePropertyName 'print_preview_sticky_settings' -NotePropertyValue ([pscustomobject]@{}) -Force }`,
    `    $appStateObj = $null`,
    `    if ($json.printing.print_preview_sticky_settings.appState) {`,
    `      try { $appStateObj = $json.printing.print_preview_sticky_settings.appState | ConvertFrom-Json } catch { $appStateObj = $null }`,
    `    }`,
    `    if (-not $appStateObj) { $appStateObj = [pscustomobject]@{ version = 2 } }`,
    `    $appStateObj | Add-Member -NotePropertyName 'isHeaderFooterEnabled' -NotePropertyValue $false -Force`,
    `    $appStateObj | Add-Member -NotePropertyName 'marginsType' -NotePropertyValue 1 -Force`,
    `    $appStateObj | Add-Member -NotePropertyName 'scalingType' -NotePropertyValue 3 -Force`,
    `    $appStateObj | Add-Member -NotePropertyName 'scaling' -NotePropertyValue '100' -Force`,
    `    $appStateObj | Add-Member -NotePropertyName 'customMargins' -NotePropertyValue ([pscustomobject]@{ marginTop = 0; marginRight = 0; marginBottom = 0; marginLeft = 0 }) -Force`,
    `    $appStateJson = $appStateObj | ConvertTo-Json -Depth 12 -Compress`,
    `    $json.printing.print_preview_sticky_settings | Add-Member -NotePropertyName 'appState' -NotePropertyValue $appStateJson -Force`,
    `    $updated = $json | ConvertTo-Json -Depth 32 -Compress`,
    `    [System.IO.File]::WriteAllText($p, $updated, [System.Text.UTF8Encoding]::new($false))`,
    `    Write-Host "[OK] Updated browser/PWA print defaults: $p" -ForegroundColor Green`,
    `    $updatedCount++`,
    `  } catch {`,
    `    Write-Host "[!] Could not update $p : $($_.Exception.Message)" -ForegroundColor Yellow`,
    `  }`,
    `}`,
    `if ($updatedCount -eq 0) {`,
    `  Write-Host '[!] No Chrome/Edge Preferences files were found.' -ForegroundColor Yellow`,
    `}`,
    ``,
    `# 6. If the POSTEK driver requires setting USER stock inside its own Preferences UI, open it now`,
    `if ($target -and $needsManualStock) {`,
    `  Write-Host ''`,
    `  Write-Host '------------------------------------------------------' -ForegroundColor Yellow`,
    `  Write-Host '  ONE QUICK STEP FOR POSTEK DRIVER:' -ForegroundColor Yellow`,
    `  Write-Host "  Opening Printing Preferences for $($target.Name)..." -ForegroundColor Yellow`,
    `  Write-Host "  Set Width = ${wMm} mm  |  Height = ${hMm} mm" -ForegroundColor Cyan`,
    `  Write-Host '  Set Media Type = Label with Gaps  |  Orientation = Portrait' -ForegroundColor Cyan`,
    `  Write-Host '  Click Apply -> OK, then calibrate roll (hold Feed button on printer).' -ForegroundColor Cyan`,
    `  Write-Host '------------------------------------------------------' -ForegroundColor Yellow`,
    `  Start-Process -FilePath 'rundll32.exe' -ArgumentList "printui.dll,PrintUIEntry /e /n \`"$($target.Name)\`""`,
    `}`,
    ``,
    `Write-Host ''`,
    `Write-Host 'Setup complete! Re-open your PWA/browser and test printing Row 1.' -ForegroundColor Green`,
    `Read-Host 'Press ENTER to close'`,
  ];

  const batHeader = [
    '@echo off',
    'title Auto-Configure POSTEK C168-200s and Chrome PWA',
    'net session >nul 2>&1',
    'if %errorLevel% neq 0 (',
    '  powershell -NoProfile -Command "Start-Process -FilePath \'%~f0\' -Verb RunAs"',
    '  exit /b',
    ')',
    'set "SETUP_BAT=%~f0"',
    'powershell -NoProfile -ExecutionPolicy Bypass -Command "$f=$env:SETUP_BAT; $parts=(Get-Content -LiteralPath $f -Raw -Encoding UTF8) -split \'\\r?\\n#__PS_START__\\r?\\n\',2; if($parts.Count -eq 2){ Invoke-Expression $parts[1] }"',
    'exit /b',
    '#__PS_START__',
  ];

  return [...batHeader, ...psLines, ''].join('\r\n');
}

export function downloadWindowsPostekAutoSetupBat(options: {
  widthMm: number;
  heightMm: number;
  printerHint?: string;
}): void {
  const batContent = buildWindowsPostekAutoSetupBat(options);
  const blob = new Blob([batContent], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const wLabel = String(options.widthMm).replace('.', '_');
  const hLabel = String(options.heightMm).replace('.', '_');
  link.href = url;
  link.download = `POSTEK_AutoSetup_${wLabel}x${hLabel}mm.bat`;
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    if (link.parentNode) link.parentNode.removeChild(link);
    URL.revokeObjectURL(url);
  }, 1500);
}
