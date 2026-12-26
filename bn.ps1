<#
.SYNOPSIS
  Commandes du projet BrightNest (Windows PowerShell 5.1 et PowerShell 7).

.EXAMPLE
  .\bn.ps1 install          # dépendances (registre npm public) + images OpenMoji
  .\bn.ps1 add nom-paquet   # ajoute une dépendance (ajouter -Dev pour devDependencies)
  .\bn.ps1 dev              # serveur de développement http://localhost:5173
  .\bn.ps1 check            # tests + build complet (à lancer avant chaque livraison)
  .\bn.ps1 e2e              # build + tests de bout en bout dans Microsoft Edge
  .\bn.ps1 preview          # build servi sous /brightnest/ comme sur GitHub Pages
  .\bn.ps1 staging          # copie stable du build pour tester (http://localhost:4180/brightnest/), relancer = mettre à jour

  Si l'exécution des scripts est bloquée :
  powershell -ExecutionPolicy Bypass -File .\bn.ps1 check
#>
param(
  [Parameter(Position = 0)]
  [ValidateSet('install', 'add', 'images', 'dev', 'test', 'build', 'check', 'e2e', 'preview', 'extract-concepts', 'build-words', 'build-maps', 'build-stories', 'legacy-test', 'staging', 'help')]
  [string]$Command = 'help',
  [Parameter(Position = 1, ValueFromRemainingArguments = $true)]
  [string[]]$Packages = @(),
  [switch]$Dev
)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

function Invoke-Step([string]$Label, [scriptblock]$Action) {
  Write-Host "==> $Label" -ForegroundColor Cyan
  & $Action
  if ($LASTEXITCODE -ne 0) { throw "Échec : $Label (code $LASTEXITCODE)" }
}

switch ($Command) {
  'install' {
    Invoke-Step 'npm install' { npm install --no-fund --no-audit }
    Invoke-Step 'images OpenMoji' { node tools/sync-images.mjs }
  }
  'add' {
    if ($Packages.Count -eq 0) { throw 'Indiquer au moins un paquet : .\bn.ps1 add nom-paquet [-Dev]' }
    $saveFlag = if ($Dev) { '--save-dev' } else { '--save' }
    Invoke-Step "npm install $Packages" { npm install $saveFlag --no-fund --no-audit @Packages }
  }
  'images' { Invoke-Step 'images OpenMoji' { node tools/sync-images.mjs } }
  'dev' {
    if (-not (Test-Path 'public/images/emoji')) { Invoke-Step 'images OpenMoji' { node tools/sync-images.mjs } }
    npx vite
  }
  'test' { Invoke-Step 'tests' { npx vitest run } }
  'build' { Invoke-Step 'build' { npm run build } }
  'check' {
    Invoke-Step 'tests' { npx vitest run }
    Invoke-Step 'build (images + TypeScript + Vite)' { npm run build }
    Write-Host 'OK : tests et build réussis.' -ForegroundColor Green
  }
  'e2e' {
    Invoke-Step 'build' { npm run build }
    Invoke-Step 'tests de bout en bout (Edge)' { npx playwright test }
  }
  'staging' {
    # Stable copy, separate from dist/: rebuilding or running e2e tests does not disturb someone testing.
    Invoke-Step 'build' { npm run build }
    if (Test-Path '.staging') { Remove-Item -Recurse -Force '.staging' }
    Copy-Item -Recurse 'dist' '.staging'
    $listening = Get-NetTCPConnection -LocalPort 4180 -State Listen -ErrorAction SilentlyContinue
    if ($listening) {
      Write-Host 'Copie de test mise à jour : recharger la page (deux fois si l''ancienne version reste en cache).' -ForegroundColor Green
    } else {
      Write-Host 'Copie de test : http://localhost:4180/brightnest/' -ForegroundColor Green
      npx vite preview --outDir .staging --port 4180 --strictPort --base /brightnest/ --bypass-lock
    }
  }
  'preview' {
    Invoke-Step 'build' { npm run build }
    Write-Host 'Ouvrir http://localhost:4173/brightnest/' -ForegroundColor Green
    npx vite preview --base /brightnest/
  }
  'extract-concepts' { Invoke-Step 'concepts du lexique V2' { node tools/extract-concepts.mjs } }
  'build-words' { Invoke-Step 'mots des 4 langues' { node tools/build-words.mjs } }
  'build-maps' { Invoke-Step 'cartes de géographie' { node tools/build-maps.mjs } }
  'build-stories' { Invoke-Step 'histoires (ar/en/fr)' { node tools/build-stories.mjs } }
  'legacy-test' { Invoke-Step 'tests V2 archivée' { npm --prefix legacy/arabic-v2 test } }
  default { Get-Help -Detailed $PSCommandPath }
}
