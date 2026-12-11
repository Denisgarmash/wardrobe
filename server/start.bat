@echo off
rem Starts the cut-out server. Double-click this file.
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Get the LTS version from https://nodejs.org and run this file again.
  pause
  exit /b 1
)

rem The model package is the last to arrive: without it the install was never finished.
if not exist "node_modules\@imgly\background-removal-node\package.json" (
  echo Installing packages, this takes a few minutes...
  call npm install --omit=dev
  if errorlevel 1 (
    echo npm install failed. See the messages above.
    pause
    exit /b 1
  )
)

node src\index.js
pause
