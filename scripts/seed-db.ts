import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import * as XLSX from "xlsx";
import { Pool } from "pg";
import "dotenv/config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "..", "data");
const CLIENT_FILE = path.join(DATA_DIR, "client_data_100_dubai_v4.xlsx");
const HOSPITAL_FILE = path.join(DATA_DIR, "hospital_data_abudhabi 1.xlsx");
const SHEET_NAME = "in";

const pool = new Pool({
  host: process.env.PGHOST || "localhost",
  port: Number(process.env.PGPORT || 5432),
  user: process.env.PGUSER || "purehealth",
  password: process.env.PGPASSWORD || "purehealth_dev_password",
  database: process.env.PGDATABASE || "purehealth",
});

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS customers (
  id                 BIGSERIAL PRIMARY KEY,
  client_id          TEXT UNIQUE NOT NULL,
  name               TEXT NOT NULL,
  age                INT,
  gender             TEXT,
  location           TEXT,
  phone              TEXT,
  email              TEXT,
  policy_tier        TEXT,
  sum_insured        NUMERIC(12,2),
  preferred_network  TEXT,
  last_claim_date    DATE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_customers_name ON customers (lower(name));
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers (phone);

CREATE TABLE IF NOT EXISTS medical_history (
  id             BIGSERIAL PRIMARY KEY,
  customer_id    BIGINT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  condition      TEXT,
  specialty      TEXT,
  recorded_date  DATE,
  notes          TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_medical_history_customer ON medical_history (customer_id);

CREATE TABLE IF NOT EXISTS hospitals (
  id             BIGSERIAL PRIMARY KEY,
  hospital_id    TEXT UNIQUE NOT NULL,
  name           TEXT NOT NULL,
  city           TEXT,
  specialty      TEXT,
  network_status TEXT,
  rating         NUMERIC(2,1)
);
CREATE INDEX IF NOT EXISTS idx_hospitals_specialty ON hospitals (specialty);

CREATE TABLE IF NOT EXISTS appointments (
  id             BIGSERIAL PRIMARY KEY,
  customer_id    BIGINT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  hospital_id    BIGINT REFERENCES hospitals(id),
  specialty      TEXT NOT NULL,
  preferred_date DATE,
  preferred_time TEXT,
  status         TEXT NOT NULL DEFAULT 'Scheduled',
  notes          TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_appointments_customer ON appointments (customer_id);

CREATE TABLE IF NOT EXISTS calls (
  id               TEXT PRIMARY KEY,
  customer_id      BIGINT REFERENCES customers(id),
  detected_intent  TEXT,
  outcome          TEXT,
  started_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at         TIMESTAMPTZ
);

-- Drives client_id generation for newly-created customers (CL0101, CL0102, ...).
-- Seed rows below use the literal Client ID from the spreadsheet (CL0001..CL0100),
-- so the sequence starts one past the last seeded id.
CREATE SEQUENCE IF NOT EXISTS customers_client_id_seq START WITH 101;
`;

function toDateString(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  return null;
}

function readSheet(filePath: string): Record<string, any>[] {
  const buffer = fs.readFileSync(filePath);
  const workbook = XLSX.read(buffer, { cellDates: true });
  const sheet = workbook.Sheets[SHEET_NAME];
  if (!sheet) {
    throw new Error(`Sheet "${SHEET_NAME}" not found in ${filePath}. Sheets present: ${workbook.SheetNames.join(", ")}`);
  }
  return XLSX.utils.sheet_to_json(sheet, { defval: null });
}

async function seedCustomers(client: import("pg").PoolClient) {
  const rows = readSheet(CLIENT_FILE);
  let inserted = 0;
  for (const row of rows) {
    const customerResult = await client.query(
      `INSERT INTO customers
        (client_id, name, age, gender, location, phone, email, policy_tier, sum_insured, preferred_network, last_claim_date)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING id`,
      [
        row["Client ID"],
        row["Name"],
        row["Age"] ?? null,
        row["Gender"] ?? null,
        row["Location"] ?? null,
        row["Phone"] ?? null,
        row["Email"] ?? null,
        row["Policy Tier"] ?? null,
        row["Sum Insured"] ?? null,
        row["Preferred Network"] ?? null,
        toDateString(row["Last Claim Date"]),
      ]
    );
    const customerId = customerResult.rows[0].id;
    await client.query(
      `INSERT INTO medical_history (customer_id, condition, specialty, recorded_date)
       VALUES ($1,$2,$3,$4)`,
      [customerId, row["Medical Condition"] ?? null, row["Specialty"] ?? null, toDateString(row["Last Claim Date"])]
    );
    inserted += 1;
  }
  return inserted;
}

async function seedHospitals(client: import("pg").PoolClient) {
  const rows = readSheet(HOSPITAL_FILE);
  let inserted = 0;
  for (const row of rows) {
    await client.query(
      `INSERT INTO hospitals (hospital_id, name, city, specialty, network_status, rating)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        row["Hospital ID"],
        row["Hospital Name"],
        row["City"] ?? null,
        row["Specialty"] ?? null,
        row["Network Status"] ?? null,
        row["Rating"] ?? null,
      ]
    );
    inserted += 1;
  }
  return inserted;
}

async function main() {
  const client = await pool.connect();
  try {
    console.log("Applying schema...");
    await client.query(SCHEMA_SQL);

    console.log("Clearing existing seed data (customers, medical_history, hospitals, appointments)...");
    await client.query("TRUNCATE customers, medical_history, hospitals, appointments RESTART IDENTITY CASCADE");
    await client.query("ALTER SEQUENCE customers_client_id_seq RESTART WITH 101");

    await client.query("BEGIN");
    const customerCount = await seedCustomers(client);
    const hospitalCount = await seedHospitals(client);
    await client.query("COMMIT");

    console.log("Seed complete:");
    console.log(`  customers:       ${customerCount}`);
    console.log(`  medical_history: ${customerCount}`);
    console.log(`  hospitals:       ${hospitalCount}`);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
