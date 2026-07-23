-- Seed a throwaway insurance-like schema for testing MindsDB NL->SQL before Salesforce.
-- Columns mirror the PLACEHOLDER names in mdb/tools/registry.py so the tool SQL runs as-is.
-- Run:  psql -U postgres -f scripts/seed_test_pg.sql
-- (creates tables in the default 'postgres' database, which matches TEST_DB_NAME in .env)

DROP TABLE IF EXISTS policies;
CREATE TABLE policies (
    customer_id     text,
    procedure_name  text,
    is_covered      boolean,
    coverage_limit  int,
    copay           int
);
INSERT INTO policies (customer_id, procedure_name, is_covered, coverage_limit, copay) VALUES
    ('C1', 'knee surgery',   true,  500000, 5000),
    ('C1', 'MRI scan',       true,   15000, 1000),
    ('C1', 'cosmetic surgery', false,     0,    0),
    ('C2', 'maternity',      true,  200000, 2000),
    ('C2', 'physiotherapy',  true,   30000,  500);

DROP TABLE IF EXISTS hospitals;
CREATE TABLE hospitals (
    hospital_id   text,
    name          text,
    address       text,
    city          text,
    postal_code   text,
    network_type  text,
    is_in_network boolean
);
INSERT INTO hospitals (hospital_id, name, address, city, postal_code, network_type, is_in_network) VALUES
    ('H1', 'City Care Hospital',   '12 MG Road',       'Hyderabad', '500001', 'gold',   true),
    ('H2', 'Sunrise Multispeciality', '48 Banjara Hills', 'Hyderabad', '500034', 'silver', true),
    ('H3', 'Out-of-Network Clinic', '9 Random St',      'Hyderabad', '500002', 'gold',   false);

DROP TABLE IF EXISTS appointments;
CREATE TABLE appointments (
    id               serial primary key,
    customer_id      text,
    hospital_id      text,
    appointment_time timestamp,
    status           text
);

DROP TABLE IF EXISTS escalations;
CREATE TABLE escalations (
    id          serial primary key,
    customer_id text,
    reason      text,
    status      text
);

-- quick sanity check
SELECT 'policies' AS table, count(*) FROM policies
UNION ALL SELECT 'hospitals', count(*) FROM hospitals;
