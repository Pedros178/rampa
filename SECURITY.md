# Política de seguridad

Rampa abre en un navegador real las direcciones que escribe cualquier persona, y puede usar IA y escribir en repositorios. Por eso la seguridad es parte del diseño, no un agregado. Este documento explica cómo reportar un problema. El modelo de amenazas completo, con cada defensa y la prueba que la comprueba, está en [docs/seguridad.md](docs/seguridad.md).

## Cómo reportar una vulnerabilidad

**No abras un issue público.** Usa el reporte privado de GitHub:

1. Entra a la pestaña **Security** del repositorio.
2. Pulsa **Report a vulnerability**.
3. Describe el problema, cómo reproducirlo y qué impacto tiene. Si tienes una prueba de concepto, inclúyela.

Si no ves ese botón, escribe un issue que diga solo «Tengo un reporte de seguridad, ¿por dónde lo envío?», sin detalles técnicos.

## Qué esperar

| Paso | Plazo |
| --- | --- |
| Confirmación de que recibimos tu reporte | 3 días hábiles |
| Primera evaluación (¿es válido?, ¿qué tan grave?) | 7 días |
| Corrección de un problema crítico o alto | lo antes posible, con meta de 30 días |
| Publicación del aviso de seguridad | cuando la corrección esté disponible |

Te mantendremos al tanto del avance. Si quieres, te daremos crédito en el aviso de seguridad.

## Versiones con soporte

| Versión | Soporte |
| --- | --- |
| `main` (y la última versión publicada, cuando exista) | Sí |
| Versiones anteriores | No: actualiza a la última |

## Qué entra en el alcance

- El servidor y la interfaz web (`server/`, `client/`, `shared/`).
- La línea de comandos (`rampa audit`, `rampa fix`, `rampa index`).
- La GitHub Action (`action.yml`) y los ejemplos de flujos de trabajo.
- La imagen de Docker (`Dockerfile`).

Ejemplos de lo que nos interesa mucho:

- Que una auditoría alcance la red interna, la nube o el propio servidor (SSRF, DNS rebinding, puertos no web).
- Que una página auditada altere su propio puntaje, ejecute código fuera del navegador o lea datos de otra auditoría.
- XSS o inyección en la interfaz, en las tarjetas para compartir, en el Markdown o en los pull requests que genera Rampa.
- Que una página o una respuesta de la IA haga que `rampa fix` escriba código malicioso o toque archivos fuera de lo esperado.
- Saltarse los límites de uso o de costo de la IA, o filtrar secretos (la clave de la API, el token de administración).
- Borrar un informe sin su llave, o leer la llave o su huella desde fuera del servidor.

## Qué queda fuera del alcance

- Problemas de accesibilidad de los sitios que audita Rampa: esos son el resultado esperado.
- Ataques de denegación de servicio por volumen. Los límites existen y se pueden ajustar; inundar el servidor con tráfico no es un hallazgo.
- Instalaciones propias con la configuración debilitada a propósito (por ejemplo, límites en 0), y la CLI con `--allow-private`, que existe para auditar tu propia máquina o tu red y nunca la usa el servidor.
- Fallos en dependencias que ya tienen un aviso público: Dependabot los detecta y los actualizamos.

## Buenas prácticas para quien instala Rampa

- Pon `ANTHROPIC_API_KEY` y `RAMPA_ADMIN_TOKEN` solo en las variables del servidor (por ejemplo, Railway → Variables). Nunca en el código ni en un chat.
- `RAMPA_ADMIN_TOKEN` debe tener al menos 24 caracteres: `openssl rand -base64 32`.
- Para auditar sitios internos usa la CLI en tu máquina (`--allow-private`), nunca un servidor público: el servidor siempre bloquea las direcciones privadas.
- Revisa cada pull request de `rampa fix` antes de fusionarlo. Los cambios marcados como «IA» requieren lectura humana.

---

## Security policy (English summary)

**Please do not open a public issue.** Report vulnerabilities privately: go to the repository's **Security** tab, then **Report a vulnerability**. We confirm receipt within 3 business days and give a first assessment within 7 days. We aim to fix critical and high issues within 30 days and publish an advisory when the fix ships. Only `main` (and the latest release, once published) is supported.

In scope: the server, web interface, CLI, GitHub Action and Docker image. We especially want reports about SSRF and DNS rebinding, a page tampering with its own score, XSS or injection in the UI, share cards, Markdown or generated pull requests, `rampa fix` writing malicious code, bypassing usage or AI cost limits, deleting a report without its key, and secret leaks. Out of scope: accessibility issues in audited sites, volumetric DoS, deliberately weakened self-hosted configurations (such as limits set to 0, or the CLI's `--allow-private`, which the server never uses), and already-disclosed dependency advisories.

The full threat model is in [docs/seguridad.md](docs/seguridad.md) (Spanish).
