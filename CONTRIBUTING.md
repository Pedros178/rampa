# Cómo contribuir a Rampa

Gracias por querer ayudar. Rampa existe para que más personas puedan usar la web, así que toda ayuda cuenta: reportar un error, proponer una idea, mejorar un texto, traducir o escribir código.

## Antes de empezar

- **¿Encontraste una vulnerabilidad?** No abras un issue público: sigue [SECURITY.md](SECURITY.md).
- **¿Un error o una idea?** Abre un issue con la plantilla que corresponda. Para cambios grandes, conviene conversarlo en un issue antes de escribir código.
- Al participar aceptas el [código de conducta](CODE_OF_CONDUCT.md).

## Preparar el entorno

Requisitos: Node.js 22.9 o superior.

```bash
git clone https://github.com/Pedros178/rampa.git
cd rampa
npm ci
npx playwright install chromium
npm run dev
```

La interfaz queda en `http://localhost:5173` y el servidor en `http://localhost:3000`. Sin `ANTHROPIC_API_KEY`, Rampa corre en **modo reglas**: todo funciona salvo el agente de IA. Escribe `demo` en la portada para auditar la tienda de ejemplo.

## Antes de abrir el pull request

```bash
npm run check      # tipos, lint estricto y pruebas unitarias
npm run test:e2e   # de punta a punta con el servidor compilado (incluye axe sobre la propia interfaz)
```

Las dos tienen que pasar; CI corre lo mismo.

## Reglas del proyecto

- **El puntaje sale solo de pruebas reproducibles.** La IA explica y propone, pero nunca decide el puntaje.
- **Toda página auditada es código hostil.** Si tu cambio toca la red, el navegador, la IA o lo que se muestra al visitante, lee [docs/seguridad.md](docs/seguridad.md) y agrega la prueba que lo demuestre.
- **La interfaz de Rampa tiene que ser accesible.** Usa elementos nativos, etiquetas visibles, foco visible y contraste suficiente; la prueba de punta a punta corre axe-core sobre cada página.
- **Español e inglés.** Todo texto nuevo de la interfaz va en los dos idiomas (`client/src/lib/i18n.tsx` y los mensajes del servidor).
- **Lenguaje claro.** Los textos le hablan a cualquier persona, no solo a especialistas.
- **Cambios pequeños y con pruebas.** Un pull request por tema, con pruebas que fallen sin tu cambio.
- Nunca subas secretos (`.env`, claves de API).

## Mensajes de commit

En español o inglés, en presente y diciendo qué cambia para quien usa Rampa. Por ejemplo: «Borrar un informe con la llave de quien lo creó».

## Publicar una versión (mantenedores)

1. Actualiza `version` en `package.json` y anota los cambios en `CHANGELOG.md`.
2. En GitHub, *Releases → Draft a new release*, crea la etiqueta `vX.Y.Z` sobre `main` y publícala.
3. El flujo `release.yml` mueve la etiqueta de versión mayor (`v1`) a esa versión, para que `uses: Pedros178/rampa@v1` reciba las correcciones.

---

## Contributing (English summary)

Thanks for helping. Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md); use the issue templates for bugs and ideas. Set up with `npm ci && npx playwright install chromium && npm run dev`. Before opening a pull request, run `npm run check` and `npm run test:e2e`. Keep the score based only on reproducible tests, treat every audited page as hostile, keep Rampa's own UI accessible, add every new UI string in Spanish and English, and include tests with your change. By participating you agree to the [code of conduct](CODE_OF_CONDUCT.md).
