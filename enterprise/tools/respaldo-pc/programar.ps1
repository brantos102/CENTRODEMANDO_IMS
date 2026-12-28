param([Parameter(Mandatory=$true)][ValidatePattern('^[a-zA-Z0-9][a-zA-Z0-9.-]*$')][string]$Servidor)
$ErrorActionPreference = 'Stop'
$python = Get-Command python.exe -CommandType Application -All |
    Where-Object { $_.Source -notlike '*\WindowsApps\*' } |
    Select-Object -First 1 -ExpandProperty Source
if (-not $python) { throw 'No se encontro Python fuera de WindowsApps.' }
Write-Host "Python seleccionado: $python"
$script = Join-Path $PSScriptRoot 'copia.py'
& $python -c "import sys;sys.exit(sys.version_info < (3,9))"
if ($LASTEXITCODE -ne 0) { throw 'Se necesita Python 3.9 o superior' }
& $python $script $Servidor
if ($LASTEXITCODE -ne 0) { throw 'Primera copia fallida. No se programa la tarea.' }
$copia = Get-ChildItem (Join-Path $PSScriptRoot 'copias') -Filter '*.sql.gz.age' | Sort-Object Name -Descending | Select-Object -First 1
& $python $script --verificar $copia.FullName (Join-Path $PSScriptRoot 'recuperacion.age')
if ($LASTEXITCODE -ne 0) { throw 'Fallo la recuperacion. No se programa.' }
$accion = New-ScheduledTaskAction -Execute $python -Argument ('"'+$script+'" '+$Servidor)
$hora = New-ScheduledTaskTrigger -Daily -At '16:30'
$config = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 4)
$usuario = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive
Register-ScheduledTask -TaskName 'IMS-Copia-Diaria' -Action $accion -Trigger $hora -Settings $config -Principal $usuario -Force
