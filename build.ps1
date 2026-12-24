param(
  [ValidateSet("game","rules","deal","manual","test","all")][string]$Target = "game"
)
$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot
$vswhere = Join-Path ${env:ProgramFiles(x86)} "Microsoft Visual Studio\Installer\vswhere.exe"
$install = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (!$install) { throw "Install Visual Studio Build Tools with MSVC x64 and Windows SDK." }
$setup = Join-Path $install "VC\Auxiliary\Build\vcvars64.bat"
New-Item -ItemType Directory -Force -Path build | Out-Null

function Build-Target([string]$Name,[string]$Sources) {
  $dir = "build\$Name-obj"
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $command = "call ""$setup"" >nul && cl /nologo /std:c++17 /O2 /EHsc /utf-8 /W4 /Isrc /Fo$dir\ /Fe:build\$Name.exe $Sources"
  & $env:ComSpec /d /c $command
  if ($LASTEXITCODE) { throw "Build failed for $Name" }
}
$engine = "src\rules.cpp src\deal.cpp src\engine.cpp src\strategy.cpp src\search.cpp"
if ($Target -in "rules","test","all") { Build-Target "rules_test" "src\rules.cpp tests\rules_test.cpp" }
if ($Target -in "deal","test","all") { Build-Target "deal_test" "src\rules.cpp src\deal.cpp tests\deal_test.cpp" }
if ($Target -in "game","all") { Build-Target "doubleup" "$engine src\main.cpp" }
if ($Target -in "game","manual","all") { Build-Target "manual" "$engine src\estimate.cpp src\manual.cpp" }
if ($Target -in "test","all") {
  Build-Target "engine_test" "$engine tests\engine_test.cpp"
  Build-Target "manual_test" "$engine src\estimate.cpp tests\manual_test.cpp"
  Build-Target "estimate_test" "$engine src\estimate.cpp tests\estimate_test.cpp"
  foreach ($entry in "rules_test","deal_test","engine_test","manual_test","estimate_test") {
    & ".\build\$entry.exe"
    if ($LASTEXITCODE) { throw "$entry failed" }
  }
}
