// Tokens de diseño de las tres propuestas (única fuente de verdad: los usa la página para generar las variables CSS
// y los usa contrast.test.mjs para verificar WCAG AA). Paleta orientativa del encargo ajustada para contraste.
// Regla: los colores pastel (melocotón, salvia, miel) son RELLENOS; el texto sobre ellos es carbón. El texto de color usa las variantes «-ink».
export const TOKENS = {
  A: { // Minimalista y cálida
    sky: "#A9D4F5", skySoft: "#E1F0FC", lilac: "#CDBBF2", lilacSoft: "#EEE7FB", rose: "#F7B6C8", roseSoft: "#FDE4EB", mint: "#A8E6CF",
    bg: "#FCF9F4", surface: "#FFFFFF", surface2: "#F5EEE3", ink: "#292E2C", ink2: "#454C48", mute: "#5F6863", line: "#E8DFD1",
    primary: "#FFA877", onPrimary: "#292E2C", primaryInk: "#94451A",
    sage: "#A6D8B0", sageSoft: "#DFF3E2", sageInk: "#2B5841",
    honey: "#FFD966", honeySoft: "#FFF1BF", honeyInk: "#6B4F00",
    peach: "#FFA877", peachSoft: "#FFE3D3",
    danger: "#A93A28", dangerSoft: "#F8DFD8",
    verified: "#2B5841", onVerified: "#FFFFFF", focus: "#292E2C", map: "#EEE9DD",
  },
  B: { // Moderna y tecnológica
    sky: "#9CCBF2", skySoft: "#DCEDFA", lilac: "#C7B5F2", lilacSoft: "#ECE5FA", rose: "#F5B0C4", roseSoft: "#FBE0E8", mint: "#BDF0A0",
    bg: "#F8F6F0", surface: "#FFFFFF", surface2: "#EFEDE4", ink: "#232927", ink2: "#414A46", mute: "#5C6661", line: "#DAD9CE",
    primary: "#292E2C", onPrimary: "#FCF9F4", primaryInk: "#26503B",
    sage: "#B9CDB9", sageSoft: "#E1EBE0", sageInk: "#26503B",
    honey: "#F5D98E", honeySoft: "#FAEFCB", honeyInk: "#6B4F00",
    peach: "#F4B68C", peachSoft: "#FADFCF",
    danger: "#A93A28", dangerSoft: "#F6DDD6",
    verified: "#26503B", onVerified: "#FFFFFF", focus: "#292E2C", map: "#E9ECE3",
  },
  C: { // Premium y gastronómica
    sky: "#B5D3EC", skySoft: "#E3EEF7", lilac: "#D3C3EC", lilacSoft: "#EFE9F8", rose: "#F0BBC3", roseSoft: "#F9E4E7", mint: "#BCDDBD",
    bg: "#F9F4EA", surface: "#FFFEFB", surface2: "#F1E9DB", ink: "#26302B", ink2: "#46504A", mute: "#626B64", line: "#E3D8C6",
    primary: "#2E4A3B", onPrimary: "#FCF9F4", primaryInk: "#2E4A3B",
    sage: "#B9CDB9", sageSoft: "#E3ECE1", sageInk: "#2E4A3B",
    honey: "#F5D98E", honeySoft: "#F8ECC8", honeyInk: "#6B4F00",
    peach: "#F4B68C", peachSoft: "#F9E0CF",
    danger: "#A93A28", dangerSoft: "#F5DDD5",
    verified: "#2E4A3B", onVerified: "#FFFFFF", focus: "#2E4A3B", map: "#EBE5D8",
  },
};
export const cssVars = t => Object.entries(t).map(([k, v]) => `--${k.replace(/[A-Z]/g, m => "-" + m.toLowerCase())}:${v}`).join(";");
