import { Suspense } from "react";
import { connection } from "next/server";
import { crearClienteApi } from "@regalos/contracts";

async function EstadoSistema() {
  // Se renderiza en cada petición, no en el build.
  await connection();
  let enLinea = false;
  try {
    const api = crearClienteApi(process.env.API_URL_INTERNA ?? "http://localhost:3000/api");
    const salud = await api.salud();
    enLinea = salud.estado === "ok" && salud.base === "ok";
  } catch {
    enLinea = false;
  }
  return (
    <p className={`estado ${enLinea ? "ok" : "mal"}`} role="status">
      {enLinea ? "Sistema en línea" : "Sistema con problemas"}
    </p>
  );
}

export default function Inicio() {
  return (
    <main>
      <h1>Regalos · Marketplace</h1>
      <Suspense fallback={<p className="estado" role="status">Comprobando…</p>}>
        <EstadoSistema />
      </Suspense>
    </main>
  );
}
