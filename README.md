# Rampa

[![CI](https://github.com/Pedros178/rampa/actions/workflows/ci.yml/badge.svg)](https://github.com/Pedros178/rampa/actions/workflows/ci.yml)
[![CodeQL](https://github.com/Pedros178/rampa/actions/workflows/codeql.yml/badge.svg)](https://github.com/Pedros178/rampa/actions/workflows/codeql.yml)
[![Licencia MIT](https://img.shields.io/badge/licencia-MIT-blue.svg)](LICENSE)
[![Seguridad](https://img.shields.io/badge/seguridad-modelo%20de%20amenazas-brightgreen.svg)](docs/seguridad.md)

**Un agente de IA que recorre tu sitio web como lo haría una persona con discapacidad, te explica cada barrera en palabras simples, la corrige en tu código fuente y te abre el pull request.**

Pegas una dirección. Rampa abre la página en un navegador real y la recorre **solo con el teclado**, la **escucha como un lector de pantalla**, la **mira con baja visión y daltonismo**, la prueba **con zoom al 400 %, con el espaciado que usan las personas con dislexia, con dedos que tiemblan** y **mide qué tan difícil es leerla**. Luego un agente de Claude toma el control del navegador para intentar completar la tarea principal del sitio. Al final aplica las correcciones, **vuelve a medir** y te muestra el antes y el después… y te lo cuenta en primera persona.

![Informe de Rampa](docs/report.png)

---

## Qué lo hace distinto

La mayoría de los auditores de accesibilidad devuelven una lista de reglas fallidas (`color-contrast`, `button-name`…) que nadie fuera del equipo técnico entiende y que nadie corrige. Rampa responde otras preguntas:

| Pregunta | Cómo la responde Rampa |
|---|---|
| ¿Cómo se siente usar mi página sin ver o sin mouse? | **Vívelo**: la auditoría contada en primera persona, con voz, con las capturas reales de cada parada del teclado, hasta que la persona logra su objetivo… o se queda bloqueada. |
| ¿Qué escucha una persona ciega? | Reproduce, frase por frase y con voz, lo que diría un lector de pantalla, y resalta cada frase sobre la página. |
| ¿Se puede usar sin mouse? | Dibuja el camino real de la tecla Tab: cada parada numerada, en rojo si el foco es invisible, con una X lo que el teclado nunca alcanza. |
| ¿Funciona con zoom, con dislexia, con temblor? | Zoom al 400 % (WCAG 1.4.10), espaciado de texto (1.4.12), lectura fácil (INFLESZ / Flesch) y un mapa de botones demasiado pequeños para tocar (2.5.8). |
| ¿Cómo la ve alguien con baja visión? | Simulaciones generadas por el propio motor de Chromium (visión borrosa, tres daltonismos, acromatopsia). |
| ¿Qué cambio exacto hago? | Código antes/después para cada problema, aplicado en vivo y **re-medido**: el informe marca qué problemas desaparecieron de verdad. |
| ¿Y quién lo cambia en mi código? | **`rampa fix`** encuentra la línea exacta en tu HTML, CSS o JSX y la corrige. En GitHub, la Action abre el **pull request** sola. |
| ¿Qué tan grave es? | Un puntaje 0–100 calculado **solo con pruebas reproducibles**, nunca con la opinión de la IA. Con insignia para tu README. |
| ¿Por dónde empiezo? | Un **plan de acción** por gravedad (lo que se arregla hoy y lo que necesita a una persona), como lista de tareas, **CSV** o **declaración de accesibilidad** en borrador. Cada criterio WCAG con su nombre y la explicación oficial. |
| ¿Mejoramos desde la última vez? | Tus informes quedan en tu navegador, sin cuentas: al **volver a auditar** la misma página ves cuánto subió o bajó. |
| ¿Cómo estamos como sector o como país? | El **índice público**: Rampa audita conjuntos de sitios (por ejemplo, los portales de los 32 estados de México) y publica el ranking, con cada puntaje enlazado a su informe. |

### Vívelo: ponte en sus zapatos

Todo sale de lo que se midió: las capturas son las de cada parada real del teclado, las frases son las del árbol de accesibilidad, y el objetivo («añadir un producto al carrito») se elige de lo que hay en la página. Se puede escuchar *sin ver la pantalla* o recorrer *sin mouse*, **hoy** y **con las correcciones**.

![Vívelo](docs/vivelo.png)

### La auditoría, en vivo

Mientras corre, la interfaz transmite la pantalla del navegador y marca dónde está el foco del teclado en cada momento (en rojo cuando no se ve).

![Vista en vivo](docs/live.png)

### Así suena tu página

![Lector de pantalla](docs/listen.png)

### El camino del teclado

![Mapa del teclado](docs/keyboard.png)

### Zoom, lectura y motricidad

Con zoom al 400 % Rampa no solo detecta que la página se sale de la pantalla: **busca el CSS que lo arregla, lo prueba en la página y lo vuelve a medir** (en la tienda de ejemplo: de 261 px de scroll horizontal y 6 textos cortados a 0 y 0). Con el agente de IA, además reescribe en lectura fácil los párrafos más difíciles y mide la versión nueva.

![Zoom, lectura y motricidad](docs/adapt.png)

### Por dónde empezar: el plan de acción

Las barreras ordenadas por gravedad y por cuántas personas afectan, separadas en **arreglos rápidos** (Rampa ya tiene la corrección) y lo que **necesita a una persona** (un texto alternativo, una decisión de diseño). Se copia como lista de tareas en Markdown para un issue, o se descarga en **CSV** para una hoja de cálculo (protegido contra la inyección de fórmulas).

![Plan de acción](docs/plan.png)

### Declaración de accesibilidad

Un borrador con el modelo de la W3C, con tu organización, tu contacto y las barreras conocidas. Es honesto: con barreras dice «parcialmente conforme», y sin barreras detectadas no declara conformidad, sino que pide la evaluación manual que las pruebas automáticas no pueden reemplazar.

![Declaración de accesibilidad](docs/statement.png)

### Cada problema, explicado y con su corrección

Con el nombre del criterio WCAG, su nivel y un enlace a la explicación oficial de la W3C (el catálogo completo de WCAG 2.2, en español y en inglés, vive en `shared/wcag.ts`).

![Tarjeta de problema](docs/issue.png)

### Otras formas de ver, y el antes y el después

| Simulación de visión | Antes / después |
|---|---|
| ![Visión](docs/vision.png) | ![Comparación](docs/compare.png) |

### Corrígelo en tu código

![Corrígelo en tu código](docs/code.png)

### Índice público de accesibilidad

![Índice público](docs/index.png)

### Compártelo: el puntaje viaja con el enlace

Al pegar el enlace de un informe en WhatsApp, X, LinkedIn o Slack aparece una tarjeta con el puntaje, la calificación y las barreras por gravedad, dibujada por el propio Rampa al terminar cada auditoría. El informe y el índice tienen botones para compartir en WhatsApp, X, LinkedIn y Facebook (y el menú del sistema en el teléfono). Los informes se comparten por enlace pero no aparecen en buscadores.

<img src="docs/share-card.png" alt="Tarjeta para compartir de la tienda de ejemplo: 11 de 100, calificación F; 3 barreras críticas, 9 graves y 7 moderadas; con las correcciones de Rampa, 43 (D)" width="600">

### Tu historial, sin cuentas

- **Tus informes recientes** aparecen en la portada. Viven solo en tu navegador: el servidor no sabe quién auditó qué.
- **Volver a auditar** con un clic: el informe nuevo se compara con tu auditoría anterior de la misma página (+N / −N puntos).
- **Borrar un informe:** al crear una auditoría tu navegador recibe una llave secreta (el servidor solo guarda su huella). Con ella, al final del informe puedes borrarlo del servidor al momento, con sus capturas y su tarjeta.

### Transparente: metodología y privacidad

- **`/metodologia`** explica qué prueba Rampa, con qué criterio WCAG, cómo calcula el puntaje (la fórmula completa), qué hace la IA y qué no, y lo que las pruebas automáticas no pueden ver.
- **`/privacidad`** dice qué se guarda, cuánto tiempo y quién lo ve. Sin cookies, sin analítica, sin rastreadores.

| Metodología | Privacidad |
|---|---|
| ![Metodología](docs/methodology.png) | ![Privacidad](docs/privacy.png) |

> Las capturas son de la tienda de demostración incluida (`/demo/`), una página hecha a propósito con barreras típicas, en **modo reglas**.

---

## En tu flujo de trabajo

### Línea de comandos

```bash
npm run rampa -- audit https://tu-sitio.com --min-score 80
```

Escribe `rampa-report/report.json`, `report.md`, `comment.md` y `badge.svg`, y termina con código 1 si el puntaje queda por debajo del mínimo. También audita una carpeta o un archivo HTML de tu máquina (`rampa audit ./dist`), o `demo`.

```bash
npm run rampa -- fix rampa-report/report.json --repo ../mi-sitio --dry-run
```

`rampa fix` toma el informe y corrige tu código fuente (HTML, CSS, SCSS, JSX/TSX, Vue, Svelte, Astro, PHP…):

- **Correcciones seguras, sin IA:** idioma de la página, título, zoom bloqueado en el teléfono, **colores con poco contraste** (busca la declaración `color:` exacta en tu CSS y elige el tono más cercano que cumple 4.5:1), `tabindex` positivos, **elementos que no se alcanzan con teclado** (agrega `role="button"`, `tabindex="0"` y la activación con Enter/Espacio; en JSX, `tabIndex={0}` y `onKeyDown`), `outline: none` en el foco, y el CSS verificado de zoom al 400 % y espaciado de texto.
- **Con `--ai`:** para lo que necesita juicio (textos alternativos, nombres de botones), Claude propone ediciones exactas de búsqueda y reemplazo. Rampa **solo aplica las que puede verificar**: el archivo se le mostró, el texto buscado aparece una sola vez y la edición corresponde a una barrera del informe.
- Sin `--dry-run` escribe los archivos; con `--pr-body` genera la descripción del pull request: una tabla por barrera con archivo, criterio WCAG y cambio, y la lista de lo que necesita una persona.

En la tienda de ejemplo, `rampa fix` hace 24 cambios en 2 archivos y el puntaje pasa de **11 a 43**; quedan exactamente las 9 barreras que necesitan juicio humano o la IA. Esa versión está en `server/demo-site/a-medias/`, y la corregida a mano, con **100/100**, en `server/demo-site/mejorada/`.

### GitHub Action

```yaml
# .github/workflows/accesibilidad.yml
name: Accesibilidad
on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: write
  pull-requests: write

jobs:
  rampa:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: Pedros178/rampa@v1
        with:
          target: https://tu-sitio.com
          min-score: 80
          fix: ${{ github.event_name == 'push' }}
```

- En cada **pull request** comenta el informe (y lo actualiza en lugar de repetirlo), sube los resultados como artefacto, escribe el resumen del job y falla si el puntaje baja del mínimo.
- Con **`fix: true`** aplica `rampa fix` al repositorio y **abre un pull request** con las correcciones. Para eso activa en tu repositorio *Settings → Actions → General → «Allow GitHub Actions to create and approve pull requests»*.
- Entradas: `target`, `min-score`, `lang`, `ai`, `anthropic-api-key`, `allow-private`, `out`, `comment`, `fix`, `source`, `github-token`. Salidas: `score`, `grade`, `score-after`, `issues`, `report`, `pr-url`.
- Las entradas llegan a los scripts por variables de entorno, nunca interpoladas en el shell.
- `@v1` recibe las correcciones de la versión 1 sin cambiar tu flujo. Si prefieres fijarla como las demás acciones, usa el SHA completo de una versión publicada (por ejemplo, `Pedros178/rampa@<sha> # v1.0.0`).

En `examples/github-actions/` hay dos flujos listos: uno contra el sitio publicado y otro que construye tu sitio, lo levanta en el runner y lo audita en `localhost` antes de publicarlo.

### Insignia

Cada informe tiene una insignia SVG (`/api/reports/<id>/badge.svg`) accesible, con `role="img"`, texto alternativo y colores con contraste suficiente. El botón **«Copiar insignia para README»** copia el Markdown listo para pegar; la CLI y la Action la dejan en `badge.svg`.

### Índice público

Un conjunto es un archivo JSON en `server/index-sets/` con un título, una descripción y una lista de sitios. Rampa los audita uno por uno con las mismas pruebas reproducibles y publica el ranking en `/indice`: calificaciones, puntaje promedio y mediana, las barreras más comunes, cuántos sitios **bloquean a quien usa teclado**, y la tabla con el informe de cada sitio.

- `muestra`: la tienda de ejemplo en sus tres versiones (original 11/F, después de `rampa fix` 43/D, corregida 100/A). Se audita sola al arrancar el servidor, sin salir a internet.
- `mx-estados`: los portales de las 32 entidades federativas de México. Corre `npm run index -- mx-estados`, o desde el servidor desplegado:

```bash
curl -X POST https://tu-dominio/api/index/mx-estados/run -H "Authorization: Bearer $RAMPA_ADMIN_TOKEN"
```

El endpoint no existe si `RAMPA_ADMIN_TOKEN` no está configurado, compara el token en tiempo constante y no permite dos corridas del mismo conjunto a la vez. Los resultados se escriben a medida que avanzan, y la página se actualiza sola mientras corre.

### API

Todo lo que hace la interfaz pasa por una API HTTP con JSON: crear una auditoría, seguirla en vivo (Server-Sent Events), leer, borrar el informe y el índice. Está documentada en **[docs/api.md](docs/api.md)**.

---

## Cómo funciona

```mermaid
flowchart LR
  UI[React + Vite] -- POST /api/audits --> API[Express]
  CLI[CLI · GitHub Action] --> AU
  API --> Q[Cola de trabajos]
  Q --> AU
  AU -- eventos SSE: fases, registro, pantalla, foco --> UI
  subgraph AU[Auditoría · un contexto de Chromium aislado]
    direction TB
    L[1 · Cargar la página] --> R[2 · axe-core WCAG 2.2 AA]
    R --> K[3 · Recorrido con Tab]
    K --> S[4 · Árbol de accesibilidad → lector de pantalla]
    S --> V[5 · Simulaciones de visión]
    V --> A[6 · Zoom, espaciado, lectura, tacto]
    A --> G[7 · Agente de Claude con herramientas de navegador]
    G --> F[8 · Aplicar correcciones y volver a medir]
    F --> P[9 · Informe JSON + imágenes + Vívelo]
  end
  P --> FX[rampa fix → pull request]
  P --> IX[Índice público]
```

1. **Reglas automáticas.** [axe-core](https://github.com/dequelabs/axe-core) revisa los criterios de WCAG 2.0/2.1/2.2 A y AA, en español o inglés.
2. **Teclado.** Playwright presiona Tab hasta 70 veces. Para saber si el foco es visible compara los estilos de cada elemento con foco y sin foco (contorno, sombra, fondo, borde, subrayado). Detecta trampas de foco, el enlace para saltar al contenido y elementos que reaccionan al clic pero el teclado nunca alcanza. Guarda una captura de cada parada para Vívelo.
3. **Lector de pantalla.** Lee el árbol de accesibilidad de Chrome por CDP (`Accessibility.getFullAXTree`) y lo convierte en las frases que diría un lector, con su posición en la página. Marca botones sin nombre, imágenes sin descripción o con nombres de archivo, enlaces tipo "click aquí" y encabezados vacíos.
4. **Visión.** `Emulation.setEmulatedVisionDeficiency` de Chromium: la simulación la hace el propio motor de renderizado.
5. **Adaptación.**
   - *Zoom al 400 %:* la página se abre a 320 px de ancho (lo mismo que 1280 px con zoom al 400 %). Rampa mide el scroll horizontal y los textos cortados, encuentra los contenedores responsables, escribe CSS con los selectores de clase que usaría una persona, **lo aplica y vuelve a medir**: solo lo propone si de verdad funciona.
   - *Espaciado de texto:* inyecta el espaciado de WCAG 1.4.12 (renglones a 1.5, letras a 0.12 em, palabras a 0.16 em) y detecta los textos que se cortan.
   - *Lectura fácil:* puntaje de lectura con fórmulas publicadas y verificables (Szigriszt-Pazos con la escala INFLESZ en español, Flesch en inglés), párrafos más difíciles y frases demasiado largas.
   - *Tacto:* mide cada botón y enlace contra WCAG 2.5.8 (24 px y espacio entre ellos) y la recomendación de 44 px, con un mapa sobre la página.
6. **Agente de IA** (si hay credenciales). Claude recibe los hallazgos y una captura, y usa herramientas sobre el mismo navegador: presionar teclas, inspeccionar y ver elementos, leer la página como un lector, hacer clic y abrir otra página del mismo sitio. Intenta completar la tarea principal (comprar, suscribirse, contactar), escribe el informe en lenguaje humano, redacta textos alternativos mirando las imágenes, reescribe en lectura fácil y propone parches.
7. **Corrección verificada.** Los parches (atributos, estilos, CSS, texto) se aplican en una pestaña nueva; luego se repiten axe, el teclado, el lector de pantalla, el espaciado y la lectura. Cada problema queda marcado como *verificado* o *sigue apareciendo*, y Vívelo se vuelve a contar con la página corregida.

### Decisiones técnicas

- **Bucle del agente escrito a mano** sobre la Messages API, sin framework: límite de turnos y de tiempo, validación con zod de cada entrada de herramienta (con `eager_input_streaming`, las entradas llegan mientras se generan y el cliente es responsable de validarlas), narración en vivo, historial que solo crece (necesario para la caché de prompts y para conservar el razonamiento entre turnos), y manejo explícito de `refusal` y `max_tokens`.
- **Salida estructurada** (`output_config.format` con JSON Schema) para la lectura fácil y las ediciones de código, validada otra vez con zod.
- **Razonamiento adaptativo + caché de prompts + respaldo del lado del servidor** (`fallbacks: "default"`), y el nivel de esfuerzo configurable.
- **El puntaje nunca depende de la IA.** Sale solo de axe y de las pruebas propias, con una curva exponencial por gravedad (`100·e^(−penalización/75)`). Así dos auditorías de la misma página dan el mismo número, y el índice compara sitios con la misma vara.
- **La IA nunca escribe en tu código sin verificación.** Sus ediciones son de búsqueda y reemplazo exactos; si el texto buscado no aparece una sola vez en un archivo que se le mostró, la edición se descarta.
- **Funciona sin IA.** Sin credenciales, Rampa entrega el informe completo en *modo reglas*, con explicaciones y correcciones de un catálogo propio en español e inglés. Si el agente falla, el informe cae a ese modo y lo dice.
- **Mediciones a prueba de trampas:** axe y todas las mediciones de Rampa corren en un *mundo aislado* de Chromium (como Lighthouse): ven el DOM de la página pero no su JavaScript, así que un sitio no puede falsear su puntaje.
- **Proxy de salida propio por auditoría:** el navegador nunca resuelve DNS; el proxy fija la IP validada y bloquea el resto (ver *Seguridad*).
- **Transmisión en vivo** con `Page.startScreencast` (CDP) y Server-Sent Events: sin WebSockets ni dependencias extra; al recargar, el historial se reenvía.
- **Un proceso, un contenedor.** Express sirve la API, la interfaz compilada, el sitio de demostración y el índice; los informes se guardan como JSON e imágenes en disco.

## Seguridad

Auditar una URL arbitraria con un navegador real es, por diseño, una puerta a ataques. Rampa trata cada página auditada como código hostil y se defiende en capas. El modelo de amenazas completo, con cada defensa, el archivo donde vive y la prueba que la comprueba, está en **[docs/seguridad.md](docs/seguridad.md)**. Para reportar un problema: **[SECURITY.md](SECURITY.md)**.

- **Red (SSRF y DNS rebinding):** todo el tráfico del navegador pasa por un proxy de salida propio, uno por auditoría, que resuelve el DNS una sola vez, valida la IP y se conecta a esa IP exacta. Se bloquean redes privadas, loopback, link-local, CGNAT, metadatos de la nube y NAT64; solo puertos web; solo `GET`, `HEAD` y `OPTIONS`; tope de bytes por auditoría; WebRTC sin UDP directo y QUIC apagado. (`--allow-private` existe solo para la CLI y la Action, que auditan tu sitio en tu máquina o en tu runner.)
- **El sitio no puede hacer trampa:** las mediciones corren en un mundo aislado; una prueba con una página que sabotea `JSON.stringify`, `Array.prototype.map` y `getAttribute` obtiene el mismo resultado que la honesta.
- **El navegador no tiene secretos:** Chromium arranca con un entorno sin claves ni tokens, en un contexto nuevo por auditoría (sin cookies compartidas, service workers ni descargas), con su sandbox cuando el sistema lo permite y siempre con un usuario sin privilegios en Docker.
- **La IA, con correa corta:** el contenido de la página es dato, no instrucciones; las herramientas solo navegan dentro del mismo sitio; la IA nunca pone el puntaje; en `rampa fix` se rechaza cualquier edición de la IA que agregue scripts, `javascript:`, iframes, `eval`, peticiones de red, acceso a cookies o direcciones externas nuevas, y todo cambio de IA va marcado para revisión humana.
- **Lo que ven los visitantes:** CSP estricta, enlaces limitados a `http(s)`, metadatos y tarjetas escapados (las tarjetas se dibujan sin JavaScript y sin red), Markdown que neutraliza HTML, enlaces, menciones y referencias.
- **Abuso y costo:** límites por visitante (IPv4 o bloque `/64` de IPv6) por día y por minuto, tope global diario de auditorías con IA, tope de conexiones en vivo, cola con tamaño máximo, tiempos máximos para cabeceras y peticiones, y apagado ordenado.
- **Sin fugas:** los errores internos nunca llegan al visitante, los informes usan identificadores aleatorios de ~82 bits y `noindex`, la dirección pública no se toma de la cabecera `Host`, y los informes se borran a los 30 días. Quien creó un informe puede borrarlo antes con su llave (el servidor solo guarda su huella SHA-256 y la compara en tiempo constante).
- **Cadena de suministro:** lockfile, `npm audit` en CI, Dependabot, revisión de dependencias en cada PR, CodeQL y todas las acciones de GitHub fijadas por SHA.

## Pruebas

```bash
npm run check
```

Corre el verificador de tipos, el lint estricto (oxlint con reglas que usan los tipos, accesibilidad en JSX y promesas sin esperar) y las pruebas unitarias. Lo mismo corre en CI en cada cambio, junto con las pruebas de punta a punta, la construcción de la imagen de Docker, `npm audit` y CodeQL.

149 pruebas unitarias en 15 archivos:

- Filtro de red, contraste WCAG, puntaje, linealización del lector de pantalla, fusión de problemas IA + reglas, límites diarios.
- Legibilidad (sílabas en español con diptongos e hiatos, escalas INFLESZ y Flesch), problemas de adaptación, Vívelo, insignia y resumen en Markdown.
- **El corrector de código:** localizar elementos en HTML y JSX, analizar CSS, cada corrección segura, y una prueba de ida y vuelta que audita la tienda, corrige el código, la **vuelve a auditar** y comprueba que las barreras corregidas desaparecieron.
- **La IA con un cliente de Claude simulado** (sin gastar tokens): el bucle del agente ejecuta sus herramientas de verdad en Chromium, rechaza entradas inválidas y el historial solo crece; las ediciones de código solo se aplican si son exactas; la lectura fácil pide salida estructurada y maneja los rechazos.
- El índice: estadísticas, corridas y validación de los conjuntos incluidos.
- **Para llevar el informe a tu equipo:** el orden del plan de acción, la lista de tareas y la declaración con texto malicioso neutralizado, el CSV contra la inyección de fórmulas, el historial y las llaves del navegador (datos raros descartados, máximos, almacenamiento bloqueado), y el catálogo WCAG 2.2 completo (86 criterios: 31 A, 24 AA, 31 AAA).
- **Seguridad:** el proxy de salida con un DNS que cambia de respuesta, puertos y métodos bloqueados y el tope de bytes; la integridad de las mediciones frente a una página que hace trampa; las cabeceras, los límites por minuto con rotación de IPv6, el tope de conexiones en vivo, la cabecera `Host` falsa, el JSON mal formado, los mensajes de error públicos, el Markdown y los metadatos con texto malicioso, el entorno sin secretos del navegador, la retención de informes, el borrado con llave (403 sin ella o con otra, 409 mientras corre, los del índice protegidos y la huella que nunca se sirve), el apagado ordenado y el filtro de ediciones peligrosas de la IA.

```bash
npm run test:e2e
```

De punta a punta con el servidor compilado: rechaza direcciones privadas, audita la tienda de demostración por la API y por la interfaz y comprueba que se detectan todas las barreras plantadas (incluidas zoom, espaciado, lectura y tamaño de los botones), que el CSS de zoom se verificó, que en Vívelo la persona queda **bloqueada hoy y lo logra con las correcciones**, la insignia, la protección del índice y el ranking de las tres versiones de la tienda (original < después de `rampa fix` < corregida). Y **pasa axe-core sobre la propia interfaz de Rampa** (WCAG 2.2 AA, sin violaciones) en la página de inicio, un informe, el índice, la metodología y la privacidad. También comprueba la tarjeta para compartir y los metadatos del enlace de cada informe, el plan de acción, el CSV, la declaración, **volver a auditar** con la comparación contra la auditoría anterior, **borrar el informe** y la lista de informes recientes. Esa prueba ya encontró fallas reales en la interfaz durante el desarrollo, la última un bloque de código desplazable que no se podía enfocar con el teclado; todas están corregidas.

## Correrlo en tu máquina

Requisitos: Node.js 22.9 o superior.

```bash
npm install
```

```bash
npx playwright install chromium
```

```bash
npm run dev
```

Abre http://localhost:5173 y prueba con **"Probar con una tienda de ejemplo"**, o visita **Índice**.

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
2. En **Variables**, agrega `ANTHROPIC_API_KEY` con tu clave (sin ella funciona en modo reglas). Para lanzar el índice desde fuera, agrega también `RAMPA_ADMIN_TOKEN` con al menos 24 caracteres aleatorios (`openssl rand -base64 32`); uno más corto se ignora.
3. En **Settings → Networking**, pulsa **Generate Domain** para obtener la dirección pública. Rampa la toma sola de `RAILWAY_PUBLIC_DOMAIN` para los enlaces y las tarjetas al compartir.
4. Opcional, para conservar los informes y el índice entre despliegues: agrega un **Volume** montado en `/data` y la variable `RAILWAY_RUN_UID=0` (los volúmenes de Railway pertenecen a root y la imagen corre con un usuario sin privilegios).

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
| `RAMPA_AUDIT_TIMEOUT_S` | `480` | Tiempo máximo de una auditoría completa. |
| `RAMPA_NAV_TIMEOUT_S` | `25` | Tiempo máximo para cargar una página. |
| `RAMPA_MAX_CONCURRENT` | `2` | Auditorías simultáneas. |
| `RAMPA_MAX_QUEUE` | `20` | Auditorías en espera antes de rechazar nuevas. |
| `RAMPA_LIMIT_AI_PER_DAY` | `3` | Auditorías con IA por visitante cada 24 h. |
| `RAMPA_LIMIT_RULES_PER_DAY` | `20` | Auditorías sin IA por visitante cada 24 h. |
| `RAMPA_LIMIT_AI_GLOBAL_PER_DAY` | `40` | Tope de auditorías con IA por día sumando a todos los visitantes. |
| `RAMPA_REQUESTS_PER_MIN` | `240` | Peticiones a la API por visitante y minuto (`0`: sin límite). |
| `RAMPA_MAX_STREAMS_PER_CLIENT` | `8` | Conexiones en vivo abiertas a la vez por visitante. |
| `RAMPA_MAX_STREAMS` | `400` | Conexiones en vivo abiertas a la vez en total. |
| `RAMPA_MAX_AUDIT_MB` | `300` | Megabytes máximos que puede descargar el navegador en una auditoría. |
| `RAMPA_RETENTION_DAYS` | `30` | Días que se guardan los informes (`0`: para siempre). Los del índice no se borran. |
| `RAMPA_MAX_REPORTS` | `5000` | Informes guardados como máximo; al pasarse, se borran los más viejos. |
| `RAMPA_PUBLIC_URL` | automático | Dirección pública (por ejemplo, `https://rampa.mx`) para enlaces y tarjetas. En Railway se toma de `RAILWAY_PUBLIC_DOMAIN`. |
| `RAMPA_SHUTDOWN_GRACE_S` | `20` | Segundos que se espera a las auditorías en curso al apagar. |
| `RAMPA_CHROMIUM_SANDBOX` | `auto` | Sandbox de Chromium: `auto` (si el sistema lo permite), `1` (obligatorio) o `0`. |
| `RAMPA_ADMIN_TOKEN` | — | Token para lanzar corridas del índice (`POST /api/index/<conjunto>/run`), de 24 caracteres o más. Sin él, el endpoint no existe. |
| `RAMPA_INDEX_AUTORUN` | activado | `0` para no auditar el conjunto `muestra` al arrancar. |
| `RAMPA_INDEX_SETS_DIR` | `server/index-sets` | Carpeta con los conjuntos del índice. |
| `RAMPA_TRUST_PROXY` | automático | `1` detrás de un proxy, para leer la IP real. Se activa solo en Railway, Render y Fly.io. |
| `RAMPA_DATA_DIR` | `./data` | Dónde se guardan los informes y el índice. |
| `RAMPA_CHROMIUM_PATH` | — | Ruta a otro Chromium (solo fuera de Docker). |
| `PORT` | `3000` | Puerto HTTP. |

### Costo

El modo reglas no tiene costo por auditoría, y `rampa fix` sin `--ai` tampoco. En modo IA, la sección *Detalles técnicos* de cada informe muestra los turnos y los tokens usados (cuántos salieron de la caché), para que veas el costo real de cada auditoría. Los límites por visitante, el tope global diario y `RAMPA_AGENT_MAX_TURNS` acotan el gasto; `RAMPA_MODEL` y `RAMPA_EFFORT` te dejan cambiar calidad por precio.

## Estructura

```
.github/           CI, CodeQL, Dependabot, publicación de versiones y plantillas de issues y pull requests
action.yml         GitHub Action (auditar, comentar el PR, abrir el PR con correcciones)
client/            Interfaz (React 19, Vite, Tailwind 4)
  src/components/  Vista en vivo, informe, Vívelo, lector de pantalla, teclado, visión, adaptación, código
  src/pages/       Inicio, auditoría, informe, índice público, metodología y privacidad
server/
  src/audit/       Motor determinista: axe, teclado, lector, visión, adaptación, legibilidad, Vívelo, puntaje
  src/agent/       Agente de Claude: prompt, herramientas (zod → JSON Schema), bucle, lectura fácil
  src/fixer/       rampa fix: espacio de trabajo, localizador, correcciones seguras, ediciones de la IA
  src/index/       Índice público: conjuntos, corridas y estadísticas
  src/headless/    Auditoría sin servidor (CLI y Action): URL, carpeta, archivo o demo
  src/cli.ts       rampa audit · rampa fix · rampa index
  src/jobs/        Cola de trabajos y eventos en vivo
  src/lib/         Filtro de red y proxy de salida, límites, retención, tarjetas y metadatos para compartir, insignia, Markdown, mensajes ES/EN
  demo-site/       Tienda de ejemplo con barreras plantadas, después de rampa fix (a-medias/) y corregida (mejorada/)
  index-sets/      Conjuntos de sitios del índice
shared/            Tipos, catálogo WCAG 2.2 y Markdown seguro, compartidos entre servidor e interfaz
scripts/           Genera la imagen para compartir de la portada (client/public/og.png)
docs/seguridad.md  Modelo de amenazas: cada defensa, dónde vive y qué prueba la comprueba
docs/api.md        La API HTTP
SECURITY.md        Cómo reportar una vulnerabilidad
examples/          Flujos de GitHub Actions listos para copiar
tests/unit/        Pruebas unitarias (incluye la IA con cliente simulado)
tests/e2e/         Pruebas de punta a punta (API, índice, interfaz y axe sobre la propia interfaz)
```

## Límites honestos

- Las pruebas automáticas encuentran una parte de las barreras, no todas. Rampa no reemplaza las pruebas con personas con discapacidad.
- El "lector de pantalla" se construye desde el árbol de accesibilidad de Chrome: se parece mucho a lo que dicen NVDA o VoiceOver, pero no es idéntico. Vívelo se reconstruye con esas mismas mediciones: comprueba que el teclado **llega** a cada elemento, no que lo active.
- Las fórmulas de lectura son aproximaciones (cuentan sílabas con reglas, no con un diccionario); sirven para comparar y priorizar, no como veredicto.
- Se audita una página pública por vez (más hasta 3 del mismo sitio con el agente). Páginas detrás de inicio de sesión no están soportadas.
- `rampa fix` corrige solo lo que puede ubicar sin ambigüedad en tu código; lo demás queda listado en el pull request para una persona. En código que genera el HTML de forma muy dinámica encontrará menos.
- Las direcciones del conjunto `mx-estados` se escribieron a mano: revísalas antes de publicar el ranking; si alguna cambió, el sitio aparece como «no se pudo auditar» en lugar de recibir un puntaje falso.

## Contribuir

Toda ayuda cuenta: reportar un error, proponer una prueba nueva, mejorar un texto o escribir código. Empieza por **[CONTRIBUTING.md](CONTRIBUTING.md)**; la comunidad sigue el **[código de conducta](CODE_OF_CONDUCT.md)** y los cambios de cada versión están en el **[CHANGELOG](CHANGELOG.md)**.

## Licencia

MIT
