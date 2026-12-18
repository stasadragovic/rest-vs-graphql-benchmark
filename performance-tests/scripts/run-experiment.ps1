# Pokreće merenje.
#
#   smoke: svaki test 1 VU, 10 s, bez zagrevanja; count-sql za sve kombinacije; na kraju PASS/FAIL
#   full:  jedno ponavljanje (-Run 1..3), nivoi VU i trajanja iz 1.7, rotacija varijanti
#
# Skripta sama pokreće i gasi backend (jar) pre svakog bloka varijante. Port mora biti slobodan.
param(
    [ValidateSet('smoke', 'full')] [string]$Mode = 'smoke',
    [ValidateRange(1, 3)] [int]$Run = 1,
    [ValidateSet('IP1', 'IP2', 'IP3', 'IP4')] [string[]]$Ip = @('IP1', 'IP2', 'IP4', 'IP3'),
    [string[]]$Scenario,
    [int]$Port = 8080,
    [switch]$Force,
    [switch]$Html,
    [switch]$SkipSqlCount
)
. (Join-Path $PSScriptRoot 'common.ps1')

$Smoke = $Mode -eq 'smoke'
$RunTag = if ($Smoke) { 0 } else { $Run }
$RunDir = Join-Path $ResultsDir (Join-Path 'raw' $(if ($Smoke) { 'smoke' } else { "run$Run" }))
$BackendDir = Join-Path $RepoRoot 'backend'
$Jar = Join-Path $BackendDir 'target\taskboard-0.0.1-SNAPSHOT.jar'
$TimeWaitLimit = 2000
$TimeWaitMaxWait = 150

# Testovi po IP-u (1.7). Blok = jedna varijanta backend-a/klijenta; pre svakog bloka backend se restartuje.
# Za REST varijante batching ne utiče na rad, pa backend radi sa podrazumevanom vrednošću (true).
$Matrix = [ordered]@{
    IP1 = @{ jmx = 'ip1-single.jmx'; scenarios = @('A', 'B', 'C'); users = @(1, 10, 50, 100, 200); duration = 90; think = 0
        blocks = @(
            @{ variant = 'rest'; batching = 'true'; fields = @('n/a') },
            @{ variant = 'gql-naive'; batching = 'false'; fields = @('same') },
            @{ variant = 'gql-batch'; batching = 'true'; fields = @('same', 'needed') }) }
    IP2 = @{ jmx = 'ip2-depth.jmx'; scenarios = @('D1', 'D2', 'D3', 'D4'); users = @(1, 10, 25, 50); duration = 90; think = 0
        blocks = @(
            @{ variant = 'rest-naive'; batching = 'true'; fields = @('n/a') },
            @{ variant = 'rest-batch'; batching = 'true'; fields = @('n/a') },
            @{ variant = 'gql-naive'; batching = 'false'; fields = @('same') },
            @{ variant = 'gql-batch'; batching = 'true'; fields = @('same') }) }
    IP4 = @{ jmx = 'ip4-batching.jmx'; scenarios = @('S1', 'S10', 'S50', 'S100'); users = @(1, 10, 25, 50); duration = 90; think = 0
        blocks = @(
            @{ variant = 'rest-naive'; batching = 'true'; fields = @('n/a') },
            @{ variant = 'rest-batch'; batching = 'true'; fields = @('n/a') },
            @{ variant = 'gql-naive'; batching = 'false'; fields = @('needed') },
            @{ variant = 'gql-batch'; batching = 'true'; fields = @('needed') }) }
    IP3 = @{ jmx = 'ip3-scenarios.jmx'; scenarios = @('flow'); users = @(1, 10, 25, 50); duration = 180; think = 3000
        blocks = @(
            @{ variant = 'rest-naive'; batching = 'true'; fields = @('n/a') },
            @{ variant = 'rest-batch'; batching = 'true'; fields = @('n/a') },
            @{ variant = 'gql-naive'; batching = 'false'; fields = @('needed') },
            @{ variant = 'gql-batch'; batching = 'true'; fields = @('needed') }) }
}

