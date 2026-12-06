@echo off
setlocal
cd /d "%~dp0"
title BGS Overlay Hub
set "NODE="

rem 1) use Node.js from the system if it is version 18 or newer
where node >nul 2>&1
if not errorlevel 1 (
  node -e "process.exit(+process.versions.node.split('.')[0]>=18?0:1)" >nul 2>&1
  if not errorlevel 1 set "NODE=node"
)
rem 2) otherwise use / download a portable copy into the runtime folder (no install, no admin)
if not defined NODE (
  if not exist "runtime\node.exe" (
    echo.
    echo  Node.js was not found. Downloading a portable copy once ^(about 30 MB^)...
    powershell -NoProfile -ExecutionPolicy Bypass -File "windows\get-node.ps1"
  )
  if exist "runtime\node.exe" set "NODE=%~dp0runtime\node.exe"
)
if not defined NODE (
  echo.
  echo  Could not get Node.js. Install the LTS version from https://nodejs.org and run this again.
  pause
  exit /b 1
)

echo.
echo  BGS Overlay Hub  -  BGS ^|^| Aurasonic ^|^| Visual Core
echo  Settings page:  http://localhost:7788/
echo  Keep this window open while you stream. Close it to stop the hub.
echo.
start "" "http://localhost:7788/"
"%NODE%" src\index.js %*
echo.
echo  The hub stopped.
pause
