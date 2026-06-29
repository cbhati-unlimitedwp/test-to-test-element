/**
 * Visual similarity proxy between two PNG screenshots (Phase 8e).
 * Grid-averaged RGB comparison; works across different dimensions.
 */

const { PNG } = require("pngjs");

const DEFAULT_GRID = 16;
const STRUCTURAL_GRID = 32;
const MAX_COLOR_DISTANCE = Math.sqrt(3 * 255 * 255);
const COLOR_WEIGHT = 0.55;
const STRUCTURAL_WEIGHT = 0.45;

/** Screenshots smaller than this on either axis are CI placeholders, not design proof. */
const MIN_REAL_SCREENSHOT_DIMENSION = 100;

/**
 * @param {{ width?: number, height?: number }} size
 * @returns {boolean}
 */
function isPlaceholderScreenshotSize(size) {
  const w = Number(size?.width) || 0;
  const h = Number(size?.height) || 0;
  return w < MIN_REAL_SCREENSHOT_DIMENSION || h < MIN_REAL_SCREENSHOT_DIMENSION;
}

/**
 * @param {Buffer} buffer
 * @returns {import('pngjs').PNG}
 */
function readPngBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error("Screenshot buffer is empty.");
  }
  return PNG.sync.read(buffer);
}

/**
 * @param {import('pngjs').PNG} png
 * @param {number} gx
 * @param {number} gy
 * @param {number} gridW
 * @param {number} gridH
 */
function averageCellColor(png, gx, gy, gridW, gridH) {
  const cellW = Math.max(1, Math.floor(png.width / gridW));
  const cellH = Math.max(1, Math.floor(png.height / gridH));
  const x0 = gx * cellW;
  const y0 = gy * cellH;
  const x1 = Math.min(png.width, x0 + cellW);
  const y1 = Math.min(png.height, y0 + cellH);

  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;

  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const idx = (png.width * y + x) << 2;
      const alpha = png.data[idx + 3];
      if (alpha < 16) {
        continue;
      }
      r += png.data[idx];
      g += png.data[idx + 1];
      b += png.data[idx + 2];
      count += 1;
    }
  }

  if (count === 0) {
    return { r: 255, g: 255, b: 255 };
  }

  return { r: r / count, g: g / count, b: b / count };
}

/**
 * @param {{ r: number, g: number, b: number }} a
 * @param {{ r: number, g: number, b: number }} b
 */
function colorDistance(a, b) {
  return Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
}

/**
 * @param {import('pngjs').PNG} figmaPng
 * @param {import('pngjs').PNG} wordpressPng
 * @param {number} gridSize
 */
/**
 * @param {import('pngjs').PNG} png
 * @param {number} gridSize
 * @returns {number[][]}
 */
function luminanceGrid(png, gridSize) {
  const grid = [];
  for (let gy = 0; gy < gridSize; gy += 1) {
    const row = [];
    for (let gx = 0; gx < gridSize; gx += 1) {
      const color = averageCellColor(png, gx, gy, gridSize, gridSize);
      row.push(0.299 * color.r + 0.587 * color.g + 0.114 * color.b);
    }
    grid.push(row);
  }
  return grid;
}

/**
 * Row/column projection similarity (layout structure proxy).
 * @param {number[][]} a
 * @param {number[][]} b
 */
function compareStructuralGrids(a, b) {
  const size = a.length;
  if (size === 0 || b.length !== size) {
    return 0;
  }

  const rowA = [];
  const rowB = [];
  const colA = [];
  const colB = [];

  for (let y = 0; y < size; y += 1) {
    rowA.push(a[y].reduce((s, v) => s + v, 0) / size);
    rowB.push(b[y].reduce((s, v) => s + v, 0) / size);
  }
  for (let x = 0; x < size; x += 1) {
    let sumA = 0;
    let sumB = 0;
    for (let y = 0; y < size; y += 1) {
      sumA += a[y][x];
      sumB += b[y][x];
    }
    colA.push(sumA / size);
    colB.push(sumB / size);
  }

  const rowDelta = meanAbsDelta(rowA, rowB);
  const colDelta = meanAbsDelta(colA, colB);
  const cellDelta = meanGridAbsDelta(a, b);
  const combined = (rowDelta + colDelta + cellDelta) / 3;
  return Math.max(0, Math.min(1, 1 - combined / 85));
}

function meanAbsDelta(arrA, arrB) {
  if (arrA.length === 0) {
    return 255;
  }
  let sum = 0;
  for (let i = 0; i < arrA.length; i += 1) {
    sum += Math.abs(arrA[i] - arrB[i]);
  }
  return sum / arrA.length;
}

