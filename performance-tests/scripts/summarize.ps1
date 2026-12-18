# Od .jtl fajlova pravi summary.csv.
# Ime fajla nosi dimenzije: <ip>__<scenario>__<variant>__<fields>__u<users>__r<run>.jtl
# Obradu redova radi JtlAggregator.cs (tokovi, zagrevanje, prekinuti tokovi); ovde su statistika i upis.
param(
    [string[]]$RawDirs,
    [string]$Out,
    [double]$WarmupSeconds = 30,
    [string]$SqlCounts,
    [string]$Expected
)
. (Join-Path $PSScriptRoot 'common.ps1')
if (-not ('JtlAggregator' -as [type])) { Add-Type -Path (Join-Path $PSScriptRoot 'JtlAggregator.cs') }

if (-not $RawDirs) {
    # Podrazumevano: sva ponavljanja punog merenja (smoke ima svoj summary)
    $RawDirs = @(Get-ChildItem (Join-Path $ResultsDir 'raw') -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -like 'run*' } | ForEach-Object { $_.FullName })
}
if (-not $Out) { $Out = Join-Path $ResultsDir 'summary.csv' }
if (-not $SqlCounts) { $SqlCounts = Join-Path $ResultsDir 'sql-counts.csv' }
if (-not $Expected) { $Expected = Join-Path $JmeterDir 'data\expected.csv' }

$Columns = 'ip', 'scenario', 'step', 'variant', 'query_fields', 'users', 'run', 'samples', 'errors', 'timeouts', 'error_pct',
'mean_ms', 'median_ms', 'p90_ms', 'p95_ms', 'p99_ms', 'min_ms', 'max_ms', 'throughput_rps',
'mean_bytes', 'mean_connect_ms', 'http_requests_per_flow', 'sql_queries'

$expectedHttp = @{}
foreach ($r in (Read-Csv $Expected)) { $expectedHttp["$($r.ip)|$($r.scenario)|$($r.variant)|$($r.query_fields)"] = [int]$r.http_requests }
$sqlQueries = @{}
foreach ($r in (Read-Csv $SqlCounts)) { $sqlQueries["$($r.ip)|$($r.scenario)|$($r.variant)|$($r.query_fields)"] = $r.sql_queries }

# Percentil metodom najbližeg ranga nad sortiranim nizom
function Get-Percentile([double[]]$Sorted, [double]$P) {
    $idx = [math]::Ceiling($P / 100 * $Sorted.Length) - 1
    return $Sorted[[math]::Max(0, [int]$idx)]
}

# Jedan red summary.csv iz akumulatora (trajanja u ms, greške i od njih timeout-i, bajtovi, Connect, broj HTTP uzoraka)
function New-SummaryRow($Dims, [string]$Step, $Acc, [double]$Bytes, [double]$Connect, [double]$Http,
    [int]$Flows, [double]$WindowSec, $Sql) {
    $sorted = $Acc.Values.ToArray(); [array]::Sort($sorted)
    $n = $sorted.Length
    $sum = 0.0; foreach ($v in $sorted) { $sum += $v }
    return [pscustomobject]@{
        ip = $Dims.ip; scenario = $Dims.scenario; step = $Step; variant = $Dims.variant; query_fields = $Dims.fields
        users = $Dims.users; run = $Dims.run; samples = $n; errors = $Acc.Errors; timeouts = $Acc.Timeouts
        error_pct = Format-Number (100.0 * $Acc.Errors / $n) '0.##'
        mean_ms = Format-Number ($sum / $n) '0.##'
        median_ms = Format-Number (Get-Percentile $sorted 50)
        p90_ms = Format-Number (Get-Percentile $sorted 90)
        p95_ms = Format-Number (Get-Percentile $sorted 95)
        p99_ms = Format-Number (Get-Percentile $sorted 99)
        min_ms = Format-Number $sorted[0]
        max_ms = Format-Number $sorted[$n - 1]
        throughput_rps = Format-Number ($n / $WindowSec) '0.###'
        mean_bytes = Format-Number ($Bytes / $n) '0.#'
        mean_connect_ms = Format-Number ($Connect / $n) '0.###'
        http_requests_per_flow = Format-Number ($Http / $Flows) '0.##'
        sql_queries = $Sql
    }
}

