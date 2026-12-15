import { Languages } from "lucide-react";
import { Logo } from "./components/Logo";
import { useI18n } from "./lib/i18n";
import { Link, usePath } from "./lib/router";
import { AuditPage } from "./pages/AuditPage";
import { Home } from "./pages/Home";
import { IndexList, IndexSetPage } from "./pages/IndexPage";

export function App() {
  const path = usePath();
  const { t, lang, setLang } = useI18n();
  const auditMatch = path.match(/^\/a\/([A-Za-z0-9_-]{8,32})\/?$/);
  const indexMatch = path.match(/^\/indice\/([a-z0-9-]{2,40})\/?$/);
  const isIndex = /^\/indice\/?$/.test(path);

  return (
    <div className="relative min-h-screen overflow-x-clip">
      <a href="#main" className="sr-only-focusable z-50 rounded-lg bg-lime-400 px-4 py-2 font-semibold text-ink-950">
        {t.skip}
      </a>
      <header className="no-print relative z-10 mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5 rounded-lg" aria-label="Rampa">
          <Logo />
        </Link>
        <nav aria-label={lang === "es" ? "Principal" : "Main"} className="flex items-center gap-1 text-sm text-mist-300 sm:gap-2">
          <a href="/#como-funciona" className="hidden rounded-lg px-3 py-2 hover:text-mist-100 sm:block">
            {t.navHow}
          </a>
          <Link href="/indice" className="rounded-lg px-3 py-2 hover:text-mist-100" aria-current={isIndex || indexMatch ? "page" : undefined}>
            {t.navIndex}
          </Link>
          <button
            type="button"
            onClick={() => setLang(lang === "es" ? "en" : "es")}
            className="flex items-center gap-1.5 rounded-lg px-3 py-2 hover:bg-white/5 hover:text-mist-100"
            lang={lang === "es" ? "en" : "es"}
          >
            <Languages size={16} aria-hidden="true" />
            {/* El nombre accesible empieza por el texto visible (WCAG 2.5.3, control por voz). */}
            {t.langSwitch}
            <span className="sr-only"> ({t.langSwitchLabel})</span>
          </button>
        </nav>
      </header>
      <main id="main" tabIndex={-1} className="relative z-0 outline-none">
        {auditMatch ? (
          <AuditPage id={auditMatch[1]} key={auditMatch[1]} />
        ) : indexMatch ? (
          <IndexSetPage id={indexMatch[1]} key={indexMatch[1]} />
        ) : isIndex ? (
          <IndexList />
        ) : (
          <Home />
        )}
      </main>
      <footer className="no-print mx-auto max-w-7xl px-5 pb-10 pt-16 text-sm text-mist-400 sm:px-8">
        <div className="flex flex-col gap-3 border-t border-white/10 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p>{t.footer}</p>
          <p className="font-display text-mist-300">rampa · 2026</p>
        </div>
      </footer>
    </div>
  );
}
