# Chat IA con memoria · Modo demo

Práctica 3.5 · Plataforma conversacional. Aplicación web estática (HTML5 + Bootstrap 5.3.8 + JavaScript ES modules, sin build) que habla **únicamente** con el Webhook de n8n.

> **MODO DEMO**: sin inicio de sesión; las conversaciones son **compartidas** y públicas. Usa solo datos ficticios.

## Qué hace
- Panel de conversaciones recuperadas desde RDS (`listar_conversaciones`), **Nueva conversación** con selector de tema (ids 1 ia, 2 redes, 3 programación, 4 bases de datos, 5 IoT).
- Burbujas por rol, hora local (la BD guarda UTC), spinner, estado y errores sin recargar.
- Memoria: el historial lo reconstruye **n8n desde RDS**; el navegador nunca envía historial.
- Un `request_id` nuevo (UUID) por pregunta. Si hay timeout/red perdida **consulta el estado** antes de reintentar (`consultar_estado`) y, si hace falta, ofrece **Reintentar** con el mismo `request_id` + `reintento:true` (sin duplicar).
- Al recargar reabre la última conversación y detecta turnos sin respuesta.
- Selector de ruta de IA: `http` (HTTP Request + Responses API) o `nativo` (nodo OpenAI).
- Todo el contenido se inserta con `textContent` (nunca `innerHTML`); CSP restrictiva; sin secretos en el repositorio.

## Configuración (única edición necesaria)
Edita `js/config.js`:

```js
WEBHOOK_URL: "https://TU-INSTANCIA.app.n8n.cloud/webhook/plataforma-chat",
```

Usa la URL de **producción** (`/webhook/…`, no `/webhook-test/…`) y el workflow debe estar **publicado**. Abrir esa URL en el navegador (GET) responde `404 … not registered for GET`: es lo normal, el webhook solo acepta POST.

Si tu n8n **no** es `*.n8n.cloud`, agrega su dominio a `connect-src` en la etiqueta `<meta http-equiv="Content-Security-Policy">` de `index.html`.

En n8n → nodo **Webhook** → Options → **Allowed Origins** debe incluir el origen de tu GitHub Pages **sin ruta**, p. ej. `https://l24200197-commits.github.io`.

## Publicar en GitHub Pages
1. Repositorio nuevo con el contenido de esta carpeta en la raíz.
2. Settings → Pages → *Deploy from a branch* → `main` / `(root)`. Espera la URL `https://USUARIO.github.io/REPO/`.
3. Prueba: crear conversación → 5 preguntas relacionadas → recargar (el historial regresa) → otro tema.

## Estructura
```
index.html  css/styles.css  assets/{favicon.svg,vendor/}
js/{config,api,util,ui,main}.js
```
Bootstrap se incluye local (`assets/vendor`, licencia MIT) para no depender de un CDN.
