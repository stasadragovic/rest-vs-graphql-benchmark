-- =====================================================================
-- Testni podaci za eksperiment
--
-- Obim: 50 korisnika, 200 projekata, 10.000 zadataka (50 po projektu),
--       30.000 komentara (u proseku 3 po zadatku),
--       20 tehnologija, 3–6 tehnologija po projektu,
--       članovi projekta: vlasnik + svi zaduženi za zadatke projekta
--
-- Novi podaci se dodaju samo na kraj: svaki random() umetnut ranije
-- pomerio bi niz slučajnih brojeva i promenio postojeće zadatke i komentare.
--
-- Datumi se upisuju eksplicitno (ne DEFAULT now()), logičnim redom:
-- korisnici (2023) → projekti (2024) → članstva (jan–nov 2025)
-- → zadaci (dec 2025) → komentari (2026). Zavise samo od rednog broja g,
-- bez random(), da se niz slučajnih brojeva ne pomeri.
-- =====================================================================

-- Dodavanje dana na TIMESTAMPTZ zavisi od vremenske zone sesije (letnje
-- računanje vremena), pa se zona fiksira samo za ovu skriptu
SET TIME ZONE 'UTC';

SELECT setseed(0.42);

-- ---------------------------------------------------------------------
-- Korisnici (id 1..50), svi imaju lozinku „password123“
-- (gotov BCrypt heš, da bi podaci bili isti pri svakom pokretanju).
-- Jedan korisnik nedeljno tokom 2023.
-- ---------------------------------------------------------------------
INSERT INTO users (name, email, password_hash, created_at)
SELECT 'Korisnik ' || g,
       'korisnik' || g || '@example.com',
       '$2a$10$5vM8PB1WD8Jlxk1wuvsvc.4hpupdeZA4O.tdAHyDXIHOPwIQZDDoO',
       TIMESTAMPTZ '2023-01-01 00:00:00+00' + g * 7 * INTERVAL '1 day'
FROM generate_series(1, 50) AS g;

-- ---------------------------------------------------------------------
-- Projekti (id 1..200), vlasnik je nasumični korisnik.
-- Jedan projekat dnevno od 2024-01-02, posle svih korisnika.
-- ---------------------------------------------------------------------
INSERT INTO projects (name, description, owner_id, created_at)
SELECT 'Projekat ' || g,
       'Opis projekta ' || g || '. ' || repeat('Lorem ipsum dolor sit amet, consectetur adipiscing elit. ', 3),
       1 + floor(random() * 50)::int,
       TIMESTAMPTZ '2024-01-01 00:00:00+00' + g * INTERVAL '1 day'
FROM generate_series(1, 200) AS g;

-- ---------------------------------------------------------------------
-- Zadaci (id 1..10.000), tačno 50 po projektu
-- Opis je namerno duži, jer tabla prikazuje samo naslov i status:
-- REST ga ipak vraća (over-fetching), a GraphQL ne mora.
-- Oko 10% zadataka nije dodeljeno nikome (assignee_id = NULL).
-- Nastali u decembru 2025 (posle svih članstava, pre svih rokova u 2026);
-- updated_at = created_at, jer zadatak još nije menjan.
-- ---------------------------------------------------------------------
INSERT INTO tasks (project_id, title, description, status, priority, assignee_id, due_date, created_at, updated_at)
SELECT ((g - 1) / 50) + 1,
       'Zadatak ' || g,
       'Detaljan opis zadatka ' || g || '. ' || repeat('Lorem ipsum dolor sit amet, consectetur adipiscing elit. ', 5),
       (ARRAY['TODO', 'IN_PROGRESS', 'DONE'])[1 + floor(random() * 3)::int],
       1 + floor(random() * 3)::int,
       CASE WHEN random() < 0.1 THEN NULL ELSE 1 + floor(random() * 50)::int END,
       DATE '2026-01-01' + floor(random() * 365)::int,
       TIMESTAMPTZ '2025-12-01 00:00:00+00' + (g % 31) * INTERVAL '1 day' + (g % 24) * INTERVAL '1 hour',
       TIMESTAMPTZ '2025-12-01 00:00:00+00' + (g % 31) * INTERVAL '1 day' + (g % 24) * INTERVAL '1 hour'
FROM generate_series(1, 10000) AS g;