New-Item -ItemType Directory -Force $RunDir | Out-Null
$LogFile = Join-Path $RunDir 'run.log'
if ($Smoke) {
    # Smoke se pravi iznova, ali samo za izabrane IP-ove i scenarije (-Ip, -Scenario);
    # rezultati ostalih ostaju, pa se pojedinačni deo može ponoviti. run.log se dopisuje.
    $stale = Get-ChildItem $RunDir -File -Recurse -ErrorAction SilentlyContinue | Where-Object {
        $p = $_.Name -split '__'
        ($p.Count -ge 3 -and $Ip -contains $p[0] -and (-not $Scenario -or $Scenario -contains $p[1])) -or
        ($_.Name -match '^backend-(IP\d)-' -and $Ip -contains $Matches[1] -and -not $Scenario) -or
        ($_.Name -in 'summary.csv', 'smoke-check.txt')
    }
    $stale | Remove-Item
}

function Write-Log([string]$Message, [string]$Level = 'INFO') {
    $line = '{0} [{1}] {2}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Level, $Message
    Add-Content -Path $LogFile -Value $line -Encoding utf8
    if ($Level -eq 'WARN') { Write-Host $line -ForegroundColor Yellow }
    elseif ($Level -eq 'ERROR') { Write-Host $line -ForegroundColor Red }
    else { Write-Host $line }
}

# Provera uslova merenja: u punom režimu prekid ako nije ispunjen (osim uz -Force)
function Assert-Condition([bool]$Ok, [string]$Message) {
    if ($Ok) { return }
    if ($Smoke) { Write-Log "$Message (smoke: samo upozorenje)" 'WARN'; return }
    if ($Force) { Write-Log "$Message (nastavljam zbog -Force)" 'WARN'; return }
    Write-Log "$Message. Prekid (za nastavak uprkos tome: -Force)." 'ERROR'
    exit 1
}

function Get-AcPowerSetting([string]$Sub, [string]$Setting) {
    $out = powercfg /query SCHEME_CURRENT $Sub $Setting | Out-String
    if ($out -match 'AC[^:\r\n]*:\s*0x([0-9a-fA-F]+)') { return [Convert]::ToInt32($Matches[1], 16) }
    return $null
}

function Get-DynamicPortRange {
    $nums = @([regex]::Matches((netsh int ipv4 show dynamicport tcp | Out-String), ':\s*(\d+)') | ForEach-Object { [int]$_.Groups[1].Value })
    return [pscustomobject]@{ Start = $nums[0]; Count = $nums[1] }
}

# Čeka da broj TIME_WAIT konekcija ka portu padne ispod praga (odluka iz odeljka 11)
function Wait-TimeWait {
    $start = Get-TimeWaitCount $Port
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $count = $start
    while ($count -ge $TimeWaitLimit -and $sw.Elapsed.TotalSeconds -lt $TimeWaitMaxWait) {
        Start-Sleep -Seconds 5
        $count = Get-TimeWaitCount $Port
    }
    return [pscustomobject]@{ Start = $start; Waited = [int]$sw.Elapsed.TotalSeconds; End = $count }
}

function Test-PortListening { return [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) }

