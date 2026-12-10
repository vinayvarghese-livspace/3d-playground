# Independent standalone build for Human Scale Reference (human-ref/).
# Produces dist\human-scale-ref.zip with zero dependencies on the rest of the project.
$hrRoot = $PSScriptRoot
$repoRoot = Split-Path $hrRoot -Parent
$stage = Join-Path $env:TEMP 'Human-Scale-Reference'
$zip = Join-Path $repoRoot 'dist\human-scale-ref.zip'

Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path "$stage\images" -Force | Out-Null
New-Item -ItemType Directory -Path "$stage\bridge" -Force | Out-Null

# Top-level standalone web app + launcher
'index.html', 'human-ref.css', 'human-ref.js', 'standalone.js', 'mdim-core.js', 'Setup Human Ref.bat' |
  ForEach-Object { Copy-Item (Join-Path $hrRoot $_) $stage }

# Required SVG asset (and optional REF.png if present)
'Size Chart_MTS.svg' | ForEach-Object {
  Copy-Item (Join-Path $hrRoot "images\$_") "$stage\images"
}
if (Test-Path (Join-Path $hrRoot 'images\REF.png')) {
  Copy-Item (Join-Path $hrRoot 'images\REF.png') "$stage\images"
}

# Independent Answerly bridge (never include saved tokens or temp job folders)
'answerly.js', 'answerly-server.js', 'config.js', 'free-port.ps1', 'start-answerly.bat' |
  ForEach-Object { Copy-Item (Join-Path $hrRoot "bridge\$_") "$stage\bridge" }

# Normalize batch files to CRLF so Windows cmd.exe runs them reliably.
Get-ChildItem $stage -Recurse -Filter *.bat | ForEach-Object {
  $text = [IO.File]::ReadAllText($_.FullName) -replace "`r`n", "`n" -replace "`n", "`r`n"
  [IO.File]::WriteAllText($_.FullName, $text)
}

New-Item -ItemType Directory -Path (Split-Path $zip) -Force | Out-Null
Remove-Item $zip -Force -ErrorAction SilentlyContinue
Compress-Archive -Path "$stage\*" -DestinationPath $zip
Remove-Item $stage -Recurse -Force
Get-Item $zip | Select-Object FullName, Length
