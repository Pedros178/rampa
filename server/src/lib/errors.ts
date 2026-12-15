import type { Lang } from "../../../shared/types.js";

/**
 * Error con un mensaje pensado para la persona que usa Rampa. Cualquier otro error se muestra
 * como un mensaje genérico (y su detalle queda solo en los registros del servidor): así no se filtran
 * rutas, versiones ni detalles internos.
 */
export class UserFacingError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "UserFacingError";
  }
}

export type LoadFailure = "not_found" | "blocked" | "timeout" | "refused" | "tls" | "download" | "too_big" | "http" | "other";

const LOAD: Record<Lang, Record<LoadFailure, string>> = {
  es: {
    not_found: "No encontramos ese sitio. Revisa la dirección.",
    blocked: "Por seguridad no se pueden auditar direcciones internas o privadas.",
    timeout: "La página tardó demasiado en cargar.",
    refused: "El sitio rechazó la conexión o la cortó.",
    tls: "El certificado de seguridad del sitio no es válido.",
    download: "Esa dirección descarga un archivo en lugar de mostrar una página.",
    too_big: "La página descarga demasiados datos para auditarla con seguridad.",
    http: "El sitio respondió con un error.",
    other: "No se pudo abrir la página.",
  },
  en: {
    not_found: "We couldn't find that site. Check the address.",
    blocked: "For safety, internal or private addresses can't be audited.",
    timeout: "The page took too long to load.",
    refused: "The site refused or dropped the connection.",
    tls: "The site's security certificate isn't valid.",
    download: "That address downloads a file instead of showing a page.",
    too_big: "The page downloads too much data to audit safely.",
    http: "The site answered with an error.",
    other: "Couldn't open the page.",
  },
};

/** Clasifica el error de Playwright al abrir una página (sin copiar su texto, que puede traer detalles internos). */
export function classifyLoadError(message: string): LoadFailure {
  const m = message.toUpperCase();
  if (/ERR_NAME_NOT_RESOLVED|ERR_NAME_RESOLUTION_FAILED|ERR_ADDRESS_UNREACHABLE/.test(m)) return "not_found";
  // El proxy de salida de Rampa responde 403 a lo que no está permitido: Chromium lo ve como túnel fallido.
  if (/ERR_TUNNEL_CONNECTION_FAILED|ERR_PROXY_CONNECTION_FAILED|ERR_BLOCKED_BY_CLIENT|ERR_ACCESS_DENIED|ERR_UNSAFE_PORT|URL_REJECTED/.test(m)) return "blocked";
  if (/TIMEOUT|TIMED_OUT/.test(m)) return "timeout";
  if (/ERR_CONNECTION_(REFUSED|RESET|CLOSED|ABORTED|FAILED)|ERR_EMPTY_RESPONSE|ERR_SOCKET_NOT_CONNECTED/.test(m)) return "refused";
  if (/ERR_CERT_|ERR_SSL_|SSL_PROTOCOL|ERR_BAD_SSL/.test(m)) return "tls";
  if (/DOWNLOAD IS STARTING|ERR_ABORTED/.test(m)) return "download";
  if (/ERR_HTTP_RESPONSE_CODE_FAILURE|ERR_INVALID_RESPONSE|ERR_INVALID_HTTP_RESPONSE/.test(m)) return "http";
  return "other";
}

export function loadErrorMessage(lang: Lang, kind: LoadFailure): string {
  return LOAD[lang][kind];
}

const GENERIC: Record<Lang, string> = {
  es: "Algo salió mal al auditar la página. Inténtalo de nuevo en unos minutos.",
  en: "Something went wrong while auditing the page. Please try again in a few minutes.",
};

/** El mensaje que puede ver la persona: el de un UserFacingError, o uno genérico. */
export function publicErrorMessage(err: unknown, lang: Lang): string {
  return err instanceof UserFacingError ? err.message : GENERIC[lang];
}