# Pokreće backend kao jar (0.2) i čeka da GET /api/users bez tokena vrati 401
function Start-Backend([string]$Batching, [string]$Name) {
    if (Test-PortListening) { throw "Port $Port je zauzet. Zaustavite backend koji radi na njemu (npr. spring-boot:run) pa pokrenite ponovo." }
    $script:BackendArgs = @('-Xms1g', '-Xmx1g', '-jar', $Jar, "--taskboard.graphql.batching=$Batching", '--logging.level.root=WARN',
        '--spring.datasource.hikari.maximum-pool-size=10', '--server.tomcat.threads.max=200', "--server.port=$Port")
    $log = Join-Path $RunDir "backend-$Name"
    $proc = Start-Process -FilePath 'java' -ArgumentList ($BackendArgs | ForEach-Object { if ($_ -match ' ') { "`"$_`"" } else { $_ } }) `
        -WorkingDirectory $BackendDir -NoNewWindow -PassThru -RedirectStandardOutput "$log.out.log" -RedirectStandardError "$log.err.log"
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    while ($sw.Elapsed.TotalSeconds -lt 180) {
        if ($proc.HasExited) { throw "Backend se ugasio pri pokretanju (kod $($proc.ExitCode)); pogledati $log.err.log" }
        try { Invoke-WebRequest "http://localhost:$Port/api/users" -UseBasicParsing -TimeoutSec 5 | Out-Null }
        catch {
            $resp = $_.Exception.Response
            if ($resp -and [int]$resp.StatusCode -eq 401) {
                Write-Log "Backend spreman (PID $($proc.Id), batching=$Batching, $([int]$sw.Elapsed.TotalSeconds) s)"
                return $proc
            }
        }
        Start-Sleep -Seconds 1
    }
    Stop-Process -Id $proc.Id -Force
    throw 'Backend nije spreman ni posle 180 s'
}

function Stop-Backend($Proc) {
    if ($null -eq $Proc -or $Proc.HasExited) { return }
    Stop-Process -Id $Proc.Id -Force
    $Proc.WaitForExit(30000) | Out-Null
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    while ((Test-PortListening) -and $sw.Elapsed.TotalSeconds -lt 30) { Start-Sleep -Seconds 1 }
    Write-Log "Backend zaustavljen (PID $($Proc.Id))"
}

# Tokeni za 50 korisnika (1.1); prijava je van merenja
function New-Tokens([string]$Path) {
    $lines = @('user_index,user_id,token')
    foreach ($i in 1..50) {
        $body = @{ email = "korisnik$i@example.com"; password = 'password123' } | ConvertTo-Json
        $r = Invoke-RestMethod -Method Post -Uri "http://localhost:$Port/api/auth/login" -ContentType 'application/json' -Body $body
        $lines += "$i,$($r.user.id),$($r.token)"
    }
    [System.IO.File]::WriteAllLines($Path, $lines, (New-Object System.Text.UTF8Encoding($false)))
    Write-Log "tokens.csv: 50 tokena"
}

function Write-EnvFile {
    $jmeterHome = Split-Path -Parent (Split-Path -Parent (Get-Command jmeter).Source)
    $os = Get-CimInstance Win32_OperatingSystem
    $ports = Get-DynamicPortRange
    # -j: bez njega JMeter piše jmeter.log u trenutni folder (koren repozitorijuma)
    $versionLine = (cmd /c "jmeter --version -j `"$(Join-Path $RunDir 'jmeter-version.log')`" 2>&1" | Out-String) -split "`r?`n" | Where-Object { $_ -match '\d+\.\d+\.\d+' } | Select-Object -Last 1
    $info = [ordered]@{
        'start' = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
        'mode' = "$Mode (run $RunTag)"
        'git' = (git -C $RepoRoot describe --tags --always --dirty)
        'java' = ((cmd /c 'java -version 2>&1') | Select-Object -First 1)
        'jmeter' = $(if ($versionLine -match '(\d+\.\d+\.\d+)\s*$') { $Matches[1] } else { 'nepoznato' })
        'jmeter_home' = $jmeterHome
        'jmeter_plugins' = ((Get-ChildItem (Join-Path $jmeterHome 'lib\ext') -Filter 'jmeter-*.jar' | ForEach-Object Name) -join ', ')
        'docker' = (docker version --format 'client {{.Client.Version}}, server {{.Server.Version}}')
        'postgres' = (Invoke-Psql 'SELECT version();')
        'cpu' = ((Get-CimInstance Win32_Processor | Select-Object -First 1).Name.Trim())
        'ram_total_gb' = [math]::Round($os.TotalVisibleMemorySize / 1MB, 1)
        'ram_free_gb' = [math]::Round($os.FreePhysicalMemory / 1MB, 1)
        'power_scheme' = ((powercfg /getactivescheme) -join ' ')
        'dynamic_ports' = "start $($ports.Start), count $($ports.Count)"
        'backend' = "java -Xms1g -Xmx1g -jar target\taskboard-0.0.1-SNAPSHOT.jar --taskboard.graphql.batching=<true|false> --logging.level.root=WARN --spring.datasource.hikari.maximum-pool-size=10 --server.tomcat.threads.max=200 --server.port=$Port"
        # Datum jar-a je uvek 1980 (reproducibilni build), pa se upisuje heš
        'jar_sha256' = (Get-FileHash $Jar -Algorithm SHA256).Hash
    }
    $info.GetEnumerator() | ForEach-Object { "$($_.Key): $($_.Value)" } | Set-Content -Path (Join-Path $RunDir 'env.txt') -Encoding utf8
    Write-Log "env.txt upisan (git $($info['git']), portovi $($info['dynamic_ports']))"
}

function Get-CaseName([string]$Scen, [string]$Variant) {
    if ($Variant -like 'gql-*') { return "$Scen|gql" }
    return "$Scen|$Variant"
}

# ---------- provere pre početka ----------

Write-Log "=== $Mode, run $RunTag, IP: $($Ip -join ', '), port $Port ==="
if (-not (Test-Path $Jar)) { throw "Nema jar-a: $Jar. Napraviti ga sa .\mvnw clean package -DskipTests (iz backend/)." }
if (-not (Get-Command jmeter -ErrorAction SilentlyContinue)) { throw 'jmeter nije u PATH-u' }
Invoke-Psql 'SELECT 1;' | Out-Null

if (-not $Smoke) {
    $battery = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue
    Assert-Condition ($null -eq $battery -or $battery.BatteryStatus -eq 2) 'Laptop nije na punjaču'
    $scheme = (powercfg /getactivescheme) -join ' '
    Assert-Condition ($scheme -match '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c|e9a42b02-d5df-448d-aa00-03f14749eb61') "Šema napajanja nije High performance: $scheme"
    Assert-Condition ((Get-AcPowerSetting 'SUB_SLEEP' 'STANDBYIDLE') -eq 0) 'Spavanje na punjaču nije Never'
    Assert-Condition ((Get-AcPowerSetting 'SUB_VIDEO' 'VIDEOIDLE') -eq 0) 'Gašenje ekrana na punjaču nije Never'
    $freeRam = (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1MB
    if ($freeRam -lt 6) { Write-Log ("Slobodno RAM-a samo {0:N1} GB (preporuka ≥ 6 GB)" -f $freeRam) 'WARN' }
    $drive = Get-PSDrive -Name (Split-Path -Qualifier $ResultsDir).TrimEnd(':')
    Assert-Condition ($drive.Free -ge 20GB) ("Slobodno na disku {0:N1} GB (potrebno ≥ 20 GB)" -f ($drive.Free / 1GB))
    $ports = Get-DynamicPortRange
    Assert-Condition ($ports.Start -eq 10000 -and $ports.Count -eq 55535) "Opseg lokalnih portova nije proširen (start $($ports.Start), broj $($ports.Count)); videti README"
    Write-Log 'Podsetnik: Windows Update pauziran, izuzeci u Defender-u za results i backend\target, zatvoreni ostali programi.' 'WARN'
}

Write-EnvFile

# ---------- testovi ----------

$props = @{
    tokens = (Join-Path $RunDir 'tokens.csv'); queries = (Join-Path $JmeterDir 'queries')
    writeTasks = (Join-Path $JmeterDir 'data\ip1-write-tasks.csv'); port = $Port
}
$sqlCountsPath = Join-Path $ResultsDir 'sql-counts.csv'
$tokensReady = $false
$failedTests = New-Object System.Collections.Generic.List[string]

foreach ($ipName in $Matrix.Keys) {
    if ($Ip -notcontains $ipName) { continue }
    $cfg = $Matrix[$ipName]
    $scenarios = @($cfg.scenarios | Where-Object { -not $Scenario -or $Scenario -contains $_ })
    if ($scenarios.Count -eq 0) { continue }

    # Rotacija varijanti po ponavljanju (1.7): run 1 → A B C D, run 2 → B C D A, run 3 → C D A B
    $blocks = $cfg.blocks
    $shift = if ($Smoke) { 0 } else { ($Run - 1) % $blocks.Count }
    $blocks = @($blocks[$shift..($blocks.Count - 1)]) + @(if ($shift -gt 0) { $blocks[0..($shift - 1)] })

    foreach ($block in $blocks) {
        $variant = $block.variant
        Write-Log "--- $ipName / $variant (batching=$($block.batching)) ---"
        $backend = Start-Backend $block.batching "$ipName-$variant"
        try {
            if (-not $tokensReady) { New-Tokens $props.tokens; $tokensReady = $true }

            # Broj SQL upita (7): smoke uvek, pun režim u ponavljanju 1 ili kad red nedostaje
            if (-not $SkipSqlCount) {
                $known = Read-Csv $sqlCountsPath
                foreach ($scen in $scenarios) {
                    foreach ($fields in $block.fields) {
                        $have = $known | Where-Object { $_.ip -eq $ipName -and $_.scenario -eq $scen -and $_.variant -eq $variant -and $_.query_fields -eq $fields }
                        if (-not $Smoke -and $Run -ne 1 -and $have) { continue }
                        try {
                            $msg = & (Join-Path $PSScriptRoot 'count-sql.ps1') -Jmx $cfg.jmx -Ip $ipName -Scenario $scen -Variant $variant `
                                -Fields $fields -Case (Get-CaseName $scen $variant) -Tokens $props.tokens -WorkDir $RunDir -Port $Port
                            Write-Log "count-sql $msg"
                        } catch {
                            Write-Log "count-sql $ipName $scen $variant $fields nije uspeo: $_" 'ERROR'
                            $failedTests.Add("count-sql $ipName $scen $variant $fields")
                        }
                    }
                }
            }

            foreach ($scen in $scenarios) {
                foreach ($fields in $block.fields) {
                    foreach ($users in $(if ($Smoke) { @(1) } else { $cfg.users })) {
                        $name = "${ipName}__${scen}__${variant}__$(Get-FieldsTag $fields)__u${users}__r$RunTag"
                        $jtl = Join-Path $RunDir "$name.jtl"
                        $part = "$jtl.part"
                        if (Test-Path $jtl) { Write-Log "$name već postoji, preskačem"; continue }
                        Remove-Item $part -ErrorAction SilentlyContinue

                        $tw = Wait-TimeWait
                        $twMsg = "TIME_WAIT na početku $($tw.Start), čekano $($tw.Waited) s"
                        if ($tw.End -ge $TimeWaitLimit) { Write-Log "$name : TIME_WAIT i dalje $($tw.End) posle $TimeWaitMaxWait s, nastavljam" 'WARN' }
                        $isWrite = $ipName -eq 'IP1' -and $scen -eq 'C'
                        if ($isWrite) { Reset-WriteTasks }

                        $testProps = $props.Clone()
                        $testProps.case = Get-CaseName $scen $variant
                        $testProps.scenario = $scen; $testProps.fields = $fields; $testProps.users = $users
                        if ($Smoke) { $testProps.duration = 10; $testProps.rampup = 0; $testProps.think = $(if ($cfg.think -gt 0) { 1000 } else { 0 }) }
                        else { $testProps.duration = $cfg.duration; $testProps.rampup = 10; $testProps.think = $cfg.think }

                        $sw = [System.Diagnostics.Stopwatch]::StartNew()
                        $jmLog = Join-Path $RunDir "$name.log"
                        $code = Invoke-JMeter -Jmx $cfg.jmx -Jtl $part -Log $jmLog -Props $testProps
                        if ($isWrite) { Reset-WriteTasks }
                        $counts = if (Test-Path $part) { Get-JtlCounts $part } else { $null }
                        if ($code -ne 0 -or $null -eq $counts -or $counts.Http -eq 0) {
                            Write-Log "$name : JMeter kod $code, nema rezultata; .part ostaje za pregled ($twMsg)" 'ERROR'
                            $failedTests.Add($name)
                        } else {
                            Move-Item $part $jtl
                            $level = if ($counts.Failed -gt 0) { 'WARN' } else { 'INFO' }
                            # Nove konekcije: uzorci sa Connect > 0, a za IP2–IP4 i stvaran broj iz BrowserHttp
                            # (otvaranje kraće od 1 ms ima Connect 0, pa je drugi broj tačniji)
                            $opened = Get-OpenedConnections $jmLog
                            $connMsg = "novih konekcija (Connect > 0) $($counts.NewConn)"
                            if ($opened) { $connMsg += ", otvoreno $($opened.Total) (najviše $($opened.MaxPerVu) po VU)" }
                            Write-Log ("{0} : {1} s, HTTP uzoraka {2}, neuspešnih {3} (timeout {4}); {5}; {6}" -f
                                $name, [int]$sw.Elapsed.TotalSeconds, $counts.Http, $counts.Failed, $counts.Timeouts, $connMsg, $twMsg) $level
                            if ($Html) {
                                $htmlDir = Join-Path $RunDir "html\$name"
                                & jmeter -g $jtl -o $htmlDir -q (Join-Path $JmeterDir 'user.properties') | Out-Null
                            }
                        }
                        Start-Sleep -Seconds $(if ($Smoke) { 2 } else { 10 })
                    }
                }
            }
        } finally {
            Stop-Backend $backend
        }
    }
}

