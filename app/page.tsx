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