-- ---------------------------------------------------------------------
-- Komentari (id 1..30.000), svaki na nasumičnom zadatku.
-- Nastali tokom 2026, posle svih zadataka.
-- ---------------------------------------------------------------------
INSERT INTO comments (task_id, author_id, text, created_at)
SELECT 1 + floor(random() * 10000)::int,
       1 + floor(random() * 50)::int,
       'Komentar ' || g || '. ' || repeat('Lorem ipsum dolor sit amet. ', 2),
       TIMESTAMPTZ '2026-01-01 00:00:00+00' + (g % 330) * INTERVAL '1 day' + (g % 24) * INTERVAL '1 hour'
FROM generate_series(1, 30000) AS g;

-- ---------------------------------------------------------------------
-- Tehnologije (id 1..20), fiksna lista
-- ---------------------------------------------------------------------
INSERT INTO technologies (name, type)
VALUES ('React', 'FRONTEND'), ('Angular', 'FRONTEND'), ('Vue', 'FRONTEND'), ('Svelte', 'FRONTEND'),
       ('Java', 'BACKEND'), ('Node.js', 'BACKEND'), ('Python', 'BACKEND'), ('.NET', 'BACKEND'), ('Go', 'BACKEND'),
       ('PostgreSQL', 'DATABASE'), ('MySQL', 'DATABASE'), ('MongoDB', 'DATABASE'), ('Redis', 'DATABASE'),
       ('Docker', 'DEVOPS'), ('Kubernetes', 'DEVOPS'), ('GitHub Actions', 'DEVOPS'),
       ('JUnit', 'TESTING'), ('Jest', 'TESTING'), ('Cypress', 'TESTING'), ('JMeter', 'TESTING');

-- ---------------------------------------------------------------------
-- Tehnologije projekta: svaki projekat dobija 3–6 različitih tehnologija.
-- Pravi se u tri koraka, jer bi u jednom upitu redosled poziva random()
-- zavisio od plana izvršavanja. ORDER BY uz random() garantuje redosled:
-- PostgreSQL računa nestabilne (volatile) funkcije tek posle sortiranja.
-- ---------------------------------------------------------------------
CREATE TEMP TABLE tmp_technology_count AS
SELECT id AS project_id, 3 + floor(random() * 4)::int AS technology_count
FROM projects
ORDER BY id;

-- Nasumičan rang svake tehnologije u svakom projektu; projekat uzima prvih N
CREATE TEMP TABLE tmp_technology_rank AS
SELECT p.id AS project_id, t.id AS technology_id, random() AS rank
FROM projects p CROSS JOIN technologies t
ORDER BY p.id, t.id;

INSERT INTO project_technologies (project_id, technology_id, version)
SELECT project_id,
       technology_id,
       (1 + floor(random() * 20)::int) || '.' || floor(random() * 10)::int
FROM (SELECT r.project_id,
             r.technology_id,
             c.technology_count,
             row_number() OVER (PARTITION BY r.project_id ORDER BY r.rank, r.technology_id) AS position
      FROM tmp_technology_rank r
      JOIN tmp_technology_count c ON c.project_id = r.project_id) ranked
WHERE position <= technology_count
ORDER BY project_id, technology_id;

DROP TABLE tmp_technology_count, tmp_technology_rank;

-- ---------------------------------------------------------------------
-- Članovi projekta
-- Vlasnik je MANAGER, a svaki zaduženi za bar jedan zadatak projekta je član,
-- pa postojeći zadaci odmah poštuju pravilo „zaduženi mora biti član“.
-- Vlasnik je član od nastanka projekta (joined_at = created_at projekta).
-- Ostali su se pridružili nasumično od 2025-01-01 do 2025-11-30, dakle
-- posle nastanka projekta (2024) i pre nastanka zadataka (decembar 2025).
-- ---------------------------------------------------------------------
INSERT INTO project_members (project_id, user_id, role, joined_at)
SELECT id, owner_id, 'MANAGER', created_at
FROM projects
ORDER BY id;

INSERT INTO project_members (project_id, user_id, role, joined_at)
SELECT project_id,
       user_id,
       (ARRAY['DEVELOPER', 'TESTER', 'DESIGNER'])[1 + floor(random() * 3)::int],
       TIMESTAMPTZ '2025-01-01 00:00:00+00' + floor(random() * 334)::int * INTERVAL '1 day'
FROM (SELECT DISTINCT t.project_id, t.assignee_id AS user_id
      FROM tasks t
      JOIN projects p ON p.id = t.project_id
      WHERE t.assignee_id IS NOT NULL
        AND t.assignee_id <> p.owner_id) assignees
ORDER BY project_id, user_id;

-- Ažuriranje statistike, da planer upita radi sa tačnim podacima
ANALYZE;