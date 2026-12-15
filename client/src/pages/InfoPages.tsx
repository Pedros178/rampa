import { BookOpenCheck, ShieldCheck } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { Lang } from "../../../shared/types";
import { api } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { Link } from "../lib/router";

const REPO = "https://github.com/Pedros178/rampa";

function Page({ icon, kicker, title, intro, children }: { icon: ReactNode; kicker: string; title: string; intro: string; children: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · Rampa`;
  }, [title]);
  return (
    <div className="mx-auto max-w-4xl px-5 pb-10 sm:px-8">
      <header className="glow relative overflow-hidden rounded-3xl border border-white/10 p-6 sm:p-10">
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="relative">
          <p className="flex items-center gap-2 text-sm font-semibold text-lime-400">
            {icon} {kicker}
          </p>
          <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
          <p className="mt-4 text-lg text-mist-300">{intro}</p>
        </div>
      </header>
      <div className="mt-10 space-y-10">{children}</div>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="card p-6 sm:p-8">
      <h2 id={id} className="font-display text-2xl font-semibold tracking-tight">
        {title}
      </h2>
      <div className="mt-4 space-y-4 text-mist-200">{children}</div>
    </section>
  );
}

type Test = { name: string; what: string; wcag: string };

const METHOD: Record<
  Lang,
  {
    kicker: string;
    title: string;
    intro: string;
    testsTitle: string;
    testsIntro: string;
    tests: Test[];
    scoreTitle: string;
    score: string[];
    weights: [string, string][];
    grades: string;
    aiTitle: string;
    ai: string[];
    afterTitle: string;
    after: string[];
    indexTitle: string;
    index: string[];
    limitsTitle: string;
    limits: string[];
    reproTitle: string;
    repro: string;
    colTest: string;
    colWhat: string;
  }
> = {
  es: {
    kicker: "Metodología",
    title: "Cómo mide Rampa",
    intro:
      "Rampa abre la página en un navegador Chromium real y aislado, y la recorre como lo harían personas con distintas discapacidades. Aquí está todo lo que prueba, cómo calcula el puntaje y lo que no puede ver.",
    testsTitle: "Qué prueba",
    testsIntro: "Cada prueba es automática y reproducible: la misma página da el mismo resultado.",
    colTest: "Prueba",
    colWhat: "Qué hace",
    tests: [
      { name: "Reglas de WCAG", what: "axe-core revisa las reglas de WCAG 2.0, 2.1 y 2.2 (niveles A y AA) y buenas prácticas.", wcag: "Varios" },
      { name: "Solo teclado", what: "Presiona Tab hasta 70 veces y anota cada parada: si se ve el foco, en qué orden va y qué botones o enlaces quedan fuera de alcance.", wcag: "2.1.1, 2.4.3, 2.4.7" },
      { name: "Lector de pantalla", what: "Lee el árbol de accesibilidad del navegador en orden, como lo anunciaría un lector de pantalla: nombres, roles, encabezados y regiones.", wcag: "1.1.1, 1.3.1, 4.1.2" },
      { name: "Visión", what: "Muestra la página con visión borrosa y con cuatro tipos de daltonismo (deuteranopia, protanopia, tritanopia y acromatopsia), y mide el contraste.", wcag: "1.4.1, 1.4.3" },
      { name: "Zoom al 400 %", what: "Carga la página a 320 px de ancho (lo que ve alguien con 400 % de zoom) y busca contenido que se sale o queda cortado.", wcag: "1.4.10" },
      { name: "Espaciado de texto", what: "Aplica más interlineado y espacio entre letras y palabras, y busca textos que se cortan.", wcag: "1.4.12" },
      { name: "Motricidad", what: "Mide cada botón y enlace: menos de 24 px sin espacio alrededor no se puede tocar con temblor; 44 px es lo recomendable.", wcag: "2.5.8" },
      { name: "Lectura fácil", what: "Mide qué tan fácil es leer el texto: índice de Szigriszt-Pazos con la escala INFLESZ en español y Flesch en inglés.", wcag: "3.1.5" },
    ],
    scoreTitle: "Cómo se calcula el puntaje",
    score: [
      "Cada tipo de barrera resta puntos según su gravedad. Si afecta a muchos elementos resta un poco más: hasta el doble.",
      "Los criterios de nivel AAA y las buenas prácticas cuentan la mitad: son deseables, pero no obligatorios.",
      "El total se suaviza con una curva: puntaje = 100 × e^(−penalización ÷ 75). Así un sitio con muchos problemas no llega a 0 de golpe, y cada arreglo se nota.",
    ],
    weights: [
      ["Crítica", "14"],
      ["Grave", "8"],
      ["Moderada", "3,5"],
      ["Menor", "1"],
    ],
    grades: "Calificaciones: A desde 90, B desde 75, C desde 60, D desde 40 y F por debajo.",
    aiTitle: "Qué hace la IA (y qué no)",
    ai: [
      "Con la IA activada, un agente de Claude recorre la página con el teclado y el lector de pantalla, intenta completar una tarea como lo haría una persona, explica cada barrera en palabras simples y propone el código para arreglarla.",
      "El puntaje nunca sale de la IA: solo de las pruebas automáticas. La IA no puede subir ni bajar la calificación de nadie.",
      "Sin IA, Rampa funciona igual en «modo reglas», con explicaciones escritas a mano para cada barrera.",
    ],
    afterTitle: "El «después» está verificado",
    after: [
      "Las correcciones que Rampa propone se aplican sobre la página real, dentro del navegador, y se vuelven a medir con las mismas pruebas. El puntaje «con las correcciones» sale de esa segunda medición, no de una estimación.",
    ],
    indexTitle: "El índice público",
    index: [
      "Cada sitio del índice se audita igual: solo la página de inicio, sin iniciar sesión, con las mismas pruebas y sin la IA en el puntaje.",
      "Cada puntaje enlaza a su informe completo con la fecha de la auditoría, para que cualquiera pueda comprobarlo.",
      "Rampa se identifica al visitar: su navegador incluye «Rampa/1.0» y un enlace a este proyecto en el User-Agent.",
    ],
    limitsTitle: "Lo que no puede ver",
    limits: [
      "Las pruebas automáticas encuentran solo una parte de las barreras. No saben si un texto alternativo describe bien la imagen, si un video tiene subtítulos correctos o si un formulario se entiende.",
      "Rampa revisa la página tal como carga. Lo que aparece después de iniciar sesión o tras varios pasos puede no estar cubierto.",
      "Un buen puntaje no garantiza que el sitio sea accesible. Nada reemplaza las pruebas con personas con discapacidad.",
    ],
    reproTitle: "Compruébalo tú",
    repro: "Rampa es de código abierto. Puedes correr exactamente las mismas pruebas en tu computadora o en cada pull request con la línea de comandos o la GitHub Action.",
  },
  en: {
    kicker: "Methodology",
    title: "How Rampa measures",
    intro:
      "Rampa opens the page in a real, isolated Chromium browser and walks it the way people with different disabilities would. Here is everything it tests, how the score is computed and what it can't see.",
    testsTitle: "What it tests",
    testsIntro: "Every test is automated and reproducible: the same page gives the same result.",
    colTest: "Test",
    colWhat: "What it does",
    tests: [
      { name: "WCAG rules", what: "axe-core checks the WCAG 2.0, 2.1 and 2.2 rules (levels A and AA) plus best practices.", wcag: "Several" },
      { name: "Keyboard only", what: "Presses Tab up to 70 times and records every stop: whether focus is visible, the order, and which buttons or links can't be reached.", wcag: "2.1.1, 2.4.3, 2.4.7" },
      { name: "Screen reader", what: "Reads the browser's accessibility tree in order, the way a screen reader would announce it: names, roles, headings and regions.", wcag: "1.1.1, 1.3.1, 4.1.2" },
      { name: "Vision", what: "Shows the page with blurred vision and four kinds of color blindness (deuteranopia, protanopia, tritanopia and achromatopsia), and measures contrast.", wcag: "1.4.1, 1.4.3" },
      { name: "400% zoom", what: "Loads the page 320 px wide (what someone at 400% zoom sees) and looks for content that spills over or gets cut off.", wcag: "1.4.10" },
      { name: "Text spacing", what: "Adds line height and spacing between letters and words, and looks for text that gets cut off.", wcag: "1.4.12" },
      { name: "Motor", what: "Measures every button and link: under 24 px without space around it can't be tapped with a tremor; 44 px is recommended.", wcag: "2.5.8" },
      { name: "Easy reading", what: "Measures how easy the text is to read: Flesch Reading Ease in English and the Szigriszt-Pazos index (INFLESZ scale) in Spanish.", wcag: "3.1.5" },
    ],
    scoreTitle: "How the score is computed",
    score: [
      "Each kind of barrier subtracts points by severity. If it affects many elements it subtracts a bit more, up to double.",
      "AAA criteria and best practices count half: they're desirable but not required.",
      "The total is smoothed with a curve: score = 100 × e^(−penalty ÷ 75). A site with many problems doesn't drop to 0 at once, and every fix shows.",
    ],
    weights: [
      ["Critical", "14"],
      ["Serious", "8"],
      ["Moderate", "3.5"],
      ["Minor", "1"],
    ],
    grades: "Grades: A from 90, B from 75, C from 60, D from 40 and F below.",
    aiTitle: "What the AI does (and doesn't)",
    ai: [
      "With AI on, a Claude agent walks the page with the keyboard and the screen reader, tries to finish a task as a person would, explains every barrier in plain words and proposes the code to fix it.",
      "The score never comes from the AI: only from the automated tests. The AI can't raise or lower anyone's grade.",
      "Without AI, Rampa works the same in “rules mode”, with hand-written explanations for every barrier.",
    ],
    afterTitle: "The “after” is verified",
    after: [
      "The fixes Rampa proposes are applied to the real page, inside the browser, and measured again with the same tests. The “with fixes” score comes from that second measurement, not from an estimate.",
    ],
    indexTitle: "The public index",
    index: [
      "Every site in the index is audited the same way: only the home page, without logging in, with the same tests and without AI in the score.",
      "Every score links to its full report with the audit date, so anyone can check it.",
      "Rampa identifies itself when it visits: its browser includes “Rampa/1.0” and a link to this project in the User-Agent.",
    ],
    limitsTitle: "What it can't see",
    limits: [
      "Automated tests find only part of the barriers. They can't tell whether alt text describes the image well, whether a video's captions are right or whether a form makes sense.",
      "Rampa checks the page as it loads. What appears after logging in or after several steps may not be covered.",
      "A good score doesn't guarantee an accessible site. Nothing replaces testing with disabled people.",
    ],
    reproTitle: "Check it yourself",
    repro: "Rampa is open source. You can run exactly the same tests on your computer or on every pull request with the command line or the GitHub Action.",
  },
};

export function MethodologyPage() {
  const { lang } = useI18n();
  const x = METHOD[lang];
  return (
    <Page icon={<BookOpenCheck size={16} aria-hidden="true" />} kicker={x.kicker} title={x.title} intro={x.intro}>
      <Section id="m-tests" title={x.testsTitle}>
        <p>{x.testsIntro}</p>
        <div role="region" tabIndex={0} aria-labelledby="m-tests" className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="border-b border-white/10 text-xs uppercase tracking-wide text-mist-400">
              <tr>
                <th scope="col" className="py-2 pr-4 font-semibold">{x.colTest}</th>
                <th scope="col" className="py-2 pr-4 font-semibold">{x.colWhat}</th>
                <th scope="col" className="py-2 font-semibold">WCAG</th>
              </tr>
            </thead>
            <tbody>
              {x.tests.map((t) => (
                <tr key={t.name} className="border-t border-white/5 align-top">
                  <th scope="row" className="py-3 pr-4 font-semibold text-mist-100">{t.name}</th>
                  <td className="py-3 pr-4 text-mist-200">{t.what}</td>
                  <td className="whitespace-nowrap py-3 tabular-nums text-mist-300">{t.wcag}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="m-score" title={x.scoreTitle}>
        {x.score.map((p) => (
          <p key={p}>{p}</p>
        ))}
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {x.weights.map(([k, v]) => (
            <div key={k} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <dt className="text-sm text-mist-300">{k}</dt>
              <dd className="font-display text-2xl font-semibold text-mist-100">{v}</dd>
            </div>
          ))}
        </dl>
        <p>{x.grades}</p>
      </Section>

      <Section id="m-ai" title={x.aiTitle}>
        {x.ai.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </Section>

      <Section id="m-after" title={x.afterTitle}>
        {x.after.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </Section>

      <Section id="m-index" title={x.indexTitle}>
        <ul className="list-disc space-y-2 pl-5">
          {x.index.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </Section>

      <Section id="m-limits" title={x.limitsTitle}>
        <ul className="list-disc space-y-2 pl-5">
          {x.limits.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </Section>

      <Section id="m-repro" title={x.reproTitle}>
        <p>
          {x.repro}{" "}
          <a href={REPO} className="text-lime-300 underline underline-offset-4 hover:text-lime-200">
            github.com/Pedros178/rampa
          </a>
        </p>
      </Section>
    </Page>
  );
}

const PRIVACY = {
  es: {
    kicker: "Privacidad",
    title: "Tus datos en Rampa",
    intro: "Rampa no tiene cuentas, cookies, analítica ni rastreadores. Esto es todo lo que guarda y por cuánto tiempo.",
    keepTitle: "Qué se guarda",
    keep: (days: number) => [
      "De cada auditoría: la dirección auditada, capturas de pantalla de la página y los resultados de las pruebas.",
      days > 0
        ? `Los informes se borran solos a los ${days} días. Los que forman parte del índice público se conservan mientras sigan en él.`
        : "En este servidor los informes no se borran solos.",
    ],
    whoTitle: "Quién puede verlo",
    who: [
      "Cualquier persona con el enlace del informe. Los enlaces no se pueden adivinar, no aparecen en ningún listado y se piden a los buscadores que no los indexen.",
      "Por eso no audites páginas con datos personales visibles. Rampa nunca inicia sesión, pero una página pública también puede mostrar datos.",
    ],
    notTitle: "Qué no se guarda",
    not: [
      "Tu dirección IP solo se usa en memoria para aplicar los límites diarios y no se escribe en disco. El proveedor donde está alojado Rampa puede registrar accesos según su propia política.",
      "En tu navegador (almacenamiento local) se guardan el idioma que eliges, la lista de tus informes recientes y la llave para borrar los que creaste. Nada de eso sale de tu navegador: la lista se quita con «Borrar historial» y todo, borrando los datos del sitio en tu navegador.",
    ],
    aiTitle: "La IA",
    ai: [
      "Si la auditoría usa la IA, el contenido de la página (texto, estructura y capturas) se envía a la API de Anthropic para que Claude la analice. Según las condiciones comerciales de Anthropic, lo que se envía por su API no se usa para entrenar modelos.",
      "En modo reglas no se envía nada a ningún servicio externo.",
    ],
    sitesTitle: "Si Rampa visitó tu sitio",
    sites: "Rampa se identifica con «Rampa/1.0» en el User-Agent. Visita una sola página por auditoría, no envía formularios ni inicia sesión, y solo hace peticiones de lectura.",
    deleteTitle: "Borrar un informe",
    delete: "Si creaste el informe desde este navegador, al final del informe está el botón «Borrar el informe»: lo elimina del servidor al momento, con sus capturas y su tarjeta. Al crear una auditoría, tu navegador recibe una llave secreta para hacerlo; el servidor solo guarda su huella, así que nadie más puede borrarlo. Si perdiste la llave (otro navegador, datos borrados), abre una solicitud con el enlace del informe.",
    deleteLink: "Abrir una solicitud",
  },
  en: {
    kicker: "Privacy",
    title: "Your data in Rampa",
    intro: "Rampa has no accounts, cookies, analytics or trackers. This is everything it keeps and for how long.",
    keepTitle: "What is kept",
    keep: (days: number) => [
      "For each audit: the audited address, screenshots of the page and the test results.",
      days > 0
        ? `Reports are deleted automatically after ${days} days. Those that are part of the public index are kept while they're in it.`
        : "On this server reports are not deleted automatically.",
    ],
    whoTitle: "Who can see it",
    who: [
      "Anyone with the report link. Links can't be guessed, aren't listed anywhere and search engines are asked not to index them.",
      "So don't audit pages that show personal data. Rampa never logs in, but a public page can show data too.",
    ],
    notTitle: "What isn't kept",
    not: [
      "Your IP address is only used in memory to apply the daily limits and is never written to disk. The provider hosting Rampa may log requests under its own policy.",
      "Your browser (local storage) keeps the language you choose, the list of your recent reports and the key to delete the ones you created. None of that leaves your browser: “Clear history” removes the list, and clearing the site's data in your browser removes everything.",
    ],
    aiTitle: "The AI",
    ai: [
      "If the audit uses AI, the page's content (text, structure and screenshots) is sent to Anthropic's API so Claude can analyze it. Under Anthropic's commercial terms, data sent through its API isn't used to train models.",
      "In rules mode nothing is sent to any outside service.",
    ],
    sitesTitle: "If Rampa visited your site",
    sites: "Rampa identifies itself with “Rampa/1.0” in the User-Agent. It visits one page per audit, doesn't submit forms or log in, and only makes read requests.",
    deleteTitle: "Deleting a report",
    delete: "If you created the report from this browser, the “Delete report” button at the end of the report removes it from the server right away, with its screenshots and card. When you create an audit, your browser receives a secret key for this; the server only keeps its fingerprint, so nobody else can delete it. If you lost the key (another browser, cleared data), open a request with the report link.",
    deleteLink: "Open a request",
  },
};

