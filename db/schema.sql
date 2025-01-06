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
 IF t.state<>'FAILED' OR NEW.amount<>t.amount OR NEW.currency<>t.currency OR NEW.reference<>'RF-'||t.id OR NEW.id<>'refund-'||t.id THEN RAISE EXCEPTION 'REFUND_CONTRACT_VIOLATION';END IF;
 RETURN NEW;
END;$$;
DROP TRIGGER IF EXISTS refund_contract ON refund_ledger;
CREATE TRIGGER refund_contract BEFORE INSERT ON refund_ledger FOR EACH ROW EXECUTE FUNCTION remit_refund_guard();
CREATE OR REPLACE FUNCTION remit_transition_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.state<>'INITIATED' OR NEW.revision<>1 OR NEW.proof IS NOT NULL OR NEW.reason IS NOT NULL THEN RAISE EXCEPTION 'INVALID_INITIAL_STATE';END IF;
  NEW.created_at:=clock_timestamp();NEW.updated_at:=NEW.created_at;RETURN NEW;
 END IF;
 IF NEW.id<>OLD.id OR NEW.owner_id<>OLD.owner_id OR NEW.amount<>OLD.amount OR NEW.currency<>OLD.currency OR NEW.destination<>OLD.destination OR NEW.recipient<>OLD.recipient OR NEW.created_at<>OLD.created_at THEN RAISE EXCEPTION 'TRANSFER_TERMS_IMMUTABLE';END IF;
 IF NOT ((OLD.state='INITIATED' AND NEW.state='FUNDED') OR (OLD.state='FUNDED' AND NEW.state='DISPATCHED') OR (OLD.state='DISPATCHED' AND NEW.state IN('SETTLED','FAILED')) OR (OLD.state='FAILED' AND NEW.state='REFUNDED')) THEN RAISE EXCEPTION 'ILLEGAL_TRANSITION';END IF;
 IF NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'INVALID_REVISION';END IF;
 IF NEW.state='SETTLED' AND (NEW.proof IS NULL OR length(trim(NEW.proof))<4 OR NEW.reason IS NOT NULL) THEN RAISE EXCEPTION 'PAYOUT_PROOF_REQUIRED';END IF;
 IF NEW.state<>'SETTLED' AND NEW.proof IS NOT NULL THEN RAISE EXCEPTION 'UNEXPECTED_PAYOUT_PROOF';END IF;
 IF NEW.state IN('FAILED','REFUNDED') AND (NEW.reason IS NULL OR length(trim(NEW.reason))<4) THEN RAISE EXCEPTION 'FAILURE_REASON_REQUIRED';END IF;
 IF NEW.state NOT IN('FAILED','REFUNDED') AND NEW.reason IS NOT NULL THEN RAISE EXCEPTION 'UNEXPECTED_FAILURE_REASON';END IF;
 IF NEW.state='REFUNDED' AND NEW.reason<>OLD.reason THEN RAISE EXCEPTION 'FAILURE_REASON_IMMUTABLE';END IF;
 IF NEW.state='REFUNDED' AND NOT EXISTS(SELECT 1 FROM refund_ledger WHERE transfer_id=OLD.id AND amount=OLD.amount AND currency=OLD.currency) THEN RAISE EXCEPTION 'REFUND_LEDGER_REQUIRED';END IF;
 NEW.updated_at:=GREATEST(clock_timestamp(),OLD.updated_at+interval '1 microsecond');RETURN NEW;
END;$$;
DROP TRIGGER IF EXISTS transfer_contract ON transfers;
CREATE TRIGGER transfer_contract BEFORE INSERT OR UPDATE ON transfers FOR EACH ROW EXECUTE FUNCTION remit_transition_guard();
CREATE OR REPLACE FUNCTION remit_record_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO milestones(transfer_id,revision,from_state,to_state,actor,at,proof,reason) VALUES(NEW.id,NEW.revision,CASE WHEN TG_OP='INSERT' THEN NULL ELSE OLD.state END,NEW.state,NEW.last_actor,NEW.updated_at,NEW.proof,NEW.reason);
 IF NEW.state='FAILED' THEN INSERT INTO refund_jobs(transfer_id) VALUES(NEW.id) ON CONFLICT DO NOTHING;END IF;
 RETURN NEW;
END;$$;
DROP TRIGGER IF EXISTS transfer_milestone ON transfers;
CREATE TRIGGER transfer_milestone AFTER INSERT OR UPDATE ON transfers FOR EACH ROW EXECUTE FUNCTION remit_record_transition();
DROP TRIGGER IF EXISTS transfers_no_delete ON transfers;
CREATE TRIGGER transfers_no_delete BEFORE DELETE ON transfers FOR EACH ROW EXECUTE FUNCTION remit_immutable();
