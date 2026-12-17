# Zajedničke funkcije za run-experiment.ps1, count-sql.ps1 i summarize.ps1 (učitava se sa ". .\common.ps1")

$ErrorActionPreference = 'Stop'

$PerfRoot = Split-Path -Parent $PSScriptRoot
$RepoRoot = Split-Path -Parent $PerfRoot
$JmeterDir = Join-Path $PerfRoot 'jmeter'
$ResultsDir = Join-Path $PerfRoot 'results'
$Invariant = [System.Globalization.CultureInfo]::InvariantCulture

$DbContainer = 'diplomski-db'
$DbUser = 'diplomski'
$DbName = 'projectdb'

# SQL nad bazom iz Docker kontejnera; vraća redove kao stringove (format -At: bez zaglavlja, kolone sa |)
function Invoke-Psql([string]$Sql) {
    $out = $Sql | docker exec -i $DbContainer psql -U $DbUser -d $DbName -At -v ON_ERROR_STOP=1
    if ($LASTEXITCODE -ne 0) { throw "psql greška: $Sql" }
    return $out
}

# Zadaci koje menja IP1-C (projekti 101–111, nisu dodeljeni korisniku 38, ne čita ih nijedan drugi test)
function Get-WriteTaskIds {
    return Get-Content (Join-Path $JmeterDir 'data\ip1-write-tasks.csv') | Select-Object -Skip 1 | Where-Object { $_.Trim() } | ForEach-Object { $_.Trim() }
}

# Vraća zadatke IP1-C u početno stanje (svi TODO), da svaki test počne od istog stanja
function Reset-WriteTasks {
    $ids = (Get-WriteTaskIds) -join ','
    Invoke-Psql "UPDATE tasks SET status = 'TODO' WHERE id IN ($ids) AND status <> 'TODO';" | Out-Null
}

# Ime dela fajla za query_fields ("n/a" ne sme u ime fajla)
function Get-FieldsTag([string]$Fields) { return $Fields -replace '/', '' }
function Get-FieldsFromTag([string]$Tag) { if ($Tag -eq 'na') { return 'n/a' } return $Tag }

# Broj ms kao tekst sa decimalnom tačkom
function Format-Number($Value, [string]$Format = '0.###') {
    # Prazan string se proverava kao tip: u PowerShell-u je 0 -eq '' tačno
    if ($null -eq $Value -or ($Value -is [string] -and $Value -eq '')) { return '' }
    return ([double]$Value).ToString($Format, $Invariant)
}

# Upisuje CSV: zarez, decimalna tačka, UTF-8 bez BOM-a, bez navodnika (vrednosti ne sadrže zareze).
# Export-Csv u Windows PowerShell-u 5.1 dodaje BOM i navodnike, što smeta Excel-u i pandas-u.
function Write-CsvFile([string]$Path, [string[]]$Columns, $Rows) {
    $lines = New-Object System.Collections.Generic.List[string]
    $lines.Add($Columns -join ',')
    foreach ($row in $Rows) { $lines.Add((($Columns | ForEach-Object { [string]$row.$_ }) -join ',')) }
    [System.IO.File]::WriteAllLines($Path, $lines, (New-Object System.Text.UTF8Encoding($false)))
}

# Čita CSV (zarez, decimalna tačka) u listu objekata
function Read-Csv([string]$Path) {
    if (-not (Test-Path $Path)) { return @() }
    return @(Import-Csv -Path $Path)
}

# Broj TCP konekcija u TIME_WAIT ka zadatom portu (klijentska strana)
function Get-TimeWaitCount([int]$Port) {
    return @(Get-NetTCPConnection -State TimeWait -RemotePort $Port -ErrorAction SilentlyContinue).Count
}

# Pokreće JMeter u CLI režimu; vraća izlazni kod
function Invoke-JMeter([string]$Jmx, [string]$Jtl, [string]$Log, [hashtable]$Props) {
    $jmArgs = @('-n', '-t', (Join-Path $JmeterDir $Jmx), '-q', (Join-Path $JmeterDir 'user.properties'), '-l', $Jtl, '-j', $Log)
    # Navodnici su deo argumenta: jmeter.bat ide kroz cmd, koji bi "|" u "C|rest" shvatio kao pipe
    foreach ($key in $Props.Keys) { $jmArgs += "`"-J$key=$($Props[$key])`"" }
    # Ispis JMeter-a na stderr nije greška; uspeh se čita iz izlaznog koda
    $ErrorActionPreference = 'Continue'
    & jmeter @jmArgs 2>&1 | Out-Null
    return $LASTEXITCODE
}

# Iz CSV .jtl izdvaja: broj HTTP uzoraka (URL nije "null") i broj neuspešnih uzoraka
function Get-JtlCounts([string]$Jtl) {
    Add-Type -AssemblyName Microsoft.VisualBasic
    $parser = New-Object Microsoft.VisualBasic.FileIO.TextFieldParser($Jtl)
    try {
        $parser.TextFieldType = 'Delimited'
        $parser.SetDelimiters(',')
        $parser.HasFieldsEnclosedInQuotes = $true
        $header = $parser.ReadFields()
        $iUrl = [array]::IndexOf($header, 'URL')
        $iSuccess = [array]::IndexOf($header, 'success')
        $iLabel = [array]::IndexOf($header, 'label')
        $http = 0; $failed = 0; $failures = @()
        while (-not $parser.EndOfData) {
            $f = $parser.ReadFields()
            if ($f[$iUrl] -ne 'null' -and $f[$iUrl] -ne '') { $http++ }
            if ($f[$iSuccess] -ne 'true') { $failed++; if ($failures.Count -lt 3) { $failures += $f[$iLabel] } }
        }
        return [pscustomobject]@{ Http = $http; Failed = $failed; Failures = $failures }
    } finally { $parser.Close() }
}
