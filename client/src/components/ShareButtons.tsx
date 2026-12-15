import { Share2 } from "lucide-react";
import { useId } from "react";
import { useI18n } from "../lib/i18n";

/** Enlaces para compartir en redes. Ninguno carga scripts de terceros: son enlaces normales. */
export function shareLinks(url: string, text: string): { name: string; href: string }[] {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(text);
  return [
    { name: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}` },
    { name: "X", href: `https://x.com/intent/post?text=${t}&url=${u}` },
    { name: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${u}` },
    { name: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${u}` },
  ];
}

export function ShareButtons({ url, text, title }: { url: string; text: string; title: string }) {
  const { lang } = useI18n();
  const labelId = useId();
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const label = lang === "es" ? "Compartir" : "Share";
  const on = (name: string) => (lang === "es" ? `Compartir en ${name} (se abre en otra pestaña)` : `Share on ${name} (opens in a new tab)`);

  return (
    <div role="group" aria-labelledby={labelId} className="no-print flex flex-wrap items-center gap-2 text-sm">
      <span id={labelId} className="flex items-center gap-1.5 text-mist-300">
        <Share2 size={15} aria-hidden="true" />
        {label}:
      </span>
      {canShare && (
        <button
          type="button"
          onClick={() => void navigator.share({ title, text, url }).catch(() => undefined)}
          className="rounded-lg border border-white/10 px-2.5 py-1 text-mist-100 hover:bg-white/10"
        >
          {lang === "es" ? "Más opciones…" : "More options…"}
        </button>
      )}
      {shareLinks(url, text).map((s) => (
        <a
          key={s.name}
          href={s.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={on(s.name)}
          className="rounded-lg border border-white/10 px-2.5 py-1 text-mist-100 hover:bg-white/10"
        >
          {s.name}
        </a>
      ))}
    </div>
  );
}
