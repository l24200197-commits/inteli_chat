// Capa de presentacion. TODO el contenido de usuarios/IA se inserta con textContent (nunca innerHTML).
import { horaLocal, fechaHoraLocal } from "./util.js";

const $ = (id) => document.getElementById(id);
export const el = {
  lista: $("lista-conversaciones"), listaVacia: $("lista-vacia"), estadoLista: $("estado-lista"),
  selTema: $("sel-tema"), txtTitulo: $("txt-titulo"), formNueva: $("form-nueva"), btnNueva: $("btn-nueva"), btnRefrescar: $("btn-refrescar"),
  titulo: $("titulo-conversacion"), subtitulo: $("subtitulo-conversacion"), estadoConexion: $("estado-conexion"),
  mensajes: $("mensajes"), vacio: $("vacio"),
  banner: $("banner"), bannerTexto: $("banner-texto"), btnReintentar: $("btn-reintentar"), btnCerrarBanner: $("btn-cerrar-banner"),
  formEnvio: $("form-envio"), entrada: $("entrada"), contador: $("contador"), btnEnviar: $("btn-enviar"), spinner: $("spinner"), txtEnviar: $("txt-enviar"),
  selIntegracion: $("sel-integracion"),
};

function nodo(tag, clase, texto) {
  const n = document.createElement(tag);
  if (clase) n.className = clase;
  if (texto !== undefined) n.textContent = texto;
  return n;
}

export function poblarTemas(temas) {
  el.selTema.replaceChildren(...temas.map((t) => {
    const o = nodo("option", "", t.nombre);
    o.value = String(t.id);
    return o;
  }));
}

export function renderLista(conversaciones, activaId, alElegir) {
  el.lista.replaceChildren();
  el.listaVacia.hidden = conversaciones.length > 0;
  for (const c of conversaciones) {
    const li = nodo("li", "conv-item");
    li.dataset.id = c.id;
    if (c.tema_id != null) li.dataset.tema = String(c.tema_id);
    if (c.id === activaId) li.setAttribute("aria-current", "true");
    const b = nodo("button", "conv");
    b.type = "button";
    b.append(nodo("div", "conv-titulo text-truncate", c.titulo || "Sin título"));
    const meta = [c.tema, c.total_mensajes != null ? `${c.total_mensajes} msj` : null, fechaHoraLocal(c.actualizada_en)].filter(Boolean).join(" · ");
    b.append(nodo("div", "conv-meta text-truncate", meta));
    b.addEventListener("click", () => alElegir(c.id));
    li.append(b);
    el.lista.append(li);
  }
}

export function setCabecera(titulo, subtitulo) {
  el.titulo.textContent = titulo;
  el.subtitulo.textContent = subtitulo || "";
}

export function setEstado(texto, clase = "secondary") {
  el.estadoConexion.textContent = texto;
  el.estadoConexion.className = `estado-pill estado-${clase}`;
}

export function mostrarBanner(texto, { reintentar = false, info = false } = {}) {
  el.bannerTexto.textContent = texto;
  el.banner.classList.toggle("info", info);
  el.banner.setAttribute("role", info ? "status" : "alert");
  el.btnReintentar.hidden = !reintentar;
  el.banner.hidden = false;
}
export function ocultarBanner() {
  el.banner.hidden = true;
  el.btnReintentar.hidden = true;
}

export function limpiarMensajes() {
  el.mensajes.replaceChildren();
}

export function mostrarVacio(mostrar) {
  if (mostrar && !el.mensajes.contains(el.vacio)) el.mensajes.append(el.vacio);
  if (!mostrar && el.mensajes.contains(el.vacio)) el.vacio.remove();
}

/** Agrega una burbuja y devuelve su nodo. rol: user | assistant | sistema. */
export function agregarBurbuja({ rol, contenido, creadoEn, estado, id }) {
  mostrarVacio(false);
  const b = nodo("article", `burbuja ${rol}`);
  if (id) b.dataset.id = id;
  b.setAttribute("aria-label", rol === "user" ? "Tu mensaje" : rol === "assistant" ? "Respuesta del asistente" : "Aviso");
  if (rol !== "sistema") b.append(nodo("div", "rol", rol === "user" ? "Tú" : "Asistente"));
  b.append(nodo("p", "texto", contenido));
  const meta = nodo("div", "meta");
  if (creadoEn) {
    const t = nodo("time", "", horaLocal(creadoEn));
    t.dateTime = creadoEn;
    meta.append(t);
  }
  if (estado) meta.append(nodo("span", "estado", estado));
  if (meta.childNodes.length) b.append(meta);
  el.mensajes.append(b);
  desplazarAbajo();
  return b;
}

export function marcarBurbuja(b, { estado, fallida = false, pendiente = false, creadoEn } = {}) {
  b.classList.toggle("fallida", fallida);
  b.classList.toggle("pendiente", pendiente);
  let meta = b.querySelector(".meta");
  if (!meta) { meta = nodo("div", "meta"); b.append(meta); }
  if (creadoEn && !meta.querySelector("time")) {
    const t = nodo("time", "", horaLocal(creadoEn));
    t.dateTime = creadoEn;
    meta.prepend(t);
  }
  let s = meta.querySelector(".estado");
  if (estado) { if (!s) { s = nodo("span", "estado"); meta.append(s); } s.textContent = estado; } else if (s) { s.remove(); }
}

export function agregarEscribiendo() {
  const b = nodo("article", "burbuja assistant");
  b.setAttribute("aria-label", "El asistente está escribiendo");
  b.append(nodo("div", "rol", "Asistente"));
  const e = nodo("div", "escribiendo");
  e.setAttribute("role", "status");
  e.append(nodo("i"), nodo("i"), nodo("i"));
  const oculto = nodo("span", "visually-hidden", "Escribiendo respuesta…");
  b.append(e, oculto);
  el.mensajes.append(b);
  desplazarAbajo();
  return b;
}

export function desplazarAbajo() {
  el.mensajes.scrollTop = el.mensajes.scrollHeight;
}

export function setOcupado(ocupado, etiqueta = "Enviar") {
  el.spinner.hidden = !ocupado;
  el.txtEnviar.textContent = ocupado ? etiqueta : "Enviar";
  el.btnEnviar.disabled = ocupado;
  el.entrada.readOnly = ocupado;
  el.formEnvio.setAttribute("aria-busy", String(ocupado));
}

export function habilitarEntrada(habilitada) {
  el.entrada.disabled = !habilitada;
  if (!habilitada) el.btnEnviar.disabled = true;
}

/** Ajusta la altura del cuadro de texto a su contenido (respaldo para navegadores sin field-sizing). */
export function autoAjustarEntrada() {
  const t = el.entrada;
  t.style.height = "auto";
  t.style.height = `${Math.min(t.scrollHeight, 160)}px`;
}

export function actualizarContador(n, max) {
  el.contador.textContent = `${n} / ${max}`;
  el.contador.classList.toggle("contador-excedido", n > max);
}
