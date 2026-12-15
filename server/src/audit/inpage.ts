/**
 * Código que se ejecuta DENTRO de la página auditada.
 * Va como texto plano (no como función TypeScript) para que el compilador no le agregue
 * ayudas propias que no existen en el navegador.
 */
export const INPAGE_HELPERS = String.raw`
(() => {
  if (window.__rampa && window.__rampa.v === 3) return;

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
    return title ? title.trim() : "";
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

  window.__rampa = { v: 3, uniqueSelector, pageBox, viewportBox, accName, role, active, stylesOf, indicatorVisible, unreachableClickables, boxOf, boxesOf, describe, docSize, applyPatches, warmUp, guessLang };
})();
`;
