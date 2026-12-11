// Colores y letra de la marca del restaurante -> variables CSS. Lo usan la carta y el panel (vista previa).
window.rmbTheme = function rmbTheme(s) {
  const hex = v => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : null);
  const lum = h => {
    const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const brand = hex(s.brandColor) || '#6d28d9';
  const bg = hex(s.backgroundColor) || '#ffffff';
  const dark = lum(bg) < 0.35;
  const text = dark ? '#f5f3fa' : '#14121a';
  const mix = (a, pct, b) => `color-mix(in srgb, ${a} ${pct}%, ${b})`;
  const fonts = {
    moderna: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    clasica: 'Georgia, "Iowan Old Style", "Palatino Linotype", Palatino, "Times New Roman", serif',
    redondeada: 'ui-rounded, "SF Pro Rounded", "Nunito", "Varela Round", "Trebuchet MS", system-ui, sans-serif',
  };
  return {
    '--brand': brand,
    '--on-brand': lum(brand) > 0.45 ? '#15121c' : '#ffffff',
    '--accent': hex(s.accentColor) || mix(brand, 70, dark ? 'white' : 'black'),
    '--bg': bg,
    '--panel': mix(text, dark ? 6 : 4, bg),
    '--panel-2': mix(text, dark ? 10 : 8, bg),
    '--line': mix(text, dark ? 18 : 16, bg),
    '--text': text,
    '--muted': mix(text, dark ? 72 : 70, bg),
    '--danger': dark ? '#f87171' : '#b91c1c',
    '--ok': dark ? '#4ade80' : '#15803d',
    '--font': fonts[s.fontStyle] || fonts.moderna,
    'color-scheme': dark ? 'dark' : 'light',
  };
};
