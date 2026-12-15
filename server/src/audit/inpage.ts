/**
 * Código que se ejecuta DENTRO de la página auditada.
 * Va como texto plano (no como función TypeScript) para que el compilador no le agregue
 * ayudas propias que no existen en el navegador.
 */
export const INPAGE_HELPERS = String.raw`
(() => {
  if (window.__rampa && window.__rampa.v === 6) return;

  const cssEscape = (s) => (window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/[^a-zA-Z0-9_-]/g, (c) => "\\" + c));

  function uniqueSelector(el) {
    if (!(el instanceof Element)) return "";
    if (el.id && document.querySelectorAll("#" + cssEscape(el.id)).length === 1) return "#" + cssEscape(el.id);
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && node !== document.documentElement) {
      let part = node.localName;
      if (node.id && document.querySelectorAll("#" + cssEscape(node.id)).length === 1) {
        parts.unshift("#" + cssEscape(node.id));
        break;
      }
      const parent = node.parentElement;
      if (parent) {
        const same = Array.from(parent.children).filter((c) => c.localName === node.localName);
        if (same.length > 1) part += ":nth-of-type(" + (same.indexOf(node) + 1) + ")";
      }
      parts.unshift(part);
      node = parent;
    }
    if (parts.length && !parts[0].startsWith("#")) parts.unshift("html");
    return parts.join(" > ");
  }

  const CLASS_OK = /^[A-Za-z_][\w-]*$/;
  const CLASS_STATE = /^(is-|has-|js-)|^(active|open|show|hidden|selected|current)$/;

  /**
   * Selector para una corrección de CSS, como lo escribiría una persona: por id o por clase
   * (así cubre a todos los elementos del mismo tipo, como cada botón «Añadir»). Si no hay, usa la ruta única.
   */
  function fixSelector(el, depth = 0) {
    if (!(el instanceof Element)) return "";
    if (el.id && CLASS_OK.test(el.id) && document.querySelectorAll("#" + el.id).length === 1) return "#" + el.id;
    const cls = Array.from(el.classList).filter((c) => CLASS_OK.test(c) && !CLASS_STATE.test(c));
    if (cls.length) return "." + cls.join(".");
    const parent = el.parentElement;
    if (depth < 2 && parent && parent !== document.body && parent !== document.documentElement) {
      const up = fixSelector(parent, depth + 1);
      if (up && !up.startsWith("html")) return up + " > " + el.localName;
    }
    return depth === 0 ? uniqueSelector(el) : "";
  }

  function pageBox(el) {
    if (!el || !el.getBoundingClientRect) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return null;
    return { x: Math.round(r.left + window.scrollX), y: Math.round(r.top + window.scrollY), width: Math.round(r.width), height: Math.round(r.height) };
  }

  function viewportBox(el) {
    if (!el || !el.getBoundingClientRect) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return null;
    return { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) };
  }

  function text(el, max) {
    const t = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
    return t.length > max ? t.slice(0, max - 1) + "…" : t;
  }

  /** Nombre accesible aproximado (lo que diría un lector de pantalla). */
  function accName(el) {
    if (!el) return "";
    const labelledby = el.getAttribute && el.getAttribute("aria-labelledby");
    if (labelledby) {
      const t = labelledby.split(/\s+/).map((id) => document.getElementById(id)).filter(Boolean).map((n) => text(n, 120)).join(" ").trim();
      if (t) return t;
    }
    const aria = el.getAttribute && el.getAttribute("aria-label");
    if (aria && aria.trim()) return aria.trim();
    if (el.localName === "img" || (el.localName === "input" && el.type === "image")) return (el.getAttribute("alt") || "").trim();
    if (el.labels && el.labels.length) return Array.from(el.labels).map((l) => text(l, 120)).join(" ").trim();
    if (el.localName === "input" && ["submit", "button", "reset"].includes(el.type)) return el.value || "";
    const own = text(el, 120);
    if (own) return own;
    const img = el.querySelector && el.querySelector("img[alt]");
    if (img && img.getAttribute("alt").trim()) return img.getAttribute("alt").trim();
    const svgTitle = el.querySelector && el.querySelector("svg title");
    if (svgTitle) return text(svgTitle, 80);
    const title = el.getAttribute && el.getAttribute("title");
    if (title && title.trim()) return title.trim();
    // Como Chrome (HTML-AAM): el placeholder es el último recurso para nombrar un campo.
    const placeholder = el.getAttribute && el.getAttribute("placeholder");
    return placeholder ? placeholder.trim() : "";
  }

  function role(el) {
    if (!el || !el.getAttribute) return "";
    const explicit = el.getAttribute("role");
    if (explicit) return explicit;
    const tag = el.localName;
    if (tag === "a" && el.hasAttribute("href")) return "link";
    if (tag === "button") return "button";
    if (tag === "select") return "combobox";
    if (tag === "textarea") return "textbox";
    if (tag === "input") {
      const t = (el.type || "text").toLowerCase();
      if (["button", "submit", "reset", "image"].includes(t)) return "button";
      if (t === "checkbox") return "checkbox";
      if (t === "radio") return "radio";
      if (t === "range") return "slider";
      return "textbox";
    }
    if (/^h[1-6]$/.test(tag)) return "heading";
    if (tag === "img") return "img";
    return tag;
  }

  const STYLE_KEYS = ["outlineStyle", "outlineWidth", "outlineColor", "boxShadow", "backgroundColor", "color", "borderTopColor", "borderBottomColor", "borderBottomWidth", "textDecorationLine"];
  function focusStyles(el) {
    const cs = getComputedStyle(el);
    const out = {};
    for (const k of STYLE_KEYS) out[k] = cs[k];
    return out;
  }

  function isTransparent(color) {
    return !color || color === "transparent" || /rgba\([^)]*,\s*0\)$/.test(color);
  }

  /** ¿El estilo con foco se distingue del estilo sin foco? */
  function indicatorVisible(focused, unfocused) {
    const hasOutline = focused.outlineStyle !== "none" && parseFloat(focused.outlineWidth) > 0 && !isTransparent(focused.outlineColor);
    if (hasOutline && (!unfocused || unfocused.outlineStyle === "none" || focused.outlineColor !== unfocused.outlineColor || focused.outlineWidth !== unfocused.outlineWidth)) return true;
    if (focused.outlineStyle === "auto") return true;
    if (!unfocused) return hasOutline || focused.boxShadow !== "none";
    for (const k of STYLE_KEYS) {
      if (k.startsWith("outline")) continue;
      if (focused[k] !== unfocused[k]) return true;
    }
    return false;
  }

  function active() {
    let el = document.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
    if (el && el.localName === "iframe") return { kind: "iframe", selector: uniqueSelector(el), tag: "iframe", role: "iframe", name: el.title || "", box: pageBox(el), vbox: viewportBox(el), styles: null };
    if (!el || el === document.body || el === document.documentElement) return { kind: "body" };
    return { kind: "element", selector: uniqueSelector(el), tag: el.localName, role: role(el), name: accName(el).slice(0, 120), box: pageBox(el), vbox: viewportBox(el), styles: focusStyles(el) };
  }

  function stylesOf(selector) {
    try {
      const el = document.querySelector(selector);
      return el ? focusStyles(el) : null;
    } catch (e) {
      return null;
    }
  }

  const NATIVE_FOCUSABLE = "a[href], button, input:not([type=hidden]), select, textarea, summary, iframe, [contenteditable=''], [contenteditable=true], audio[controls], video[controls]";

  function isVisible(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none" && parseFloat(cs.opacity) > 0.05;
  }

  /** Elementos que parecen clicables pero no se pueden alcanzar con el teclado. */
  function unreachableClickables(limit) {
    const out = [];
    const all = document.body ? document.body.querySelectorAll("*") : [];
    for (const el of all) {
      if (out.length >= limit) break;
      if (el.matches(NATIVE_FOCUSABLE)) continue;
      const ti = el.getAttribute("tabindex");
      if (ti !== null && parseInt(ti, 10) >= 0) continue;
      const looksClickable = el.hasAttribute("onclick") || ["button", "link", "menuitem", "tab", "checkbox", "switch"].includes(el.getAttribute("role") || "") || (getComputedStyle(el).cursor === "pointer" && (!el.parentElement || getComputedStyle(el.parentElement).cursor !== "pointer"));
      if (!looksClickable) continue;
      if (el.closest(NATIVE_FOCUSABLE) || (el.closest("[tabindex]") && parseInt(el.closest("[tabindex]").getAttribute("tabindex"), 10) >= 0)) continue;
      if (el.closest("label")) continue;
      if (!isVisible(el)) continue;
      const t = accName(el) || text(el, 60);
      let html = el.outerHTML.replace(/\s+/g, " ");
      if (html.length > 300) html = html.slice(0, 299) + "…";
      out.push({ selector: uniqueSelector(el), text: t.slice(0, 80), html, box: pageBox(el) });
    }
    return out;
  }

  function boxOf(selector) {
    try {
      const el = document.querySelector(selector);
      return el ? pageBox(el) : null;
    } catch (e) {
      return null;
    }
  }

  function boxesOf(selectors) {
    return selectors.map((s) => boxOf(s));
  }

  function describe(selector) {
    let el;
    try {
      el = document.querySelector(selector);
    } catch (e) {
      return { error: "invalid_selector" };
    }
    if (!el) return { error: "not_found" };
    const cs = getComputedStyle(el);
    let html = el.outerHTML.replace(/\s+/g, " ");
    if (html.length > 1500) html = html.slice(0, 1500) + "…";
    const ti = el.getAttribute("tabindex");
    return {
      selector: uniqueSelector(el),
      tag: el.localName,
      role: role(el),
      accessibleName: accName(el),
      html,
      focusable: el.matches(NATIVE_FOCUSABLE) || (ti !== null && parseInt(ti, 10) >= 0),
      visible: isVisible(el),
      box: pageBox(el),
      styles: { color: cs.color, backgroundColor: cs.backgroundColor, fontSize: cs.fontSize, fontWeight: cs.fontWeight, outline: cs.outlineStyle + " " + cs.outlineWidth + " " + cs.outlineColor, cursor: cs.cursor },
    };
  }

  function docSize() {
    const d = document.documentElement;
    const b = document.body;
    return { width: Math.max(d.scrollWidth, b ? b.scrollWidth : 0), height: Math.max(d.scrollHeight, b ? b.scrollHeight : 0) };
  }

  function sanitizeHtml(html) {
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    tpl.content.querySelectorAll("script, iframe, object, embed, link, meta, base").forEach((n) => n.remove());
    tpl.content.querySelectorAll("*").forEach((n) => {
      for (const a of Array.from(n.attributes)) {
        if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value)) n.removeAttribute(a.name);
      }
    });
    return tpl.innerHTML;
  }

  /** Aplica correcciones de forma segura (sin scripts) y devuelve cuántas se aplicaron. */
  function applyPatches(patches) {
    let applied = 0;
    const results = [];
    for (const p of patches) {
      try {
        if (p.op === "add_css") {
          const style = document.createElement("style");
          style.setAttribute("data-rampa", "fix");
          style.textContent = String(p.css || "").replace(/<\/?style/gi, "").replace(/@import[^;]*;/gi, "").replace(/url\s*\(\s*['"]?\s*javascript:[^)]*\)/gi, "");
          (document.head || document.documentElement).appendChild(style);
          applied++;
          results.push(true);
          continue;
        }
        const nodes = Array.from(document.querySelectorAll(p.selector)).slice(0, 60);
        if (!nodes.length) {
          results.push(false);
          continue;
        }
        for (const n of nodes) {
          if (p.op === "set_attribute") {
            if (/^on/i.test(p.name) || (/^(href|src|action|formaction)$/i.test(p.name) && /^\s*javascript:/i.test(p.value || ""))) continue;
            n.setAttribute(p.name, p.value ?? "");
          } else if (p.op === "remove_attribute") n.removeAttribute(p.name);
          else if (p.op === "set_style") n.style.setProperty(p.name, p.value ?? "", "important");
          else if (p.op === "set_text") n.textContent = p.value ?? "";
          else if (p.op === "insert_html") n.insertAdjacentHTML(p.position || "beforeend", sanitizeHtml(p.html || ""));
        }
        applied++;
        results.push(true);
      } catch (e) {
        results.push(false);
      }
    }
    return { applied, results };
  }

  /** Recorre la página para que se carguen imágenes diferidas. */
  async function warmUp(maxY) {
    const step = Math.round(window.innerHeight * 0.8);
    for (let y = 0; y < Math.min(maxY, docSize().height); y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
    window.scrollTo(0, 0);
    await new Promise((r) => setTimeout(r, 150));
  }

  function guessLang() {
    const sample = (document.body ? document.body.innerText : "").toLowerCase().slice(0, 4000);
    const count = (words) => words.reduce((n, w) => n + (sample.match(new RegExp("\\b" + w + "\\b", "g")) || []).length, 0);
    const es = count(["el", "la", "de", "que", "y", "los", "las", "para", "con", "por", "una", "del"]);
    const en = count(["the", "and", "of", "to", "for", "with", "you", "your", "is", "on", "our"]);
    const pt = count(["não", "você", "com", "para", "uma", "dos", "das"]);
    const fr = count(["le", "les", "des", "et", "pour", "avec", "vous", "est"]);
    const best = [["es", es], ["en", en], ["pt", pt], ["fr", fr]].sort((a, b) => b[1] - a[1])[0];
    return best[1] > 3 ? best[0] : "en";
  }


  // ---------- Zoom al 400 % (WCAG 1.4.10): la página debe caber en 320 px sin scroll horizontal ----------

  function isFixedOrInside(el) {
    for (let a = el; a && a !== document.body; a = a.parentElement) {
      const p = getComputedStyle(a).position;
      if (p === "fixed" || p === "sticky") return p === "fixed";
    }
    return false;
  }

  /** Textos que quedan cortados por un contenedor con overflow oculto (no por una zona con scroll). */
  function clippedByAncestor() {
    const out = [];
    for (const el of document.body ? document.body.querySelectorAll("*") : []) {
      if (out.length >= 300) break;
      if (!ownText(el) || !isVisible(el) || isFixedOrInside(el)) continue;
      const r = el.getBoundingClientRect();
      let clipped = false;
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const ox = getComputedStyle(a).overflowX;
        if (ox === "visible") continue;
        if (ox === "auto" || ox === "scroll") break; // se puede desplazar: el contenido no se pierde
        const ar = a.getBoundingClientRect();
        clipped = r.right > ar.right + 2 || r.left < ar.left - 2;
        break;
      }
      if (!clipped) {
        const cs = getComputedStyle(el);
        clipped = cs.overflowX === "hidden" && el.scrollWidth > el.clientWidth + 2;
      }
      if (clipped) out.push(el);
    }
    return out;
  }

  /** Se llama con la pantalla ancha: lo que ya está recortado a propósito (carruseles…) no cuenta como error del zoom. */
  function reflowBaseline() {
    window.__rampaWide = new WeakSet(clippedByAncestor());
  }

  /** Elementos que obligan a desplazarse en horizontal o que quedan cortados en una pantalla de 320 px. */
  function reflowCheck(limit) {
    const vw = document.documentElement.clientWidth;
    const overflowPx = Math.max(0, docSize().width - vw);
    const found = [];
    if (overflowPx > 2) {
      for (const el of document.body.querySelectorAll("*")) {
        if (found.length >= 400) break;
        if (["script", "style", "br", "wbr"].includes(el.localName)) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) continue;
        if (r.right <= vw + 1 && r.left >= -1) continue;
        if (r.right <= 0) continue; // escondido a propósito a la izquierda (enlaces «saltar al contenido», etc.)
        const cs = getComputedStyle(el);
        if (cs.visibility === "hidden" || cs.display === "none") continue;
        if (isFixedOrInside(el)) continue;
        // Contenido dentro de una zona con su propio scroll (tablas, carruseles): está permitido.
        let contained = false;
        for (let a = el.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
          if (getComputedStyle(a).overflowX !== "visible" && a.getBoundingClientRect().right <= vw + 1) {
            contained = true;
            break;
          }
        }
        if (!contained) found.push(el);
      }
    }
    const set = new Set(found);
    const roots = found.filter((el) => {
      for (let a = el.parentElement; a; a = a.parentElement) if (set.has(a)) return false;
      return true;
    });
    const wide = window.__rampaWide || new WeakSet();
    const clipped = clippedByAncestor().filter((el) => !wide.has(el) && !set.has(el));
    const describeEl = (el, kind) => {
      let html = el.outerHTML.replace(/\s+/g, " ");
      if (html.length > 240) html = html.slice(0, 239) + "…";
      return { selector: uniqueSelector(el), html, box: pageBox(el), kind, rules: reflowRules(el, vw) };
    };
    const offenders = [...roots.map((el) => describeEl(el, "scroll")), ...clipped.slice(0, 40).map((el) => describeEl(el, "clipped"))].slice(0, limit);
    return { vw, overflowPx: overflowPx > 2 ? overflowPx : 0, clipped: clipped.length, offenders };
  }

  /** CSS que hace que un elemento (y los contenedores que lo aprietan) quepa en una pantalla angosta. */
  function reflowRules(el, vw) {
    const rules = [];
    const cs = getComputedStyle(el);
    const decl = ["max-width:100% !important", "min-width:0 !important", "box-sizing:border-box !important", "overflow-wrap:anywhere !important"];
    if (parseFloat(cs.width) > vw * 0.8) decl.push("width:auto !important");
    if (cs.whiteSpace === "nowrap" || cs.whiteSpace === "pre") decl.push("white-space:normal !important");
    if (cs.display.includes("flex") && cs.flexWrap === "nowrap") decl.push("flex-wrap:wrap !important");
    if (cs.display.includes("grid")) decl.push("grid-template-columns:minmax(0,1fr) !important");
    if (cs.position === "absolute") decl.push("position:static !important");
    if (["img", "video", "svg", "canvas"].includes(el.localName)) decl.push("height:auto !important");
    rules.push(fixSelector(el) + "{" + decl.join(";") + "}");
    for (let a = el.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
      const ps = getComputedStyle(a);
      const d = [];
      if (ps.display.includes("flex") && ps.flexDirection.startsWith("row") && ps.flexWrap === "nowrap") d.push("flex-wrap:wrap !important", "row-gap:12px !important");
      if (ps.display.includes("grid") && ps.gridTemplateColumns.trim().split(/\s+/).length > 1) d.push("grid-template-columns:minmax(0,1fr) !important");
      if (ps.position === "absolute") d.push("position:static !important");
      if (parseFloat(ps.width) > vw + 1) d.push("width:auto !important", "max-width:100% !important");
      if (d.length) rules.push(fixSelector(a) + "{" + d.join(";") + "}");
    }
    return rules;
  }

  function setProbeCss(css) {
    let style = document.querySelector('style[data-rampa="probe"]');
    if (!style) {
      style = document.createElement("style");
      style.setAttribute("data-rampa", "probe");
      (document.head || document.documentElement).appendChild(style);
    }
    style.textContent = css;
  }

  function removeProbes() {
    document.querySelectorAll('style[data-rampa="probe"], style[data-rampa="spacing"]').forEach((s) => s.remove());
  }

  // ---------- Espaciado de texto (WCAG 1.4.12) ----------

  const SPACING_CSS = "*{line-height:1.5 !important;letter-spacing:0.12em !important;word-spacing:0.16em !important}p{margin-bottom:2em !important}";

  function ownText(el) {
    return Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
  }

  function clipsContent(el) {
    const cs = getComputedStyle(el);
    const cx = cs.overflowX !== "visible";
    const cy = cs.overflowY !== "visible";
    if (!cx && !cy) return false;
    return (cx && el.scrollWidth > el.clientWidth + 1) || (cy && el.scrollHeight > el.clientHeight + 1);
  }

  /** Textos recortados por su propia caja o por la de su contenedor. */
  function clippedTexts(limit) {
    const out = [];
    const seen = new Set();
    for (const el of document.body ? document.body.querySelectorAll("*") : []) {
      if (out.length >= limit) break;
      if (!ownText(el) || !isVisible(el)) continue;
      let clipper = null;
      if (clipsContent(el)) clipper = el;
      else if (el.parentElement && el.parentElement !== document.body && clipsContent(el.parentElement)) clipper = el.parentElement;
      if (!clipper || seen.has(clipper)) continue;
      seen.add(clipper);
      out.push({ selector: uniqueSelector(clipper), fix: fixSelector(clipper), text: text(clipper, 80), box: pageBox(clipper), height: Math.round(clipper.getBoundingClientRect().height) });
    }
    return out;
  }

  /** Aplica el espaciado que usan muchas personas con dislexia y devuelve lo que se corta (y antes no). */
  function textSpacingCheck(limit) {
    const before = new Set(clippedTexts(300).map((c) => c.selector));
    let style = document.querySelector('style[data-rampa="spacing"]');
    if (!style) {
      style = document.createElement("style");
      style.setAttribute("data-rampa", "spacing");
      (document.head || document.documentElement).appendChild(style);
    }
    style.textContent = SPACING_CSS;
    return clippedTexts(limit * 4).filter((c) => !before.has(c.selector)).slice(0, limit);
  }

  // ---------- Lectura fácil: bloques de texto para medir su dificultad ----------

  function readableBlocks(limit) {
    const out = [];
    const nodes = document.body ? document.body.querySelectorAll("p, li, dd, blockquote, td, figcaption") : [];
    for (const el of nodes) {
      if (out.length >= limit) break;
      if (el.closest("nav, [role=navigation], [aria-hidden=true], script, style, noscript")) continue;
      if (el.querySelector("p, li, blockquote")) continue;
      if (!isVisible(el)) continue;
      const t = (el.innerText || "").replace(/\s+/g, " ").trim();
      if (t.split(" ").length < 6) continue;
      out.push({ selector: uniqueSelector(el), text: t.slice(0, 2400), markup: el.children.length > 0, box: pageBox(el) });
    }
    return out;
  }

  // ---------- Tamaño de los objetivos táctiles (WCAG 2.5.8 y 2.5.5), para personas con temblor ----------

  const TARGETS = "a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=checkbox], [role=radio], [role=tab], [role=menuitem], [role=switch], [onclick], [tabindex]:not([tabindex='-1'])";
  const TEXT_BLOCKS = new Set(["p", "li", "td", "dd", "dt", "label", "figcaption", "span", "em", "strong", "small", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6"]);

  function rectDistance(px, py, b) {
    const dx = Math.max(b.x - px, 0, px - (b.x + b.width));
    const dy = Math.max(b.y - py, 0, py - (b.y + b.height));
    return Math.hypot(dx, dy);
  }

  function touchTargets(limit) {
    const items = [];
    for (const el of document.body ? document.body.querySelectorAll(TARGETS) : []) {
      if (items.length >= limit) break;
      if (el.parentElement && el.parentElement.closest(TARGETS)) continue;
      if (!isVisible(el) || isFixedOrInside(el)) continue;
      const box = pageBox(el);
      if (!box) continue;
      const cs = getComputedStyle(el);
      const parent = el.parentElement;
      const inline = cs.display === "inline" && parent && TEXT_BLOCKS.has(parent.localName) && ownText(parent);
      items.push({ selector: uniqueSelector(el), name: (accName(el) || el.localName).slice(0, 60), box, size: Math.min(box.width, box.height), inline });
    }
    const centers = items.map((t) => ({ x: t.box.x + t.box.width / 2, y: t.box.y + t.box.height / 2 }));
    return items.map((t, i) => {
      let status;
      if (t.inline) status = "inline";
      else if (t.size >= 44) status = "ok";
      else if (t.size >= 24) status = "small";
      else {
        // Excepción de espaciado: un círculo de 24 px centrado en el objetivo no debe tocar a otro objetivo.
        let crowded = false;
        for (let j = 0; j < items.length && !crowded; j++) {
          if (j === i || items[j].inline) continue;
          const other = items[j];
          if (other.size < 24) crowded = Math.hypot(centers[i].x - centers[j].x, centers[i].y - centers[j].y) < 24;
          else crowded = rectDistance(centers[i].x, centers[i].y, other.box) < 12;
        }
        status = crowded ? "fail" : "small";
      }
      return { selector: t.selector, name: t.name, box: t.box, size: t.size, status };
    });
  }

  window.__rampa = { v: 6, uniqueSelector, pageBox, viewportBox, accName, role, active, stylesOf, indicatorVisible, unreachableClickables, boxOf, boxesOf, describe, docSize, applyPatches, warmUp, guessLang, reflowBaseline, reflowCheck, setProbeCss, removeProbes, textSpacingCheck, readableBlocks, touchTargets };
})();
`;
