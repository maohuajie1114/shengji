@echo off
setlocal
cd /d "%~dp0"
set "reviewArgs="
if /I "%~1"=="--no-browser" set "reviewArgs=--no-browser"
if not exist "build\doubleup.exe" (
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\build.ps1" game
    if errorlevel 1 goto offline
)
if not exist "build\manual.exe" (
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\build.ps1" manual
    if errorlevel 1 goto offline
)
if exist "%USERPROFILE%\miniconda3\python.exe" (
    "%USERPROFILE%\miniconda3\python.exe" review.py %reviewArgs%
) else (
    python review.py %reviewArgs%
)
if errorlevel 1 goto offline
exit /b 0
:offline
if defined reviewArgs exit /b 1
echo Unable to start local engine. Opening offline replay.
start "" "web\index.html"
pause
