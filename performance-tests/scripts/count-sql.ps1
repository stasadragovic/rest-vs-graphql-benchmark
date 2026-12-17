# Broj SQL upita za jedan tok (scenario × varijanta), preko pg_stat_statements.
# Poziva ga run-experiment.ps1 dok backend radi sa odgovarajućom vrednošću taskboard.graphql.batching.
#
# Postupak: 1 iteracija za zagrevanje → pg_stat_statements_reset() → 1 merena iteracija → zbir DML upita.
# Tokeni stižu iz tokens.csv, pa prijava (SELECT po email-u) ne ulazi u brojanje.
param(
    [Parameter(Mandatory)] [string]$Jmx,
    [Parameter(Mandatory)] [string]$Ip,
    [Parameter(Mandatory)] [string]$Scenario,
    [Parameter(Mandatory)] [string]$Variant,
    [Parameter(Mandatory)] [string]$Fields,
    [Parameter(Mandatory)] [string]$Case,
    [Parameter(Mandatory)] [string]$Tokens,
    [Parameter(Mandatory)] [string]$WorkDir,
    [int]$Port = 8080
)
. (Join-Path $PSScriptRoot 'common.ps1')

$outCsv = Join-Path $ResultsDir 'sql-counts.csv'
$detailDir = Join-Path $WorkDir 'sql'
New-Item -ItemType Directory -Force $detailDir | Out-Null
$name = "${Ip}__${Scenario}__${Variant}__$(Get-FieldsTag $Fields)"

$props = @{
    case = $Case; scenario = $Scenario; fields = $Fields; port = $Port
    users = 1; loops = 1; duration = 600; rampup = 0; think = 0
    tokens = $Tokens; queries = (Join-Path $JmeterDir 'queries'); writeTasks = (Join-Path $JmeterDir 'data\ip1-write-tasks.csv')
}

# Broje se samo DML upiti aplikacije (SELECT/INSERT/UPDATE/DELETE), bez BEGIN/COMMIT/SET i bez ovog upita
$dmlFilter = "d.datname = '$DbName' AND s.query !~* 'pg_stat_statements' AND s.query ~* '^\s*(select|insert|update|delete)'"

foreach ($pass in 'warmup', 'measure') {
    # IP1-C: status mora da se promeni, inače nema UPDATE-a (Hibernate dirty checking)
    if ($Ip -eq 'IP1' -and $Scenario -eq 'C') { Reset-WriteTasks }
    if ($pass -eq 'measure') { Invoke-Psql 'SELECT pg_stat_statements_reset();' | Out-Null }

    $jtl = Join-Path $detailDir "$name.$pass.jtl"
    Remove-Item $jtl -ErrorAction SilentlyContinue
    $code = Invoke-JMeter -Jmx $Jmx -Jtl $jtl -Log (Join-Path $detailDir "$name.$pass.log") -Props $props
    $counts = Get-JtlCounts $jtl
    if ($code -ne 0 -or $counts.Failed -gt 0 -or $counts.Http -eq 0) {
        throw "count-sql $name ($pass): JMeter kod $code, HTTP $($counts.Http), neuspešnih $($counts.Failed) $($counts.Failures -join ', ')"
    }
}

$total = [int](Invoke-Psql "SELECT coalesce(sum(s.calls), 0) FROM pg_stat_statements s JOIN pg_database d ON d.oid = s.dbid WHERE $dmlFilter;")
$updates = [int](Invoke-Psql "SELECT coalesce(sum(s.calls), 0) FROM pg_stat_statements s JOIN pg_database d ON d.oid = s.dbid WHERE $dmlFilter AND s.query ~* '^\s*update';")
Invoke-Psql "SELECT s.calls || ' | ' || regexp_replace(s.query, '\s+', ' ', 'g') FROM pg_stat_statements s JOIN pg_database d ON d.oid = s.dbid WHERE $dmlFilter ORDER BY s.calls DESC;" |
    Set-Content -Path (Join-Path $detailDir "$name.txt") -Encoding utf8
if ($Ip -eq 'IP1' -and $Scenario -eq 'C') { Reset-WriteTasks }

# Upis u sql-counts.csv (postojeći red za istu kombinaciju se zamenjuje)
$rows = @(Read-Csv $outCsv | Where-Object { -not ($_.ip -eq $Ip -and $_.scenario -eq $Scenario -and $_.variant -eq $Variant -and $_.query_fields -eq $Fields) })
$rows += [pscustomobject]@{ ip = $Ip; scenario = $Scenario; variant = $Variant; query_fields = $Fields; http_requests = $counts.Http; sql_queries = $total; sql_updates = $updates }
Write-CsvFile -Path $outCsv -Columns 'ip', 'scenario', 'variant', 'query_fields', 'http_requests', 'sql_queries', 'sql_updates' `
    -Rows ($rows | Sort-Object ip, scenario, variant, query_fields)

Write-Output "$name : HTTP $($counts.Http), SQL $total (UPDATE $updates)"
