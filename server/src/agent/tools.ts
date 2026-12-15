import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { config } from "../config.js";
import { roleName } from "../lib/messages.js";
import { readTranscript } from "../audit/screenreader.js";
import type { AuditSession } from "../audit/session.js";

type BetaTool = Anthropic.Beta.Messages.BetaTool;
type ToolResultContent = Anthropic.Beta.Messages.BetaToolResultBlockParam["content"];

const narration = z.string().min(1).max(300).describe("One short first-person sentence for live viewers, in the report language.");
const selector = z.string().min(1).max(400).describe("A CSS selector that exists on the page.");

export const KEYS = ["Tab", "Shift+Tab", "Enter", "Space", "Escape", "ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"] as const;

export const PressKeyInput = z.object({
  key: z.enum(KEYS),
  times: z.number().int().min(1).max(10).optional().describe("How many times to press it (default 1)."),
  narration,
});
export const SelectorInput = z.object({ selector, narration });
export const ScreenshotInput = z.object({ narration });
export const ReadPageInput = z.object({
  view: z.enum(["transcript", "headings", "links", "form_fields", "landmarks"]).describe("What a screen reader user would list."),
  from: z.number().int().min(0).optional().describe("First line of the transcript to return (transcript view only)."),
  narration,
});
export const GoToInput = z.object({ url: z.string().url().max(2048).describe("A URL on the same site."), narration });

export const PatchSchema = z
  .object({
    op: z.enum(["set_attribute", "remove_attribute", "set_style", "add_css", "set_text", "insert_html"]),
    selector: z.string().max(400).optional(),
    name: z.string().max(80).optional().describe("Attribute name (set/remove_attribute) or CSS property (set_style)."),
    value: z.string().max(1000).optional(),
    css: z.string().max(4000).optional().describe("Stylesheet text for add_css."),
    html: z.string().max(3000).optional().describe("HTML for insert_html (scripts are stripped)."),
    position: z.enum(["beforebegin", "afterbegin", "beforeend", "afterend"]).optional(),
  })
  .refine((p) => (p.op === "add_css" ? Boolean(p.css) : Boolean(p.selector)), { message: "add_css needs css; every other op needs selector" })
  .refine((p) => !["set_attribute", "remove_attribute", "set_style"].includes(p.op) || Boolean(p.name), { message: "this op needs name" })
  .refine((p) => p.op !== "insert_html" || Boolean(p.html), { message: "insert_html needs html" });

const IMPACT = z.enum(["critical", "serious", "moderate", "minor"]);
const PERSONA = z.enum(["screen_reader", "keyboard", "low_vision", "color_blind", "cognitive", "motor"]);

export const SubmitReportInput = z.object({
  summary: z.string().min(10).max(1200),
  journey: z.object({
    goal: z.string().min(3).max(200),
    outcome: z.enum(["success", "partial", "blocked"]),
    steps: z
      .array(z.object({ action: z.string().max(240), observation: z.string().max(400), ok: z.boolean() }))
      .min(1)
      .max(12),
  }),
  issues: z
    .array(
      z.object({
        title: z.string().min(3).max(140),
        impact: IMPACT,
        personas: z.array(PERSONA).min(1).max(6),
        wcag: z.array(z.string().regex(/^\d\.\d\.\d{1,2}$/)).max(6).describe('WCAG success criteria, e.g. ["1.1.1"].'),
        explanation: z.string().min(10).max(900),
        how_to_fix: z.string().min(10).max(900),
        code_before: z.string().max(1500).optional(),
        code_after: z.string().max(1500).optional(),
        selectors: z.array(z.string().max(400)).max(15),
        rule_ids: z.array(z.string().max(60)).max(10).describe("Exact ids from the automated findings this issue covers."),
        patches: z.array(PatchSchema).max(25),
      }),
    )
    .min(1)
    .max(15),
});
export type SubmitReport = z.infer<typeof SubmitReportInput>;

function schema(s: z.ZodType): BetaTool["input_schema"] {
  const json = z.toJSONSchema(s, { target: "draft-2020-12", unrepresentable: "any" }) as Record<string, unknown>;
  delete json.$schema;
  return json as BetaTool["input_schema"];
}

