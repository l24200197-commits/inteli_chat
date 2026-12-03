import { CONFIG, TEMAS } from "./config.js";
import { api, ApiError } from "./api.js";
import { normalizarPregunta, UUID_RE } from "./util.js";
import * as ui from "./ui.js";

const CLAVE_ACTIVA = "pc35.chat.conversacion";
const CLAVE_INTEGRACION = "pc35.chat.integracion";

const estado = {
  conversaciones: [],
  activa: null,        // {id, titulo, tema_id}
  enviando: false,
  fallido: null,       // {conversationId, requestId, pregunta, integracion, burbuja} para "Reintentar"
};

// ---- almacenamiento local (solo preferencias no sensibles) ----
const guardar = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* modo privado */ } };
const leer = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

const nombreTema = (id) => TEMAS.find((t) => t.id === Number(id))?.nombre || "Tema";
const hayBackend = () => !/REEMPLAZA/i.test(CONFIG.WEBHOOK_URL);

// ---- lista ----
async function refrescarLista({ silencioso = false } = {}) {
  if (!silencioso) ui.el.estadoLista.textContent = "Cargando…";
  try {
    const r = await api.listarConversaciones(30, 0);
    estado.conversaciones = r.conversaciones || [];
    ui.renderLista(estado.conversaciones, estado.activa?.id, abrir);
    ui.el.estadoLista.textContent = "";
  } catch (e) {
    ui.el.estadoLista.textContent = "";
    // La actualizacion en segundo plano nunca debe pisar un aviso importante (p. ej. el de "Reintentar").
    if (!silencioso) ui.mostrarBanner(`No se pudo cargar la lista: ${e.message}`);
  }
}

// ---- abrir conversacion (recupera historial desde RDS) ----
async function abrir(id, { desdeRecarga = false } = {}) {
  if (!UUID_RE.test(id)) return;
  if (estado.enviando) { ui.mostrarBanner("Espera a que termine la respuesta actual para cambiar de conversación.", { info: true }); return; }
  ui.ocultarBanner();
  ui.setEstado("Cargando…", "info");
  try {
    const r = await api.obtenerMensajes(id);
    const meta = estado.conversaciones.find((c) => c.id === id);
    estado.activa = { id, titulo: meta?.titulo || "Conversación", tema_id: meta?.tema_id };
    estado.fallido = null;
    guardar(CLAVE_ACTIVA, id);
    ui.setCabecera(estado.activa.titulo, meta ? `${meta.tema} · iniciada ${new Date(meta.creada_en).toLocaleDateString()}` : "");
    ui.limpiarMensajes();
    const mensajes = [...(r.mensajes || [])].sort((a, b) => (a.creado_en < b.creado_en ? -1 : a.creado_en > b.creado_en ? 1 : a.id - b.id));
    if (!mensajes.length) ui.mostrarVacio(true);
    for (const m of mensajes) ui.agregarBurbuja({ rol: m.rol, contenido: m.contenido, creadoEn: m.creado_en, id: m.id });
    // Un turno que quedo "recibido" (cierre de pestaña, falla de IA) se puede reintentar sin duplicarse.
    const ultimo = mensajes[mensajes.length - 1];
    if (ultimo && ultimo.rol === "user" && ultimo.estado !== "completado" && ultimo.request_id) {
      const burbuja = ui.el.mensajes.lastElementChild;
      ui.marcarBurbuja(burbuja, { estado: "sin respuesta", fallida: true });
      estado.fallido = { conversationId: id, requestId: ultimo.request_id, pregunta: ultimo.contenido, integracion: ui.el.selIntegracion.value, burbuja };
      ui.mostrarBanner("La última pregunta no recibió respuesta.", { reintentar: true });
    }
    ui.renderLista(estado.conversaciones, id, abrir);
    ui.habilitarEntrada(true);
    ui.setEstado("Listo");
    cerrarPanelMovil();
    if (!desdeRecarga) ui.el.entrada.focus();
  } catch (e) {
    if (e instanceof ApiError && e.code === "NOT_FOUND") {
      guardar(CLAVE_ACTIVA, null);
      ui.mostrarBanner("Esa conversación ya no existe.", { info: true });
    } else {
      ui.mostrarBanner(`No se pudo abrir la conversación: ${e.message}`);
    }
    ui.setEstado("Error", "danger");
  }
}

