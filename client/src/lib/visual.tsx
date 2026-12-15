import { Brain, Ear, Eye, Hand, Keyboard, Palette, type LucideIcon } from "lucide-react";
import type { Impact, Persona } from "../../../shared/types";

export const impactColor: Record<Impact, string> = {
  critical: "var(--color-critical)",
  serious: "var(--color-serious)",
  moderate: "var(--color-moderate)",
  minor: "var(--color-minor)",
};

export const personaIcon: Record<Persona, LucideIcon> = {
  screen_reader: Ear,
  keyboard: Keyboard,
  low_vision: Eye,
  color_blind: Palette,
  cognitive: Brain,
  motor: Hand,
};

export function scoreColor(value: number): string {
  if (value >= 90) return "var(--color-ok)";
  if (value >= 75) return "var(--color-lime-400)";
  if (value >= 60) return "var(--color-moderate)";
  if (value >= 40) return "var(--color-serious)";
  return "var(--color-critical)";
}

export const fmtNumber = (n: number, lang: string) => new Intl.NumberFormat(lang).format(n);
