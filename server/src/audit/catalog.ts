import type { Impact, Lang, Persona } from "../../../shared/types.js";

/**
 * Traducción de las reglas técnicas a lenguaje humano: qué pasa, a quién afecta y cómo se arregla.
 * Las reglas que no están aquí usan el texto (localizado) de axe-core.
 */
export interface CatalogEntry {
  personas: Persona[];
  impact?: Impact;
  es: { title: string; explanation: string; fix: string };
  en: { title: string; explanation: string; fix: string };
}

export const CATALOG: Record<string, CatalogEntry> = {
  "image-alt": {
    personas: ["screen_reader"],
    es: {
      title: "Imágenes sin descripción",
      explanation: "Una persona ciega escucha «imagen» y nada más: no sabe si es un producto, un gráfico importante o decoración.",
      fix: "Agrega un atributo alt que diga lo que muestra la imagen. Si es decorativa, usa alt=\"\" para que el lector la ignore.",
    },
    en: {
      title: "Images without a description",
      explanation: "A blind person hears “image” and nothing else: they can't tell if it's a product, an important chart or decoration.",
      fix: "Add an alt attribute that says what the image shows. If it's decorative, use alt=\"\" so screen readers skip it.",
    },
  },
  "button-name": {
    personas: ["screen_reader", "motor"],
    es: {
      title: "Botones que no dicen qué hacen",
      explanation: "El lector de pantalla anuncia «botón» sin nombre. Suele pasar con botones de solo ícono (carrito, buscar, menú).",
      fix: "Pon texto visible dentro del botón o un aria-label que describa la acción, por ejemplo aria-label=\"Abrir carrito\".",
    },
    en: {
      title: "Buttons that don't say what they do",
      explanation: "The screen reader announces “button” with no name. It usually happens with icon-only buttons (cart, search, menu).",
      fix: "Put visible text inside the button or an aria-label describing the action, e.g. aria-label=\"Open cart\".",
    },
  },
  "link-name": {
    personas: ["screen_reader"],
    es: {
      title: "Enlaces sin nombre",
      explanation: "Quien usa lector de pantalla oye «enlace» sin saber a dónde lleva.",
      fix: "Dale al enlace un texto que diga su destino, o un aria-label si solo tiene un ícono.",
    },
    en: {
      title: "Links without a name",
      explanation: "Screen reader users hear “link” with no idea where it goes.",
      fix: "Give the link text that says where it goes, or an aria-label if it only has an icon.",
    },
  },
  "color-contrast": {
    personas: ["low_vision", "color_blind"],
    es: {
      title: "Texto con poco contraste",
      explanation: "Texto gris claro sobre fondo claro: con baja visión, con el sol en la pantalla o con la edad, simplemente no se lee.",
      fix: "Oscurece el texto (o aclara el fondo) hasta un contraste mínimo de 4.5:1 (3:1 para texto grande). Rampa calcula el color más parecido que cumple.",
    },
    en: {
      title: "Low-contrast text",
      explanation: "Light gray text on a light background: with low vision, sunlight on the screen or simply age, it can't be read.",
      fix: "Darken the text (or lighten the background) to at least 4.5:1 contrast (3:1 for large text). Rampa computes the closest color that passes.",
    },
  },
  label: {
    personas: ["screen_reader", "cognitive"],
    es: {
      title: "Campos de formulario sin etiqueta",
      explanation: "El lector dice «campo de texto» sin decir qué hay que escribir. Un placeholder no sirve: desaparece al escribir y muchos lectores no lo anuncian.",
      fix: "Asocia una etiqueta <label for=\"id\"> visible a cada campo, o al menos un aria-label.",
    },
    en: {
      title: "Form fields without a label",
      explanation: "The screen reader says “text field” without saying what to type. A placeholder isn't enough: it vanishes as you type and many readers don't announce it.",
      fix: "Associate a visible <label for=\"id\"> with each field, or at least an aria-label.",
    },
  },
  "select-name": {
    personas: ["screen_reader"],
    es: { title: "Listas desplegables sin etiqueta", explanation: "No se sabe qué se está eligiendo.", fix: "Agrega un <label> asociado al <select>." },
    en: { title: "Drop-downs without a label", explanation: "There's no way to know what's being chosen.", fix: "Add a <label> associated with the <select>." },
  },
  "html-has-lang": {
    personas: ["screen_reader"],
    es: {
      title: "La página no declara su idioma",
      explanation: "El lector de pantalla no sabe en qué idioma leer y puede pronunciar el español con acento inglés, haciéndolo incomprensible.",
      fix: "Agrega el idioma a la etiqueta html: <html lang=\"es\">.",
    },
    en: {
      title: "The page doesn't declare its language",
      explanation: "The screen reader doesn't know which language to use and may pronounce the text with the wrong accent, making it unintelligible.",
      fix: "Add the language to the html tag: <html lang=\"en\">.",
    },
  },
  "html-lang-valid": {
    personas: ["screen_reader"],
    es: { title: "Idioma de la página inválido", explanation: "El código de idioma no existe, así que el lector no puede usarlo.", fix: "Usa un código válido como lang=\"es\" o lang=\"en\"." },
    en: { title: "Invalid page language", explanation: "The language code doesn't exist, so the reader can't use it.", fix: "Use a valid code such as lang=\"en\" or lang=\"es\"." },
  },
  "document-title": {
    personas: ["screen_reader", "cognitive"],
    es: { title: "La página no tiene título", explanation: "Es lo primero que anuncia un lector de pantalla y lo que identifica la pestaña.", fix: "Agrega un <title> que describa la página." },
    en: { title: "The page has no title", explanation: "It's the first thing a screen reader announces and what identifies the tab.", fix: "Add a <title> describing the page." },
  },
  "heading-order": {
    personas: ["screen_reader", "cognitive"],
    es: {
      title: "Los títulos saltan de nivel",
      explanation: "Muchas personas ciegas navegan saltando de título en título. Si se pasa de un h1 a un h4, la estructura parece incompleta.",
      fix: "Usa los niveles en orden (h1, h2, h3…) y da estilo con CSS, no eligiendo el nivel por su tamaño.",
    },
    en: {
      title: "Headings skip levels",
      explanation: "Many blind people navigate by jumping from heading to heading. Jumping from h1 to h4 makes the structure look broken.",
      fix: "Use levels in order (h1, h2, h3…) and style them with CSS instead of picking a level for its size.",
    },
  },
  "page-has-heading-one": {
    personas: ["screen_reader"],
    es: { title: "Falta el título principal (h1)", explanation: "No hay un h1 que diga de qué trata la página.", fix: "Agrega un único <h1> con el tema de la página." },
    en: { title: "Missing main heading (h1)", explanation: "There's no h1 saying what the page is about.", fix: "Add a single <h1> with the page's topic." },
  },
  "empty-heading": {
    personas: ["screen_reader"],
    es: { title: "Títulos vacíos", explanation: "El lector anuncia un título sin contenido.", fix: "Quita el encabezado vacío o dale texto." },
    en: { title: "Empty headings", explanation: "The reader announces a heading with no content.", fix: "Remove the empty heading or give it text." },
  },
  "landmark-one-main": {
    personas: ["screen_reader", "keyboard"],
    es: { title: "No se marca el contenido principal", explanation: "Sin <main>, no hay forma rápida de saltar al contenido.", fix: "Envuelve el contenido principal en <main>." },
    en: { title: "Main content isn't marked", explanation: "Without <main> there's no quick way to jump to the content.", fix: "Wrap the main content in <main>." },
  },
  region: {
    personas: ["screen_reader"],
    es: { title: "Contenido fuera de las regiones de la página", explanation: "Partes de la página no están dentro de cabecera, navegación, contenido o pie, así que es fácil perderlas.", fix: "Coloca todo el contenido dentro de <header>, <nav>, <main> o <footer>." },
    en: { title: "Content outside page regions", explanation: "Parts of the page aren't inside header, nav, main or footer, so they're easy to miss.", fix: "Place all content inside <header>, <nav>, <main> or <footer>." },
  },
  bypass: {
    personas: ["keyboard", "screen_reader"],
    es: { title: "No hay forma de saltar el menú", explanation: "Quien usa teclado debe pasar por todos los enlaces del menú en cada página.", fix: "Agrega un enlace «Saltar al contenido» al inicio o usa <main>." },
    en: { title: "No way to skip the menu", explanation: "Keyboard users must tab through every menu link on every page.", fix: "Add a “Skip to content” link at the top, or use <main>." },
  },
  "meta-viewport": {
    personas: ["low_vision"],
    es: { title: "Se impide hacer zoom en el teléfono", explanation: "Con user-scalable=no o maximum-scale bajo, quien necesita agrandar el texto no puede hacerlo.", fix: "Usa <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">." },
    en: { title: "Zoom is blocked on phones", explanation: "With user-scalable=no or a low maximum-scale, people who need larger text can't zoom.", fix: "Use <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">." },
  },
  tabindex: {
    personas: ["keyboard"],
    es: { title: "Orden del teclado alterado", explanation: "Un tabindex mayor que 0 hace que el foco salte a ese elemento primero, rompiendo el orden natural.", fix: "Usa tabindex=\"0\" (o quítalo) y ordena el HTML en el orden lógico." },
    en: { title: "Keyboard order is altered", explanation: "A tabindex above 0 makes focus jump there first, breaking the natural order.", fix: "Use tabindex=\"0\" (or remove it) and order the HTML logically." },
  },
  "link-in-text-block": {
    personas: ["color_blind", "low_vision"],
    es: { title: "Enlaces que solo se distinguen por el color", explanation: "Para una persona daltónica el enlace se ve igual que el texto.", fix: "Subraya los enlaces dentro de párrafos." },
    en: { title: "Links distinguished only by color", explanation: "To a color-blind person the link looks like plain text.", fix: "Underline links inside paragraphs." },
  },
  list: {
    personas: ["screen_reader"],
    es: { title: "Listas mal construidas", explanation: "El lector no puede anunciar cuántos elementos hay.", fix: "Dentro de <ul>/<ol> solo pueden ir <li>." },
    en: { title: "Malformed lists", explanation: "The reader can't announce how many items there are.", fix: "Only <li> may go directly inside <ul>/<ol>." },
  },
  listitem: {
    personas: ["screen_reader"],
    es: { title: "Elementos de lista fuera de una lista", explanation: "El lector no los anuncia como lista.", fix: "Coloca los <li> dentro de <ul> u <ol>." },
    en: { title: "List items outside a list", explanation: "The reader doesn't announce them as a list.", fix: "Place <li> elements inside <ul> or <ol>." },
  },
  "frame-title": {
    personas: ["screen_reader"],
    es: { title: "Marcos (iframes) sin título", explanation: "El lector anuncia un marco sin decir qué contiene (mapa, video, pago…).", fix: "Agrega title=\"…\" al iframe." },
    en: { title: "Frames (iframes) without a title", explanation: "The reader announces a frame without saying what it holds (map, video, payment…).", fix: "Add title=\"…\" to the iframe." },
  },
  "aria-hidden-focus": {
    personas: ["screen_reader", "keyboard"],
    es: { title: "Elementos ocultos que reciben el foco", explanation: "El teclado llega a algo que el lector no anuncia: la persona queda «en silencio» sin saber dónde está.", fix: "No ocultes con aria-hidden elementos enfocables, o agrégales tabindex=\"-1\"." },
    en: { title: "Hidden elements that receive focus", explanation: "The keyboard reaches something the reader won't announce: the person is left in silence.", fix: "Don't hide focusable elements with aria-hidden, or give them tabindex=\"-1\"." },
  },
  "target-size": {
    personas: ["motor"],
    es: { title: "Botones o enlaces demasiado pequeños", explanation: "Con temblor en las manos o en el teléfono es fácil tocar el equivocado.", fix: "Haz que cada objetivo mida al menos 24×24 px o sepáralos más." },
    en: { title: "Buttons or links too small", explanation: "With a hand tremor or on a phone it's easy to hit the wrong one.", fix: "Make every target at least 24×24 px or space them further apart." },
  },
  "nested-interactive": {
    personas: ["screen_reader", "keyboard"],
    es: { title: "Controles dentro de controles", explanation: "Un botón dentro de un enlace (o al revés) confunde al lector y al teclado.", fix: "Separa los elementos interactivos." },
    en: { title: "Controls inside controls", explanation: "A button inside a link (or vice versa) confuses readers and keyboards.", fix: "Separate the interactive elements." },
  },
  "scrollable-region-focusable": {
    personas: ["keyboard"],
    es: { title: "Zonas con scroll que no se pueden desplazar con teclado", explanation: "El contenido escondido en esa zona es inalcanzable sin mouse.", fix: "Agrega tabindex=\"0\" a la zona con scroll." },
    en: { title: "Scrollable areas that can't be scrolled by keyboard", explanation: "Content hidden in that area is unreachable without a mouse.", fix: "Add tabindex=\"0\" to the scrollable area." },
  },
  "duplicate-id-aria": {
    personas: ["screen_reader"],
    es: { title: "Identificadores repetidos", explanation: "Las etiquetas pueden terminar apuntando al elemento equivocado.", fix: "Cada id debe ser único." },
    en: { title: "Duplicate IDs", explanation: "Labels may end up pointing at the wrong element.", fix: "Every id must be unique." },
  },
  // ---- Hallazgos propios de Rampa (no son reglas de axe) ----
  "rampa-focus-visible": {
    personas: ["keyboard", "low_vision"],
    impact: "serious",
    es: {
      title: "No se ve dónde está el foco del teclado",
      explanation: "Al moverse con Tab no aparece ningún recuadro: es como usar un mouse con el puntero invisible.",
      fix: "No quites el outline sin reemplazarlo. Agrega un estilo claro con :focus-visible.",
    },
    en: {
      title: "You can't see where keyboard focus is",
      explanation: "Moving with Tab shows no outline at all: it's like using a mouse with an invisible pointer.",
      fix: "Don't remove the outline without replacing it. Add a clear :focus-visible style.",
    },
  },
  "rampa-keyboard-unreachable": {
    personas: ["keyboard", "screen_reader", "motor"],
    impact: "critical",
    es: {
      title: "Acciones imposibles sin mouse",
      explanation: "Hay elementos que funcionan con clic pero el teclado nunca llega a ellos. Para quien no puede usar mouse, esa acción no existe.",
      fix: "Usa <button> o <a href> en lugar de <div onclick>. Si no puedes, agrega tabindex=\"0\", role y manejo de Enter/Espacio.",
    },
    en: {
      title: "Actions impossible without a mouse",
      explanation: "Some elements work on click but the keyboard never reaches them. For people who can't use a mouse, that action doesn't exist.",
      fix: "Use <button> or <a href> instead of <div onclick>. If you can't, add tabindex=\"0\", a role and Enter/Space handling.",
    },
  },
  "rampa-keyboard-trap": {
    personas: ["keyboard"],
    impact: "critical",
    es: { title: "El foco queda atrapado", explanation: "Con Tab no se puede salir de una zona de la página: la persona queda encerrada.", fix: "Asegura que Tab y Shift+Tab siempre permitan salir (y Escape en diálogos)." },
    en: { title: "Focus gets trapped", explanation: "Tab can't leave an area of the page: the person is stuck.", fix: "Make sure Tab and Shift+Tab can always leave (and Escape in dialogs)." },
  },
  "rampa-generic-link": {
    personas: ["screen_reader", "cognitive"],
    impact: "moderate",
    es: {
      title: "Enlaces como «click aquí» o «leer más»",
      explanation: "Las personas ciegas suelen pedir la lista de enlaces de la página: oír «leer más, leer más, aquí» no dice nada.",
      fix: "Escribe el destino en el propio enlace: «Leer más sobre la taza Aurora».",
    },
    en: {
      title: "Links like “click here” or “read more”",
      explanation: "Blind people often pull up a list of a page's links: hearing “read more, read more, here” says nothing.",
      fix: "Write the destination into the link: “Read more about the Aurora mug”.",
    },
  },
  "rampa-bad-alt": {
    personas: ["screen_reader"],
    impact: "serious",
    es: {
      title: "Descripciones de imagen que no describen nada",
      explanation: "El lector lee el nombre del archivo («IMG_2034.jpg») o una palabra genérica. Técnicamente pasa las reglas, pero no ayuda a nadie.",
      fix: "Describe lo que muestra la imagen y por qué importa en esa página.",
    },
    en: {
      title: "Image descriptions that describe nothing",
      explanation: "The reader reads the file name (“IMG_2034.jpg”) or a generic word. It technically passes the rules but helps no one.",
      fix: "Describe what the image shows and why it matters on that page.",
    },
  },
  "rampa-reflow": {
    personas: ["low_vision"],
    impact: "serious",
    es: {
      title: "Con zoom al 400 % la página se sale de la pantalla",
      explanation: "Muchas personas con baja visión agrandan el texto al 400 %. Si la página no se reacomoda, tienen que desplazarse a los lados en cada renglón y pierden el hilo (o ni siquiera ven parte del contenido).",
      fix: "Usa diseños fluidos: anchos en %, max-width: 100 %, flex-wrap y una sola columna en pantallas angostas. Rampa probó en la página el CSS de abajo y quitó el scroll horizontal.",
    },
    en: {
      title: "At 400% zoom the page spills off the screen",
      explanation: "Many people with low vision zoom text to 400%. If the page doesn't reflow, they have to scroll sideways on every line and lose their place (or never see part of the content).",
      fix: "Use fluid layouts: widths in %, max-width: 100%, flex-wrap and a single column on narrow screens. Rampa tried the CSS below on the page and it removed the horizontal scroll.",
    },
  },
  "rampa-text-spacing": {
    personas: ["cognitive", "low_vision"],
    impact: "moderate",
    es: {
      title: "El texto se corta si se aumenta el espaciado",
      explanation: "Muchas personas con dislexia o baja visión usan más espacio entre letras, palabras y renglones. Con alturas fijas y overflow: hidden, el texto queda cortado y no se puede leer.",
      fix: "Evita alturas fijas en cajas con texto: usa min-height, deja que el texto se acomode en varias líneas (white-space: normal) y no ocultes lo que se desborda.",
    },
    en: {
      title: "Text gets cut off when spacing is increased",
      explanation: "Many people with dyslexia or low vision use more space between letters, words and lines. With fixed heights and overflow: hidden, the text gets cut and can't be read.",
      fix: "Avoid fixed heights on boxes with text: use min-height, let the text wrap (white-space: normal) and don't hide what overflows.",
    },
  },
  "rampa-reading-level": {
    personas: ["cognitive"],
    impact: "moderate",
    es: {
      title: "Textos difíciles de entender",
      explanation: "Frases muy largas y palabras rebuscadas dejan fuera a personas con discapacidad intelectual, dislexia, baja escolaridad o que no leen en su idioma materno. También cansan a todos los demás.",
      fix: "Escribe en lectura fácil: frases de menos de 20 palabras, una idea por frase, palabras comunes y voz activa. Con IA, Rampa propone una versión fácil de los párrafos más difíciles.",
    },
    en: {
      title: "Text that's hard to understand",
      explanation: "Very long sentences and fancy words shut out people with intellectual disabilities, dyslexia, little schooling or who aren't reading in their first language. They tire everyone else too.",
      fix: "Write in plain language: sentences under 20 words, one idea per sentence, common words and active voice. With AI, Rampa proposes an easy version of the hardest paragraphs.",
    },
  },
};

export function entry(ruleId: string, lang: Lang): { title: string; explanation: string; fix: string; personas: Persona[]; impact?: Impact } | null {
  const e = CATALOG[ruleId];
  if (!e) return null;
  return { ...e[lang], personas: e.personas, impact: e.impact };
}
