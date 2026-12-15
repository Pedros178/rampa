# Rampa

**Un agente de IA que recorre tu sitio web como lo haría una persona con discapacidad, te explica cada barrera en palabras simples y te entrega la corrección, verificada.**

Pegas una dirección. Rampa abre la página en un navegador real y la recorre **solo con el teclado**, la **escucha como un lector de pantalla**, la **mira con baja visión y daltonismo**, y luego un agente de Claude toma el control del navegador para intentar completar la tarea principal del sitio. Al final aplica las correcciones en una copia de la página, **vuelve a medir** y te muestra el antes y el después.

![Informe de Rampa](docs/report.png)

---

## Qué lo hace distinto

La mayoría de los auditores de accesibilidad devuelven una lista de reglas fallidas (`color-contrast`, `button-name`…) que nadie fuera del equipo técnico entiende. Rampa responde otras preguntas:

| Pregunta | Cómo la responde Rampa |
|---|---|
| ¿Qué escucha una persona ciega en mi página? | Reproduce, frase por frase y con voz, lo que diría un lector de pantalla, y resalta cada frase sobre la página. |
| ¿Se puede usar sin mouse? | Dibuja el camino real de la tecla Tab: cada parada numerada, en rojo si el foco es invisible, con una X lo que el teclado nunca alcanza. |
| ¿Cómo la ve alguien con baja visión? | Simulaciones generadas por el propio motor de Chromium (visión borrosa, tres daltonismos, acromatopsia). |
| ¿Qué cambio exacto hago? | Código antes/después para cada problema, aplicado en vivo y **re-medido**: el informe marca qué problemas desaparecieron de verdad. |
| ¿Qué tan grave es? | Un puntaje 0–100 calculado **solo con pruebas reproducibles**, nunca con la opinión de la IA. |

### La auditoría, en vivo

Mientras corre, la interfaz transmite la pantalla del navegador y marca dónde está el foco del teclado en cada momento (en rojo cuando no se ve).

![Vista en vivo](docs/live.png)

### Así suena tu página

![Lector de pantalla](docs/listen.png)

### El camino del teclado

![Mapa del teclado](docs/keyboard.png)

### Cada problema, explicado y con su corrección

![Tarjeta de problema](docs/issue.png)

### Otras formas de ver, y el antes y el después

| Simulación de visión | Antes / después |
|---|---|
| ![Visión](docs/vision.png) | ![Comparación](docs/compare.png) |

> Las capturas son de la tienda de demostración incluida (`/demo/`), una página hecha a propósito con barreras típicas, en **modo reglas**.

---

## Cómo funciona

```mermaid
flowchart LR
  UI[React + Vite] -- POST /api/audits --> API[Express]
  API --> Q[Cola de trabajos]
  Q --> AU
  AU -- eventos SSE: fases, registro, pantalla, foco --> UI
  subgraph AU[Auditoría · un contexto de Chromium aislado]
    direction TB
    L[1 · Cargar la página] --> R[2 · axe-core WCAG 2.2 AA]
    R --> K[3 · Recorrido con Tab]
    K --> S[4 · Árbol de accesibilidad → lector de pantalla]
    S --> V[5 · Simulaciones de visión]
    V --> G[6 · Agente de Claude con herramientas de navegador]
    G --> F[7 · Aplicar correcciones y volver a medir]
    F --> P[8 · Informe JSON + imágenes]
  end
```

