import { describe, expect, it } from "vitest";
import { browserEnv } from "../../server/src/lib/browser";
import { cardHtml } from "../../server/src/lib/card";
import { injectMeta, pageMeta } from "../../server/src/lib/meta";

const SHELL = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="description" content="Rampa" />
    <title>Rampa</title>
  </head>
  <body><div id="root"></div></body>
</html>`;

const EVIL = `"><script>alert(1)</script><meta http-equiv="refresh" content="0;url=https://evil.example"> $& $' $1`;

describe("metadatos al compartir", () => {
  it("escapa el título y la descripción que vienen de la página auditada", () => {
    const html = injectMeta(
      SHELL,
      { lang: "en", title: EVIL, description: EVIL, path: "/a/abcdefgh12", image: "/og.png", imageAlt: EVIL, noindex: true },
      "https://rampa.example",
    );
    expect(html).not.toContain("<script>");
    expect(html).not.toContain('http-equiv="refresh"');
    // Los patrones especiales de String.replace ($&, $', $1) quedan como texto.
    expect(html).toContain("$&amp; $&#39; $1");
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('<meta property="og:image" content="https://rampa.example/og.png" />');
    expect(html).toContain('<meta name="robots" content="noindex, nofollow" />');
    expect(html).not.toContain('rel="canonical"');
    // Una sola etiqueta <title> y la estructura intacta.
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).toContain('<div id="root"></div>');
  });

  it("las páginas públicas llevan enlace canónico; las rutas desconocidas no se indexan", async () => {
    const home = await pageMeta("/");
    expect(home.noindex).toBeFalsy();
    const method = await pageMeta("/metodologia", "en");
    expect(method.title).toMatch(/Methodology/);
    expect(injectMeta(SHELL, method, "https://rampa.example")).toContain('<link rel="canonical" href="https://rampa.example/metodologia" />');
    expect((await pageMeta("/no-existe")).noindex).toBe(true);
    // Un informe que no existe no inventa datos.
    expect((await pageMeta("/a/zzzzzzzzzzzz")).noindex).toBe(true);
  });

  it("la tarjeta para compartir escapa todo el texto ajeno", () => {
    const html = cardHtml({ lang: "es", kicker: "x", title: EVIL, subtitle: EVIL, footer: EVIL, tags: [EVIL] });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain('http-equiv="refresh"');
    expect(html).toContain("&lt;script&gt;");
  });
});

describe("entorno del navegador", () => {
  it("Chromium no recibe claves ni tokens del servidor", () => {
    const env = browserEnv({
      PATH: "/usr/bin",
      HOME: "/home/rampa",
      LANG: "es_MX.UTF-8",
      TZ: "America/Mexico_City",
      ANTHROPIC_API_KEY: "sk-ant-secreta",
      ANTHROPIC_BASE_URL: "https://api.example",
      RAMPA_ADMIN_TOKEN: "x".repeat(32),
      GITHUB_TOKEN: "ghp_secreto",
      GH_TOKEN: "ghp_secreto",
      DATABASE_URL: "postgres://u:p@h/db",
      AWS_SECRET_ACCESS_KEY: "secreto",
      SOME_PASSWORD: "secreto",
      RAILWAY_PUBLIC_DOMAIN: "rampa.example",
      RAMPA_PORT: "3000",
      UNDEFINED_VALUE: undefined,
    });
    expect(env).toEqual({ PATH: "/usr/bin", HOME: "/home/rampa", LANG: "es_MX.UTF-8", TZ: "America/Mexico_City", RAMPA_PORT: "3000" });
  });
});
