param(
  [ValidateSet('install', 'uninstall')]
  [string]$Action = 'install',
  [string]$HomeDir = '',
  [string]$AppDataDir = '',
  [string]$McpUrl = 'http://127.0.0.1:45789/mcp',
  [string]$Gemini = '0',
  [string]$Claude = '0',
  [string]$OpenAI = '0'
)

$ErrorActionPreference = 'Stop'

if ([string]::IsNullOrWhiteSpace($HomeDir)) {
  $HomeDir = $env:USERPROFILE
}
if ([string]::IsNullOrWhiteSpace($HomeDir)) {
  exit 0
}

function Write-Utf8NoBom {
  param(
    [string]$Path,
    [string]$Text
  )
  $parent = Split-Path -Parent $Path
  if ($parent -and -not (Test-Path -LiteralPath $parent)) {
    New-Item -ItemType Directory -Path $parent -Force | Out-Null
  }
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($Path, $Text, $utf8NoBom)
}

function Read-JsonObjectSafe {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) {
    return [PSCustomObject]@{}
  }
  $raw = [System.IO.File]::ReadAllText($Path, [System.Text.Encoding]::UTF8)
  if ([string]::IsNullOrWhiteSpace($raw)) {
    return [PSCustomObject]@{}
  }
  try {
    $parsed = ConvertFrom-Json -InputObject $raw
  } catch {
    return $null
  }
  if ($null -eq $parsed -or $parsed -is [System.Array] -or $parsed -isnot [PSCustomObject]) {
    return $null
  }
  return $parsed
}

function Merge-JsonMcp {
  param(
    [string]$Path,
    [hashtable]$Entry
  )
  $root = Read-JsonObjectSafe -Path $Path
  if ($null -eq $root) {
    Write-Warning "Skipping corrupt or non-object JSON MCP config: $Path"
    return
  }

  $serversProp = $root.PSObject.Properties['mcpServers']
  if ($null -eq $serversProp -or $null -eq $serversProp.Value -or $serversProp.Value -isnot [PSCustomObject]) {
    $servers = [PSCustomObject]@{}
    if ($null -ne $serversProp) {
      $root.PSObject.Properties.Remove('mcpServers')
    }
    $root | Add-Member -MemberType NoteProperty -Name 'mcpServers' -Value $servers
  } else {
    $servers = $serversProp.Value
  }

  $entryObj = [PSCustomObject]$Entry
  if ($null -ne $servers.PSObject.Properties['vexelboard']) {
    $servers.PSObject.Properties.Remove('vexelboard')
  }
  $servers | Add-Member -MemberType NoteProperty -Name 'vexelboard' -Value $entryObj

  $json = (ConvertTo-Json -InputObject $root -Depth 20) + "`n"
  Write-Utf8NoBom -Path $Path -Text $json
}

function Remove-JsonMcp {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) {
    return
  }
  $root = Read-JsonObjectSafe -Path $Path
  if ($null -eq $root) {
    Write-Warning "Skipping corrupt or non-object JSON MCP config: $Path"
    return
  }
  $serversProp = $root.PSObject.Properties['mcpServers']
  if ($null -eq $serversProp -or $null -eq $serversProp.Value -or $serversProp.Value -isnot [PSCustomObject]) {
    return
  }
  $servers = $serversProp.Value
  if ($null -eq $servers.PSObject.Properties['vexelboard']) {
    return
  }
  $servers.PSObject.Properties.Remove('vexelboard')
  $json = (ConvertTo-Json -InputObject $root -Depth 20) + "`n"
  Write-Utf8NoBom -Path $Path -Text $json
}

