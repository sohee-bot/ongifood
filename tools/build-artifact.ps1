# index.html 을 claude.ai 아티팩트에 올릴 수 있는 형태로 변환한다.
#
#   pwsh tools/build-artifact.ps1        →  dist/artifact.html
#
# 아티팩트 호스트는 파일을 자기 <!doctype><html><head>…</head><body> 안에 감싸고
# charset · viewport 를 직접 넣어 주므로 그 태그들은 걷어낸다.
# 아티팩트 CSP 는 외부 호스트 이미지를 전부 막기 때문에 /assets/ 로고는
# data URI 로 인라인해야 한다. (파비콘 링크는 404 가 나므로 제거 — 아티팩트
# 아이콘은 게시할 때 지정한 이모지를 그대로 쓴다.)
#
# 게시는 이 스크립트가 하지 못한다. 사람이나 Claude 가 Artifact 도구로
# 아래 URL 에 올려야 한다:
#   https://claude.ai/code/artifact/5ace3eeb-aedb-4d54-a358-b9e03b40b393

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$src  = Join-Path $root 'index.html'
$dist = Join-Path $root 'dist'
$out  = Join-Path $dist 'artifact.html'

# 본문에서 <img> 로 쓰이는 파일은 전부 인라인해야 한다. 아티팩트 CSP 가
# 외부 호스트 이미지를 막아서, 남겨 두면 깨진 이미지로 나온다.
$inline = @('logo-h.png', 'logo-h-light.png',          # 헤더·푸터 로고
            'case-01-daechi.jpg', 'case-02-eoullim.jpg') # 첫 전달 사례 사진

New-Item -ItemType Directory -Force -Path $dist | Out-Null
$lines = [IO.File]::ReadAllLines($src, [Text.Encoding]::UTF8)

$find = { param($needle) [Array]::FindIndex($lines, [Predicate[string]]{ param($l) $l.Trim() -eq $needle }) }
$headOpen  = & $find '<head>'
$headClose = & $find '</head>'
$bodyOpen  = & $find '<body>'
$bodyClose = [Array]::FindLastIndex($lines, [Predicate[string]]{ param($l) $l.Trim() -eq '</body>' })
if ($headOpen -lt 0 -or $headClose -lt 0 -or $bodyOpen -lt 0 -or $bodyClose -lt 0) {
  throw "index.html 의 head/body 경계를 찾지 못했습니다 (head $headOpen..$headClose, body $bodyOpen..$bodyClose)"
}

$strip = {
  param($l)
  $t = $l.Trim()
  ($t -like '<meta charset*') -or ($t -like '<meta name="viewport"*') -or
  ($t -like '<link rel="icon"*') -or ($t -like '<link rel="apple-touch-icon"*')
}

$head = @(); for ($i = $headOpen + 1; $i -lt $headClose; $i++) { if (-not (& $strip $lines[$i])) { $head += $lines[$i] } }
$body = @(); for ($i = $bodyOpen + 1; $i -lt $bodyClose; $i++) { $body += $lines[$i] }
$html = ($head + '' + $body) -join "`n"

foreach ($name in $inline) {
  $path = Join-Path $root "assets/$name"
  if (-not (Test-Path $path)) { throw "에셋 파일이 없습니다: $path" }
  $ref = "/assets/$name"
  $n = ([regex]::Matches($html, [regex]::Escape($ref))).Count
  if ($n -eq 0) { throw "$ref 참조가 index.html 에 없습니다 — 에셋 경로가 바뀌었는지 확인하세요" }
  $mime = switch ([IO.Path]::GetExtension($name).ToLower()) {
    '.png'  { 'image/png' }
    '.jpg'  { 'image/jpeg' }
    '.jpeg' { 'image/jpeg' }
    '.webp' { 'image/webp' }
    default { throw "인라인할 수 없는 형식입니다: $name" }
  }
  $html = $html.Replace($ref, "data:$mime;base64," + [Convert]::ToBase64String([IO.File]::ReadAllBytes($path)))
  "  인라인 $name  ($n 곳)"
}

# 남은 /assets/ 참조는 og:image 하나뿐이어야 한다 (meta 태그라 요청이 나가지 않음).
$left = [regex]::Matches($html, '/assets/[A-Za-z0-9._-]+') | ForEach-Object { $_.Value } | Sort-Object -Unique
$unexpected = $left | Where-Object { $_ -ne '/assets/og.png' }
if ($unexpected) { throw "인라인되지 않은 에셋 참조가 남았습니다: $($unexpected -join ', ')" }

[IO.File]::WriteAllText($out, $html, (New-Object Text.UTF8Encoding($false)))
"  → $out  ($([Math]::Round((Get-Item $out).Length / 1KB)) KB)"
"`n다음 단계: Artifact 도구로 위 파일을 아티팩트 5ace3eeb-… 에 게시 (favicon 은 넘기지 말 것)"
