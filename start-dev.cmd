@echo off
rem Start the local dev server (http://localhost:4321)
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo [!] Node.js not found. Please install Node.js 22 or later from https://nodejs.org
  pause
  exit /b 1
)
echo Node.js version:
node -v
if not exist node_modules (
  echo Installing packages for the first time...
  call npm install
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
call npm start
pause
