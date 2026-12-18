# Merenje performansi: REST i GraphQL (JMeter)

Testovi za istraživačka pitanja IP1–IP4. Ovde su instalacija, uslovi merenja i
pokretanje. Očekivani broj HTTP zahteva i SQL upita po toku je u
`jmeter/data/expected.csv`, a tokovi su opisani u `jmeter/build-plans.mjs`.

| Deo | Šta meri | Test plan |
|---|---|---|
| IP1 | pojedinačni zahtevi (čitanje jednog objekta, liste, upis), 1–200 VU | `jmeter/ip1-single.jmx` |
| IP2 | dubina ugnežđenosti D1–D4 (projekat → zadaci → komentari → autori) | `jmeter/ip2-depth.jmx` |
| IP3 | tok kroz aplikaciju od 5 ekrana, sa think time-om | `jmeter/ip3-scenarios.jmx` |
| IP4 | grupisanje (N+1): S1 i `projects(limit: N)` za N = 10 / 50 / 100 | `jmeter/ip4-batching.jmx` |

Varijante: `rest-naive` (poziv po objektu), `rest-batch` (batch endpoint-i, kao
frontend), `gql-naive` (`taskboard.graphql.batching=false`) i `gql-batch`
(`@BatchMapping`). U IP1 su to `rest`, `gql-naive` i `gql-batch`.

## 1. Verzije

| Stavka | Verzija |
|---|---|
| Apache JMeter | 5.6.3 |
| Apache HttpClient | 4.5.14 (deo JMeter-a; koristi ga i `jmeter/BrowserHttp.groovy`) |
| Java | OpenJDK 21 |
| PostgreSQL | 17 u Docker-u, sa `pg_stat_statements` (`docker-compose.yml`) |
| Windows PowerShell | 5.1 (skripte) |
| Node.js | samo za ponovno generisanje test planova |

Tačne verzije za svako merenje skripta upisuje u `results/raw/<run>/env.txt`.

## 2. Računar na kom je mereno

Lenovo laptop (model 20R9), Intel Core i7-8565U (4 jezgra / 8 niti, 1,8 GHz), 16 GB
RAM, NVMe SSD, Windows 11 Pro (build 26200). JMeter, backend i baza rade na **istom
računaru**. To je ograničenje merenja i navodi se u radu.

## 3. Instalacija

1. Java 21 i Docker Desktop.
2. JMeter 5.6.3 (binarni zip sa jmeter.apache.org) raspakovati u
   `C:\apache-jmeter-5.6.3` i dodati `C:\apache-jmeter-5.6.3\bin` u `PATH`.
Plugin-i nisu potrebni. Merenje uvek ide iz komandne linije (`jmeter -n`).

## 4. Priprema

1. Baza: `docker compose up -d` (iz korena repozitorijuma).
2. Jar se pravi sa označene verzije koda (iz `backend/`):
   ```
   git checkout eksperiment-v2
   .\mvnw clean package -DskipTests
   ```
   Backend **ne pokrećete ručno**. Skripta ga pokreće i gasi pre svakog bloka
   varijante, uvek istom komandom, i menja samo `taskboard.graphql.batching`. Port 8080
   mora biti slobodan (ugasite `spring-boot:run`, IntelliJ i frontend).
3. Zatvoriti ostale programe: IntelliJ, pregledač, frontend i alate za bazu. Na bazu ne
   sme ići ništa osim backend-a, jer `pg_stat_statements` broji sve upite.

### 4.1 Uslovi za pun režim (ručni koraci pre svakog ponavljanja)

1. Pauzirati Windows Update (Settings → Windows Update → Pause updates).
2. Windows Security → Virus & threat protection → Exclusions: dodati foldere
   `performance-tests\results` i `backend\target`. Zaštita se ne gasi.
3. Laptop na punjaču, režim napajanja **High performance**:
   ```
   powercfg /setactive 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c
   ```
   Ako komanda javi da plan ne postoji (na mnogim laptopovima je sakriven), prvo ga
   napraviti, pa ponoviti prethodnu komandu:
   ```
   powercfg -duplicatescheme 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c
   ```
4. Spavanje i gašenje ekrana na punjaču: Never.
   ```
   powercfg /change standby-timeout-ac 0
   powercfg /change monitor-timeout-ac 0
   ```
