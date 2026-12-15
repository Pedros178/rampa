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
  page: { before: string; after: string; width: number; height: number };
  usage?: Usage;
}

export type PhaseId = "load" | "rules" | "keyboard" | "screenreader" | "vision" | "agent" | "fixes" | "report";
export const PHASES: PhaseId[] = ["load", "rules", "keyboard", "screenreader", "vision", "agent", "fixes", "report"];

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
}

export interface CreateAuditRequest {
  url: string;
  lang: Lang;
  useAI?: boolean;
}
