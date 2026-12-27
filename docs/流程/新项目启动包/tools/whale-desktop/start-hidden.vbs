Option Explicit
' Launch whale-desktop without a console window
Dim fso, shell, dir, exe, bat
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
exe = fso.BuildPath(dir, "node_modules\electron\dist\electron.exe")
bat = fso.BuildPath(dir, "start.bat")
shell.CurrentDirectory = dir

If fso.FileExists(exe) Then
  shell.Run """" & exe & """ .", 0, False
ElseIf fso.FileExists(bat) Then
  shell.Run """" & bat & """", 0, False
Else
  MsgBox "electron.exe and start.bat not found in: " & dir, vbExclamation, "whale-desktop"
  WScript.Quit 1
End If
