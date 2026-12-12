@echo off
rem Doble clic: arranca Mis Finanzas y abre una sola pestana.
cd /d "%~dp0"
curl -s -o nul --max-time 2 http://127.0.0.1:11434/api/tags || start "Ollama" /min "%LocalAppData%\Programs\Ollama\ollama.exe" serve
curl -s -o nul --max-time 2 http://127.0.0.1:4300/api/auth/state && exit /b 0
start "Mis Finanzas" /min cmd /k npm start
timeout /t 4 /nobreak >nul
start "" http://127.0.0.1:4300
