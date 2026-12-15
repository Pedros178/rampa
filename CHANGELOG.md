# Cambios

Todos los cambios importantes de Rampa se anotan aquí. El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y las versiones siguen [Versionado Semántico](https://semver.org/lang/es/).

## [1.0.0] - 2026-12-15

Primera versión estable.

### Auditoría

- Auditoría en un navegador real (Playwright + Chromium) con **axe-core** (WCAG 2.2 A y AA y buenas prácticas).
- **Teclado:** el camino real de la tecla Tab, cada parada numerada y capturada; foco invisible, trampas de foco y elementos que el teclado nunca alcanza.
- **Lector de pantalla:** lo que se escucharía, frase por frase y con voz, desde el árbol de accesibilidad de Chromium.
- **Visión:** visión borrosa, tres daltonismos y acromatopsia, simulados por el propio motor de Chromium.
- **Adaptación:** zoom al 400 % (1.4.10), espaciado de texto (1.4.12), lectura fácil (INFLESZ y Flesch) y tamaño de los objetivos táctiles (2.5.8). El CSS que arregla el zoom se prueba y se vuelve a medir.
- **Vívelo:** la auditoría contada en primera persona, con voz y las capturas de cada parada, hoy y con las correcciones.
- **Correcciones medidas:** cada corrección se aplica en vivo y se vuelve a medir; el informe marca qué barreras desaparecieron de verdad.
- **Puntaje 0–100** solo con pruebas reproducibles (`100 · e^(−penalización/75)`), nunca con la opinión de la IA. AAA y buenas prácticas cuentan la mitad.
- **Agente de Claude (opcional):** recorre el sitio para intentar su tarea principal, explica cada barrera en palabras simples y reescribe en lectura fácil los párrafos más difíciles. Con límites diarios por visitante y en total.

### El informe

- **Plan de acción:** las barreras ordenadas por gravedad, separadas en «arreglos rápidos» y «necesitan a una persona». Se copia como lista de tareas en Markdown.
- **CSV** con una fila por barrera (protegido contra inyección de fórmulas, listo para Excel).
- **Declaración de accesibilidad** en borrador, según el modelo de la W3C: honesta («parcialmente conforme» cuando hay barreras; sin barreras detectadas pide una evaluación manual en lugar de declarar conformidad).
- **Criterios WCAG con nombre**, nivel y enlace a la explicación oficial de la W3C (catálogo completo de WCAG 2.2 en español e inglés).
- **Historial en el navegador:** tus informes recientes en la portada y, al volver a auditar una página, la comparación con tu auditoría anterior (+N / −N). Sin cuentas: vive solo en tu navegador.
- **Volver a auditar** con un clic.
- **Compartir:** tarjeta con el puntaje para WhatsApp, X, LinkedIn, Facebook y Slack (dibujada sin JavaScript ni red), botones para compartir, enlace, insignia SVG para README, JSON e impresión.
- **Borrar un informe:** quien lo creó recibe una llave secreta y puede borrarlo del servidor, con sus capturas y su tarjeta.
- Interfaz en español e inglés que pasa axe-core (WCAG 2.2 AA) en todas sus páginas.

### En tu flujo de trabajo

- **CLI:** `rampa audit` (URL, carpeta, archivo HTML o `demo`) con `--min-score`; `rampa fix` corrige tu código fuente (HTML, CSS, SCSS, JSX/TSX, Vue, Svelte, Astro, PHP…) con correcciones seguras sin IA y, con `--ai`, ediciones verificadas de Claude; `rampa index`.
- **GitHub Action:** comenta el informe en cada pull request, falla si el puntaje baja del mínimo y, con `fix: true`, abre el pull request con las correcciones.
- **Índice público** de accesibilidad por conjuntos de sitios (incluye los portales de las 32 entidades de México y una muestra que corre sin internet).

### Seguridad

- Proxy de salida propio por auditoría contra SSRF y DNS rebinding (DNS resuelto una vez, IP validada y fijada; redes privadas, metadatos de la nube y NAT64 bloqueados; solo `GET`, `HEAD` y `OPTIONS`; tope de bytes).
- Mediciones en un mundo aislado: una página que sabotea JavaScript no altera el resultado.
- Chromium sin secretos en su entorno, contexto nuevo por auditoría y sandbox cuando el sistema lo permite.
- La IA con correa corta: el contenido de la página es dato, no instrucciones; ediciones peligrosas rechazadas.
- CSP estricta, cabeceras de seguridad, Markdown y metadatos neutralizados, errores internos que nunca llegan al visitante.
- Límites por visitante (IPv4 o bloque /64 de IPv6), por minuto y por día; tope de conexiones en vivo; cola acotada; apagado ordenado.
- Informes privados por enlace (`noindex`), borrados a los 30 días.
- Modelo de amenazas completo en [docs/seguridad.md](docs/seguridad.md) y política en [SECURITY.md](SECURITY.md).

### Calidad

- TypeScript estricto en todo el proyecto, lint con reglas que usan los tipos y reglas de accesibilidad en JSX.
- Pruebas unitarias (incluida la IA con un cliente simulado) y de punta a punta con el servidor compilado.
- CI con tipos, lint, pruebas, imagen de Docker y `npm audit`; CodeQL; Dependabot; acciones fijadas por SHA.

[1.0.0]: https://github.com/Pedros178/rampa/releases/tag/v1.0.0
