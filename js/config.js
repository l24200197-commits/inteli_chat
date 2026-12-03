// Configuracion publica del Chat. NO contiene claves: el navegador solo llama al Webhook de n8n.
// Reemplaza WEBHOOK_URL por la URL de PRODUCCION del Webhook (la que contiene /webhook/ y no /webhook-test/).
export const CONFIG = Object.freeze({
  WEBHOOK_URL: "https://inteligencia23.app.n8n.cloud/webhook/plataforma-chat",
  REQUEST_TIMEOUT_MS: 45000,      // si n8n no responde en este tiempo se consulta el estado antes de reintentar
  POLL_INTERVAL_MS: 3000,         // intervalo de consulta_estado tras un timeout
  POLL_MAX_ATTEMPTS: 10,
  MAX_QUESTION_CHARS: 500,        // debe coincidir con maxCaracteresPregunta del workflow
  DEFAULT_INTEGRATION: "http",    // "http" (HTTP Request + Responses API) o "nativo" (nodo OpenAI)
});

// Temas fijos de la base de datos (tabla temas).
export const TEMAS = Object.freeze([
  { id: 1, clave: "ia", nombre: "Inteligencia artificial" },
  { id: 2, clave: "redes", nombre: "Redes y AWS" },
  { id: 3, clave: "programacion", nombre: "Programación" },
  { id: 4, clave: "bases_datos", nombre: "Bases de datos" },
  { id: 5, clave: "iot", nombre: "Internet de las cosas" },
]);