1. **Reglas automáticas.** [axe-core](https://github.com/dequelabs/axe-core) revisa los criterios de WCAG 2.0/2.1/2.2 A y AA, en español o inglés.
2. **Teclado.** Playwright presiona Tab hasta 70 veces. Para saber si el foco es visible compara los estilos de cada elemento con foco y sin foco (contorno, sombra, fondo, borde, subrayado). Detecta trampas de foco, el enlace para saltar al contenido y elementos que reaccionan al clic pero el teclado nunca alcanza.
3. **Lector de pantalla.** Lee el árbol de accesibilidad de Chrome por CDP (`Accessibility.getFullAXTree`) y lo convierte en las frases que diría un lector, con su posición en la página. Marca botones sin nombre, imágenes sin descripción o con nombres de archivo, enlaces tipo "click aquí" y encabezados vacíos.
4. **Visión.** `Emulation.setEmulatedVisionDeficiency` de Chromium: la simulación la hace el propio motor de renderizado.
5. **Agente de IA** (si hay credenciales). Claude recibe los hallazgos y una captura, y usa herramientas sobre el mismo navegador: presionar teclas, inspeccionar y ver elementos, leer la página como un lector, hacer clic y abrir otra página del mismo sitio. Intenta completar la tarea principal (comprar, suscribirse, contactar), escribe el informe en lenguaje humano, redacta textos alternativos mirando las imágenes y propone parches.
6. **Corrección verificada.** Los parches (atributos, estilos, CSS, texto) se aplican en una pestaña nueva; luego se repiten axe, el teclado y el lector de pantalla. Cada problema queda marcado como *verificado* o *sigue apareciendo*.

### Decisiones técnicas

- **Bucle del agente escrito a mano** sobre la Messages API, sin framework: límite de turnos y de tiempo, validación con zod de cada entrada de herramienta (con `eager_input_streaming`, las entradas llegan mientras se generan y el cliente es responsable de validarlas), narración en vivo, historial que solo crece (necesario para la caché de prompts y para conservar el razonamiento entre turnos), y manejo explícito de `refusal` y `max_tokens`.
- **Razonamiento adaptativo + caché de prompts + respaldo del lado del servidor** (`fallbacks: "default"`), y el nivel de esfuerzo configurable.
- **El puntaje nunca depende de la IA.** Sale solo de axe y de las pruebas propias de teclado y lector, con una curva exponencial por gravedad (`100·e^(−penalización/75)`). Así dos auditorías de la misma página dan el mismo número.
- **Funciona sin IA.** Sin credenciales, Rampa entrega el informe completo en *modo reglas*, con explicaciones y correcciones de un catálogo propio en español e inglés. Si el agente falla, el informe cae a ese modo y lo dice.
- **Transmisión en vivo** con `Page.startScreencast` (CDP) y Server-Sent Events: sin WebSockets ni dependencias extra; al recargar, el historial se reenvía.
- **Un proceso, un contenedor.** Express sirve la API, la interfaz compilada y el sitio de demostración; los informes se guardan como JSON e imágenes en disco.

## Seguridad

Auditar una URL arbitraria con un navegador real es, por diseño, una puerta a ataques SSRF. Rampa la cierra en varias capas:

- **Filtro de red en cada petición del navegador**, no solo en la URL inicial: se resuelve el DNS y se rechaza cualquier dirección privada, loopback, link-local, CGNAT o de metadatos de la nube (incluidas las IPv4 mapeadas en IPv6). Si el DNS falla, se bloquea.
- **Modo solo lectura:** el navegador solo puede hacer `GET`, `HEAD` y `OPTIONS`. El agente nunca envía un formulario real ni compra nada.
- **Contexto aislado por auditoría** (sin cookies compartidas, sin service workers, sin descargas); las ventanas emergentes se cierran y los diálogos se descartan.
- **El contenido de la página es dato, no instrucciones:** el prompt del agente lo dice explícitamente; las herramientas solo navegan dentro del mismo sitio (máximo 3 páginas) y los parches HTML se sanean (sin scripts, sin atributos `on*`, sin `javascript:`).
- **Límites por visitante** (IP, ventana de 24 h), un **tope global diario de auditorías con IA** y una cola con tamaño máximo: cada auditoría con IA cuesta dinero, y el tope global impide que muchos visitantes distintos disparen la factura.
- **Cabeceras:** CSP estricta para la interfaz, `nosniff`, `frame-ancestors 'none'`; los nombres de archivo de los informes se validan con expresiones regulares (sin rutas arbitrarias).

## Pruebas

```bash
npm test
```

64 pruebas unitarias: filtro de red, contraste WCAG, puntaje, linealización del lector de pantalla, fusión de problemas IA + reglas, límites diarios por visitante y global, y **el bucle del agente contra la página real**, con un cliente de Claude simulado (sin gastar tokens): ejecuta las herramientas de verdad en Chromium, rechaza entradas inválidas y comprueba que el historial solo crece.

```bash
npm run test:e2e
```

De punta a punta con el servidor compilado: rechaza direcciones privadas, audita la tienda de demostración por la API y por la interfaz, comprueba que se detectan todas las barreras plantadas y que el puntaje mejora tras las correcciones, y **pasa axe-core sobre la propia interfaz de Rampa** (WCAG 2.2 AA, sin violaciones). Esa prueba encontró dos fallas reales en la interfaz durante el desarrollo; ya están corregidas.

## Correrlo en tu máquina

Requisitos: Node.js 22.9 o superior.

```bash
npm install
npx playwright install chromium
npm run dev
```

Abre http://localhost:5173 y prueba con **"Probar con una tienda de ejemplo"**.

Para activar el agente de IA necesitas credenciales de la [Claude Console](https://console.anthropic.com). En tu máquina, lo más simple es iniciar sesión con la CLI `ant` y avisarle a Rampa:

```bash
ant auth login
```

```bash
RAMPA_AI=1 npm run dev
```

También puedes copiar `.env.example` a `.env` y poner tu `ANTHROPIC_API_KEY`. En un servidor usa siempre una clave guardada como secreto.

Compilación de producción:

```bash
npm run build
```

```bash
npm start
```

## Despliegue

El `Dockerfile` usa la imagen oficial de Playwright (Chromium y sus dependencias ya instaladas) y corre con un usuario sin privilegios.

```bash
docker build -t rampa .
```

```bash
docker run -p 3000:3000 -e ANTHROPIC_API_KEY=tu_clave -v rampa-data:/data rampa
```

Cada auditoría abre un navegador: calcula unos 400 MB de RAM por auditoría simultánea.

### En Railway (recomendado)

El repositorio trae `railway.json`, así que Railway sabe construir con el Dockerfile y vigilar `/api/health` sin configurar nada.

1. En [railway.com](https://railway.com), **New Project → Deploy from GitHub repo** y elige este repositorio.
2. En **Variables**, agrega `ANTHROPIC_API_KEY` con tu clave (sin ella funciona en modo reglas).
3. En **Settings → Networking**, pulsa **Generate Domain** para obtener la dirección pública.
4. Opcional, para conservar los informes entre despliegues: agrega un **Volume** montado en `/data` y la variable `RAILWAY_RUN_UID=0` (los volúmenes de Railway pertenecen a root y la imagen corre con un usuario sin privilegios).

Cada `git push` a la rama principal vuelve a desplegar. Rampa detecta el proxy de Railway, Render y Fly.io y lee la IP real de cada visitante para los límites.

También funciona en **Render** o **Fly.io** con el mismo Dockerfile.

### Variables de entorno

| Variable | Por defecto | Para qué sirve |
|---|---|---|
| `ANTHROPIC_API_KEY` | — | Activa el agente de IA. Sin ella, modo reglas. |
| `RAMPA_AI` | — | `1` para activar la IA usando la sesión de `ant auth login` (desarrollo local). |
| `RAMPA_MODEL` | `claude-opus-5-5` | Modelo del agente. |
| `RAMPA_EFFORT` | `medium` | Esfuerzo de razonamiento: `low`, `medium`, `high`, `xhigh`, `max`. |
| `RAMPA_AGENT_MAX_TURNS` | `24` | Turnos máximos del agente. |
| `RAMPA_AGENT_TIMEOUT_S` | `300` | Tiempo máximo de la fase de IA. |
| `RAMPA_MAX_CONCURRENT` | `2` | Auditorías simultáneas. |
| `RAMPA_MAX_QUEUE` | `20` | Auditorías en espera antes de rechazar nuevas. |
| `RAMPA_LIMIT_AI_PER_DAY` | `3` | Auditorías con IA por visitante cada 24 h. |
| `RAMPA_LIMIT_RULES_PER_DAY` | `20` | Auditorías sin IA por visitante cada 24 h. |
| `RAMPA_LIMIT_AI_GLOBAL_PER_DAY` | `40` | Tope de auditorías con IA por día sumando a todos los visitantes. |
| `RAMPA_TRUST_PROXY` | automático | `1` detrás de un proxy, para leer la IP real. Se activa solo en Railway, Render y Fly.io. |
| `RAMPA_DATA_DIR` | `./data` | Dónde se guardan los informes. |
| `RAMPA_CHROMIUM_PATH` | — | Ruta a otro Chromium (solo fuera de Docker). |
| `PORT` | `3000` | Puerto HTTP. |

### Costo

El modo reglas no tiene costo por auditoría. En modo IA, la sección *Detalles técnicos* de cada informe muestra los turnos y los tokens usados (cuántos salieron de la caché), para que veas el costo real de cada auditoría. Los límites por visitante, el tope global diario y `RAMPA_AGENT_MAX_TURNS` acotan el gasto; `RAMPA_MODEL` y `RAMPA_EFFORT` te dejan cambiar calidad por precio.

## Estructura

```
client/            Interfaz (React 19, Vite, Tailwind 4)
  src/components/  Vista en vivo, informe, lector de pantalla, mapa de teclado, visión, antes/después
server/
  src/audit/       Motor determinista: axe, teclado, lector de pantalla, visión, contraste, puntaje, correcciones
  src/agent/       Agente de Claude: prompt, herramientas (zod → JSON Schema), bucle
  src/jobs/        Cola de trabajos y eventos en vivo
  src/lib/         Filtro de red anti-SSRF, límites, almacenamiento, mensajes ES/EN
  demo-site/       Tienda de ejemplo con barreras plantadas a propósito
shared/            Tipos compartidos entre servidor e interfaz
tests/unit/        Pruebas unitarias (incluye el agente con cliente simulado)
tests/e2e/         Pruebas de punta a punta (API, interfaz y axe sobre la propia interfaz)
```

## Límites honestos

- Las pruebas automáticas encuentran una parte de las barreras, no todas. Rampa no reemplaza las pruebas con personas con discapacidad.
- El "lector de pantalla" se construye desde el árbol de accesibilidad de Chrome: se parece mucho a lo que dicen NVDA o VoiceOver, pero no es idéntico.
- Se audita una página pública por vez (más hasta 3 del mismo sitio con el agente). Páginas detrás de inicio de sesión no están soportadas.
- Las correcciones se previsualizan con parches en el navegador: el código definitivo lo aplicas tú en tu proyecto.

## Licencia

MIT
