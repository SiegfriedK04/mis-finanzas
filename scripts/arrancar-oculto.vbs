' Arranca Casita Hub sin ventana ni pestaña de Terminal (una pestaña cerrada por error apagaba la app).
' La salida queda en casita-hub.log, en la raíz del proyecto (git la ignora).
' Si ya está corriendo en el puerto 4300, no abre otra.
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
shell.CurrentDirectory = root
If shell.Run("cmd /c curl -s -o nul --max-time 2 http://127.0.0.1:4300/api/auth/state", 0, True) = 0 Then WScript.Quit 0
shell.Run "cmd /c echo ---- inicio %DATE% %TIME% ---->> casita-hub.log & npm start >> casita-hub.log 2>&1", 0, False
