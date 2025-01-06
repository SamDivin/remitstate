CREATE TABLE IF NOT EXISTS transfers (
 id text PRIMARY KEY, owner_id text NOT NULL, amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 1000000000),
 currency text NOT NULL CHECK(currency='RWF'), destination text NOT NULL CHECK(destination IN('KE','UG','TZ')),
 recipient text NOT NULL CHECK(length(recipient) BETWEEN 2 AND 80), state text NOT NULL CHECK(state IN('INITIATED','FUNDED','DISPATCHED','SETTLED','FAILED','REFUNDED')),
 revision integer NOT NULL CHECK(revision>0), proof text, reason text, last_actor text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS milestones (
 transfer_id text NOT NULL REFERENCES transfers(id),revision integer NOT NULL,from_state text,to_state text NOT NULL,
 actor text NOT NULL,at timestamptz NOT NULL,proof text,reason text,PRIMARY KEY(transfer_id,revision)
);
CREATE TABLE IF NOT EXISTS refund_jobs (
 transfer_id text PRIMARY KEY REFERENCES transfers(id),status text NOT NULL DEFAULT 'PENDING' CHECK(status IN('PENDING','COMPLETE')),
 attempts integer NOT NULL DEFAULT 0,last_error text,created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS refund_ledger (
 id text PRIMARY KEY,transfer_id text NOT NULL UNIQUE REFERENCES transfers(id),amount bigint NOT NULL CHECK(amount>0),currency text NOT NULL,
 reference text NOT NULL UNIQUE,created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS command_receipts (
 actor text NOT NULL,key text NOT NULL,digest text NOT NULL,response jsonb NOT NULL,PRIMARY KEY(actor,key)
);
CREATE OR REPLACE FUNCTION remit_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'EVIDENCE_IMMUTABLE'; END; $$;
DROP TRIGGER IF EXISTS milestones_immutable ON milestones;
CREATE TRIGGER milestones_immutable BEFORE UPDATE OR DELETE ON milestones FOR EACH ROW EXECUTE FUNCTION remit_immutable();
DROP TRIGGER IF EXISTS refund_immutable ON refund_ledger;
CREATE TRIGGER refund_immutable BEFORE UPDATE OR DELETE ON refund_ledger FOR EACH ROW EXECUTE FUNCTION remit_immutable();
DROP TRIGGER IF EXISTS receipts_immutable ON command_receipts;
CREATE TRIGGER receipts_immutable BEFORE UPDATE OR DELETE ON command_receipts FOR EACH ROW EXECUTE FUNCTION remit_immutable();
CREATE OR REPLACE FUNCTION remit_refund_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t transfers%ROWTYPE;
BEGIN
 SELECT * INTO t FROM transfers WHERE id=NEW.transfer_id FOR UPDATE;
