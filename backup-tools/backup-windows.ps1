$ErrorActionPreference = 'Stop'

# Run from this folder in PowerShell. Set these only in your local terminal session.
if (-not $env:SUPABASE_DB_URL) { throw 'Set SUPABASE_DB_URL to the project PostgreSQL connection string (use the direct/session pooler connection details from Supabase).' }
if (-not $env:SUPABASE_URL) { throw 'Set SUPABASE_URL to your Supabase project URL.' }
if (-not $env:SUPABASE_SERVICE_ROLE_KEY) { throw 'Set SUPABASE_SERVICE_ROLE_KEY locally. Never paste it into chat or commit it.' }
if (-not (Get-Command pg_dump -ErrorAction SilentlyContinue)) { throw 'PostgreSQL client tools (pg_dump) are required. Install them before running this backup.' }

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$dest = Join-Path (Get-Location) "backup-$stamp"
New-Item -ItemType Directory -Path $dest | Out-Null
$dbFile = Join-Path $dest 'database.dump'

Write-Host 'Creating PostgreSQL custom-format dump...'
& pg_dump --dbname=$env:SUPABASE_DB_URL --format=custom --no-owner --file=$dbFile
if ($LASTEXITCODE -ne 0) { throw 'pg_dump failed. Backup is incomplete; do not proceed with security changes.' }

Write-Host 'Downloading Storage objects from chat-media and music...'
$env:BACKUP_DIR = Join-Path $dest 'storage-export'
node (Join-Path $PSScriptRoot 'storage-backup.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Storage export failed. Backup is incomplete; do not proceed with security changes.' }

$hashes = Get-ChildItem -LiteralPath $dest -File -Recurse | Get-FileHash -Algorithm SHA256
$hashes | Select-Object Path, Hash | Export-Csv -NoTypeInformation (Join-Path $dest 'SHA256SUMS.csv')
Write-Host "Backup files created at: $dest"
Write-Host 'Next: restore into a separate staging project and compare row/object counts before touching production.'