$rows = New-Object System.Collections.Generic.List[object]
$files = @(foreach ($dir in $RawDirs) { Get-ChildItem -Path $dir -Filter '*.jtl' -File })

foreach ($file in $files) {
    $parts = $file.BaseName -split '__'
    if ($parts.Count -ne 6 -or $parts[4] -notmatch '^u\d+$' -or $parts[5] -notmatch '^r\d+$') {
        Write-Warning "Preskačem $($file.Name): ime nije u obliku ip__scenario__variant__fields__uN__rR"
        continue
    }
    $dims = @{ ip = $parts[0]; scenario = $parts[1]; variant = $parts[2]; fields = (Get-FieldsFromTag $parts[3])
        users = [int]$parts[4].Substring(1); run = [int]$parts[5].Substring(1) }
    $key = "$($dims.ip)|$($dims.scenario)|$($dims.variant)|$($dims.fields)"
    $need = if ($expectedHttp.ContainsKey($key)) { $expectedHttp[$key] } else { -1 }

    $r = [JtlAggregator]::Aggregate($file.FullName, $need, $WarmupSeconds, ($dims.ip -eq 'IP3'))
    if ($r.NoFlowId -gt 0) { Write-Warning "$($file.Name): $($r.NoFlowId) uzoraka bez flow_id (ne ulaze u obradu)" }
    if ($r.Kept -eq 0) { Write-Warning "$($file.Name): nema završenih tokova u merenom prozoru"; continue }

    $flows = $r.Kept
    $sql = if ($sqlQueries.ContainsKey($key)) { $sqlQueries[$key] } else { '' }
    $t = $r.Total
    $rows.Add((New-SummaryRow $dims 'TOTAL' $t $t.Bytes $t.Connect $t.Http $flows $r.WindowSec $sql))
    foreach ($screen in $r.ScreenOrder) {
        $a = $r.Screens[$screen]
        $rows.Add((New-SummaryRow $dims $screen $a $a.Bytes $a.Connect $a.Http $flows $r.WindowSec ''))
    }
    # U IP1 je tok jedan zahtev, pa je jedini red TOTAL
    if ($dims.ip -ne 'IP1') {
        foreach ($label in $r.LabelOrder) {
            $a = $r.Labels[$label]
            $bytes = $a.Bytes; $conn = $a.Connect; $http = $a.Http
            if ($r.ParentLabels.Contains($label)) {
                # Roditeljski uzorak paralelnog bloka: bajtovi, konekcije i broj zahteva iz njegove dece
                $bytes = 0.0; $conn = 0.0; $http = 0
                foreach ($child in $r.LabelOrder) {
                    if ($child.StartsWith("$label/")) { $c = $r.Labels[$child]; $bytes += $c.Bytes; $conn += $c.Connect; $http += $c.Http }
                }
            }
            $rows.Add((New-SummaryRow $dims $label $a $bytes $conn $http $flows $r.WindowSec ''))
        }
    }
    Write-Output ("{0}: tokova {1}, neuspešnih {2} (timeout {7}) (odbačeno: zagrevanje {3}, prekinuto krajem testa {4}; nepotpunih {5}; HTTP po toku {6})" -f
        $file.Name, $flows, $t.Errors, $r.Warmup, $r.Cut, $r.Incomplete, $r.ExpectedHttp, $t.Timeouts)
}

# Redosled: TOTAL, ekrani (IP3), pa koraci po labeli
$stepOrder = { if ($_.step -eq 'TOTAL') { 0 } elseif ($_.step -notmatch '[/\d]') { 1 } else { 2 } }
$sortedRows = $rows | Sort-Object ip, scenario, variant, query_fields, @{ e = { [int]$_.users } }, @{ e = { [int]$_.run } }, @{ e = $stepOrder }, step
New-Item -ItemType Directory -Force (Split-Path -Parent $Out) | Out-Null
Write-CsvFile -Path $Out -Columns $Columns -Rows $sortedRows
Write-Output "Upisano: $Out ($($rows.Count) redova iz $($files.Count) fajlova)"
