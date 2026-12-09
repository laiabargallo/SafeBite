// Iconos de línea propios (24x24, trazo 1.8). Sin emojis: así el aspecto es el mismo en todos los dispositivos.
const P: Record<string, string> = {
  locate: "M12 3v3m0 12v3M3 12h3m12 0h3M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4.2-4.2",
  plus: "M12 5v14M5 12h14",
  shield: "M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3zm-3 9 2.2 2.2L15.5 9.8",
  check: "m5 12.5 4.2 4.2L19 7",
  alert: "M12 4 3 20h18L12 4zm0 6v4m0 3h.01",
  camera: "M4 8h3l1.5-2h7L17 8h3v11H4V8zm8 2.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
  close: "M6 6l12 12M18 6 6 18",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  map: "M9 4 3 6.5v13L9 17l6 3 6-2.5v-13L15 7 9 4zm0 0v13m6-10v13",
  external: "M14 4h6v6m0-6-9 9M18 14v5H5V6h5",
  info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 8v5m0-8.5h.01",
  copy: "M8 8h11v12H8V8zM5 16V4h11",
  star: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9 6.8 19.7l1-5.9L3.5 9.7l5.9-.8L12 3.5z",
  pin: "M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  chevron: "m9 6 6 6-6 6",
};

export function Icon({ name, size = 18, className }: { name: keyof typeof P; size?: number; className?: string }) {
  return (
    <svg className={"ic" + (className ? " " + className : "")} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name]} />
    </svg>
  );
}

/** Marca provisional de SafeBite: una chincheta de mapa con un check (lugar seguro). */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs><linearGradient id="sbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFD86B" /><stop offset="1" stopColor="#FFA04D" /></linearGradient></defs>
      <path fill="url(#sbg)" d="M16 2.5C9.6 2.5 4.5 7.6 4.5 13.9c0 7.7 11.5 15.6 11.5 15.6s11.5-7.9 11.5-15.6C27.5 7.6 22.4 2.5 16 2.5z" />
      <path d="M10.8 14.2l3.7 3.7 6.8-7.3" stroke="#2b2118" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
