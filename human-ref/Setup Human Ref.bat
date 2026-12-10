@echo off
setlocal
title Human Scale Reference — Setup & Launch
rem Independent setup + Answerly bridge launcher (no dependency on the rest of the project).

set "HOME_DIR=%USERPROFILE%\human-scale-ref"
for /f "usebackq delims=" %%p in (`powershell -NoProfile -Command "$d='D:\human-scale-ref'; $u=Join-Path $env:USERPROFILE 'human-scale-ref'; if (Test-Path ($d+'\bridge\answerly-server.js')) { $d } elseif (Test-Path ($u+'\bridge\answerly-server.js')) { $u } else { try { $i=[IO.DriveInfo]::new('D'); if (-not ($i.IsReady -and $i.DriveType -eq 'Fixed')) { throw 'no D' }; $null=New-Item -ItemType Directory $d -Force -ErrorAction Stop; $t=$d+'\.write-test'; Set-Content $t 'x' -ErrorAction Stop; Remove-Item $t; $d } catch { $u } }"`) do set "HOME_DIR=%%p"
set "PAGE=http://127.0.0.1:5175/"

if not "%~1"=="copied" (
  echo.
  echo  ==============================================
  echo    Human Scale Reference — Standalone Setup
  echo    ^(independent Answerly bridge included^)
  echo  ==============================================
  echo.
)

if /I not "%~dp0"=="%HOME_DIR%\" (
  echo  [1/3] Copying files to %HOME_DIR% ...
  robocopy "%~dp0." "%HOME_DIR%" /E /XD jobs-answerly /NFL /NDL /NJH /NJS /NP >nul
  if errorlevel 8 (
    echo  Could not copy files. Close open files in that folder and retry.
    pause
    exit /b 1
  )
  powershell -NoProfile -Command "Get-ChildItem -LiteralPath '%HOME_DIR%' -Recurse -File | Unblock-File" >nul 2>&1
  call "%HOME_DIR%\Setup Human Ref.bat" copied
  exit /b
)

cd /d "%HOME_DIR%\bridge"
echo  [1/3] Files are in %HOME_DIR%
if not exist "answerly-server.js" (
  echo  [FAIL] bridge\answerly-server.js missing.
  pause
  exit /b 1
)

echo  [2/3] Checking Node.js ...
where node >nul 2>&1 || call :refresh_path
where node >nul 2>&1
if errorlevel 1 (
  echo        Installing Node.js LTS for this user...
  winget install OpenJS.NodeJS.LTS --scope user --silent --accept-package-agreements --accept-source-agreements
  call :refresh_path
)
where node >nul 2>&1
if errorlevel 1 (
  echo  Install Node.js LTS from https://nodejs.org then run this again.
  start "" https://nodejs.org
  pause
  exit /b 1
)
echo        OK

rem Register humanref-bridge:// protocol so "Connect bridge" in the browser can start the bridge.
reg add "HKCU\Software\Classes\humanref-bridge" /ve /d "URL:Human Scale Reference Bridge" /f >nul 2>&1
reg add "HKCU\Software\Classes\humanref-bridge" /v "URL Protocol" /d "" /f >nul 2>&1
reg add "HKCU\Software\Classes\humanref-bridge\shell\open\command" /ve /d "\"%ComSpec%\" /c \"\"%HOME_DIR%\bridge\start-answerly.bat\"\"" /f >nul 2>&1

echo  [3/3] Starting independent Answerly bridge ...
powershell -NoProfile -ExecutionPolicy Bypass -File "%HOME_DIR%\bridge\free-port.ps1" >nul 2>&1
start "Human Scale Reference Bridge" cmd /k "cd /d ""%HOME_DIR%\bridge"" && title Human Scale Reference Bridge && node answerly-server.js"
echo        Waiting for http://127.0.0.1:5175/answerly/health ...
powershell -NoProfile -Command "$end=(Get-Date).AddSeconds(45); while((Get-Date) -lt $end){ try { $a=Invoke-RestMethod http://127.0.0.1:5175/answerly/health -TimeoutSec 2; if($a.ok -and $a.service -eq 'answerly-bridge'){ Write-Host '        Connected.'; exit 0 } } catch {}; Start-Sleep 2 }; exit 1"
if errorlevel 1 (
  echo  Bridge did not start. Check the bridge window for errors.
  pause
  exit /b 1
)

echo.
echo  Opening Human Scale Reference at %PAGE%
echo  Use the Settings gear icon in the top-right to paste your Answerly token or edit the prompt.
echo.
set "CHROME=C:\Program Files\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if exist "%CHROME%" (start "" "%CHROME%" "%PAGE%") else (start "" "%PAGE%")
timeout /t 12 >nul
exit /b 0

:refresh_path
for /f "usebackq delims=" %%p in (`powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')"`) do set "PATH=%%p"
exit /b 0
