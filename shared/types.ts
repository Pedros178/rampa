// Tipos compartidos entre el servidor y la interfaz.

export type Lang = "es" | "en";
export type Impact = "critical" | "serious" | "moderate" | "minor";
export type Persona = "screen_reader" | "keyboard" | "low_vision" | "color_blind" | "cognitive" | "motor";

export const IMPACTS: Impact[] = ["critical", "serious", "moderate", "minor"];
export const PERSONAS: Persona[] = ["screen_reader", "keyboard", "low_vision", "color_blind", "cognitive", "motor"];

/** Rectángulo en coordenadas de página (px CSS, origen arriba a la izquierda del documento). */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AxeNode {
  target: string;
  html: string;
  summary: string;
  box: Box | null;
  contrast?: { fg: string; bg: string; ratio: number; expected: number; fontSize?: string; fontWeight?: string };
}

export interface AxeViolation {
  id: string;
  impact: Impact;
  help: string;
  description: string;
  helpUrl: string;
  wcag: string[];
  /** Total de elementos afectados (nodes trae como máximo los primeros 25). */
  total: number;
  nodes: AxeNode[];
}

export interface FocusStep {
  index: number;
  selector: string;
  tag: string;
  role: string;
  name: string;
  box: Box | null;
  visibleIndicator: boolean;
}

export interface UnreachableElement {
  selector: string;
  text: string;
  html: string;
  box: Box | null;
}

export interface KeyboardResult {
  steps: FocusStep[];
  reachedEnd: boolean;
  trapped: boolean;
  trapSelector?: string;
  skipLink: boolean;
  unreachable: UnreachableElement[];
  missingIndicator: number;
}

export type SpeechProblem = "no_name" | "no_label" | "no_alt" | "bad_alt" | "generic_link" | "empty_heading";

export interface SpeechLine {
  id: number;
  text: string;
  role: string;
  /** Texto legible del problema (en el idioma del informe). */
  problem?: string;
  problemCode?: SpeechProblem;
  box: Box | null;
}

export interface ScreenReaderResult {
  lines: SpeechLine[];
  headings: { level: number; text: string }[];
  landmarks: string[];
  problems: number;
  truncated: boolean;
}

export type VisionMode = "normal" | "blurredVision" | "protanopia" | "deuteranopia" | "tritanopia" | "achromatopsia";
export const VISION_MODES: VisionMode[] = ["normal", "blurredVision", "deuteranopia", "protanopia", "tritanopia", "achromatopsia"];

export interface VisionShot {
  mode: VisionMode;
  image: string;
}

export type PatchOp = "set_attribute" | "remove_attribute" | "set_style" | "add_css" | "set_text" | "insert_html";

/** Cambio aplicable en el navegador para previsualizar una corrección (antes/después). */
export interface Patch {
  op: PatchOp;
  selector?: string;
  name?: string;
  value?: string;
  css?: string;
  html?: string;
  position?: "beforebegin" | "afterbegin" | "beforeend" | "afterend";
}

export interface ElementCrop {
  image: string;
  /** Posición del elemento dentro del recorte, en px del recorte. */
  highlight: Box;
}

export interface Issue {
  id: string;
  source: "ai" | "rules";
  title: string;
  impact: Impact;
  personas: Persona[];
  wcag: string[];
  explanation: string;
  howToFix: string;
  codeBefore?: string;
  codeAfter?: string;
  selectors: string[];
  ruleIds: string[];
  count: number;
  boxes: Box[];
  crop?: ElementCrop;
  patches: Patch[];
  /** true si el antes/después incluye una corrección automática para este problema. */
  autoFixed: boolean;
  /** Solo problemas de reglas: si siguió apareciendo después de aplicar las correcciones. */
  resolvedAfter?: boolean;
}

export interface Score {
  value: number;
  grade: "A" | "B" | "C" | "D" | "F";
  counts: Record<Impact, number>;
}

export interface JourneyStep {
  action: string;
  observation: string;
  ok: boolean;
}

export interface Journey {
  goal: string;
  outcome: "success" | "partial" | "blocked";
  steps: JourneyStep[];
}

// ---------- Zoom, espaciado, lectura y motricidad ----------

