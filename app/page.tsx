"use client";
import { useEffect, useRef, useState } from "react";
const base = "/apps/remitstate/api";
const money = (n: number | string) =>
  new Intl.NumberFormat("en-RW", { maximumFractionDigits: 0 }).format(
    Number(n),
  ) + " RWF";
const time = (s: string) =>
  new Date(s).toISOString().replace("T", " · ").slice(0, 25) + " UTC";
const label = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
const descriptions: Record<string, string> = {
  INITIATED: "Intent recorded. No custody recorded yet.",
  FUNDED: "Synthetic funding confirmed by the operations desk.",
  DISPATCHED: "Sent to the simulated payout leg. Awaiting a terminal decision.",
  SETTLED:
    "Payout reference recorded. No further state transitions are permitted.",
  FAILED: "Failure and durable refund intent committed together.",
  REFUNDED:
    "One full-principal credit committed to the simulated refund ledger.",
};
async function api(
  path: string,
  body?: unknown,
  method?: string,
  key?: string,
) {
  const r = await fetch(base + path, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "progression",
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const j = await r.json();
  if (!r.ok) throw Error(j.error ?? "REQUEST_FAILED");
  return j;
}
function download(name: string, data: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function Page() {
  const [user, setUser] = useState<any>(null),
    [loginId, setLoginId] = useState("sam"),
    [password, setPassword] = useState("demo-progress2023"),
    [workspace, setWorkspace] = useState<any>(null),
    [selected, setSelected] = useState(""),
    [detail, setDetail] = useState<any>(null),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [live, setLive] = useState("Connecting"),
    [amount, setAmount] = useState(125000),
    [destination, setDestination] = useState("KE"),
    [recipient, setRecipient] = useState("Amina · demo recipient"),
    [proof, setProof] = useState("SIM-PAYOUT-001"),
    [reason, setReason] = useState("Simulated provider rejection");
  const pending = useRef<{ digest: string; key: string } | null>(null);
  async function load() {
    const w = await api("/workspace");
    setWorkspace(w);
    return w;
  }
  useEffect(() => {
    void api("/me")
      .then(async (x) => {
        setUser(x.user);
        await load();
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!user || !selected) {
      setDetail(null);
      return;
    }
    let active = true;
    setDetail(null);
    void api("/transfers/" + selected)
      .then((x) => {
        if (active) setDetail(x);
      })
      .catch((e) => setMessage(e.message));
    const events = new EventSource(base + "/transfers/" + selected + "/stream");
    events.addEventListener("milestone", (e) => {
      if (active) {
        setDetail(JSON.parse((e as MessageEvent).data));
        setLive("Live · canonical snapshot");
        void load().catch(() => {});
      }
    });
    events.addEventListener("session-expired", () => {
      setLive("Session expired");
      events.close();
      setUser(null);
      setWorkspace(null);
      setMessage("Your session expired. Sign in again.");
    });
    events.onopen = () => setLive("Live · canonical snapshot");
    events.onerror = () => setLive("Reconnecting · last snapshot retained");
    return () => {
      active = false;
      events.close();
    };
  }, [selected, user?.id]);
  useEffect(() => {
    if (user && !selected && workspace?.transfers.length)
      setSelected(workspace.transfers[0].id);
  }, [workspace, user, selected]);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setMessage((e as Error).message.replaceAll("_", " "));
    } finally {
      setBusy(false);
    }
  }
  async function command(path: string, body: unknown) {
    const digest = JSON.stringify({ path, body });
    if (pending.current?.digest !== digest)
      pending.current = { digest, key: crypto.randomUUID() };
    await api(path, body, "POST", pending.current.key);
    pending.current = null;
  }
  const transfers: any[] = workspace?.transfers ?? [],
    ops = user?.role === "OPS";
  const settled = transfers.filter((x) => x.state === "SETTLED").length,
    refunded = transfers.filter((x) => x.state === "REFUNDED").length,
    inflight = transfers.filter(
      (x) => !["SETTLED", "REFUNDED"].includes(x.state),
    ).length;
  return (
    <>
      <a className="skip" href="#main">
        Skip to workspace
      </a>
      <header>
        <a href="#" className="brand">
          <span className="brandmark">↗</span>RemitState
        </a>
        <span className="tagline">Every transfer deserves a clear answer.</span>
        <div className="headerRight">
          <span className="environment">
            <i />
            Synthetic rails only
          </span>
          {user && (
            <button
              className="quiet"
              onClick={() =>
                void run(async () => {
                  await api("/session", undefined, "DELETE");
                  setUser(null);
                  setWorkspace(null);
                  setSelected("");
                  pending.current = null;
                })
              }
            >
              Sign out
            </button>
          )}
        </div>
      </header>
      <main id="main">
        <div className="eyebrowLine">
          <span>Sam Divin / Financial systems engineering</span>
          <span>01 / The state is the contract</span>
        </div>
        <section className="hero">
          <div>
            <p className="overline">Across borders. Never out of sight.</p>
            <h1>
              Money moves.
              <br />
              Uncertainty shouldn’t.
            </h1>
            <p className="intro">
              A transfer is not a spinner. It is a sequence of accountable
              decisions—with a timestamp, a reference and a deliberate path back
              when a payout fails.
            </p>
          </div>
          <aside>
            <span className="pill">NestJS · PostgreSQL · BullMQ</span>
            <p>
              Strict transitions. Immutable milestones. Refund intent committed
              with failure—not remembered after it.
            </p>
          </aside>
        </section>
        <div className="notice">
          DEMONSTRATION BOUNDARY{" "}
          <span>
            Fictitious records, operator-simulated funding and payout, internal
            refund credits. No real funds, FX quote, bank connection or
            regulatory certification.
          </span>
        </div>
        {!user ? (
          <section className="loginGrid">
            <div className="panel login">
              <p className="overline">Inspect the workflow</p>
              <h2>
                Choose your side
                <br />
                of the transfer.
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(async () => {
                    const x = await api("/session", {
                      userId: loginId,
                      password,
                    });
                    setUser(x.user);
                    await load();
                    setMessage(
                      "Signed in. Every visible transfer follows this account’s scope.",
                    );
                  });
                }}
              >
                <label>
                  Demo identity
                  <select
                    value={loginId}
                    onChange={(e) => setLoginId(e.target.value)}
                  >
                    <option value="sam">Sam Divin · sender</option>
                    <option value="ines">Inès Keza · separate sender</option>
                    <option value="ops">
                      Operations desk · rail simulator
                    </option>
                  </select>
                </label>
                <label>
                  Password
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
                <button disabled={busy} className="primary">
                  Enter workspace <span>↗</span>
                </button>
              </form>
              <p className="small">
                Two senders, separate records. Only the operations role can
                simulate funding, dispatch or payout. Browser sessions use
                HttpOnly cookies.
              </p>
            </div>
            <section className="contract panel dark">
              <p className="overline">A small graph. A strict promise.</p>
              <h2>
                No skipped states.
                <br />
                No silent endings.
              </h2>
              <div className="flow">
                <span>01 / Initiated</span>
                <b>↓</b>
                <span>02 / Funded</span>
                <b>↓</b>
                <span>03 / Dispatched</span>
                <div className="branches">
                  <span>
                    ↙ Settled
                    <br />
                    <small>Reference required</small>
                  </span>
                  <span>
                    Failed ↘<br />
                    <small>↓ Refunded once</small>
                  </span>
                </div>
              </div>
              <p>
                These rules are also database triggers—not merely disabled
                buttons.
              </p>
            </section>
          </section>
        ) : (
          <>
            <section className="stats" aria-label="Visible transfer summary">
              <div>
                <span className="overline">Visible transfers</span>
                <strong>{String(transfers.length).padStart(2, "0")}</strong>
                <small>Most recent 100, account-scoped</small>
              </div>
              <div>
                <span className="overline">In progress</span>
                <strong>{String(inflight).padStart(2, "0")}</strong>
                <small>Intent, custody or a pending decision</small>
              </div>
              <div>
                <span className="overline">Settled</span>
                <strong>{String(settled).padStart(2, "0")}</strong>
                <small>Terminal, reference-backed evidence</small>
              </div>
              <div>
                <span className="overline">Refunded</span>
                <strong>{String(refunded).padStart(2, "0")}</strong>
                <small>One synthetic principal credit</small>
              </div>
            </section>
            <div className="workspaceHeading">
              <div>
                <span className="overline">
                  {user.name} / {ops ? "Operations desk" : "Sender workspace"}
                </span>
                <h2>Every milestone has a reason.</h2>
              </div>
              <button
                className="quiet"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await load();
                    if (selected)
                      setDetail(await api("/transfers/" + selected));
                  })
                }
              >
                Refresh snapshot ↻
              </button>
            </div>
            <section className="workspace">
              <aside className="sidebar">
                {!ops ? (
                  <div className="panel">
                    <p className="overline">01 / Record intent</p>
                    <h3>A new transfer.</h3>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void run(async () => {
                          await command("/transfers", {
                            amount,
                            currency: "RWF",
                            destination,
                            recipient,
                          });
                          const w = await load();
                          setSelected(w.transfers[0]?.id ?? "");
                          setMessage(
                            "Transfer intent recorded. Funding is a separate operator decision.",
                          );
                        });
                      }}
                    >
                      <label>
                        Principal · whole RWF
                        <input
                          type="number"
                          min="1"
                          max="1000000000"
                          step="1"
                          value={amount}
                          onChange={(e) => setAmount(Number(e.target.value))}
                          required
                        />
                      </label>
                      <label>
                        Destination
                        <select
                          value={destination}
                          onChange={(e) => setDestination(e.target.value)}
                        >
                          <option value="KE">Kenya · KE</option>
                          <option value="UG">Uganda · UG</option>
                          <option value="TZ">Tanzania · TZ</option>
                        </select>
                      </label>
                      <label>
                        Fictitious recipient
                        <input
                          value={recipient}
                          onChange={(e) => setRecipient(e.target.value)}
                          minLength={2}
                          maxLength={80}
                          required
                        />
                      </label>
                      <button className="primary" disabled={busy}>
                        Record transfer <span>↗</span>
                      </button>
                    </form>
                    <p className="small">
                      Principal is RWF-only. No FX conversion or recipient
                      payout amount is quoted.
                    </p>
                  </div>
                ) : (
                  <div className="panel dark">
                    <p className="overline">Controlled rail simulation</p>
                    <h3>Authority is explicit.</h3>
                    <p>
                      Advance the selected transfer one legal step at a time.
                      Production provider callbacks, signatures and real funding
                      verification are outside this demonstrator.
                    </p>
                  </div>
                )}
                <div className="panel transferList">
                  <div className="split">
                    <p className="overline">02 / Select a transfer</p>
                    <span className="count">{transfers.length}</span>
                  </div>
                  {transfers.length === 0 ? (
                    <p className="small">
                      No transfers yet. A sender must record the first intent.
                    </p>
                  ) : (
                    transfers.map((t) => (
                      <button
                        aria-pressed={selected === t.id}
                        className={
                          "transfer " + (selected === t.id ? "selected" : "")
                        }
                        key={t.id}
                        onClick={() => setSelected(t.id)}
                      >
                        <span>
                          <b>{money(t.amount)}</b>
                          <small>
                            RW → {t.destination} · {t.recipient}
                          </small>
                        </span>
                        <span className={"state " + t.state.toLowerCase()}>
                          {label(t.state)}
                        </span>
                        <code>
                          {t.id.slice(0, 8)} / v{t.revision}
                        </code>
                      </button>
                    ))
                  )}
                </div>
                <div className="panel worker">
                  <p className="overline">Durable refund intent</p>
                  <h3>{workspace?.worker.mode}</h3>
                  <p className="small">
                    {workspace?.worker.counts
                      ? "Redis-backed workers poll the committed SQL outbox."
                      : "This preview uses the explicit SQL runner. It does not pretend Redis is running."}
                  </p>
                  {ops && (
                    <button
                      className="quiet"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await api("/refund-dispatch", {});
                          await load();
                          if (selected)
                            setDetail(await api("/transfers/" + selected));
                          setMessage(
                            "Refund outbox dispatched. Existing ledger credits are never duplicated.",
                          );
                        })
                      }
                    >
                      Dispatch pending refunds ↗
                    </button>
                  )}
                </div>
              </aside>
              <div className="detailColumn">
                {detail ? (
                  <>
                    <section className="panel detail">
                      <div className="split">
                        <p className="overline">
                          03 / Canonical transfer record
                        </p>
                        <span className="live">
                          <i />
                          {live}
                        </span>
                      </div>
                      <div className="transferHero">
                        <div>
                          <span
                            className={"state " + detail.state.toLowerCase()}
                          >
                            {label(detail.state)}
                          </span>
                          <h2>{money(detail.amount)}</h2>
                          <p>
                            RW → {detail.destination}{" "}
                            <span className="muted">/ {detail.recipient}</span>
                          </p>
                        </div>
                        <div className="revision">
                          Revision
                          <strong>
                            {detail.revision.toString().padStart(2, "0")}
                          </strong>
                        </div>
                      </div>
                      <p className="description">
                        {descriptions[detail.state]}
                      </p>
                      <div className="metadata">
                        <span>
                          Transfer ID<code>{detail.id}</code>
                        </span>
                        <span>
                          Recorded at<b>{time(detail.created_at)}</b>
                        </span>
                        <span>
                          Owner<b>{detail.owner_id}</b>
                        </span>
                      </div>
                      {detail.proof && (
                        <div className="receipt">
                          <span className="overline">
                            Simulated payout reference
                          </span>
                          <strong>{detail.proof}</strong>
                          <p>
                            Recorded by the operator, not verified with a live
                            rail.
                          </p>
                        </div>
                      )}
                      {detail.reason && (
                        <div className="reason">
                          <span className="overline">Failure reason</span>
                          <p>{detail.reason}</p>
                        </div>
                      )}
                      {ops &&
                        ["INITIATED", "FUNDED", "DISPATCHED"].includes(
                          detail.state,
                        ) && (
                          <section className="actions">
                            <p className="overline">
                              Operator decisions / revision-checked
                            </p>
                            {detail.state === "DISPATCHED" ? (
                              <>
                                <label>
                                  Payout reference
                                  <input
                                    value={proof}
                                    onChange={(e) => setProof(e.target.value)}
                                    maxLength={120}
                                  />
                                </label>
                                <button
                                  disabled={busy || proof.trim().length < 4}
                                  className="primary"
                                  onClick={() =>
                                    void run(async () => {
                                      await command(
                                        "/transfers/" +
                                          detail.id +
                                          "/transition",
                                        {
                                          expectedRevision: detail.revision,
                                          state: "SETTLED",
                                          proof,
                                        },
                                      );
                                      setDetail(
                                        await api("/transfers/" + detail.id),
                                      );
                                      await load();
                                      setMessage(
                                        "Payout reference committed. This state is terminal.",
                                      );
                                    })
                                  }
                                >
                                  Record settlement ↗
                                </button>
                                <label>
                                  Simulated failure reason
                                  <input
                                    value={reason}
                                    onChange={(e) => setReason(e.target.value)}
                                    maxLength={200}
                                  />
                                </label>
                                <button
                                  disabled={busy || reason.trim().length < 4}
                                  className="danger"
                                  onClick={() =>
                                    void run(async () => {
                                      await command(
                                        "/transfers/" +
                                          detail.id +
                                          "/transition",
                                        {
                                          expectedRevision: detail.revision,
                                          state: "FAILED",
                                          reason,
                                        },
                                      );
                                      setDetail(
                                        await api("/transfers/" + detail.id),
                                      );
                                      await load();
                                      setMessage(
                                        "Failure and refund intent committed together. Refund delivery is a separate worker step.",
                                      );
                                    })
                                  }
                                >
                                  Fail payout & record refund intent ↗
                                </button>
                              </>
                            ) : (
                              <button
                                disabled={busy}
                                className="primary"
                                onClick={() =>
                                  void run(async () => {
                                    await command(
                                      "/transfers/" + detail.id + "/transition",
                                      {
                                        expectedRevision: detail.revision,
                                        state:
                                          detail.state === "INITIATED"
                                            ? "FUNDED"
                                            : "DISPATCHED",
                                      },
                                    );
                                    setDetail(
                                      await api("/transfers/" + detail.id),
                                    );
                                    await load();
                                  })
                                }
                              >
                                {detail.state === "INITIATED"
                                  ? "Confirm simulated funding"
                                  : "Dispatch simulated payout"}{" "}
                                ↗
                              </button>
                            )}
                          </section>
                        )}
                    </section>
                    <section className="panel">
                      <div className="split">
                        <div>
                          <p className="overline">04 / Immutable evidence</p>
                          <h3>The milestone journal.</h3>
                        </div>
                        <button
                          className="quiet"
                          onClick={() =>
                            download(
                              "remitstate-" + detail.id + ".json",
                              detail,
                            )
                          }
                        >
                          Export record ↗
                        </button>
                      </div>
                      <ol className="timeline">
                        {detail.milestones.map((m: any) => (
                          <li key={m.revision}>
                            <span className="stepNumber">
                              {String(m.revision).padStart(2, "0")}
                            </span>
                            <div>
                              <div className="split">
                                <b>{label(m.to_state)}</b>
                                <time>{time(m.at)}</time>
                              </div>
                              <p>
                                {m.proof ??
                                  m.reason ??
                                  descriptions[m.to_state]}
                              </p>
                              <span className="small">
                                {m.actor} ·{" "}
                                {m.from_state
                                  ? m.from_state + " → " + m.to_state
                                  : "Initial intent"}
                              </span>
                            </div>
                          </li>
                        ))}
                      </ol>
                    </section>
                    {detail.refund && (
                      <section className="panel refund">
                        <p className="overline">
                          Refund evidence / simulated custody ledger
                        </p>
                        <div className="split">
                          <h3>{money(detail.refund.amount)}</h3>
                          <span className="state refunded">Credited once</span>
                        </div>
                        <code>{detail.refund.reference}</code>
                        <p>
                          Full original principal, same currency. Replay returns
                          the existing credit; it does not create a second
                          refund. This is an internal ledger record—not a bank
                          refund confirmation.
                        </p>
                      </section>
                    )}
                  </>
                ) : (
                  <div className="panel empty">
                    <span className="brandmark">↗</span>
                    <h2>
                      A clear view starts
                      <br />
                      with a recorded intent.
                    </h2>
                    <p>
                      Select a transfer to inspect its current state, full
                      milestone history and payout or refund evidence.
                    </p>
                  </div>
                )}
              </div>
            </section>
          </>
        )}
        <div
          role="status"
          aria-live="polite"
          className={"statusMessage " + (message ? "visible" : "")}
        >
          {message}
        </div>
        <section className="principles">
          <div>
            <span className="overline">The invariants, in plain sight.</span>
            <h2>
              Trust the boundary.
              <br />
              Inspect the evidence.
            </h2>
          </div>
          <div>
            <h3>01 / Legal transitions only</h3>
            <p>
              Database triggers reject skipped states, revised principal and
              mutable milestone history—even outside the API handler.
            </p>
          </div>
          <div>
            <h3>02 / Failure includes recovery</h3>
            <p>
              Failure and refund intent share one SQL commit. A worker retry
              cannot produce a second full-principal credit.
            </p>
          </div>
          <div>
            <h3>03 / A snapshot, not a promise</h3>
            <p>
              Live streams refresh from committed SQL. Production rails, FX,
              compliance and physical-device validation remain separate gates.
            </p>
          </div>
        </section>
        <footer>
          <span>RemitState / Sam Divin</span>
          <span>Explicit states. Inspectable outcomes.</span>
        </footer>
      </main>
    </>
  );
}