# ---------- obrada ----------

if ($Smoke) {
    $summaryPath = Join-Path $RunDir 'summary.csv'
    & (Join-Path $PSScriptRoot 'summarize.ps1') -RawDirs $RunDir -Out $summaryPath -WarmupSeconds 0 | ForEach-Object { Write-Log $_ }
} else {
    $summaryPath = Join-Path $ResultsDir 'summary.csv'
    & (Join-Path $PSScriptRoot 'summarize.ps1') | ForEach-Object { Write-Log $_ }
}

if (-not $Smoke) {
    if ($failedTests.Count -gt 0) { Write-Log "Testovi sa problemom: $($failedTests -join '; ')" 'ERROR'; exit 1 }
    Write-Log "Gotovo: run $Run. Rezultati: $RunDir, $summaryPath"
    exit 0
}

# ---------- smoke provere (odeljak 11) ----------

$summary = Read-Csv $summaryPath
$sqlCounts = Read-Csv $sqlCountsPath
$expected = Read-Csv (Join-Path $JmeterDir 'data\expected.csv')
$checks = New-Object System.Collections.Generic.List[object]
function Add-Check([string]$Name, [bool]$Ok, [string]$Detail) { $checks.Add([pscustomobject]@{ Result = $(if ($Ok) { 'PASS' } else { 'FAIL' }); Check = $Name; Detail = $Detail }) }

