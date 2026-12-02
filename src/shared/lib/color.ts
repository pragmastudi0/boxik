function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace("#", "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLin = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

export function contrastRatio(hex1: string, hex2: string): number {
  const rgb1 = hexToRgb(hex1);
  const rgb2 = hexToRgb(hex2);
  if (!rgb1 || !rgb2) return 1;
  const l1 = relativeLuminance(rgb1);
  const l2 = relativeLuminance(rgb2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function isNearBrandOrange(hex: string): boolean {
  const rgb = hexToRgb(hex);
  if (!rgb) return false;
  const [r, g, b] = rgb;
  return r > 200 && g >= 55 && g <= 145 && b < 80;
}

export function validateWorkspaceBrandColor(hex: string): {
  valid: boolean;
  reason?: string;
  textColor: "#FFFFFF" | "#101418";
} {
  if (!hexToRgb(hex)) {
    return {
      valid: false,
      reason: "Ingresá un código HEX válido (#RRGGBB).",
      textColor: "#FFFFFF",
    };
  }
  if (isNearBrandOrange(hex)) {
    return {
      valid: false,
      reason:
        "Ese tono es muy cercano al Naranja Señal de Boxik. Elegí otro color (ej. Acero #3A5263).",
      textColor: "#FFFFFF",
    };
  }

  const vsTiza = contrastRatio(hex, "#F5F6F6");
  if (vsTiza < 3.0) {
    return {
      valid: false,
      reason: `Contraste insuficiente contra Tiza (${vsTiza.toFixed(1)}:1). Debe ser al menos 3,0:1.`,
      textColor: "#101418",
    };
  }

  const vsWhite = contrastRatio(hex, "#FFFFFF");
  const vsAsfalto = contrastRatio(hex, "#101418");
  const textColor =
    vsWhite >= 4.5 || vsWhite >= vsAsfalto ? "#FFFFFF" : "#101418";
  return { valid: true, textColor };
}
