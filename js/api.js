// Cliente del Webhook de n8n. Es la UNICA salida de red del Chat (sin JWT, sin X-Lab-Key, sin claves de OpenAI).
import { CONFIG } from "./config.js";
import { uuid, esperar } from "./util.js";

/** Error de la API con codigo estable, mensaje legible y estado HTTP (0 = red/timeout). */
export class ApiError extends Error {
  constructor(code, message, status = 0, detalle = null) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.detalle = detalle;
  }
  /** Sin respuesta del servidor (timeout/red/504): la pregunta pudo guardarse o incluso completarse; hay que consultar el estado antes de reenviar.
   *  Los errores con codigo propio (p. ej. AI_PROVIDER_ERROR) son definitivos para ese intento y solo ofrecen "Reintentar". */
  get incierto() {
    return this.status === 0 || this.code === "TIMEOUT" || this.code === "NETWORK" || this.code === "UPSTREAM_TIMEOUT";
  }
}

const MENSAJES = {
  INVALID_INPUT: "Los datos enviados no son válidos.",
  INVALID_ACTION: "La acción solicitada no es válida.",
  NOT_FOUND: "No se encontró la conversación o la solicitud.",
  REQUEST_ID_CONFLICT: "Esa solicitud ya se usó con otro contenido. Envía la pregunta de nuevo.",
  RATE_LIMIT: "Demasiadas preguntas seguidas. Espera un momento e inténtalo otra vez.",
  DAILY_LIMIT: "Se alcanzó el límite diario de preguntas de la demostración. Inténtalo mañana.",
  AI_RATE_LIMIT: "El servicio de IA está saturado. Espera unos segundos y reintenta.",
  AI_TIMEOUT: "El servicio de IA tardó demasiado. Puedes reintentar.",
  AI_PROVIDER_ERROR: "El servicio de IA no pudo responder. Puedes reintentar.",
  AI_EMPTY_RESPONSE: "El servicio de IA devolvió una respuesta vacía. Puedes reintentar.",
  UPSTREAM_ERROR: "El servidor no pudo completar la operación. Puedes reintentar.",
  UPSTREAM_TIMEOUT: "El servidor tardó demasiado. Puedes reintentar.",
  CONFIG_PENDING: "La plataforma aún no está configurada (falta conectar el backend).",
  TIMEOUT: "La respuesta tardó demasiado.",
  NETWORK: "No hay conexión con el servidor. Revisa tu red.",
};

async function post(cuerpo, { timeoutMs = CONFIG.REQUEST_TIMEOUT_MS, signal } = {}) {
  const ctl = new AbortController();
  const temporizador = setTimeout(() => ctl.abort(new DOMException("timeout", "TimeoutError")), timeoutMs);
  if (signal) signal.addEventListener("abort", () => ctl.abort(signal.reason), { once: true });
  let resp;
  try {
    resp = await fetch(CONFIG.WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(cuerpo),
      signal: ctl.signal,
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
    });
  } catch (e) {
    if (e && (e.name === "TimeoutError" || (e.name === "AbortError" && ctl.signal.reason?.name === "TimeoutError"))) {
      throw new ApiError("TIMEOUT", MENSAJES.TIMEOUT, 0);
    }
    if (e && e.name === "AbortError") throw e;
    throw new ApiError("NETWORK", MENSAJES.NETWORK, 0);
  } finally {
    clearTimeout(temporizador);
  }
  let datos = null;
  try {
    datos = await resp.json();
  } catch {
    /* cuerpo no JSON */
  }
  if (resp.ok && datos && datos.ok === true) return { datos, status: resp.status };
  if (datos && datos.ok === false && datos.error) {
    const code = String(datos.error.code || "UPSTREAM_ERROR");
    throw new ApiError(code, MENSAJES[code] || String(datos.error.message || "Error del servidor."), resp.status);
  }
  if (resp.status === 429) throw new ApiError("RATE_LIMIT", MENSAJES.RATE_LIMIT, 429);
  throw new ApiError("UPSTREAM_ERROR", MENSAJES.UPSTREAM_ERROR, resp.status || 0);
}

export const api = {
  async crearConversacion(temaId, titulo) {
    return (await post({ accion: "crear_conversacion", tema_id: temaId, titulo })).datos;
  },
  async listarConversaciones(limit = 30, offset = 0) {
    return (await post({ accion: "listar_conversaciones", limit, offset })).datos;
  },
  async obtenerMensajes(conversationId) {
    return (await post({ accion: "obtener_mensajes", conversation_id: conversationId })).datos;
  },
  async consultarEstado(conversationId, requestId) {
    return (await post({ accion: "consultar_estado", conversation_id: conversationId, request_id: requestId }, { timeoutMs: 15000 })).datos;
  },
  /** Devuelve {datos, status}; status 202 = la solicitud sigue en curso en el servidor. */
  async enviarMensaje({ conversationId, requestId, pregunta, integracion, reintento = false }) {
    const cuerpo = { accion: "enviar_mensaje", conversation_id: conversationId, request_id: requestId, pregunta, integracion };
    if (reintento) cuerpo.reintento = true;
    return post(cuerpo);
  },
  /** Tras un timeout: consulta el estado hasta que la solicitud termine o se agoten los intentos. */
  async recuperarEstado(conversationId, requestId, { intentos = CONFIG.POLL_MAX_ATTEMPTS, intervaloMs = CONFIG.POLL_INTERVAL_MS, alIntentar } = {}) {
    for (let i = 0; i < intentos; i += 1) {
      if (i > 0) await esperar(intervaloMs);
      if (alIntentar) alIntentar(i + 1, intentos);
      try {
        const e = await api.consultarEstado(conversationId, requestId);
        if (e.estado === "completado") return e;
      } catch (err) {
        if (err instanceof ApiError && err.code === "NOT_FOUND") return null; // el servidor nunca la recibio
        /* red caida: se sigue intentando */
      }
    }
    return { estado: "recibido" };
  },
  nuevoRequestId: uuid,
};
