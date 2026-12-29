param(
    [switch]$Push
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$repoName = gh repo view (git -C $repoRoot remote get-url origin) --json nameWithOwner --jq .nameWithOwner
if ($LASTEXITCODE -ne 0 -or -not $repoName) {
    throw 'Could not resolve the GitHub repository.'
}

$wikiUrl = "https://github.com/$repoName.wiki.git"
$wikiClone = Join-Path ([IO.Path]::GetTempPath()) ("wiki-" + [guid]::NewGuid().ToString('N'))
git clone $wikiUrl $wikiClone
if ($LASTEXITCODE -ne 0) {
    throw "Create the initial Home page at https://github.com/$repoName/wiki before cloning the wiki."
}

$mapping = [ordered]@{
    'docs/wiki/Shopping.md' = 'Shopping.md'
    'docs/wiki/Home.md' = 'Home.md'
    'docs/wiki/_Sidebar.md' = '_Sidebar.md'
    'docs/ROADMAP.md' = 'Roadmap.md'
    'docs/ARCHITECTURE.md' = 'Architecture.md'
    'docs/DESIGN.md' = 'Design.md'
    'docs/SECURITY-ENGINEERING.md' = 'Security.md'
    'docs/QUALITY.md' = 'Quality.md'
    'docs/RESEARCH.md' = 'Research.md'
    'docs/RELEASE-VALIDATION.md' = 'Release-Validation.md'
}
$revision = git -C $repoRoot rev-parse HEAD
if ($LASTEXITCODE -ne 0) { throw 'Could not identify the source revision.' }
$repository = "https://github.com/$repoName/blob/$revision"
foreach ($source in $mapping.Keys) {
    $page = Get-Content -Raw -Encoding utf8 -LiteralPath (Join-Path $repoRoot $source)
    $page = $page.Replace('../../public/logo.svg', "https://raw.githubusercontent.com/$repoName/$revision/public/logo.svg")
    $page = $page.Replace('src="../screenshots/', "src=`"https://raw.githubusercontent.com/$repoName/$revision/docs/screenshots/")
    $page = $page.Replace('href="../screenshots/', "href=`"$repository/docs/screenshots/")
    $page = $page.Replace('../../README.md', "$repository/README.md")
    $page = $page.Replace('](../README.md', "]($repository/README.md")
    foreach ($entry in $mapping.GetEnumerator()) {
        $filename = [IO.Path]::GetFileName($entry.Key)
        $slug = [IO.Path]::GetFileNameWithoutExtension($entry.Value)
        $page = $page.Replace("](../$filename)", "]($slug)").Replace("]($filename)", "]($slug)")
    }
    $page = $page.Replace('](screenshots/', "]($repository/docs/screenshots/").Replace('](verification-results.json)', "]($repository/docs/verification-results.json)")
    $page = $page.Replace('](sbom/', "]($repository/docs/sbom/")
    [IO.File]::WriteAllText((Join-Path $wikiClone $mapping[$source]), $page)
}
git -C $wikiClone status --short
if (-not $Push) {
    Write-Output "Preview prepared at $wikiClone. Run with -Push to publish."
    return
}

git -C $wikiClone add -- Shopping.md Home.md _Sidebar.md Roadmap.md Architecture.md Design.md Security.md Quality.md Research.md Release-Validation.md
if ($LASTEXITCODE -ne 0) { throw 'Wiki staging failed.' }

git -C $wikiClone diff --cached --quiet
if ($LASTEXITCODE -eq 0) {
    Write-Output "Wiki is already current: https://github.com/$repoName/wiki"
    return
}
if ($LASTEXITCODE -ne 1) { throw 'Could not inspect wiki changes.' }

git -C $wikiClone commit -m 'docs: publish project engineering guide'
if ($LASTEXITCODE -ne 0) { throw 'Wiki commit failed.' }
git -C $wikiClone push
if ($LASTEXITCODE -ne 0) { throw 'Wiki push failed.' }

Write-Output "Published https://github.com/$repoName/wiki"
