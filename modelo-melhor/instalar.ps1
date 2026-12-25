# Instala o modelo "Melhor" no OpenCode e no GitHub Copilot (Windows, PowerShell).
# Uso, dentro desta pasta:  powershell -ExecutionPolicy Bypass -File .\instalar.ps1
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$env:PYTHONIOENCODING = "utf-8"

# --- OpenCode: plugin + modelo "Melhor" no topo do seletor
$plugin = Join-Path $env:USERPROFILE ".config\opencode\plugins\auto-modelo"
New-Item -ItemType Directory -Force $plugin | Out-Null
Copy-Item (Join-Path $PSScriptRoot "opencode\plugin\auto-modelo\*") $plugin -Force
python (Join-Path $PSScriptRoot "opencode\configurar_opencode.py")
$cli = Get-ChildItem "$env:APPDATA\ai.opencode.desktop\cli\*\opencode-cli.exe" -ErrorAction SilentlyContinue |
  Sort-Object FullName -Descending | Select-Object -First 1
if ($cli) { & $cli.FullName reload }

# --- GitHub Copilot: roteador local + modelo "Melhor" no providers.json
$pasta = Join-Path $env:USERPROFILE ".config\melhor-gratis"
New-Item -ItemType Directory -Force $pasta | Out-Null
Copy-Item (Join-Path $PSScriptRoot "copilot\roteador.py") $pasta -Force
python (Join-Path $PSScriptRoot "copilot\configurar_copilot.py")

# Roteador iniciando junto com o Windows (atalho na pasta Inicializar, sem janela)
$pyw = (Get-Command pythonw -ErrorAction SilentlyContinue).Source
if (-not $pyw) { $pyw = Join-Path (Split-Path (Get-Command python).Source) "pythonw.exe" }
$roteador = Join-Path $pasta "roteador.py"
$atalho = Join-Path ([Environment]::GetFolderPath("Startup")) "Roteador Melhor (gratis).lnk"
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($atalho)
$s.TargetPath = $pyw; $s.Arguments = "`"$roteador`""; $s.WorkingDirectory = $pasta; $s.WindowStyle = 7
$s.Description = "Roteador local do modelo Melhor (GitHub Copilot)"; $s.Save()
Start-Process -FilePath $pyw -ArgumentList "`"$roteador`"" -WindowStyle Hidden

Write-Output ""
Write-Output "Pronto. Feche e abra o OpenCode e o GitHub Copilot: o 'Melhor' aparece no seletor de modelos."
Write-Output "Status do roteador do Copilot: http://127.0.0.1:18787/"
