# Stop whatever is listening on the Answerly bridge port (default 5175).
param([int]$Port = 5175)
$ErrorActionPreference = 'SilentlyContinue'
$conns = Get-NetTCPConnection -LocalPort $Port -State Listen
foreach ($c in $conns) {
  if ($c.OwningProcess) {
    Stop-Process -Id $c.OwningProcess -Force
  }
}
Start-Sleep -Seconds 1
exit 0
