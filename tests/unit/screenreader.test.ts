import { describe, expect, it } from "vitest";
import { isBadAlt, linearize, type AXNode } from "../../server/src/audit/screenreader";

let next = 0;
function node(role: string, name = "", children: AXNode[] = [], extra: Partial<AXNode> = {}): AXNode & { kids: AXNode[] } {
  const id = String(++next);
  return { nodeId: id, ignored: false, role: { value: role }, name: { value: name }, childIds: children.map((c) => c.nodeId), backendDOMNodeId: next, ...extra, kids: children };
}
function flatten(root: AXNode & { kids?: AXNode[] }): AXNode[] {
  const out: AXNode[] = [];
  const walk = (n: AXNode & { kids?: AXNode[] }) => {
    out.push(n);
    n.kids?.forEach((k) => walk(k as AXNode & { kids?: AXNode[] }));
  };
  walk(root);
  return out;
}

describe("linearize", () => {
  const tree = node("RootWebArea", "Tienda", [
    node("banner", "", [node("link", "Inicio"), node("button", "")]),
    node("main", "", [
      node("heading", "Ofertas", [], { properties: [{ name: "level", value: { value: 1 } }] }),
      node("heading", "", [], { properties: [{ name: "level", value: { value: 2 } }] }),
      node("StaticText", "Primera frase."),
      node("StaticText", "Segunda frase."),
      node("image", ""),
      node("image", "IMG_2034.jpg"),
      node("image", "Taza de cerámica verde"),
      node("link", "Leer más"),
      node("textbox", ""),
      node("checkbox", "Acepto", [], { properties: [{ name: "checked", value: { value: "false" } }] }),
      node("generic", "", [node("StaticText", "Dentro de un div")], { ignored: true }),
    ]),
  ]);
  const result = linearize(flatten(tree), "es");
  const texts = result.pending.map((l) => l.text);
  const codes = result.pending.map((l) => l.problemCode ?? null);

  it("speaks the page in reading order, like a screen reader", () => {
    expect(texts).toEqual([
      "Cabecera del sitio",
      "Enlace, Inicio",
      "Botón sin nombre",
      "Contenido principal",
      "Encabezado nivel 1, Ofertas",
      "Encabezado nivel 2, sin nombre",
      "Primera frase. Segunda frase.",
      "Imagen sin descripción",
      "Imagen, IMG_2034.jpg",
      "Imagen, Taza de cerámica verde",
      "Enlace, Leer más",
      "Campo de texto, sin etiqueta",
      "Casilla, Acepto, no marcada",
      "Dentro de un div",
    ]);
  });

  it("flags each barrier with a structured code", () => {
    expect(codes).toEqual([null, null, "no_name", null, null, "empty_heading", null, "no_alt", "bad_alt", null, "generic_link", "no_label", null, null]);
  });

  it("collects headings and landmarks", () => {
    expect(result.headings).toEqual([
      { level: 1, text: "Ofertas" },
      { level: 2, text: "" },
    ]);
    expect(result.landmarks).toEqual(["banner", "main"]);
    expect(result.truncated).toBe(false);
  });

  it("speaks English too", () => {
    const en = linearize(flatten(tree), "en").pending.map((l) => l.text);
    expect(en).toContain("Button no name");
    expect(en).toContain("Unlabeled image");
  });

  it("caps very long pages", () => {
    const big = node("RootWebArea", "", Array.from({ length: 450 }, (_, i) => node("link", `Producto ${i}`)));
    const r = linearize(flatten(big), "es");
    expect(r.pending).toHaveLength(400);
    expect(r.truncated).toBe(true);
  });
});

describe("isBadAlt", () => {
  it.each(["IMG_2034.jpg", "foto.png", "imagen", "image", "DSC-0042", "banner"])("flags %s", (alt) => expect(isBadAlt(alt)).toBe(true));
  it.each(["Taza de cerámica verde", "Logo de Aurora", ""])("accepts %s", (alt) => expect(isBadAlt(alt)).toBe(false));
});
