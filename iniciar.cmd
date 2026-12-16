@echo off
rem Doble clic: arranca Casita Hub oculta (si no estaba corriendo) y abre una sola pestana.
cd /d "%~dp0"
if /i "%~1"=="supervisar" goto supervisar
curl -s -o nul --max-time 2 http://127.0.0.1:11434/api/tags || start "Ollama" /min "%LocalAppData%\Programs\Ollama\ollama.exe" serve
curl -s -o nul --max-time 2 http://127.0.0.1:4300/api/auth/state && exit /b 0
powershell.exe -NoProfile -Command "Start-Process -FilePath $env:ComSpec -ArgumentList '/d /c .\iniciar.cmd supervisar' -WorkingDirectory '%~dp0.' -WindowStyle Hidden"
timeout /t 6 /nobreak >nul
start "" http://127.0.0.1:4300
exit /b 0

:supervisar
curl -s -o nul --max-time 2 http://127.0.0.1:4300/api/auth/state && exit /b 0
echo ---- inicio %DATE% %TIME% ---->> casita-hub.log
call npm.cmd start >> casita-hub.log 2>&1
if "%errorlevel%"=="0" exit /b 0
powershell.exe -NoProfile -Command "Start-Sleep -Seconds 3"
goto supervisar
