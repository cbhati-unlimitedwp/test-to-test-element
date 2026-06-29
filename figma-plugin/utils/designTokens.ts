const MAX_COLORS = 24;

type TokenWalkNode = {
  styles?: {
    textColor?: string | null;
    backgroundColor?: string | null;
    fontFamily?: string | null;
    fontSize?: number | null;
    fontWeight?: number | null;
    lineHeight?: number | null;
  };
  children?: TokenWalkNode[];
};
const MAX_TYPOGRAPHY = 16;

export interface DesignTokenColor {
  id: string;
  hex: string;
  roles: string[];
}

export interface DesignTokenTypography {
  id: string;
  fontFamily: string;
  fontSize: number;
  fontWeight?: number;
  lineHeight?: number;
}

export interface DesignTokensV1 {
  version: "1.0";
  source?: "payload" | "derived";
  colors: DesignTokenColor[];
  typography: DesignTokenTypography[];
}

function normalizeColor(value: unknown): string | null {
  if (value == null) {
    return null;
  }
  const raw = String(value).trim();
  if (!raw) {
    return null;
  }
  if (/^#[0-9a-f]{3,8}$/i.test(raw)) {
    return raw.toLowerCase();
  }
  if (/^rgba?\(/i.test(raw)) {
    return raw.replace(/\s+/g, "");
  }
  return null;
}

export function collectDesignTokensFromExportedNodes(nodes: TokenWalkNode[]): DesignTokensV1 {
  const colorMap = new Map<string, { hex: string; roles: Set<string>; count: number }>();
  const typoMap = new Map<string, DesignTokenTypography & { count: number }>();

  function walk(list: TokenWalkNode[]) {
    for (const node of list) {
      const styles = node.styles || {};
      const textColor = normalizeColor(styles.textColor);
      if (textColor) {
        const entry = colorMap.get(textColor) || { hex: textColor, roles: new Set<string>(), count: 0 };
        entry.roles.add("text");
        entry.count += 1;
        colorMap.set(textColor, entry);
      }
      const backgroundColor = normalizeColor(styles.backgroundColor);
      if (backgroundColor) {
        const entry = colorMap.get(backgroundColor) || { hex: backgroundColor, roles: new Set<string>(), count: 0 };
        entry.roles.add("background");
        entry.count += 1;
        colorMap.set(backgroundColor, entry);
      }

      const family = String(styles.fontFamily || "").trim();
      const size = Number(styles.fontSize);
      if (family && Number.isFinite(size) && size > 0) {
        const weight = Number(styles.fontWeight);
        const lineHeight = Number(styles.lineHeight);
        const key = [
          family,
          Math.round(size * 100) / 100,
          Number.isFinite(weight) ? weight : "",
          Number.isFinite(lineHeight) ? Math.round(lineHeight * 100) / 100 : "",
        ].join("|");
        const prev = typoMap.get(key);
        if (prev) {
          prev.count += 1;
        } else {
          typoMap.set(key, {
            id: "",
            fontFamily: family,
            fontSize: size,
            ...(Number.isFinite(weight) ? { fontWeight: weight } : {}),
            ...(Number.isFinite(lineHeight) ? { lineHeight } : {}),
            count: 1,
          });
        }
      }

      walk(node.children || []);
    }
  }

  walk(nodes);

  const colors = [...colorMap.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_COLORS)
    .map((entry, index) => ({
      id: `color-${index + 1}`,
      hex: entry.hex,
      roles: [...entry.roles].sort(),
    }));

  const typography = [...typoMap.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_TYPOGRAPHY)
    .map((entry, index) => ({
      id: `type-${index + 1}`,
      fontFamily: entry.fontFamily,
      fontSize: entry.fontSize,
      ...(entry.fontWeight != null ? { fontWeight: entry.fontWeight } : {}),
      ...(entry.lineHeight != null ? { lineHeight: entry.lineHeight } : {}),
    }));

  return { version: "1.0", colors, typography };
}