$errorRows = @($summary | Where-Object { [int]$_.errors -gt 0 })
Add-Check '1. nijedan uzorak nema grešku' ($errorRows.Count -eq 0 -and $failedTests.Count -eq 0) `
    ((@($errorRows | ForEach-Object { "$($_.ip) $($_.scenario) $($_.variant) $($_.step): $($_.errors) (timeout $($_.timeouts))" }) + $failedTests) -join '; ')

foreach ($e in $expected) {
    if ($Ip -notcontains $e.ip -or ($Scenario -and $Scenario -notcontains $e.scenario)) { continue }
    $id = "$($e.ip) $($e.scenario) $($e.variant) $($e.query_fields)"
    $total = $summary | Where-Object { $_.ip -eq $e.ip -and $_.scenario -eq $e.scenario -and $_.variant -eq $e.variant -and $_.query_fields -eq $e.query_fields -and $_.step -eq 'TOTAL' } | Select-Object -First 1
    Add-Check "2. $id ima završen tok" ($null -ne $total -and [int]$total.samples -gt 0) $(if ($total) { "tokova $($total.samples)" } else { 'nema .jtl ili toka' })
    if ($null -ne $total) {
        Add-Check "3. $id HTTP po toku" ([double]$total.http_requests_per_flow -eq [double]$e.http_requests) "dobijeno $($total.http_requests_per_flow), očekivano $($e.http_requests)"
    }
    $sc = $sqlCounts | Where-Object { $_.ip -eq $e.ip -and $_.scenario -eq $e.scenario -and $_.variant -eq $e.variant -and $_.query_fields -eq $e.query_fields } | Select-Object -First 1
    if ($SkipSqlCount -and $null -eq $sc) { continue }
    Add-Check "3. $id SQL po toku" ($null -ne $sc -and [int]$sc.sql_queries -eq [int]$e.sql_queries -and [int]$sc.sql_updates -eq [int]$e.sql_updates) `
        $(if ($sc) { "dobijeno $($sc.sql_queries) (UPDATE $($sc.sql_updates)), očekivano $($e.sql_queries) (UPDATE $($e.sql_updates))" } else { 'nema reda u sql-counts.csv' })
}

