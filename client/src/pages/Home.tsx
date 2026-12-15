import { ArrowRight, Bot, Ear, Eye, GitPullRequest, Keyboard, ListChecks, LoaderCircle, Route, ShieldCheck, Sparkles, Trophy, Users, WandSparkles } from "lucide-react";
import { useEffect, useId, useState, type FormEvent } from "react";
import type { PublicConfig } from "../../../shared/types";
import { RecentAudits } from "../components/RecentAudits";
import { api } from "../lib/api";
import { keepOwnerToken } from "../lib/history";
import { useI18n } from "../lib/i18n";
import { Link, navigate } from "../lib/router";

export function Home() {
  const { t, lang, fmt } = useI18n();
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [url, setUrl] = useState("");
  const [useAI, setUseAI] = useState(true);
  const [busy, setBusy] = useState<"url" | "demo" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  const errorId = useId();

  useEffect(() => {
    api.config().then(setConfig).catch(() => setConfig(null));
  }, []);

  const start = async (target: string, kind: "url" | "demo") => {
    setError(null);
    setBusy(kind);
    try {
      const res = await api.create({ url: target, lang, useAI: useAI && Boolean(config?.aiEnabled) });
      if (res.notice) sessionStorage.setItem(`rampa.notice.${res.id}`, res.notice);
      keepOwnerToken(res.id, res.deleteToken);
      navigate(`/a/${res.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(null);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!url.trim()) {
      setError(lang === "es" ? "Escribe la dirección de un sitio." : "Type a site address.");
      return;
    }
    void start(url, "url");
  };

  const features = [
    { icon: Keyboard, title: t.feat1Title, body: t.feat1Body },
    { icon: Ear, title: t.feat2Title, body: t.feat2Body },
    { icon: Eye, title: t.feat3Title, body: t.feat3Body },
    { icon: WandSparkles, title: t.feat4Title, body: t.feat4Body },
  ];
  const steps = [
    { icon: ListChecks, title: t.how1Title, body: t.how1Body },
    { icon: Route, title: t.how2Title, body: t.how2Body },
    { icon: Bot, title: t.how3Title, body: t.how3Body },
    { icon: ShieldCheck, title: t.how4Title, body: t.how4Body },
  ];

  return (
    <>
      <section className="relative" aria-labelledby="hero-title">
        <div className="glow pointer-events-none absolute inset-x-0 -top-40 h-[640px]" aria-hidden="true" />
        <div className="bg-grid pointer-events-none absolute inset-x-0 -top-24 h-[560px] [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" aria-hidden="true" />
        <div className="relative mx-auto max-w-4xl px-5 pb-16 pt-10 text-center sm:px-8 sm:pt-20">
          <p className="mx-auto inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5 text-sm text-mist-200">
            <Sparkles size={15} className="text-lime-400" aria-hidden="true" />
            {t.heroKicker}
          </p>
          <h1 id="hero-title" className="mt-6 font-display text-5xl font-semibold leading-[1.02] tracking-tight text-balance sm:text-7xl">
            {t.heroTitle}
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-mist-300 text-pretty">{t.heroSub}</p>

          <form onSubmit={submit} className="mx-auto mt-10 max-w-2xl text-left" noValidate>
            <label htmlFor={inputId} className="mb-2 block text-sm font-medium text-mist-200">
              {t.urlLabel}
            </label>
            <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-ink-850/80 p-2 shadow-2xl shadow-black/40 backdrop-blur sm:flex-row">
              <input
                id={inputId}
                type="text"
                inputMode="url"
                autoComplete="url"
                spellCheck={false}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder={t.urlPlaceholder}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? errorId : undefined}
                className="min-w-0 flex-1 rounded-xl bg-transparent px-4 py-3.5 text-lg text-mist-100 placeholder:text-mist-400 focus-visible:outline-2 focus-visible:outline-offset-0"
              />
              <button
                type="submit"
                disabled={busy !== null}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-lime-400 px-6 py-3.5 text-lg font-semibold text-ink-950 transition hover:bg-lime-300 disabled:opacity-70"
              >
                {busy === "url" ? <LoaderCircle className="animate-spin" size={20} aria-hidden="true" /> : null}
                {busy === "url" ? t.auditing : t.audit}
                {busy !== "url" && <ArrowRight size={20} aria-hidden="true" />}
              </button>
            </div>
            {error && (
              <p id={errorId} role="alert" className="mt-3 rounded-xl border border-critical/40 bg-critical/10 px-4 py-2.5 text-sm text-red-200">
                {error}
              </p>
            )}
            <div className="mt-4 flex flex-col items-start justify-between gap-3 text-sm text-mist-300 sm:flex-row sm:items-center">
              {config?.aiEnabled ? (
                <label className="flex cursor-pointer items-center gap-2.5">
                  <input type="checkbox" checked={useAI} onChange={(e) => setUseAI(e.target.checked)} className="size-4 accent-lime-400" />
                  <span>
                    {t.useAI} <span className="text-mist-400">· {fmt(t.aiOn, { model: config.model ?? "" })}</span>
                  </span>
                </label>
              ) : (
                <p>{config ? t.aiOff : " "}</p>
              )}
              <button
                type="button"
                onClick={() => void start("demo", "demo")}
                disabled={busy !== null}
                className="inline-flex items-center gap-2 rounded-lg px-2 py-1 font-medium text-violet-300 underline decoration-violet-400/40 underline-offset-4 hover:text-violet-300 hover:decoration-violet-300 disabled:opacity-60"
              >
                {busy === "demo" && <LoaderCircle className="animate-spin" size={16} aria-hidden="true" />}
                {t.tryDemo}
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
            {config && <p className="mt-2 text-xs text-mist-400">{fmt(t.limitNote, { ai: config.limits.aiPerDay, rules: config.limits.rulesPerDay })}</p>}
          </form>
        </div>
      </section>

      <RecentAudits />

      <section className="mx-auto max-w-7xl px-5 sm:px-8" aria-label={t.navHow}>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map(({ icon: Icon, title, body }) => (
            <li key={title} className="card p-6">
              <span className="grid size-11 place-items-center rounded-xl bg-lime-400/10 text-lime-400">
                <Icon size={22} aria-hidden="true" />
              </span>
              <h2 className="mt-4 font-display text-lg font-semibold">{title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-mist-300">{body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section id="como-funciona" className="mx-auto mt-24 max-w-7xl scroll-mt-8 px-5 sm:px-8" aria-labelledby="how-title">
        <h2 id="how-title" className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
          {t.howTitle}
        </h2>
        <ol className="mt-8 grid gap-4 md:grid-cols-4">
          {steps.map(({ icon: Icon, title, body }, i) => (
            <li key={title} className="relative card p-6">
              <div className="flex items-center gap-3">
                <span className="font-display text-sm font-semibold text-violet-300">0{i + 1}</span>
                <Icon size={20} className="text-mist-300" aria-hidden="true" />
              </div>
              <h3 className="mt-3 font-display text-lg font-semibold">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-mist-300">{body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto mt-24 max-w-7xl px-5 sm:px-8" aria-labelledby="beyond-title">
        <h2 id="beyond-title" className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
          {t.beyondTitle}
        </h2>
        <ul className="mt-8 grid gap-4 md:grid-cols-3">
          <li className="card p-6">
            <Users size={22} className="text-violet-300" aria-hidden="true" />
            <h3 className="mt-3 font-display text-lg font-semibold">{t.beyondLiveTitle}</h3>
            <p className="mt-2 text-sm leading-relaxed text-mist-300">{t.beyondLiveBody}</p>
          </li>
          <li className="card p-6">
            <GitPullRequest size={22} className="text-violet-300" aria-hidden="true" />
            <h3 className="mt-3 font-display text-lg font-semibold">{t.beyondFixTitle}</h3>
            <p className="mt-2 text-sm leading-relaxed text-mist-300">{t.beyondFixBody}</p>
          </li>
          <li className="card flex flex-col p-6">
            <Trophy size={22} className="text-violet-300" aria-hidden="true" />
            <h3 className="mt-3 font-display text-lg font-semibold">{t.beyondIndexTitle}</h3>
            <p className="mt-2 flex-1 text-sm leading-relaxed text-mist-300">{t.beyondIndexBody}</p>
            <Link href="/indice" className="mt-4 inline-flex w-fit items-center gap-2 rounded-lg text-sm font-semibold text-lime-300 hover:text-lime-200">
              {t.beyondIndexCta} <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </li>
        </ul>
      </section>
    </>
  );
}
