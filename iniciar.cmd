@echo off
rem Doble clic: arranca Mis Finanzas (si no esta corriendo) y la abre en el navegador.
cd /d "%~dp0"
curl -s -o nul http://127.0.0.1:4300/api/auth/state || (start "Mis Finanzas" /min cmd /k npm start & timeout /t 4 /nobreak >nul)
start "" http://127.0.0.1:4300
