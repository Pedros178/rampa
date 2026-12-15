/**
 * Criterios de conformidad de WCAG 2.2, con su nivel, su nombre en español e inglés y la página
 * «Understanding» del W3C que explica cada uno. Sirve para que un número como «2.1.1» se lea
 * «2.1.1 Teclado» y lleve a la explicación oficial.
 */
export type WcagLevel = "A" | "AA" | "AAA";

interface Criterion {
  level: WcagLevel;
  es: string;
  en: string;
  slug: string;
}

const c = (level: WcagLevel, es: string, en: string, slug: string): Criterion => ({ level, es, en, slug });

export const WCAG: Readonly<Record<string, Criterion>> = {
  "1.1.1": c("A", "Contenido no textual", "Non-text Content", "non-text-content"),
  "1.2.1": c("A", "Solo audio y solo video (grabado)", "Audio-only and Video-only (Prerecorded)", "audio-only-and-video-only-prerecorded"),
  "1.2.2": c("A", "Subtítulos (grabados)", "Captions (Prerecorded)", "captions-prerecorded"),
  "1.2.3": c("A", "Audiodescripción o medio alternativo (grabado)", "Audio Description or Media Alternative (Prerecorded)", "audio-description-or-media-alternative-prerecorded"),
  "1.2.4": c("AA", "Subtítulos (en directo)", "Captions (Live)", "captions-live"),
  "1.2.5": c("AA", "Audiodescripción (grabada)", "Audio Description (Prerecorded)", "audio-description-prerecorded"),
  "1.2.6": c("AAA", "Lengua de señas (grabada)", "Sign Language (Prerecorded)", "sign-language-prerecorded"),
  "1.2.7": c("AAA", "Audiodescripción ampliada (grabada)", "Extended Audio Description (Prerecorded)", "extended-audio-description-prerecorded"),
  "1.2.8": c("AAA", "Medio alternativo (grabado)", "Media Alternative (Prerecorded)", "media-alternative-prerecorded"),
  "1.2.9": c("AAA", "Solo audio (en directo)", "Audio-only (Live)", "audio-only-live"),
  "1.3.1": c("A", "Información y relaciones", "Info and Relationships", "info-and-relationships"),
  "1.3.2": c("A", "Secuencia significativa", "Meaningful Sequence", "meaningful-sequence"),
  "1.3.3": c("A", "Características sensoriales", "Sensory Characteristics", "sensory-characteristics"),
  "1.3.4": c("AA", "Orientación", "Orientation", "orientation"),
  "1.3.5": c("AA", "Identificar el propósito de las entradas", "Identify Input Purpose", "identify-input-purpose"),
  "1.3.6": c("AAA", "Identificar el propósito", "Identify Purpose", "identify-purpose"),
  "1.4.1": c("A", "Uso del color", "Use of Color", "use-of-color"),
  "1.4.2": c("A", "Control del audio", "Audio Control", "audio-control"),
  "1.4.3": c("AA", "Contraste (mínimo)", "Contrast (Minimum)", "contrast-minimum"),
  "1.4.4": c("AA", "Cambio de tamaño del texto", "Resize Text", "resize-text"),
  "1.4.5": c("AA", "Imágenes de texto", "Images of Text", "images-of-text"),
  "1.4.6": c("AAA", "Contraste (mejorado)", "Contrast (Enhanced)", "contrast-enhanced"),
  "1.4.7": c("AAA", "Sonido de fondo bajo o ausente", "Low or No Background Audio", "low-or-no-background-audio"),
  "1.4.8": c("AAA", "Presentación visual", "Visual Presentation", "visual-presentation"),
  "1.4.9": c("AAA", "Imágenes de texto (sin excepciones)", "Images of Text (No Exception)", "images-of-text-no-exception"),
  "1.4.10": c("AA", "Reajuste del contenido", "Reflow", "reflow"),
  "1.4.11": c("AA", "Contraste no textual", "Non-text Contrast", "non-text-contrast"),
  "1.4.12": c("AA", "Espaciado del texto", "Text Spacing", "text-spacing"),
  "1.4.13": c("AA", "Contenido al pasar el puntero o al recibir el foco", "Content on Hover or Focus", "content-on-hover-or-focus"),
  "2.1.1": c("A", "Teclado", "Keyboard", "keyboard"),
  "2.1.2": c("A", "Sin trampas para el foco del teclado", "No Keyboard Trap", "no-keyboard-trap"),
  "2.1.3": c("AAA", "Teclado (sin excepciones)", "Keyboard (No Exception)", "keyboard-no-exception"),
  "2.1.4": c("A", "Atajos de teclado con caracteres", "Character Key Shortcuts", "character-key-shortcuts"),
  "2.2.1": c("A", "Tiempo ajustable", "Timing Adjustable", "timing-adjustable"),
  "2.2.2": c("A", "Poner en pausa, detener, ocultar", "Pause, Stop, Hide", "pause-stop-hide"),
  "2.2.3": c("AAA", "Sin tiempo", "No Timing", "no-timing"),
  "2.2.4": c("AAA", "Interrupciones", "Interruptions", "interruptions"),
  "2.2.5": c("AAA", "Volver a autenticarse", "Re-authenticating", "re-authenticating"),
  "2.2.6": c("AAA", "Tiempos de espera", "Timeouts", "timeouts"),
  "2.3.1": c("A", "Tres destellos o por debajo del umbral", "Three Flashes or Below Threshold", "three-flashes-or-below-threshold"),
  "2.3.2": c("AAA", "Tres destellos", "Three Flashes", "three-flashes"),
  "2.3.3": c("AAA", "Animación por interacciones", "Animation from Interactions", "animation-from-interactions"),
  "2.4.1": c("A", "Evitar bloques", "Bypass Blocks", "bypass-blocks"),
  "2.4.2": c("A", "Titulado de páginas", "Page Titled", "page-titled"),
  "2.4.3": c("A", "Orden del foco", "Focus Order", "focus-order"),
  "2.4.4": c("A", "Propósito de los enlaces (en contexto)", "Link Purpose (In Context)", "link-purpose-in-context"),
  "2.4.5": c("AA", "Múltiples vías", "Multiple Ways", "multiple-ways"),
  "2.4.6": c("AA", "Encabezados y etiquetas", "Headings and Labels", "headings-and-labels"),
  "2.4.7": c("AA", "Foco visible", "Focus Visible", "focus-visible"),
  "2.4.8": c("AAA", "Ubicación", "Location", "location"),
  "2.4.9": c("AAA", "Propósito de los enlaces (solo enlaces)", "Link Purpose (Link Only)", "link-purpose-link-only"),
  "2.4.10": c("AAA", "Encabezados de sección", "Section Headings", "section-headings"),
  "2.4.11": c("AA", "Foco no oculto (mínimo)", "Focus Not Obscured (Minimum)", "focus-not-obscured-minimum"),
  "2.4.12": c("AAA", "Foco no oculto (mejorado)", "Focus Not Obscured (Enhanced)", "focus-not-obscured-enhanced"),
  "2.4.13": c("AAA", "Apariencia del foco", "Focus Appearance", "focus-appearance"),
  "2.5.1": c("A", "Gestos del puntero", "Pointer Gestures", "pointer-gestures"),
  "2.5.2": c("A", "Cancelación del puntero", "Pointer Cancellation", "pointer-cancellation"),
  "2.5.3": c("A", "Etiqueta en el nombre", "Label in Name", "label-in-name"),
  "2.5.4": c("A", "Activación mediante movimiento", "Motion Actuation", "motion-actuation"),
  "2.5.5": c("AAA", "Tamaño del objetivo (mejorado)", "Target Size (Enhanced)", "target-size-enhanced"),
  "2.5.6": c("AAA", "Mecanismos de entrada simultáneos", "Concurrent Input Mechanisms", "concurrent-input-mechanisms"),
  "2.5.7": c("AA", "Movimientos de arrastre", "Dragging Movements", "dragging-movements"),
  "2.5.8": c("AA", "Tamaño del objetivo (mínimo)", "Target Size (Minimum)", "target-size-minimum"),
  "3.1.1": c("A", "Idioma de la página", "Language of Page", "language-of-page"),
  "3.1.2": c("AA", "Idioma de las partes", "Language of Parts", "language-of-parts"),
  "3.1.3": c("AAA", "Palabras inusuales", "Unusual Words", "unusual-words"),
  "3.1.4": c("AAA", "Abreviaturas", "Abbreviations", "abbreviations"),
  "3.1.5": c("AAA", "Nivel de lectura", "Reading Level", "reading-level"),
  "3.1.6": c("AAA", "Pronunciación", "Pronunciation", "pronunciation"),
  "3.2.1": c("A", "Al recibir el foco", "On Focus", "on-focus"),
  "3.2.2": c("A", "Al recibir entradas", "On Input", "on-input"),
  "3.2.3": c("AA", "Navegación coherente", "Consistent Navigation", "consistent-navigation"),
  "3.2.4": c("AA", "Identificación coherente", "Consistent Identification", "consistent-identification"),
  "3.2.5": c("AAA", "Cambios a petición", "Change on Request", "change-on-request"),
  "3.2.6": c("A", "Ayuda coherente", "Consistent Help", "consistent-help"),
  "3.3.1": c("A", "Identificación de errores", "Error Identification", "error-identification"),
  "3.3.2": c("A", "Etiquetas o instrucciones", "Labels or Instructions", "labels-or-instructions"),
  "3.3.3": c("AA", "Sugerencias ante errores", "Error Suggestion", "error-suggestion"),
  "3.3.4": c("AA", "Prevención de errores (legales, financieros, de datos)", "Error Prevention (Legal, Financial, Data)", "error-prevention-legal-financial-data"),
  "3.3.5": c("AAA", "Ayuda", "Help", "help"),
  "3.3.6": c("AAA", "Prevención de errores (todos)", "Error Prevention (All)", "error-prevention-all"),
  "3.3.7": c("A", "Entrada redundante", "Redundant Entry", "redundant-entry"),
  "3.3.8": c("AA", "Autenticación accesible (mínima)", "Accessible Authentication (Minimum)", "accessible-authentication-minimum"),
  "3.3.9": c("AAA", "Autenticación accesible (mejorada)", "Accessible Authentication (Enhanced)", "accessible-authentication-enhanced"),
  "4.1.1": c("A", "Procesamiento (obsoleto en WCAG 2.2)", "Parsing (obsolete in WCAG 2.2)", "parsing"),
  "4.1.2": c("A", "Nombre, función, valor", "Name, Role, Value", "name-role-value"),
  "4.1.3": c("AA", "Mensajes de estado", "Status Messages", "status-messages"),
};

/** Solo claves propias: «__proto__» o «constructor» no son criterios. */
function find(code: string): Criterion | undefined {
  return Object.hasOwn(WCAG, code) ? WCAG[code] : undefined;
}

/** «2.1.1» → «2.1.1 Teclado». Un número desconocido se devuelve tal cual. */
export function wcagLabel(code: string, lang: "es" | "en"): string {
  const k = find(code);
  return k ? `${code} ${k[lang]}` : code;
}

/** Página oficial del W3C que explica el criterio, o null si el número no es un criterio de WCAG 2.2. */
export function wcagUrl(code: string): string | null {
  const k = find(code);
  return k ? `https://www.w3.org/WAI/WCAG22/Understanding/${k.slug}.html` : null;
}

export function wcagLevel(code: string): WcagLevel | null {
  return find(code)?.level ?? null;
}
