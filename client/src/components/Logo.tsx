export function Logo({ size = 30 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <rect width="64" height="64" rx="16" fill="#151922" />
        <path d="M12 48h40L12 26z" fill="#c6f36b" />
        <circle cx="44" cy="20" r="6" fill="#a78bfa" />
      </svg>
      <span className="font-display text-xl font-semibold tracking-tight text-mist-100">rampa</span>
    </span>
  );
}
