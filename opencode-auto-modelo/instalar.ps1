# Instala o modo Auto no OpenCode (Windows, PowerShell).
# Uso, dentro desta pasta:  powershell -ExecutionPolicy Bypass -File .\instalar.ps1
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$env:PYTHONIOENCODING = "utf-8"

$origem  = Join-Path $PSScriptRoot "plugin\auto-modelo"
$destino = Join-Path $env:USERPROFILE ".config\opencode\plugins\auto-modelo"

New-Item -ItemType Directory -Force $destino | Out-Null
Copy-Item (Join-Path $origem "*") $destino -Force
Write-Output "Plugin copiado para $destino"

python (Join-Path $PSScriptRoot "configurar_auto.py")

# Recarrega a configuracao do OpenCode, se o CLI do app desktop estiver instalado
$cli = Get-ChildItem "$env:APPDATA\ai.opencode.desktop\cli\*\opencode-cli.exe" -ErrorAction SilentlyContinue |
  Sort-Object FullName -Descending | Select-Object -First 1
if ($cli) {
  & $cli.FullName reload
  Write-Output "Pronto. Se o Auto nao aparecer no seletor de modelos, feche e abra o OpenCode."
} else {
  Write-Output "Pronto. Feche e abra o OpenCode para o Auto aparecer no seletor de modelos."
}
