$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not [Environment]::Is64BitProcess) { throw 'Usar PowerShell de 64 bits' }
$zip = Join-Path $PSScriptRoot 'age.zip'
Invoke-WebRequest -UseBasicParsing 'https://github.com/FiloSottile/age/releases/download/v1.4.0/age-v1.4.0-windows-amd64.zip' -OutFile $zip
if ((Get-FileHash $zip).Hash -ne '127128b0b996b289f83515cf623665c720260cbfbb3546fbf5954e5f50b7b45f') { throw 'Descarga incorrecta' }
Expand-Archive $zip -DestinationPath .\herramientas -Force
foreach ($exe in @('age.exe','age-keygen.exe')) {
    $f = Get-ChildItem .\herramientas -Filter $exe -Recurse -File | Select-Object -First 1
    Copy-Item $f.FullName -Destination . -Force
}
if (!(Test-Path .\recuperacion.age)) {
    if ((Test-Path .\destino.txt) -or (Test-Path .\copias)) { throw 'Recuperar la clave existente' }
    Write-Host 'Crea una frase de recuperacion robusta y guardala en la boveda corporativa.'
    & cmd.exe /d /c '.\age-keygen.exe | .\age.exe -p -o recuperacion.age'
    if ($LASTEXITCODE) { throw 'Fallo la generacion de la clave protegida' }
}
Write-Host 'Repite la frase para validar la recuperacion.'
$publica = & cmd.exe /d /c '.\age.exe -d recuperacion.age | .\age-keygen.exe -y'
if ($LASTEXITCODE -or "$publica" -notmatch '^age1([a-z0-9]{58}|pq1[a-z0-9]{1800,2200})$') { throw 'Clave no validada' }
if ((Test-Path .\destino.txt) -and ((Get-Content .\destino.txt -Raw).Trim() -cne "$publica")) { throw 'El destino no coincide' }
Set-Content .\destino.txt -Encoding ascii -Value "$publica"
Write-Host 'DESTINO_CIFRADO_OK'