export function PrivacyPage() {
  const { lang } = useI18n();
  const x = PRIVACY[lang];
  const [days, setDays] = useState<number | null>(null);
  useEffect(() => {
    api
      .config()
      .then((c) => setDays(c.retentionDays))
      .catch(() => setDays(null));
  }, []);
  return (
    <Page icon={<ShieldCheck size={16} aria-hidden="true" />} kicker={x.kicker} title={x.title} intro={x.intro}>
      <Section id="p-keep" title={x.keepTitle}>
        {x.keep(days ?? 30).map((p) => (
          <p key={p}>{p}</p>
        ))}
      </Section>
      <Section id="p-who" title={x.whoTitle}>
        {x.who.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </Section>
      <Section id="p-not" title={x.notTitle}>
        {x.not.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </Section>
      <Section id="p-ai" title={x.aiTitle}>
        {x.ai.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </Section>
      <Section id="p-sites" title={x.sitesTitle}>
        <p>{x.sites}</p>
      </Section>
      <Section id="p-delete" title={x.deleteTitle}>
        <p>
          {x.delete}{" "}
          <a href={`${REPO}/issues/new`} className="text-lime-300 underline underline-offset-4 hover:text-lime-200">
            {x.deleteLink}
          </a>
        </p>
        <p>
          <Link href="/metodologia" className="text-lime-300 underline underline-offset-4 hover:text-lime-200">
            {lang === "es" ? "Cómo mide Rampa" : "How Rampa measures"}
          </Link>
        </p>
      </Section>
    </Page>
  );
}