export interface ReflowOffender {
  selector: string;
  html: string;
  /** scroll: obliga a desplazarse en horizontal; clipped: el texto queda cortado. */
  kind: "scroll" | "clipped";
  /** Posición en la página angosta (320 px). */
  box: Box | null;
}

export interface NarrowShot {
  image: string | null;
  height: number;
}

/** WCAG 1.4.10: con zoom al 400 % (pantalla de 320 px) no debe haber scroll horizontal. */
export interface ReflowResult {
  width: number;
  overflowPx: number;
  /** Textos cortados por su contenedor en la pantalla angosta. */
  clipped: number;
  offenders: ReflowOffender[];
  shot: NarrowShot;
  /** CSS que Rampa encontró (probándolo en la página) para eliminar el scroll horizontal. */
  fixCss: string;
  after?: { overflowPx: number; clipped: number; shot: NarrowShot };
}

export interface ClippedText {
  selector: string;
  /** Selector para la corrección de CSS (por clase, como lo escribiría una persona). */
  fix?: string;
  text: string;
  box: Box | null;
  height: number;
}

/** WCAG 1.4.12: el texto no debe cortarse cuando la persona aumenta el espaciado. */
export interface TextSpacingResult {
  clipped: ClippedText[];
  crop?: ElementCrop;
  after?: { clipped: number; crop?: ElementCrop };
}

export type ReadingLevel = "very_hard" | "hard" | "normal" | "easy" | "very_easy";

export interface ReadingParagraph {
  selector: string;
  text: string;
  score: number;
  level: ReadingLevel;
  words: number;
  /** Tiene enlaces u otras etiquetas dentro (no se puede reemplazar el texto sin perderlas). */
  markup: boolean;
  /** Versión en lectura fácil escrita por la IA. */
  rewrite?: { text: string; score: number; level: ReadingLevel };
}

/** Dificultad de lectura (INFLESZ en español, Flesch en inglés), 0 = muy difícil, 100 = muy fácil. */
export interface ReadingResult {
  lang: "es" | "en" | null;
  formula: "inflesz" | "flesch" | null;
  score: number | null;
  level: ReadingLevel | null;
  words: number;
  sentences: number;
  avgSentence: number;
  longSentences: number;
  /** Párrafos difíciles o muy difíciles (con al menos 20 palabras). */
  hardCount: number;
  hardest: ReadingParagraph[];
  after?: { score: number | null; level: ReadingLevel | null };
}

export type TouchStatus = "fail" | "small" | "ok" | "inline";

export interface TouchTarget {
  selector: string;
  name: string;
  box: Box;
  /** Lado más corto, en px CSS. */
  size: number;
  status: TouchStatus;
}

/** Tamaño de botones y enlaces para personas con temblor (WCAG 2.5.8 AA: 24 px; 2.5.5 AAA: 44 px). */
export interface TouchResult {
  targets: TouchTarget[];
  counts: Record<TouchStatus, number>;
}

export interface AdaptResult {
  reflow: ReflowResult;
  spacing: TextSpacingResult;
  reading: ReadingResult;
  touch: TouchResult;
}

// ---------- «Vívelo»: la auditoría contada en primera persona ----------

/** invisible: no se ve el foco · unnamed: el lector no dice qué es · vague: el nombre no dice nada fuera de contexto. */
export type MomentFlag = "invisible" | "unnamed" | "vague";

export interface ExperienceMoment {
  kind: "start" | "step" | "blocked" | "trap" | "done";
  /** Lo que se veía en la pantalla (captura reducida). */
  image: string | null;
  /** Elemento con foco o elemento buscado, en px de la pantalla original (1280×800). */
  box: Box | null;
  /** Lo que diría el lector de pantalla. */
  speech: string;
  /** Lo que piensa la persona, según cómo navega. */
  caption: { blind: string; keyboard: string };
  flags: MomentFlag[];
}

export interface Experience {
  goal: string;
  outcome: "success" | "blocked";
  viewport: { width: number; height: number };
  moments: ExperienceMoment[];
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  turns: number;
}

