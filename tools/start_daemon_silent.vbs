Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
toolsDir = fso.GetParentFolderName(WScript.ScriptFullName)
daemonPath = fso.BuildPath(toolsDir, "sp_local_daemon.mjs")
shell.Run "node """ & daemonPath & """", 0, False