5. **Proširenje opsega lokalnih portova** (PowerShell ili cmd **kao administrator**):
   ```
   netsh int ipv4 set dynamicport tcp start=10000 num=55535
   ```
   Svaka zatvorena konekcija ostaje 120 s u stanju `TIME_WAIT` i drži lokalni port.
   U pilotu (odeljak 7) je stari paralelni klijent tako potrošio ceo opseg. Klijent iz
   v2 drži konekcije otvorenim, pa je proširenje sada osigurač, ali ga skripta i dalje
   proverava.

   **Ovo podešavanje ostaje i posle restarta računara.** Posle celog merenja (sva tri
   ponavljanja) vratiti podrazumevano:
   ```
   netsh int ipv4 set dynamicport tcp start=49152 num=16384
   ```
   Trenutna vrednost: `netsh int ipv4 show dynamicport tcp`.

Skripta u punom režimu proverava punjač, šemu napajanja, spavanje, ekran, slobodan disk
(≥ 20 GB) i opseg portova. Ako nešto nije ispunjeno, prekida rad, osim uz `-Force`.
Windows Update i Defender ne može da proveri, pa samo ispiše podsetnik.

## 5. Pokretanje

Sve komande se pokreću iz korena repozitorijuma, u PowerShell-u.

### 5.1 Smoke test (pre svakog punog merenja)

```
.\performance-tests\scripts\run-experiment.ps1 -Mode smoke
```

- Svaki test traje 10 s sa 1 VU. Prolaze svi IP-ovi, sve varijante i restartovi, kao u
  punom režimu.
- Broji SQL upite za svih 48 kombinacija (`count-sql.ps1`, upisuje u
  `results/sql-counts.csv`).
- Na kraju ispisuje tabelu PASS/FAIL (i u `results/raw/smoke/smoke-check.txt`):
  nema grešaka (ako ih ima, navodi i koliko je timeout-a), svaki test ima završen tok,
  broj HTTP zahteva i SQL upita po toku je
  kao u `jmeter/data/expected.csv`, IP1-C ima tačno 1 UPDATE, a `gql-naive` i
  `gql-batch` vraćaju isti broj bajtova.
- Traje oko 30 minuta.
- Deo smoke-a se ponavlja sa `-Ip` (i po potrebi `-Scenario`), npr. `-Mode smoke -Ip IP2`.
  Brišu se i ponovo prave samo rezultati izabranih delova. Ostali ostaju i ulaze u novi
  `summary.csv`, a `run.log` se dopisuje.

### 5.2 Pun režim (jedno ponavljanje po sesiji, npr. preko noći)

```
.\performance-tests\scripts\run-experiment.ps1 -Mode full -Run 1
.\performance-tests\scripts\run-experiment.ps1 -Mode full -Run 2
.\performance-tests\scripts\run-experiment.ps1 -Mode full -Run 3
```

- Jedno ponavljanje traje oko 7 h (204 testa). Pilot je trajao 8 h, od čega je 56 min
  bilo čekanje na `TIME_WAIT`, kog sa v2 klijentom nema.
- Redosled je IP1 → IP2 → IP4 → IP3. Varijante se rotiraju po ponavljanju, a backend
  se restartuje pre svakog bloka varijante.
- Pre svakog testa skripta čeka da broj konekcija u `TIME_WAIT` ka backend-u padne
  ispod 2.000 (najviše 150 s). U `run.log` upisuje početni broj i koliko je čekala.
- Za svaki test `run.log` ima i:
  - broj neuspešnih uzoraka i koliko je od toga timeout-a;
  - broj uzoraka sa `Connect > 0`;
  - za IP2–IP4, broj konekcija koje je klijent stvarno otvorio. To je najviše 6 po VU, a
    posle toga po jedna na ~100 zahteva po traci, jer Tomcat podrazumevano zatvara
    konekciju posle 100 zahteva.
- Prekinuto merenje se nastavlja istom komandom: testovi čiji `.jtl` već postoji se
  preskaču. Nedovršeni test ostaje kao `.jtl.part` i ponavlja se.

Opcioni parametri:

| Parametar | Značenje |
|---|---|
| `-Ip IP1, IP3` | samo navedeni delovi |
| `-Scenario D4` | samo navedeni scenariji |
| `-Port 8081` | drugi port backend-a |
| `-Force` | nastavi i kad uslov iz 4.1 nije ispunjen (upisuje se upozorenje u log) |
| `-Html` | i JMeter HTML izveštaj za svaki test (`raw/<run>/html/`) |
| `-SkipSqlCount` | bez brojanja SQL upita |

