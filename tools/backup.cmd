@echo off
rem Run by Windows Task Scheduler every Sunday ("Veldrune weekly backup"). See tools/backup.mjs.
cd /d "%~dp0.."
if not exist "%LOCALAPPDATA%\Veldrune" mkdir "%LOCALAPPDATA%\Veldrune"
echo ==== %DATE% %TIME% >> "%LOCALAPPDATA%\Veldrune\backup.log"
node tools\backup.mjs >> "%LOCALAPPDATA%\Veldrune\backup.log" 2>&1