function tool(name: string, description: string, input: z.ZodType): BetaTool {
  return { name, description, input_schema: schema(input), eager_input_streaming: true };
}

/** Herramientas del agente. Orden fijo: forma parte del prefijo que se guarda en caché. */
export const TOOLS: BetaTool[] = [
  tool(
    "press_key",
    "Press a key in the browser like a keyboard-only user, optionally several times. Returns, after each press, which element has focus (role, accessible name, selector) and whether the page navigated.",
    PressKeyInput,
  ),
  tool("inspect_element", "Get an element's HTML, role, accessible name, focusability and key styles.", SelectorInput),
  tool("view_element", "Look at a screenshot of one element (e.g. an image, to write its alt text, or a control, to judge its focus style).", SelectorInput),
  tool("screenshot", "Look at the current viewport.", ScreenshotInput),
  tool("click", "Click an element with the mouse (for example to open a menu and then test it by keyboard). Stays on this site.", SelectorInput),
  tool(
    "read_page",
    "List what a screen reader user would get right now: the linear transcript, the headings outline, the links list, the form fields or the landmarks.",
    ReadPageInput,
  ),
  tool("go_to", "Open another page of the same site (at most 3 times per audit).", GoToInput),
  tool(
    "submit_report",
    "Deliver the final accessibility report. Call this exactly once, when you're done. The audit ends after it.",
    SubmitReportInput,
  ),
];

export interface ToolContext {
  session: AuditSession;
  origin: string;
  navigations: number;
}

export interface ToolOutcome {
  content: ToolResultContent;
  isError?: boolean;
}

interface Active {
  kind: string;
  selector?: string;
  role?: string;
  name?: string;
  vbox?: { x: number; y: number; width: number; height: number } | null;
}

function describeActive(a: Active): string {
  if (a.kind === "body" || !a.selector) return "(nothing focused — focus is on the page body)";
  return `${a.role || "element"} "${a.name || ""}" (${a.selector})`;
}

async function stayOnSite(ctx: ToolContext): Promise<string> {
  const url = ctx.session.page.url();
  try {
    if (new URL(url).origin !== ctx.origin) {
      await ctx.session.page.goBack({ waitUntil: "domcontentloaded" }).catch(() => undefined);
      await ctx.session.installHelpers().catch(() => undefined);
      return ` The action left the site (${url}); I went back.`;
    }
  } catch {
    // URL rara (about:blank, etc.)
  }
  return "";
}

const text = (t: string): ToolResultContent => [{ type: "text", text: t }];

async function imageResult(buffer: Buffer, caption: string): Promise<ToolResultContent> {
  return [
    { type: "image", source: { type: "base64", media_type: "image/jpeg", data: buffer.toString("base64") } },
    { type: "text", text: caption },
  ];
}