# 4. Isti odgovori: gql-naive i gql-batch za isti upit vraćaju isto (osim IP1-C, gde se status smenjuje).
# Poredi se najčešći broj bajtova po labeli (odgovoru), ne prosek: prvi odgovor na novoj konekciji
# ima drugačija HTTP zaglavlja (izmereno: 29 B), a prekinut poslednji tok bi pomerio zbir po toku.
function Get-ModeBytes([string]$Jtl) {
    $modes = Import-Csv $Jtl | Where-Object { $_.URL -ne 'null' -and $_.label -notlike 'setup-*' } | Group-Object label | Sort-Object Name |
        ForEach-Object { "$($_.Name)=$(($_.Group | Group-Object bytes | Sort-Object Count -Descending | Select-Object -First 1).Name)" }
    return $modes -join ' '
}
$gqlTotals = @($summary | Where-Object { $_.step -eq 'TOTAL' -and $_.variant -like 'gql-*' -and -not ($_.ip -eq 'IP1' -and $_.scenario -eq 'C') })
foreach ($g in ($gqlTotals | Group-Object ip, scenario, query_fields)) {
    $naive = $g.Group | Where-Object variant -eq 'gql-naive' | Select-Object -First 1
    $batch = $g.Group | Where-Object variant -eq 'gql-batch' | Select-Object -First 1
    if ($null -eq $naive -or $null -eq $batch) { continue }
    $base = "$($naive.ip)__$($naive.scenario)__{0}__$(Get-FieldsTag $naive.query_fields)__u1__r0.jtl"
    $bn = Get-ModeBytes (Join-Path $RunDir ($base -f 'gql-naive'))
    $bb = Get-ModeBytes (Join-Path $RunDir ($base -f 'gql-batch'))
    Add-Check "4. $($g.Name) isti bajtovi odgovora (naive/batch)" ($bn -eq $bb) $(if ($bn -eq $bb) { $bn } else { "naive: $bn; batch: $bb" })
}
Add-Check '5. summary.csv i sql-counts.csv postoje' ((Test-Path $summaryPath) -and ((Test-Path $sqlCountsPath) -or $SkipSqlCount)) "$summaryPath; $sqlCountsPath"

$report = $checks | Format-Table -AutoSize -Wrap | Out-String -Width 200
$report | Set-Content -Path (Join-Path $RunDir 'smoke-check.txt') -Encoding utf8
Write-Host $report
$failed = @($checks | Where-Object Result -eq 'FAIL').Count
if ($failed -gt 0) { Write-Log "SMOKE: FAIL ($failed od $($checks.Count) provera); detalji u smoke-check.txt" 'ERROR'; exit 1 }
Write-Log "SMOKE: PASS (svih $($checks.Count) provera)"
