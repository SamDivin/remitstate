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
