import { Pool, types } from "pg";

// Return DATE columns as plain 'YYYY-MM-DD' strings instead of node-postgres's
// default JS Date parsing, which re-serializes at local-midnight-as-UTC and
// shifts the displayed date/time depending on the server's timezone.
types.setTypeParser(1082, (val) => val);

export const pool = new Pool({
  host: process.env.PGHOST || "localhost",
  port: Number(process.env.PGPORT || 5432),
  user: process.env.PGUSER || "purehealth",
  password: process.env.PGPASSWORD || "purehealth_dev_password",
  database: process.env.PGDATABASE || "purehealth",
});

export interface CustomerRow {
  id: number;
  client_id: string;
  name: string;
  age: number | null;
  gender: string | null;
  location: string | null;
  phone: string | null;
  email: string | null;
  policy_tier: string | null;
  sum_insured: string | null;
  preferred_network: string | null;
  last_claim_date: string | null;
  created_at: string;
}

export interface MedicalHistoryRow {
  id: number;
  customer_id: number;
  condition: string | null;
  specialty: string | null;
  recorded_date: string | null;
  notes: string | null;
  created_at: string;
}

export interface HospitalRow {
  id: number;
  hospital_id: string;
  name: string;
  city: string | null;
  specialty: string | null;
  network_status: string | null;
  rating: string | null;
}

export interface AppointmentRow {
  id: number;
  customer_id: number;
  hospital_id: number | null;
  specialty: string;
  preferred_date: string | null;
  preferred_time: string | null;
  status: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export function mapCustomer(row: CustomerRow) {
  return {
    id: row.id,
    clientId: row.client_id,
    name: row.name,
    age: row.age,
    gender: row.gender,
    location: row.location,
    phone: row.phone,
    email: row.email,
    policyTier: row.policy_tier,
    sumInsured: row.sum_insured === null ? null : Number(row.sum_insured),
    preferredNetwork: row.preferred_network,
    lastClaimDate: row.last_claim_date,
  };
}

export function mapMedicalHistory(row: MedicalHistoryRow) {
  return {
    id: row.id,
    condition: row.condition,
    specialty: row.specialty,
    recordedDate: row.recorded_date,
    notes: row.notes,
  };
}

export function mapHospital(row: HospitalRow) {
  return {
    id: row.id,
    hospitalId: row.hospital_id,
    name: row.name,
    city: row.city,
    specialty: row.specialty,
    networkStatus: row.network_status,
    rating: row.rating === null ? null : Number(row.rating),
  };
}

export function mapAppointment(row: AppointmentRow) {
  return {
    id: row.id,
    customerId: row.customer_id,
    hospitalId: row.hospital_id,
    specialty: row.specialty,
    preferredDate: row.preferred_date,
    preferredTime: row.preferred_time,
    status: row.status,
    notes: row.notes,
  };
}
