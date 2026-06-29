/**
 * Full-frame PNG for visual QA (scale 1, matches Figma frame dimensions).
 * Separate from fallback raster exports (@2x) used by the planner.
 */

const FRAME_EXPORT_TYPES = new Set(["FRAME", "GROUP", "COMPONENT", "INSTANCE", "SECTION"]);

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/**
 * Export the primary selection root at 1× for screenshot comparison.
 */
export async function exportPrimaryFrameScreenshot(
  root: SceneNode,
): Promise<{ format: "png"; base64: string; width?: number; height?: number } | undefined> {
  if (!FRAME_EXPORT_TYPES.has(root.type)) {
    return undefined;
  }
  try {
    const bytes = await root.exportAsync({
      format: "PNG",
      constraint: { type: "SCALE", value: 1 },
    });
    if (!bytes || bytes.length < 200) {
      return undefined;
    }
    const base64 = uint8ToBase64(bytes);
    let width: number | undefined;
    let height: number | undefined;
    if ("width" in root && "height" in root) {
      width = Number(root.width);
      height = Number(root.height);
    }
    return { format: "png", base64, width, height };
  } catch {
    return undefined;
  }
}
