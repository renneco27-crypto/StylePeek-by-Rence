$ErrorActionPreference = "Stop"
$toolsDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$vbsPath = Join-Path $toolsDir "start_daemon_silent.vbs"
if (-not (Test-Path $vbsPath)) { throw "Missing $vbsPath" }

# 1. Per-user Windows Startup entry (runs silently on every login)
$startupDir = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\Startup"
New-Item -ItemType Directory -Path $startupDir -Force | Out-Null
$startupVbs = Join-Path $startupDir "StylePeekDaemon.vbs"
Copy-Item -Path $vbsPath -Destination $startupVbs -Force
# Write explicit absolute path into Startup copy since Startup runs from a different folder
$daemonPath = Join-Path $toolsDir "sp_local_daemon.mjs"
Set-Content -Path $startupVbs -Encoding ASCII -Value @"
Set shell = CreateObject("WScript.Shell")
shell.Run "node ""$daemonPath""", 0, False
"@

# 2. Per-user stylepeek-daemon:// URI protocol handler (zero admin rights needed)
$protoRoot = "HKCU:\Software\Classes\stylepeek-daemon"
$cmdKey = Join-Path $protoRoot "shell\open\command"
New-Item -Path $cmdKey -Force | Out-Null
Set-ItemProperty -Path $protoRoot -Name "(Default)" -Value "URL:StylePeek Video Daemon"
New-ItemProperty -Path $protoRoot -Name "URL Protocol" -Value "" -PropertyType String -Force | Out-Null
Set-ItemProperty -Path $cmdKey -Name "(Default)" -Value "wscript.exe `"$vbsPath`""

Write-Output "Startup registered: $startupVbs"
Write-Output "Protocol registered: stylepeek-daemon:// -> $vbsPath"