function cerrarPanelMovil() {
  const panel = document.getElementById("panel-conversaciones");
  const inst = globalThis.bootstrap?.Offcanvas.getInstance(panel);
  if (inst) inst.hide();
}

// ---- crear ----
async function crear(ev) {
  ev.preventDefault();
  if (estado.enviando) { ui.mostrarBanner("Espera a que termine la respuesta actual para crear otra conversación.", { info: true }); return; }
  const temaId = Number(ui.el.selTema.value);
  if (!TEMAS.some((t) => t.id === temaId)) { ui.mostrarBanner("Selecciona un tema válido."); return; }
  const titulo = normalizarPregunta(ui.el.txtTitulo.value).slice(0, 120) || `${nombreTema(temaId)} · ${new Date().toLocaleString()}`.slice(0, 120);
  ui.el.btnNueva.disabled = true;
  ui.setEstado("Creando…", "info");
  try {
    const c = await api.crearConversacion(temaId, titulo);
    ui.el.txtTitulo.value = "";
    estado.conversaciones.unshift({ id: c.id, tema_id: c.tema_id, tema: nombreTema(c.tema_id), titulo: c.titulo, estado: c.estado, creada_en: c.creada_en, actualizada_en: c.creada_en, total_mensajes: 0 });
    await abrir(c.id);
  } catch (e) {
    ui.mostrarBanner(`No se pudo crear la conversación: ${e.message}`);
    ui.setEstado("Error", "danger");
  } finally {
    ui.el.btnNueva.disabled = false;
  }
}

// ---- enviar ----
function validarEntrada() {
  const n = normalizarPregunta(ui.el.entrada.value).length;
  ui.actualizarContador(n, CONFIG.MAX_QUESTION_CHARS);
  ui.autoAjustarEntrada();
  ui.el.btnEnviar.disabled = estado.enviando || !estado.activa || n === 0 || n > CONFIG.MAX_QUESTION_CHARS;
  return n;
}

async function enviar(ev) {
  ev?.preventDefault();
  if (estado.enviando || !estado.activa) return;
  const pregunta = normalizarPregunta(ui.el.entrada.value);
  if (!pregunta || pregunta.length > CONFIG.MAX_QUESTION_CHARS) return;
  ui.el.entrada.value = "";
  validarEntrada();
  await procesarTurno({
    conversationId: estado.activa.id,
    requestId: api.nuevoRequestId(),   // un request_id NUEVO por cada pregunta
    pregunta,
    integracion: ui.el.selIntegracion.value,
    burbuja: ui.agregarBurbuja({ rol: "user", contenido: pregunta, estado: "enviando…" }),
    reintento: false,
  });
}

async function reintentar() {
  const f = estado.fallido;
  if (!f || estado.enviando) return;
  ui.ocultarBanner();
  ui.marcarBurbuja(f.burbuja, { estado: "reintentando…", fallida: false, pendiente: true });
  await procesarTurno({ ...f, integracion: ui.el.selIntegracion.value, reintento: true });   // MISMO request_id: el servidor no duplica
}

