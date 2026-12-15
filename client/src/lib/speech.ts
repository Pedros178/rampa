import type { Lang } from "../../../shared/types";

export function pickVoice(lang: Lang): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis?.getVoices() ?? [];
  return voices.find((v) => v.lang.toLowerCase().startsWith(lang) && v.localService) ?? voices.find((v) => v.lang.toLowerCase().startsWith(lang)) ?? null;
}

/** Lee un texto en voz alta; si el navegador no tiene voces, llama a onEnd tras un tiempo proporcional. */
export function speak(text: string, lang: Lang, rate: number, onEnd: () => void): () => void {
  const synth = window.speechSynthesis;
  const voice = synth ? pickVoice(lang) : null;
  let timer: number | undefined;
  if (synth && text && (voice || synth.getVoices().length > 0)) {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang === "es" ? "es-ES" : "en-US";
    if (voice) u.voice = voice;
    u.rate = rate * 1.1;
    u.addEventListener("end", onEnd);
    u.addEventListener("error", onEnd);
    synth.cancel();
    synth.speak(u);
  } else {
    timer = window.setTimeout(onEnd, Math.max(900, text.length * 55) / rate);
  }
  return () => {
    window.clearTimeout(timer);
    synth?.cancel();
  };
}
