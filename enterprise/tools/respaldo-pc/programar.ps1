param([Parameter(Mandatory=$true)][ValidatePattern('^[a-zA-Z0-9][a-zA-Z0-9.-]*$')][string]$Servidor)
$ErrorActionPreference = 'Stop'
$python = (Get-Command python.exe -CommandType Application).Source
$script = Join-Path $PSScriptRoot 'copia.py'
& $python -c "import sys;sys.exit(sys.version_info < (3,9))"
if ($LASTEXITCODE -ne 0) { throw 'Se necesita Python 3.9 o superior' }
& $python $script $Servidor
if ($LASTEXITCODE -ne 0) { throw 'Primera copia fallida. No se programa la tarea.' }
$accion = New-ScheduledTaskAction -Execute $python -Argument ('"'+$script+'" '+$Servidor)
$hora = New-ScheduledTaskTrigger -Daily -At '18:30'
$config = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 4)
$usuario = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive
Register-ScheduledTask -TaskName 'IMS-Copia-Diaria' -Action $accion -Trigger $hora -Settings $config -Principal $usuario -Force
