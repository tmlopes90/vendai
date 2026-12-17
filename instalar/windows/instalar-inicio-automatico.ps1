# VendAI — faz o servidor local (ou a ponte) iniciar sozinho quando o Windows liga
# e libera a porta no firewall. Rode como Administrador:
#   clique com o botão direito > "Executar com o PowerShell"  (ou: powershell -ExecutionPolicy Bypass -File instalar-inicio-automatico.ps1)
# Parâmetro opcional: -Ponte  (instala a ponte de impressão em vez do servidor local)
param([switch]$Ponte, [int]$Porta = 8080)

$ErrorActionPreference = 'Stop'
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Write-Host 'Abra o PowerShell como Administrador e rode de novo.' -ForegroundColor Red; exit 1
}
$raiz = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { Write-Host 'Node.js não encontrado. Instale o Node.js 22 LTS (nodejs.org) e rode de novo.' -ForegroundColor Red; exit 1 }
$versao = & $node -v
if ([int]($versao.TrimStart('v').Split('.')[0]) -lt 22) { Write-Host "Node $versao é antigo. Instale o Node.js 22 LTS ou mais novo." -ForegroundColor Red; exit 1 }

$script = if ($Ponte) { 'servidor\vendai-ponte.mjs' } else { 'servidor\vendai-local.mjs' }
$nome   = if ($Ponte) { 'VendAI Ponte de Impressao' } else { 'VendAI Servidor Local' }

$acao     = New-ScheduledTaskAction -Execute $node -Argument "--no-warnings `"$raiz\$script`"" -WorkingDirectory $raiz
$gatilho  = New-ScheduledTaskTrigger -AtStartup
$conta    = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$ajustes  = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
             -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero)
Register-ScheduledTask -TaskName $nome -Action $acao -Trigger $gatilho -Principal $conta -Settings $ajustes -Force | Out-Null
Start-ScheduledTask -TaskName $nome
Write-Host "Pronto: '$nome' inicia junto com o Windows e já está rodando." -ForegroundColor Green

if (-not $Ponte) {
  Get-NetFirewallRule -DisplayName 'VendAI' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
  New-NetFirewallRule -DisplayName 'VendAI' -Direction Inbound -Protocol TCP -LocalPort $Porta -Action Allow -Profile Private,Domain | Out-Null
  Write-Host "Porta $Porta liberada no firewall (rede privada)." -ForegroundColor Green
}
Write-Host 'Para parar: Agendador de Tarefas > encontre a tarefa > Finalizar / Desabilitar.'