function meanGridAbsDelta(a, b) {
  let sum = 0;
  let count = 0;
  for (let y = 0; y < a.length; y += 1) {
    for (let x = 0; x < a[y].length; x += 1) {
      sum += Math.abs(a[y][x] - b[y][x]);
      count += 1;
    }
  }
  return count > 0 ? sum / count : 255;
}

function compareColorGrid(figmaPng, wordpressPng, gridSize = DEFAULT_GRID) {
  let totalDistance = 0;
  let cells = 0;

  for (let gy = 0; gy < gridSize; gy += 1) {
    for (let gx = 0; gx < gridSize; gx += 1) {
      const colorA = averageCellColor(figmaPng, gx, gy, gridSize, gridSize);
      const colorB = averageCellColor(wordpressPng, gx, gy, gridSize, gridSize);
      totalDistance += colorDistance(colorA, colorB);
      cells += 1;
    }
  }

  const meanCellDelta = cells > 0 ? totalDistance / cells : MAX_COLOR_DISTANCE;
  const colorScore = Math.max(0, Math.min(1, 1 - meanCellDelta / (MAX_COLOR_DISTANCE * 0.35)));
  return { colorScore, meanCellDelta };
}

function comparePngImages(figmaPng, wordpressPng, gridSize = DEFAULT_GRID) {
  const { colorScore, meanCellDelta } = compareColorGrid(figmaPng, wordpressPng, gridSize);
  const figmaLum = luminanceGrid(figmaPng, STRUCTURAL_GRID);
  const wpLum = luminanceGrid(wordpressPng, STRUCTURAL_GRID);
  const structuralScore = compareStructuralGrids(figmaLum, wpLum);
  const visualScore = colorScore * COLOR_WEIGHT + structuralScore * STRUCTURAL_WEIGHT;

  return {
    visualScore: roundScore(visualScore),
    colorScore: roundScore(colorScore),
    structuralScore: roundScore(structuralScore),
    meanCellDelta: roundNumber(meanCellDelta, 2),
    gridSize,
    structuralGridSize: STRUCTURAL_GRID,
    figmaSize: { width: figmaPng.width, height: figmaPng.height },
    wordpressSize: { width: wordpressPng.width, height: wordpressPng.height },
  };
}

function roundScore(value) {
  return Math.round(value * 1000) / 1000;
}

function roundNumber(value, digits) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * @param {Buffer | string} figmaInput PNG buffer or base64
 * @param {Buffer | string} wordpressInput PNG buffer or base64
 * @param {{ gridSize?: number, threshold?: number }} [options]
 */
function compareScreenshotBuffers(figmaInput, wordpressInput, options = {}) {
  const figmaBuffer = toBuffer(figmaInput);
  const wordpressBuffer = toBuffer(wordpressInput);
  const gridSize = Number(options.gridSize) > 4 ? Number(options.gridSize) : DEFAULT_GRID;
  const threshold = Number.isFinite(options.threshold) ? options.threshold : 0.8;

  const figmaPng = readPngBuffer(figmaBuffer);
  const wordpressPng = readPngBuffer(wordpressBuffer);
  const comparison = comparePngImages(figmaPng, wordpressPng, gridSize);
  const placeholderScreenshot =
    isPlaceholderScreenshotSize(comparison.figmaSize) ||
    isPlaceholderScreenshotSize(comparison.wordpressSize);
  const meetsScore = comparison.visualScore >= threshold;

  return {
    version: "1.0",
    visualScore: comparison.visualScore,
    passedThreshold: meetsScore && !placeholderScreenshot,
    trustworthyVisualScore: !placeholderScreenshot,
    placeholderScreenshot,
    threshold,
    comparedAt: new Date().toISOString(),
    figmaScreenshot: "figma-screenshot.png",
    wordpressScreenshot: "wordpress-screenshot.png",
    details: comparison,
  };
}

/**
 * @param {Buffer | string} input
 * @returns {Buffer}
 */
function toBuffer(input) {
  if (Buffer.isBuffer(input)) {
    return input;
  }
  if (typeof input === "string") {
    const normalized = input.replace(/^data:image\/\w+;base64,/, "");
    return Buffer.from(normalized, "base64");
  }
  throw new Error("Screenshot input must be a Buffer or base64 string.");
}

module.exports = {
  compareScreenshotBuffers,
  comparePngImages,
  compareStructuralGrids,
  readPngBuffer,
  isPlaceholderScreenshotSize,
  MIN_REAL_SCREENSHOT_DIMENSION,
  DEFAULT_GRID,
  STRUCTURAL_GRID,
  VISUAL_SCORE_THRESHOLD: 0.8,
};
