# API de Rampa

Todo lo que hace la interfaz web pasa por esta API HTTP con JSON. Los tipos exactos están en [`shared/types.ts`](../shared/types.ts).

- Sin cookies ni sesiones. Los informes son privados por enlace: quien tiene el identificador puede verlo.
- Límites por visitante (por dirección IPv4 o bloque `/64` de IPv6): por minuto en toda la API y por día al crear auditorías. Al pasarse, la respuesta es `429` con `Retry-After`.
- Los errores llegan como `{ "error": "mensaje" }`, en el idioma pedido cuando aplica. Nunca incluyen detalles internos.

## Crear una auditoría

```
POST /api/audits
Content-Type: application/json

{ "url": "https://ejemplo.mx", "lang": "es", "useAI": true }
```

| Campo | Tipo | |
| --- | --- | --- |
| `url` | texto (1–2048) | Página pública `http(s)`. `demo` audita la tienda de ejemplo incluida. |
| `lang` | `es` \| `en` | Idioma del informe. Por defecto, `es`. |
| `useAI` | booleano | Usar el agente de Claude si el servidor lo tiene y quedan auditorías con IA hoy. Por defecto, `true`. |

Respuesta `202`:

```json
{ "id": "k3J9x2Qp7Lm1", "mode": "ai", "deleteToken": "…", "notice": "ai_limit" }
```

- `mode`: `ai` o `rules` (sin IA: por configuración, por el límite diario o porque no se pidió).
- `notice` (opcional): `ai_limit` o `ai_global_limit` cuando se pidió IA pero se acabó el cupo.
- `deleteToken`: la llave para borrar el informe después. **Solo se entrega aquí**; el servidor guarda únicamente su huella. Guárdala si quieres poder borrarlo.

Errores: `400` (dirección inválida, privada o con otro protocolo), `429` (límite diario), `503` (cola llena).

## Seguir la auditoría en vivo

```
GET /api/audits/:id/events
```

[Server-Sent Events](https://developer.mozilla.org/es/docs/Web/API/Server-sent_events). Cada mensaje es un `AuditEvent` en JSON:

| `type` | Contenido |
| --- | --- |
| `meta` | `url`, `mode` |
| `status` | `queued` (con `position`) o `running` |
| `phase` | Fase (`load`, `rules`, `keyboard`, `screenreader`, `vision`, `adapt`, `agent`, `fixes`, `report`) que empieza, termina o se omite |
| `log` | Una línea del registro |
| `frame` | Captura JPEG en base64 de la pantalla del navegador |
| `focus` | Dónde está el foco del teclado y si se ve |
| `done` | `reportId`: el informe está listo |
| `error` | `message` para mostrar a la persona |

Quien se conecta tarde recibe el historial. Hay un tope de conexiones en vivo por visitante (`429`).

## Leer un informe

```
GET /api/reports/:id
```

El `AuditReport` completo: puntaje antes y después, barreras con su explicación, criterios WCAG y corrección, el recorrido del teclado, lo que se escucharía con lector de pantalla, Vívelo, adaptación y más. `404` si no existe o ya se borró.

```
GET /api/reports/:id/badge.svg?lang=es
GET /api/reports/:id/assets/:archivo
```

La insignia SVG (se puede incrustar en otros sitios) y las capturas del informe, incluida la tarjeta para compartir `card.png`.

## Borrar un informe

```
DELETE /api/reports/:id
Authorization: Bearer <deleteToken>
```

| Respuesta | Cuándo |
| --- | --- |
| `204` | Borrado, con sus capturas y su tarjeta. |
| `403` | Sin llave, con otra llave, o un informe del índice (que no tiene llave). |
| `404` | No existe. |
| `409` | La auditoría todavía está corriendo. |

## Índice público

```
GET /api/index
GET /api/index/:conjunto
POST /api/index/:conjunto/run
Authorization: Bearer <RAMPA_ADMIN_TOKEN>
Content-Type: application/json

{ "ai": false }
```

La lista de conjuntos, los resultados de uno (se actualizan mientras corre) y, para administración, iniciar una corrida. La ruta de corrida no existe si `RAMPA_ADMIN_TOKEN` no está configurado; responde `401` con un token incorrecto y `409` si ese conjunto ya está corriendo.

## Estado y configuración

```
GET /api/health   → { "ok": true, "version": "1.0.0" }
GET /api/config   → { "aiEnabled", "model", "limits", "demoPath", "retentionDays", "version" }
```

## Ejemplo con `curl`

```bash
curl -s -X POST https://tu-rampa/api/audits -H 'content-type: application/json' -d '{"url":"https://ejemplo.mx","lang":"es","useAI":false}'
```

```bash
curl -N https://tu-rampa/api/audits/ID/events
```

```bash
curl -s https://tu-rampa/api/reports/ID
```

```bash
curl -i -X DELETE https://tu-rampa/api/reports/ID -H "Authorization: Bearer $DELETE_TOKEN"
```

Para auditar en CI sin servidor, usa la [línea de comandos o la GitHub Action](../README.md#en-tu-flujo-de-trabajo).