export async function executeTool(name: string, input: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  const { session } = ctx;
  const page = session.page;
  switch (name) {
    case "press_key": {
      const p = PressKeyInput.parse(input);
      const lines: string[] = [];
      const urlBefore = page.url();
      for (let i = 0; i < (p.times ?? 1); i++) {
        await page.keyboard.press(p.key === "Space" ? " " : p.key);
        await page.waitForTimeout(110);
        const a = await session.run<Active>("window.__rampa.active()").catch(() => ({ kind: "body" }) as Active);
        lines.push(`${i + 1}. ${p.key} → ${describeActive(a)}`);
        if (a.kind !== "body" && a.vbox) {
          session.sink.emit({ type: "focus", box: a.vbox, viewport: config.viewport, label: `${roleName(session.lang, a.role ?? "")} «${a.name ?? ""}»`, visible: true });
        }
        if (page.url() !== urlBefore) {
          lines.push(`The page navigated to ${page.url()}.`);
          break;
        }
      }
      const back = await stayOnSite(ctx);
      return { content: text(lines.join("\n") + back) };
    }
    case "inspect_element": {
      const p = SelectorInput.parse(input);
      const info = await session.run<Record<string, unknown>>(`window.__rampa.describe(${JSON.stringify(p.selector)})`);
      if ("error" in info) return { content: text(`Element not found or invalid selector: ${p.selector}`), isError: true };
      return { content: text(JSON.stringify(info, null, 1)) };
    }
    case "view_element": {
      const p = SelectorInput.parse(input);
      const locator = page.locator(p.selector).first();
      try {
        await locator.scrollIntoViewIfNeeded({ timeout: 3_000 });
        const buffer = await locator.screenshot({ type: "jpeg", quality: 78, timeout: 4_000, animations: "disabled" });
        const info = await session.run<Record<string, unknown>>(`window.__rampa.describe(${JSON.stringify(p.selector)})`);
        return { content: await imageResult(buffer, `Element ${p.selector}: role=${String(info.role ?? "")}, accessible name="${String(info.accessibleName ?? "")}"`) };
      } catch {
        return { content: text(`Couldn't capture ${p.selector} (not found or not visible).`), isError: true };
      }
    }
    case "screenshot": {
      ScreenshotInput.parse(input);
      const buffer = await page.screenshot({ type: "jpeg", quality: 70, animations: "disabled", caret: "hide" });
      return { content: await imageResult(buffer, `Viewport of ${page.url()}`) };
    }
    case "click": {
      const p = SelectorInput.parse(input);
      try {
        await page.locator(p.selector).first().click({ timeout: 4_000 });
      } catch {
        return { content: text(`Couldn't click ${p.selector} (not found, hidden or covered).`), isError: true };
      }
      await page.waitForTimeout(350);
      const back = await stayOnSite(ctx);
      const a = await session.run<Active>("window.__rampa.active()").catch(() => ({ kind: "body" }) as Active);
      return { content: text(`Clicked. URL: ${page.url()}. Focus is now on: ${describeActive(a)}.${back}`) };
    }
    case "read_page": {
      const p = ReadPageInput.parse(input);
      const t = await readTranscript(session);
      let out: string[];
      if (p.view === "headings") out = t.headings.map((h) => `${"  ".repeat(Math.max(0, h.level - 1))}h${h.level} ${h.text || "(empty)"}`);
      else if (p.view === "landmarks") out = t.landmarks;
      else if (p.view === "links") out = t.pending.filter((l) => l.role === "link").map((l) => l.text + (l.problemCode ? `  <-- ${l.problemCode}` : ""));
      else if (p.view === "form_fields") out = t.pending.filter((l) => ["textbox", "searchbox", "combobox", "checkbox", "radio", "switch", "slider", "spinbutton", "listbox"].includes(l.role)).map((l) => l.text + (l.problemCode ? `  <-- ${l.problemCode}` : ""));
      else {
        const from = p.from ?? 0;
        out = t.pending.slice(from, from + 80).map((l, i) => `${from + i}: ${l.text}${l.problemCode ? `  <-- ${l.problemCode}` : ""}`);
        if (t.pending.length > from + 80) out.push(`… ${t.pending.length - from - 80} more lines (use from=${from + 80})`);
      }
      return { content: text(out.length ? out.join("\n") : "(empty)") };
    }
    case "go_to": {
      const p = GoToInput.parse(input);
      if (new URL(p.url).origin !== ctx.origin) return { content: text("Only pages on the same site are allowed."), isError: true };
      if (ctx.navigations >= 3) return { content: text("Navigation limit reached (3)."), isError: true };
      ctx.navigations++;
      try {
        await session.goto(p.url);
      } catch {
        return { content: text(`Couldn't open ${p.url}.`), isError: true };
      }
      return { content: text(`Opened ${page.url()} — title: "${await page.title()}".`) };
    }
    default:
      return { content: text(`Unknown tool: ${name}`), isError: true };
  }
}

/** Campos de narración: lo que el agente cuenta en vivo. */
export function narrationOf(input: unknown): string | null {
  if (input && typeof input === "object" && "narration" in input) {
    const n = (input as { narration: unknown }).narration;
    return typeof n === "string" && n.trim() ? n.trim().slice(0, 300) : null;
  }
  return null;
}

export const INPUT_SCHEMAS: Record<string, z.ZodType> = {
  press_key: PressKeyInput,
  inspect_element: SelectorInput,
  view_element: SelectorInput,
  screenshot: ScreenshotInput,
  click: SelectorInput,
  read_page: ReadPageInput,
  go_to: GoToInput,
  submit_report: SubmitReportInput,
};
