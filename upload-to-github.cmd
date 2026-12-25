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

rem An unfinished rebase or merge leaves conflict markers in the files.
rem "git add -A" would commit them, so stop before touching anything.
if exist ".git\rebase-merge" goto unfinished
if exist ".git\rebase-apply" goto unfinished
if exist ".git\MERGE_HEAD" goto unfinished
rem "git stash pop" can leave the same markers without any of the files above.
for /f "delims=" %%F in ('git ls-files -u') do goto unmerged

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

rem GitHub refuses files over 100 MB. Once such a file is in a commit, no later upload works either,
rem so stop before the commit. Downloads for the project pages live under public\projects.
set "BIG="
for /r "public" %%F in (*) do if %%~zF GTR 104857600 (
  echo [!] Over 100 MB: %%F
  set "BIG=1"
)
if defined BIG goto toobig

rem An index.html next to the project's own files would replace the project page
set "PAGE="
for /d %%D in ("public\projects\*") do if exist "%%D\index.html" (
  echo [!] Move this into a "demo" folder: %%D\index.html
  set "PAGE=1"
)
if defined PAGE goto badpage

rem Some build tools put a .gitignore next to their output. Git then leaves those files out without
rem a word, and the page works here but not online. Say so, and go on.
for /f "delims=" %%F in ('git -c core.quotepath^=off ls-files --others --ignored --exclude-standard -- public/projects') do echo [!] Not uploaded, because a .gitignore skips it: %%F

git add -A
git diff --cached --quiet
if errorlevel 1 (
  git commit -m "%MSG%"
  if errorlevel 1 goto fail
) else (
  echo No new changes to commit.
)

rem Get changes made on GitHub first (for example the CNAME file), then push.
git fetch origin master
if errorlevel 1 goto offline
rem Everything was committed above. A file saved since then would get in the way, so start over.
git diff --quiet HEAD
if errorlevel 1 goto changed

rem Combine only when GitHub has something new. A merge that you finished by hand already has it,
rem and a rebase would ask you to solve the same conflict again.
git merge-base --is-ancestor FETCH_HEAD HEAD
if not errorlevel 1 goto push

rem Keep this in one block. cmd reads a whole block before it runs it, and the rebase can replace this file.
rem After "git rebase --abort" or "git reset" the file is back to the version that is running.
(
  git rebase FETCH_HEAD
  if not errorlevel 1 goto push
  if not exist ".git\rebase-merge" if not exist ".git\rebase-apply" (
    git reset --hard --quiet HEAD
    goto locked
  )
  echo.
  echo [!] These files were changed both on GitHub and on this PC, in the same place:
  echo.
  git diff --name-only --diff-filter=U
  echo.
  git rebase --abort
  if errorlevel 1 goto unfinished
  goto conflict
)

:push
git push origin master
if errorlevel 1 goto fail

echo.
echo Done. GitHub Actions will build and deploy the site in 1-2 minutes
echo (and the admin site too, when files under admin\ changed):
echo https://github.com/Friedturtleee/friedturtleee.github.io/actions
pause
exit /b 0

:badpage
echo.
echo     A web page you made goes in public\projects\NAME\demo\ with all of its files.
echo     Nothing was committed or uploaded. Move the files, then run this again.
pause
exit /b 1

:toobig
echo.
echo     GitHub does not accept files over 100 MB. Nothing was committed or uploaded.
echo     Move the file out of this folder and put it on GitHub Releases or a cloud drive.
echo     Then put that address in the "link" field of the project, and run this again.
pause
exit /b 1

:offline
echo.
echo [!] Could not get the latest version from GitHub. See the message above.
echo     Nothing was uploaded. Your changes are saved in a commit on this PC.
echo     Check the network, then run this again.
pause
exit /b 1

:changed
echo.
echo [!] Some files changed while this was running:
echo.
git diff --name-only HEAD
echo.
echo     Nothing was uploaded. Save your work, then run this again.
pause
exit /b 1

:locked
echo.
echo [!] Could not combine your version with the one on GitHub. See the message above.
echo     Usually another program has one of the files open.
echo     Nothing was uploaded. Your changes are saved in a commit on this PC.
echo     Close the programs that use this folder, then run this again.
pause
exit /b 1

:conflict
echo     Nothing was uploaded, and this folder is back to your own version.
echo     Your changes are saved in a commit on this PC.
echo     To combine both versions, run these in PowerShell:
echo       cd "%CD%"
echo       git pull --rebase origin master
echo       (edit the files above: keep what you want, delete the marker lines)
echo       git add -A
echo       git -c core.editor=true rebase --continue
echo     Then run this again.
pause
exit /b 1

:unmerged
echo.
echo [!] These files still have conflict markers, for example from "git stash pop":
echo.
git diff --name-only --diff-filter=U
echo.
echo     Nothing was committed or uploaded.
echo     Open each file, keep what you want, delete the marker lines. Then run in PowerShell:
echo       cd "%CD%"
echo       git add -A
echo     Then run this again.
pause
exit /b 1

:unfinished
echo.
echo [!] An earlier "git pull" or merge in this folder is not finished.
echo     Nothing was committed or uploaded.
echo.
git status
echo.
echo     To finish it: fix the files listed above, then run in PowerShell:
echo       cd "%CD%"
echo       git add -A
if exist ".git\MERGE_HEAD" echo       git commit --no-edit
if not exist ".git\MERGE_HEAD" echo       git -c core.editor=true rebase --continue
echo     To cancel it and go back to your own version, run this instead:
if exist ".git\MERGE_HEAD" echo       git merge --abort
if not exist ".git\MERGE_HEAD" echo       git rebase --abort
echo     Then run this again.
pause
exit /b 1

:fail
echo.
echo [!] Upload failed. See the message above.
pause
exit /b 1
