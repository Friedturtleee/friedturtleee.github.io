@echo off
rem Commit all changes and push to GitHub (branch master).
rem Double-click it, or run in PowerShell:  .\upload-to-github.cmd "commit message"
cd /d "%~dp0"

where git >nul 2>nul
if errorlevel 1 (
  echo [!] git not found. Install Git for Windows: https://git-scm.com/download/win
  pause
  exit /b 1
)

rem Workflow files sent by Claude land in "Claude outputs" (Claude cannot write into .github).
rem Move them into .github\workflows.
if exist "Claude outputs\deploy.yml" (
  if not exist ".github\workflows" mkdir ".github\workflows"
  move /y "Claude outputs\deploy.yml" ".github\workflows\deploy.yml" >nul
  echo Moved deploy.yml into .github\workflows
)
if exist "Claude outputs\update-ratings.yml" (
  if not exist ".github\workflows" mkdir ".github\workflows"
  move /y "Claude outputs\update-ratings.yml" ".github\workflows\update-ratings.yml" >nul
  echo Moved update-ratings.yml into .github\workflows
)

if exist "Claude outputs\deploy-admin.yml" (
  if not exist ".github\workflows" mkdir ".github\workflows"
  move /y "Claude outputs\deploy-admin.yml" ".github\workflows\deploy-admin.yml" >nul
  echo Moved deploy-admin.yml into .github\workflows
)

set "MSG=%~1"
if "%MSG%"=="" set "MSG=Update site"

git add -A
git diff --cached --quiet
if errorlevel 1 (
  git commit -m "%MSG%"
  if errorlevel 1 goto fail
) else (
  echo No new changes to commit.
)

rem Get changes made on GitHub first (for example the CNAME file), then push.
git pull --rebase origin master
if errorlevel 1 goto fail

git push origin master
if errorlevel 1 goto fail

echo.
echo Done. GitHub Actions will build and deploy the site in 1-2 minutes
echo (and the admin site too, when files under admin\ changed):
echo https://github.com/Friedturtleee/friedturtleee.github.io/actions
pause
exit /b 0

:fail
echo.
echo [!] Upload failed. See the message above.
pause
exit /b 1
