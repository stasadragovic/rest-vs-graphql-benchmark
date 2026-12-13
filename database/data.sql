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
-- =====================================================================

SELECT setseed(0.42);

-- ---------------------------------------------------------------------
-- Korisnici (id 1..50), svi imaju lozinku „password123“
-- (gotov BCrypt heš, da bi podaci bili isti pri svakom pokretanju)
-- ---------------------------------------------------------------------
INSERT INTO users (name, email, password_hash)
SELECT 'Korisnik ' || g,
       'korisnik' || g || '@example.com',
       '$2a$10$5vM8PB1WD8Jlxk1wuvsvc.4hpupdeZA4O.tdAHyDXIHOPwIQZDDoO'
FROM generate_series(1, 50) AS g;

-- ---------------------------------------------------------------------
-- Projekti (id 1..200), vlasnik je nasumični korisnik
-- ---------------------------------------------------------------------
INSERT INTO projects (name, description, owner_id)
SELECT 'Projekat ' || g,
       'Opis projekta ' || g || '. ' || repeat('Lorem ipsum dolor sit amet, consectetur adipiscing elit. ', 3),
       1 + floor(random() * 50)::int
FROM generate_series(1, 200) AS g;

-- ---------------------------------------------------------------------
-- Zadaci (id 1..10.000), tačno 50 po projektu
-- Opis je namerno duži, jer tabla prikazuje samo naslov i status:
-- REST ga ipak vraća (over-fetching), a GraphQL ne mora.
-- Oko 10% zadataka nije dodeljeno nikome (assignee_id = NULL).
-- ---------------------------------------------------------------------
INSERT INTO tasks (project_id, title, description, status, priority, assignee_id, due_date)
SELECT ((g - 1) / 50) + 1,
       'Zadatak ' || g,
       'Detaljan opis zadatka ' || g || '. ' || repeat('Lorem ipsum dolor sit amet, consectetur adipiscing elit. ', 5),
       (ARRAY['TODO', 'IN_PROGRESS', 'DONE'])[1 + floor(random() * 3)::int],
       1 + floor(random() * 3)::int,
       CASE WHEN random() < 0.1 THEN NULL ELSE 1 + floor(random() * 50)::int END,
       DATE '2026-01-01' + floor(random() * 365)::int
FROM generate_series(1, 10000) AS g;

-- ---------------------------------------------------------------------
-- Komentari (id 1..30.000), svaki na nasumičnom zadatku
-- ---------------------------------------------------------------------
INSERT INTO comments (task_id, author_id, text)
SELECT 1 + floor(random() * 10000)::int,
       1 + floor(random() * 50)::int,
       'Komentar ' || g || '. ' || repeat('Lorem ipsum dolor sit amet. ', 2)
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
-- Datum je fiksan (u UTC), da ne zavisi od trenutka ni vremenske zone.
-- ---------------------------------------------------------------------
INSERT INTO project_members (project_id, user_id, role, joined_at)
SELECT id,
       owner_id,
       'MANAGER',
       TIMESTAMPTZ '2025-01-01 00:00:00+00' + floor(random() * 365)::int * INTERVAL '1 day'
FROM projects
ORDER BY id;

INSERT INTO project_members (project_id, user_id, role, joined_at)
SELECT project_id,
       user_id,
       (ARRAY['DEVELOPER', 'TESTER', 'DESIGNER'])[1 + floor(random() * 3)::int],
       TIMESTAMPTZ '2025-01-01 00:00:00+00' + floor(random() * 365)::int * INTERVAL '1 day'
FROM (SELECT DISTINCT t.project_id, t.assignee_id AS user_id
      FROM tasks t
      JOIN projects p ON p.id = t.project_id
      WHERE t.assignee_id IS NOT NULL
        AND t.assignee_id <> p.owner_id) assignees
ORDER BY project_id, user_id;

-- Ažuriranje statistike, da planer upita radi sa tačnim podacima
ANALYZE;