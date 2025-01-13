# Threat model — synthetic transfer control plane

| Asset / threat | Boundary | Executed verification |
|---|---|---|
| Another sender’s transfer/history | Authentication + server-derived owner scope; operator access is explicit | Valid second-user tokens cannot read the transfer or open its stream |
| Unauthorized rail decision | SENDER vs OPS roles; no client-supplied actor/owner fields | Sender cannot advance state; operator cannot create sender intents or directly mark REFUNDED |
| Skip/fork/rewrite of transfer history | SQL graph/revision/terms guards + append-only journal | Direct SQL jump/amount/revision/proof/timestamp/delete attempts are rejected |
| Lost HTTP response | Actor + key + normalized command digest + stored response | Exact retry returns prior response; changed key payload is rejected |
| Competing settlement and failure | Serializable transaction + transfer lock + expected revision | One terminal command wins and one conflicts |
| Missing or duplicate recovery | Atomic FAILED/outbox insertion; locked original principal; unique credit | Pipeline recreation, lost worker acknowledgement and duplicate execution cases |
| Session theft via URLs/local token storage | HttpOnly browser cookie; native in-memory bearer; HTTPS gate | Dart token/header/logout tests and authenticated HTTP/SSE integration |
| Stale live authorization | Per-tick session revalidation; bounded streams | Logout closes authenticated stream within the polling interval |