export interface AuditReport {
  id: string;
  url: string;
  finalUrl: string;
  title: string;
  createdAt: string;
  durationMs: number;
  lang: Lang;
  mode: "ai" | "rules";
  model?: string;
  /** Si el modo IA falló y se usó el informe por reglas, aquí va el motivo. */
  aiNote?: string;
  summary: string;
  journey: Journey | null;
  scoreBefore: Score;
  scoreAfter: Score;
  issues: Issue[];
  axe: AxeViolation[];
  axeStats: { passes: number; violations: number; incomplete: number };
  keyboard: KeyboardResult;
  screenReader: ScreenReaderResult;
  vision: VisionShot[];
  /** «Vívelo»: el recorrido con teclado antes y después de las correcciones. */
  experience?: { before: Experience; after?: Experience };
  /** Zoom, espaciado, lectura y motricidad (los informes antiguos no lo tienen). */
  adapt?: AdaptResult;
  page: { before: string; after: string; width: number; height: number };
  usage?: Usage;
}

export type PhaseId = "load" | "rules" | "keyboard" | "screenreader" | "vision" | "adapt" | "agent" | "fixes" | "report";
export const PHASES: PhaseId[] = ["load", "rules", "keyboard", "screenreader", "vision", "adapt", "agent", "fixes", "report"];

export type LogKind = "info" | "agent" | "found" | "warn";

export type AuditEvent =
  | { type: "meta"; url: string; mode: "ai" | "rules" }
  | { type: "status"; status: "queued" | "running"; position?: number }
  | { type: "phase"; phase: PhaseId; state: "start" | "done" | "skip"; detail?: string }
  | { type: "log"; text: string; kind: LogKind; at: number }
  | { type: "frame"; data: string }
  | { type: "focus"; box: Box | null; viewport: { width: number; height: number }; label: string; visible: boolean }
  | { type: "done"; reportId: string }
  | { type: "error"; message: string };

export interface PublicConfig {
  aiEnabled: boolean;
  model: string | null;
  limits: { aiPerDay: number; rulesPerDay: number };
  demoPath: string;
  /** Días que se guardan los informes (0: no se borran solos). */
  retentionDays: number;
  /** Versión de Rampa que responde. */
  version: string;
}

/** Respuesta al crear una auditoría. */
export interface CreateAuditResponse {
  id: string;
  mode: "ai" | "rules";
  notice?: string;
  /** Llave para borrar el informe después. Solo la recibe quien lo creó; el servidor guarda su huella. */
  deleteToken?: string;
}

export interface CreateAuditRequest {
  url: string;
  lang: Lang;
  useAI?: boolean;
}

// ---------- Índice público de accesibilidad ----------

export type Grade = Score["grade"];

export interface IndexSite {
  name: string;
  url: string;
}

export interface IndexSetInfo {
  id: string;
  lang: Lang;
  title: Record<Lang, string>;
  description: Record<Lang, string>;
  note?: Record<Lang, string>;
}

export interface IndexEntry {
  name: string;
  url: string;
  ok: boolean;
  /** Si no se pudo auditar: por qué (en el idioma del índice). */
  error?: string;
  reportId?: string;
  score?: number;
  grade?: Grade;
  counts?: Record<Impact, number>;
  issues?: number;
  /** Todas las barreras, de la más grave a la menos grave. */
  barriers?: { id: string; title: string; impact: Impact }[];
  /** ¿La persona logra la meta solo con teclado (Vívelo)? */
  keyboardOutcome?: "success" | "blocked";
  auditedAt: string;
}

export interface IndexStats {
  audited: number;
  failed: number;
  average: number | null;
  median: number | null;
  grades: Record<Grade, number>;
  /** Barreras más comunes: en cuántos sitios aparecen. */
  common: { id: string; title: string; sites: number }[];
  /** Sitios donde no se puede completar la meta solo con teclado. */
  keyboardBlocked: number;
}

export interface IndexResult {
  set: IndexSetInfo;
  updatedAt: string | null;
  entries: IndexEntry[];
  stats: IndexStats | null;
  running?: { done: number; total: number; current?: string };
}

export interface IndexSummary {
  set: IndexSetInfo;
  sites: number;
  updatedAt: string | null;
  stats: IndexStats | null;
  running?: IndexResult["running"];
}
