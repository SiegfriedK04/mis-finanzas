' Arranca Casita Hub sin ventana ni pestaña de Terminal (una pestaña cerrada por error apagaba la app).
' La salida queda en casita-hub.log, en la raíz del proyecto (git la ignora).
' Corre dentro de "iniciar.cmd supervisar": si el proceso se cae con error, vuelve a arrancar a los 3 s.
' Si ya está corriendo en el puerto 4300, no abre otra.
' Uso: wscript scripts\arrancar-oculto.vbs [motivo]
'   sin motivo  → al entrar a Windows o desde el botón «Reiniciar Casita»
'   vigilante   → la tarea «Casita - Vigilante» la encontró apagada y la levanta (queda en el log y en Estado › Servidor)
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
shell.CurrentDirectory = root
If shell.Run("cmd /c curl -s -o nul --max-time 3 http://127.0.0.1:4300/api/auth/state", 0, True) = 0 Then WScript.Quit 0
motivo = ""
If WScript.Arguments.Count > 0 Then motivo = LCase(WScript.Arguments(0))
If motivo <> "vigilante" Then motivo = ""
etiqueta = ""
If motivo <> "" Then etiqueta = " (" & motivo & ")"
shell.Run "cmd /c set CASITA_ARRANQUE=" & motivo & "& echo ---- arranque %DATE% %TIME%" & etiqueta & " ---->> casita-hub.log & .\iniciar.cmd supervisar", 0, False