### 5.3 Obrada

`run-experiment.ps1` na kraju sam poziva obradu. Ručno:

```
.\performance-tests\scripts\summarize.ps1
```

Čita sve `results/raw/run*/*.jtl` i pravi `results/summary.csv` (jedan red po
IP × scenario × korak × varijanta × polja × VU × ponavljanje). Prvih 30 s svakog testa
je zagrevanje i ne ulazi u rezultat. `raw/smoke` i `raw/pilot-v1` se ne čitaju.

Kolona `timeouts` kaže koliko je od grešaka (`errors`) bilo isteklo vreme: odgovor nije
stigao za 60 s (`java.net.SocketTimeoutException`) ili konekcija nije otvorena za 5 s.
Za korak je to broj uzoraka, a za TOTAL i ekran broj tokova sa bar jednim takvim
uzorkom.

## 6. Struktura

```
performance-tests/
  jmeter/
    build-plans.mjs       generator sva četiri .jmx (node build-plans.mjs)
    BrowserHttp.groovy    HTTP klijent za IP2–IP4 (6 keep-alive traka po VU)
    ip1-single.jmx …      generisani test planovi (ne menjati ručno)
    user.properties       format .jtl (CSV, flow_id, podrezultati)
    queries/*.graphql     GraphQL upiti (IP3 doslovno iz frontenda)
    data/
      ip1-write-tasks.csv 200 zadataka koje menja IP1-C
      expected.csv        očekivani broj HTTP zahteva i SQL upita po toku
  scripts/
    run-experiment.ps1    smoke i pun režim
    count-sql.ps1         broj SQL upita po toku (pg_stat_statements)
    summarize.ps1         .jtl → summary.csv
    JtlAggregator.cs      obrada .jtl redova (koristi je summarize.ps1)
    common.ps1            zajedničke funkcije
  results/
    summary.csv           u git-u
    sql-counts.csv        u git-u
    raw/                  nije u git-u: env.txt, run.log, tokens.csv, *.jtl, backend logovi
    raw/pilot-v1/         pilot (run 1 na eksperiment-v1), ne ulazi u summary.csv
```

Test planovi se ne menjaju u JMeter GUI-ju, nego u `build-plans.mjs`, pa se ponovo
generišu:

```
cd performance-tests\jmeter
node build-plans.mjs
```

Ime `.jtl` fajla nosi sve dimenzije testa:
`<ip>__<scenario>__<varijanta>__<polja>__u<VU>__r<ponavljanje>.jtl` (`na` znači
`n/a`).

## 7. Napomene i pilot

- Tokene za 50 korisnika (`korisnik1..50@example.com`) skripta pribavlja pre prvog
  testa, pa BCrypt prijava ne ulazi u merenje.
- **HTTP klijent.** IP1 koristi JMeter HTTP sampler. U IP2–IP4 svi zahtevi, i REST i
  GraphQL, idu kroz `jmeter/BrowserHttp.groovy`, koji se ponaša kao pregledač:
  - svaki VU ima 6 traka, a traka je nit sa svojom keep-alive konekcijom (Apache
    HttpClient 4.5.14, ista biblioteka kao JMeter sampler);
  - zahtevi talasa idu u zajednički red, iz kog slobodna traka uzima sledeći;
  - talasi idu redom;
  - vremena (`elapsed`, `Latency`, `Connect`) i bajtovi se mere isto kao u JMeter
    sampler-u.
- **Pilot.** Prvo puno merenje (run 1 na `eksperiment-v1`) je sačuvano u
  `results/raw/pilot-v1`, ali ne ulazi u rezultate. Paralelne REST zahteve je tada slao
  bzm Parallel Controller, koji je za svaki zahtev otvarao novu TCP konekciju. To je bila
  pristrasnost na štetu REST-a, a pod opterećenjem i 0,5–3 % grešaka zbog iscrpljenih
  portova. Sva tri ponavljanja se rade na `eksperiment-v2`.
- IP1-C menja status 200 zadataka iz projekata 101–111. Posle svakog testa ih vraća na
  `TODO`. Njihov `updated_at` ostaje promenjen, ali ga nijedan drugi test ne čita.
