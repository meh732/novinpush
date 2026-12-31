/**
 * Dedicated 100% offline Windows .bat auto-setup for Xprinter XP-80 / XP-58 thermal receipt printers.
 * Completely separate from POSTEK label printer settings — NEVER modifies any label printer
 * and NEVER deletes any printer in Windows.
 */
export function buildWindowsXp80AutoSetupBat(options?: {
  paperWidthMm?: 80 | 58;
}): string {
  const paperMm = options?.paperWidthMm === 58 ? 58 : 80;

  const psLines = [
    `$ErrorActionPreference = 'Continue'`,
    `Write-Host '======================================================' -ForegroundColor Cyan`,
    `Write-Host '  Xprinter XP-${paperMm} Thermal Receipt Printer Auto-Setup' -ForegroundColor Cyan`,
    `Write-Host '  NOTE: NEVER deletes any printer or touches POSTEK.' -ForegroundColor Green`,
    `Write-Host '======================================================' -ForegroundColor Cyan`,
    `Write-Host ''`,
    ``,
    `# 1. Ensure Print Spooler is running`,
    `$spooler = Get-Service -Name Spooler -ErrorAction SilentlyContinue`,
    `if ($spooler -and $spooler.Status -ne 'Running') {`,
    `  Write-Host '[!] Print Spooler is stopped. Starting...' -ForegroundColor Yellow`,
    `  Start-Service -Name Spooler -ErrorAction SilentlyContinue`,
    `  Start-Sleep -Seconds 2`,
    `}`,
    `Write-Host '[OK] Print Spooler is running.' -ForegroundColor Green`,
    ``,
    `# 2. Rescan USB in case printer dropped off USB`,
    `& pnputil.exe /scan-devices | Out-Null`,
    ``,
    `# 3. Find ONLY receipt printers (NEVER match POSTEK / label printers)`,
    `$printers = Get-Printer -ErrorAction SilentlyContinue`,
    `$target = $printers | Where-Object { $_.Name -match 'XP-80|XP-58|XP80|XP58|Xprinter|Receipt|POS-' -and $_.Name -notmatch 'POSTEK|TSC|Zebra|Label|Barcode' } | Select-Object -First 1`,
    ``,
    `Write-Host ''`,
    `if ($target) {`,
    `  Write-Host "[OK] Receipt printer found: $($target.Name)" -ForegroundColor Green`,
    `  Write-Host "     Driver              : $($target.DriverName)"`,
    `  Write-Host "     Port                : $($target.PortName)"`,
    `  Write-Host "     Status              : $($target.PrinterStatus)"`,
    ``,
    `  # Clear stuck jobs`,
    `  $jobs = Get-PrintJob -PrinterName $target.Name -ErrorAction SilentlyContinue`,
    `  if ($jobs) {`,
    `    $jobs | Remove-PrintJob -ErrorAction SilentlyContinue`,
    `    Write-Host "[OK] Cleared $($jobs.Count) stuck receipt job(s)." -ForegroundColor Green`,
    `  }`,
    ``,
    `  # Disable WorkOffline & resume if paused`,
    `  try {`,
    `    $wmi = Get-CimInstance -ClassName Win32_Printer -Filter "Name='$($target.Name.Replace("'","''"))'" -ErrorAction SilentlyContinue`,
    `    if ($wmi -and $wmi.WorkOffline) {`,
    `      $wmi | Set-CimInstance -Property @{ WorkOffline = $false } -ErrorAction SilentlyContinue`,
    `      Write-Host '[OK] Disabled Work Offline.' -ForegroundColor Green`,
    `    }`,
    `    if ($wmi -and $wmi.PrinterStatus -eq 1) {`,
    `      Invoke-CimMethod -InputObject $wmi -MethodName Resume -ErrorAction SilentlyContinue | Out-Null`,
    `      Write-Host '[OK] Resumed paused receipt printer.' -ForegroundColor Green`,
    `    }`,
    `  } catch {}`,
    ``,
    `  $cfg = Get-PrintConfiguration -PrinterName $target.Name -ErrorAction SilentlyContinue`,
    `  if ($cfg) {`,
    `    Write-Host "     Active Paper Size   : $($cfg.PaperSize)"`,
    `  }`,
    ``,
    `  # Reset Chrome/Edge sticky orientation back to Portrait (clears any stuck Landscape setting)`,
    `  $browserProcs = Get-Process -Name chrome,msedge -ErrorAction SilentlyContinue`,
    `  if ($browserProcs) {`,
    `    $ans = Read-Host '  Close Chrome/Edge now to reset Portrait print orientation cleanly? (Y/N, default Y)'`,
    `    if (-not $ans -or $ans -match '^[Yy]') {`,
    `      Stop-Process -Name chrome,msedge -Force -ErrorAction SilentlyContinue`,
    `      Start-Sleep -Seconds 2`,
    `    }`,
    `  }`,
    `  foreach ($root in @("$env:LOCALAPPDATA\\Google\\Chrome\\User Data", "$env:LOCALAPPDATA\\Microsoft\\Edge\\User Data")) {`,
    `    if (Test-Path $root) {`,
    `      Get-ChildItem -Path $root -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -eq 'Default' -or $_.Name -like 'Profile *' } | ForEach-Object {`,
    `        $cand = Join-Path $_.FullName 'Preferences'`,
    `        if (Test-Path $cand) {`,
    `          try {`,
    `            $raw = Get-Content $cand -Raw -Encoding UTF8`,
    `            $json = $raw | ConvertFrom-Json`,
    `            if ($json.printing -and $json.printing.print_preview_sticky_settings -and $json.printing.print_preview_sticky_settings.appState) {`,
    `              $appState = $json.printing.print_preview_sticky_settings.appState | ConvertFrom-Json`,
    `              $appState | Add-Member -NotePropertyName 'isLandscapeEnabled' -NotePropertyValue $false -Force`,
    `              $appState | Add-Member -NotePropertyName 'isHeaderFooterEnabled' -NotePropertyValue $false -Force`,
    `              $appState | Add-Member -NotePropertyName 'marginsType' -NotePropertyValue 1 -Force`,
    `              $appState | Add-Member -NotePropertyName 'scalingType' -NotePropertyValue 3 -Force`,
    `              $appState | Add-Member -NotePropertyName 'scaling' -NotePropertyValue '100' -Force`,
    `              $json.printing.print_preview_sticky_settings.appState = ($appState | ConvertTo-Json -Depth 12 -Compress)`,
    `              [System.IO.File]::WriteAllText($cand, ($json | ConvertTo-Json -Depth 32 -Compress), [System.Text.UTF8Encoding]::new($false))`,
    `              Write-Host "[OK] Reset browser print orientation to Portrait: $cand" -ForegroundColor Green`,
    `            }`,
    `          } catch {}`,
    `        }`,
    `      }`,
    `    }`,
    `  }`,
    ``,
    `  Write-Host ''`,
    `  Write-Host '------------------------------------------------------' -ForegroundColor Yellow`,
    `  Write-Host '  RECOMMENDED DRIVER CHECK FOR CLEAN AUTO-CUT:' -ForegroundColor Yellow`,
    `  Write-Host "  Opening Printing Preferences for $($target.Name)..." -ForegroundColor Yellow`,
    `  Write-Host '  1) Paper Size: 80(72.1) x 297 mm  |  Orientation: Portrait' -ForegroundColor Cyan`,
    `  Write-Host '  2) Advanced / Cutter: Feed and Cut (Partial/Full Cut)' -ForegroundColor Cyan`,
    `  Write-Host '  3) Save/Apply -> OK' -ForegroundColor Cyan`,
    `  Write-Host '------------------------------------------------------' -ForegroundColor Yellow`,
    `  Start-Process -FilePath 'rundll32.exe' -ArgumentList "printui.dll,PrintUIEntry /e /n \`"$($target.Name)\`""`,
    `} else {`,
    `  Write-Host '[!] No XP-80 / Xprinter receipt printer found in Windows.' -ForegroundColor Red`,
    `  Write-Host '    Installed printers:'`,
    `  $printers | ForEach-Object { Write-Host "     - $($_.Name) [$($_.PortName)]" }`,
    `}`,
    ``,
    `Write-Host ''`,
    `Write-Host 'Receipt setup complete! Test printing a receipt from POS.' -ForegroundColor Green`,
    `Read-Host 'Press ENTER to close'`,
  ];

  const batHeader = [
    '@echo off',
    `title Auto-Configure Xprinter XP-${paperMm} Receipt Printer`,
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

export function downloadWindowsXp80AutoSetupBat(options?: {
  paperWidthMm?: 80 | 58;
}): void {
  const paperMm = options?.paperWidthMm === 58 ? 58 : 80;
  const batContent = buildWindowsXp80AutoSetupBat({ paperWidthMm: paperMm });
  const blob = new Blob([batContent], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `XP${paperMm}_AutoSetup.bat`;
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    if (link.parentNode) link.parentNode.removeChild(link);
    URL.revokeObjectURL(url);
  }, 1500);
}
