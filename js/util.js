// Utilidades puras (sin DOM salvo donde se indica).
const hora = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
const fechaHora = new Intl.DateTimeFormat(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

/** Convierte un instante UTC ("...Z") a hora local. Devuelve "" si no es valido. */
export function horaLocal(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : hora.format(d);
}

export function fechaHoraLocal(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : fechaHora.format(d);
}

/** UUID v4. Usa crypto.randomUUID cuando existe (HTTPS/localhost) y un respaldo con getRandomValues. */
export function uuid() {
  if (globalThis.crypto && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Normaliza igual que el workflow: recorta y colapsa espacios/saltos para contar caracteres. */
export function normalizarPregunta(texto) {
  return String(texto ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
