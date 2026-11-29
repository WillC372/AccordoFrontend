import { useId } from "react";

/** Símbolo de ACCORDO: dos ondas entrelazadas dentro de un orbital. */
export function AccordoSymbol({ size = 64, title }: { size?: number; title?: string }) {
  const gradient = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      className="accordo-symbol"
    >
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#EAD3A2" />
          <stop offset="0.55" stopColor="#C9A96A" />
          <stop offset="1" stopColor="#8E6C32" />
        </linearGradient>
      </defs>
      <circle cx="256" cy="256" r="176" fill="none" stroke={`url(#${gradient})`} strokeWidth="12" opacity="0.5" />
      <g fill="none" stroke={`url(#${gradient})`} strokeWidth="30" strokeLinecap="round">
        <path d="M104 256 C 168 128, 216 128, 256 256 S 344 384, 408 256" />
        <path d="M104 256 C 168 384, 216 384, 256 256 S 344 128, 408 256" opacity="0.82" />
      </g>
      <circle cx="256" cy="256" r="20" fill="#F2EDE3" />
    </svg>
  );
}
