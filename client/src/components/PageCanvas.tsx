import { useState, type ReactNode } from "react";

/**
 * Captura de página completa con una capa SVG encima en coordenadas de página
 * (px CSS). Los hijos se dibujan dentro del SVG con esas mismas coordenadas.
 */
export function PageCanvas({
  src,
  alt,
  children,
  className = "",
  onSize,
}: {
  src: string;
  alt: string;
  children?: (size: { width: number; height: number }) => ReactNode;
  className?: string;
  onSize?: (size: { width: number; height: number }) => void;
}) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  return (
    <div className={`relative ${className}`}>
      <img
        src={src}
        alt={alt}
        className="block w-full"
        onLoad={(e) => {
          const s = { width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight };
          setSize(s);
          onSize?.(s);
        }}
      />
      {size && children && (
        <svg className="pointer-events-none absolute inset-0 size-full" viewBox={`0 0 ${size.width} ${size.height}`} aria-hidden="true">
          {children(size)}
        </svg>
      )}
    </div>
  );
}
