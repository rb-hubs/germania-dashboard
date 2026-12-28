// Gemeinsamer Speicher für den Turnierplan: hält nur die Klicks (Änderungen gegenüber turniere.html).
// GET /stand liest, POST /stand schreibt (Kopfzeile X-Schluessel nötig).
import { DurableObject } from "cloudflare:workers";

const ERLAUBT = ["https://rb-hubs.github.io", "http://127.0.0.1:8791", "http://localhost:8791"];
const ID = /^[a-z0-9-]{1,80}$/;
const kopf = (origin) => ({
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": ERLAUBT.includes(origin) ? origin : ERLAUBT[0],
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Schluessel",
  "Vary": "Origin",
});

async function gleich(a, b) {
  const h = async (t) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

function pruefe(liste) {
  if (!Array.isArray(liste) || !liste.length || liste.length > 200) return "Liste ungültig";
  for (const c of liste) {
    if (!c || !ID.test(c.id || "") || ["constructor", "prototype"].includes(c.id)) return "Kennung ungültig";
    if ("nein" in c && typeof c.nein !== "boolean") return "nein ungültig";
    if ("patch" in c && (!c.patch || typeof c.patch !== "object" || Array.isArray(c.patch))) return "patch ungültig";
    const k = c.patch && c.patch.kontakt;
    if (k && k.typ === "online" && k.wert && !/^https?:\/\//i.test(k.wert) && /:/.test(k.wert)) return "Link ungültig";
  }
  return "";
}

export class Plan extends DurableObject {
  async lesen() {
    return (await this.ctx.storage.get("stand")) || { version: 0, items: {}, nein: {} };
  }
  async schreiben(liste) {
    const s = await this.lesen();
    for (const c of liste) {
      if (c.patch) s.items[c.id] = { ...(s.items[c.id] || {}), ...c.patch };
      if ("nein" in c) s.nein[c.id] = c.nein;
      if (c.erledigt === true) { delete s.items[c.id]; delete s.nein[c.id]; } // nach Übernahme in turniere.html
    }
    if (JSON.stringify(s).length > 500000) throw new Error("zu groß");
    s.version++;
    s.zeit = new Date().toISOString();
    await this.ctx.storage.put("stand", s);
    return s;
  }
}

export default {
  async fetch(req, env) {
    const h = kopf(req.headers.get("Origin") || "");
    const antwort = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: h });
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    if (new URL(req.url).pathname !== "/stand") return antwort({ fehler: "nicht gefunden" }, 404);
    const plan = env.PLAN.get(env.PLAN.idFromName("turnierplan"));
    if (req.method === "GET") return antwort(await plan.lesen());
    if (req.method !== "POST") return antwort({ fehler: "nicht erlaubt" }, 405);
    if (!env.SCHLUESSEL || !(await gleich(req.headers.get("X-Schluessel") || "", env.SCHLUESSEL))) return antwort({ fehler: "Schlüssel falsch" }, 401);
    const text = await req.text();
    if (text.length > 200000) return antwort({ fehler: "zu groß" }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return antwort({ fehler: "kein JSON" }, 400); }
    const f = pruefe(body.changes);
    if (f) return antwort({ fehler: f }, 400);
    try { return antwort(await plan.schreiben(body.changes)); } catch { return antwort({ fehler: "Speichern fehlgeschlagen" }, 500); }
  },
};