async function procesarTurno({ conversationId, requestId, pregunta, integracion, burbuja, reintento }) {
  estado.enviando = true;
  estado.fallido = null;
  ui.ocultarBanner();
  ui.setOcupado(true, "Enviando…");
  ui.setEstado("Esperando respuesta…", "info");
  ui.marcarBurbuja(burbuja, { estado: reintento ? "reintentando…" : "enviando…", pendiente: true, fallida: false });
  const escribiendo = ui.agregarEscribiendo();
  const sigueActiva = () => estado.activa?.id === conversationId;
  try {
    let resultado = null;
    try {
      const { datos, status } = await api.enviarMensaje({ conversationId, requestId, pregunta, integracion, reintento });
      resultado = status === 202 || datos.estado !== "completado" ? await recuperar(conversationId, requestId) : datos;
    } catch (e) {
      if (e instanceof ApiError && e.incierto) resultado = await recuperar(conversationId, requestId);
      else throw e;
    }
    if (!resultado || resultado.estado !== "completado") throw new ApiError("TIMEOUT", "No se pudo confirmar la respuesta.", 0);
    escribiendo.remove();
    if (sigueActiva()) {
      ui.marcarBurbuja(burbuja, { estado: "", pendiente: false, creadoEn: resultado.creada_en });
      ui.agregarBurbuja({ rol: "assistant", contenido: resultado.respuesta, creadoEn: resultado.creada_en });
    }
    ui.setEstado("Listo");
  } catch (e) {
    escribiendo.remove();
    const msg = e instanceof ApiError ? e.message : "Ocurrió un error inesperado.";
    if (sigueActiva()) {
      ui.marcarBurbuja(burbuja, { estado: "sin respuesta", fallida: true, pendiente: false });
      estado.fallido = { conversationId, requestId, pregunta, integracion, burbuja };
      ui.mostrarBanner(msg, { reintentar: !(e instanceof ApiError) || !["INVALID_INPUT", "NOT_FOUND", "REQUEST_ID_CONFLICT", "CONFIG_PENDING", "DAILY_LIMIT"].includes(e.code) });
    }
    ui.setEstado("Error", "danger");
  } finally {
    estado.enviando = false;
    ui.setOcupado(false);
    validarEntrada();
    if (estado.activa) ui.el.entrada.focus({ preventScroll: true });
  }
  refrescarLista({ silencioso: true });   // actualiza contadores de la lista sin bloquear la interfaz
}

async function recuperar(conversationId, requestId) {
  ui.setEstado("Recuperando estado…", "warning");
  ui.mostrarBanner("La respuesta tarda más de lo normal. Consultando el estado para no duplicar tu pregunta…", { info: true });
  const r = await api.recuperarEstado(conversationId, requestId, { alIntentar: (i, n) => ui.setEstado(`Recuperando estado (${i}/${n})…`, "warning") });
  ui.ocultarBanner();
  return r;
}

// ---- arranque ----
async function iniciar() {
  ui.poblarTemas(TEMAS);
  const integ = leer(CLAVE_INTEGRACION);
  ui.el.selIntegracion.value = ["http", "nativo"].includes(integ) ? integ : CONFIG.DEFAULT_INTEGRATION;
  ui.el.selIntegracion.addEventListener("change", () => guardar(CLAVE_INTEGRACION, ui.el.selIntegracion.value));
  ui.actualizarContador(0, CONFIG.MAX_QUESTION_CHARS);

  ui.el.formNueva.addEventListener("submit", crear);
  ui.el.formEnvio.addEventListener("submit", enviar);
  ui.el.btnReintentar.addEventListener("click", reintentar);
  ui.el.btnCerrarBanner.addEventListener("click", ui.ocultarBanner);
  ui.el.btnRefrescar.addEventListener("click", () => refrescarLista());
  ui.el.entrada.addEventListener("input", validarEntrada);
  ui.el.entrada.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!ui.el.btnEnviar.disabled) enviar(); }
  });

  if (!hayBackend()) {
    ui.setEstado("Sin configurar", "danger");
    ui.mostrarBanner("Falta configurar WEBHOOK_URL en js/config.js (ver README).");
    ui.el.btnNueva.disabled = true;
    return;
  }
  await refrescarLista();
  const guardada = leer(CLAVE_ACTIVA);
  if (guardada && UUID_RE.test(guardada)) await abrir(guardada, { desdeRecarga: true });   // recupera el historial al recargar
}

iniciar();
