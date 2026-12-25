@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Potrzebny jest Node.js 22 lub nowszy.
  pause
  exit /b 1
)
set "STOL_OTWORZ=1"
node.exe "%~dp0stol.mjs"
if errorlevel 1 pause