function Upsert-CodexTomlMcp {
  param(
    [string]$Path,
    [string]$Url
  )
  $escapedUrl = $Url.Replace('\', '\\').Replace('"', '\"')
  $content = ''
  if (Test-Path -LiteralPath $Path) {
    $content = [System.IO.File]::ReadAllText($Path, [System.Text.Encoding]::UTF8) -replace "`r`n", "`n" -replace "`r", "`n"
  }

  $lines = @()
  if ($content.Length -gt 0) {
    $lines = $content.Split("`n")
  }

  $startIdx = -1
  $endIdx = $lines.Count
  for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -match '^\s*\[mcp_servers\.vexelboard\]\s*$') {
      $startIdx = $i
      for ($j = $i + 1; $j -lt $lines.Count; $j++) {
        if ($lines[$j] -match '^\s*\[') {
          $endIdx = $j
          break
        }
      }
      break
    }
  }

  if ($startIdx -ge 0) {
    $foundUrl = $false
    for ($k = $startIdx + 1; $k -lt $endIdx; $k++) {
      if ($lines[$k] -match '^\s*url\s*=') {
        $lines[$k] = "url = `"$escapedUrl`""
        $foundUrl = $true
        break
      }
    }
    if (-not $foundUrl) {
      $newLines = New-Object System.Collections.Generic.List[string]
      for ($idx = 0; $idx -lt $lines.Count; $idx++) {
        $newLines.Add($lines[$idx])
        if ($idx -eq $startIdx) {
          $newLines.Add("url = `"$escapedUrl`"")
        }
      }
      $lines = $newLines.ToArray()
    }
    $outText = ($lines -join "`n").TrimEnd("`n") + "`n"
  } else {
    $trimmed = $content.TrimEnd("`n")
    if ($trimmed.Length -gt 0) {
      $outText = "$trimmed`n`n[mcp_servers.vexelboard]`nurl = `"$escapedUrl`"`n"
    } else {
      $outText = "[mcp_servers.vexelboard]`nurl = `"$escapedUrl`"`n"
    }
  }

  Write-Utf8NoBom -Path $Path -Text $outText
}

function Remove-CodexTomlMcp {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) {
    return
  }
  $content = [System.IO.File]::ReadAllText($Path, [System.Text.Encoding]::UTF8) -replace "`r`n", "`n" -replace "`r", "`n"
  $lines = $content.Split("`n")

  $startIdx = -1
  $endIdx = $lines.Count
  for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -match '^\s*\[mcp_servers\.vexelboard\]\s*$') {
      $startIdx = $i
      for ($j = $i + 1; $j -lt $lines.Count; $j++) {
        if ($lines[$j] -match '^\s*\[') {
          $endIdx = $j
          break
        }
      }
      break
    }
  }

  if ($startIdx -lt 0) {
    return
  }

  $kept = New-Object System.Collections.Generic.List[string]
  for ($idx = 0; $idx -lt $lines.Count; $idx++) {
    if ($idx -ge $startIdx -and $idx -lt $endIdx) {
      continue
    }
    $kept.Add($lines[$idx])
  }

  $outText = ($kept.ToArray() -join "`n") -replace "`n{3,}", "`n`n"
  $outText = $outText.TrimStart("`n").TrimEnd("`n")
  if ($outText.Length -gt 0) {
    $outText += "`n"
  }
  Write-Utf8NoBom -Path $Path -Text $outText
}

if ($Action -eq 'install') {
  if ($Gemini -eq '1') {
    $geminiCfg = Join-Path $HomeDir '.gemini\config\mcp_config.json'
    Merge-JsonMcp -Path $geminiCfg -Entry @{ url = $McpUrl }
  }

  if ($Claude -eq '1') {
    $claudeCodeCfg = Join-Path $HomeDir '.claude.json'
    Merge-JsonMcp -Path $claudeCodeCfg -Entry @{ type = 'http'; url = $McpUrl }

    if (-not [string]::IsNullOrWhiteSpace($AppDataDir)) {
      $claudeDesktopDir = Join-Path $AppDataDir 'Claude'
      if (Test-Path -LiteralPath $claudeDesktopDir) {
        $claudeDesktopCfg = Join-Path $claudeDesktopDir 'claude_desktop_config.json'
        $bridgeScript = Join-Path $HomeDir '.claude\skills\vexelboard-canvas\scripts\vexel-mcp-stdio.mjs'
        Merge-JsonMcp -Path $claudeDesktopCfg -Entry @{
          command = 'node'
          args    = [string[]]@($bridgeScript)
        }
      }
    }
  }

  if ($OpenAI -eq '1') {
    $codexCfg = Join-Path $HomeDir '.codex\config.toml'
    Upsert-CodexTomlMcp -Path $codexCfg -Url $McpUrl
  }
} else {
  Remove-JsonMcp -Path (Join-Path $HomeDir '.gemini\config\mcp_config.json')
  Remove-JsonMcp -Path (Join-Path $HomeDir '.claude.json')
  if (-not [string]::IsNullOrWhiteSpace($AppDataDir)) {
    Remove-JsonMcp -Path (Join-Path $AppDataDir 'Claude\claude_desktop_config.json')
  }
  Remove-CodexTomlMcp -Path (Join-Path $HomeDir '.codex\config.toml')
}
