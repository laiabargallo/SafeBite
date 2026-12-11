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
  heart: "M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 9c0-3.9 3.1-7 7-7s7 3.1 7 7",
  sliders: "M4 7h9m4 0h3M4 17h3m4 0h9M15 4v6M9 14v6",
};

export function Icon({ name, size = 18, className }: { name: keyof typeof P; size?: number; className?: string }) {
  return (
    <svg className={"ic" + (className ? " " + className : "")} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name]} />
    </svg>
  );
}

/** Marca GluHere: la «g» en un sello verde con la insignia de verificado. Lleva sus propios colores. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="logo">
      <rect x="2" y="2" width="60" height="60" rx="18" fill="#1D4A38"/><path transform="translate(11.00 43) scale(0.056 -0.056)" fill="#fff" d="M275 -185Q187 -185 130.5 -171.5Q74 -158 48.0 -131.5Q22 -105 22 -67Q22 -21 58.5 8.0Q95 37 166 41V62Q111 62 81.5 73.0Q52 84 52 114Q52 142 81.0 165.0Q110 188 177 201V222Q116 227 80.0 262.5Q44 298 44 356Q44 405 72.0 445.5Q100 486 156.0 510.5Q212 535 296 535H570V414L403 436V412Q468 403 496.0 382.0Q524 361 524 323Q524 283 496.5 252.0Q469 221 419.0 203.5Q369 186 300 186Q288 186 273.5 187.0Q259 188 220 192Q204 178 195.0 168.5Q186 159 186 151Q186 145 191.0 141.0Q196 137 205.5 135.5Q215 134 226 134H387Q407 134 439.5 131.5Q472 129 504.5 116.0Q537 103 559.5 74.0Q582 45 582 -9Q582 -68 549.0 -107.5Q516 -147 448.0 -166.0Q380 -185 275 -185ZM296 -57Q354 -57 386.0 -51.0Q418 -45 430.5 -32.0Q443 -19 443 0Q443 18 436.0 28.5Q429 39 418.0 43.0Q407 47 395.5 48.0Q384 49 376 49H247Q210 49 192.5 31.5Q175 14 175 -9Q175 -28 187.0 -38.5Q199 -49 225.5 -53.0Q252 -57 296 -57ZM289 266Q332 266 353.5 289.0Q375 312 375 347Q375 385 353.0 409.5Q331 434 290 434Q249 434 226.0 409.5Q203 385 203 347Q203 324 213.0 305.5Q223 287 242.0 276.5Q261 266 289 266Z"/><circle cx="47" cy="18" r="10.5" fill="#8CC9A3"/><path d="M41.800 18l3.800 3.800L52.800 14" fill="none" stroke="#1D4A38" strokeWidth="3.360" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}
