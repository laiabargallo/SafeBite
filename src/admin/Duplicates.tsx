import { useMemo } from "react";
import { adminAct, adminUpdate } from "../cloud";
import { duplicatePairs } from "./logic";
import { ReasonAction, type Ctx } from "./ui";

const REASON: Record<string, string> = {
  "place-id": "mismo identificador de Google", "exact-name+address": "mismo nombre y dirección", "exact-name+very-close": "mismo nombre, a pocos metros",
  "similar-name+address": "nombre parecido y misma dirección", "exact-name-unconfirmed": "mismo nombre, dirección sin confirmar", "similar-name": "nombre parecido y cercano",
};

export default function Duplicates({ c }: { c: Ctx }) {
  const pairs = useMemo(() => duplicatePairs(c.places), [c.places]);
  return (
    <>
      <p className="muted">SafeBite nunca fusiona locales por su cuenta: la cercanía sola no basta. Aquí solo se avisa; decides tú, y los niveles y evidencias de cada local siguen siendo suyos.</p>
      {pairs.length === 0 && <p className="muted">No hay posibles duplicados.</p>}
      <div className="admin-list">
        {pairs.map(({ a, b, result }) => (
          <div className="card admin-card" key={a.id + b.id} data-pair={`${a.id}|${b.id}`}>
            <h3>{result.verdict === "same" ? "Duplicado probable" : "Posible duplicado"} <small className="muted">· {REASON[result.reason] ?? result.reason} · {Math.round(result.distance)} m</small></h3>
            {[a, b].map(p => (
              <div key={p.id} className="muted"><b>{p.name}</b> · {[p.address, p.city].filter(Boolean).join(", ")} · {{ pending: "pendiente", approved: "aprobado", rejected: "rechazado" }[p.status]}{p.verified ? " · verificado" : ""}</div>
            ))}
            <div className="admin-actions">
              {[b, a].filter(p => p.status === "pending").map(p => (
                <ReasonAction key={p.id} label={`Rechazar «${p.name}» (duplicado)`} onDo={r => c.act(() => adminAct({ action: "reject", reason: r, placeId: p.id, placeName: p.name, detail: { duplicateOf: (p === a ? b : a).id } }, () => adminUpdate(p.id, { status: "rejected", verified: false })))} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
