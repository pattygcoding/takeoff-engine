/**
 * Pure geometry and scaling math for the 3D X-Ray trench cutaway visualizer.
 *
 * Kept free of Three.js / React runtime imports so the calculations are deterministic,
 * trivially unit-testable in jsdom/node, and never allocate GPU resources on input change.
 */

export interface TrenchVisualizerInput {
  /** Pipe run length in linear feet (LF). */
  pipeRunLength: number;
  /** Average trench cut depth in feet (FT). */
  cutDepth: number;
  /** Trench excavation width in feet (FT). */
  trenchWidth: number;
  /** Pipe nominal outer diameter in inches (IN). */
  pipeDiameter: number;
}

export interface SanitizedTrenchDimensions {
  pipeRunLengthFt: number;
  cutDepthFt: number;
  trenchWidthFt: number;
  pipeDiameterIn: number;
  pipeDiameterFt: number;
  beddingThicknessFt: number;
  /** True when one or more inputs exceeded practical physical proportions and were visually clamped. */
  proportionClamped: boolean;
}

export interface BoxTransform {
  position: [number, number, number];
  scale: [number, number, number];
  visible: boolean;
}

export interface PipeTransform {
  position: [number, number, number];
  radius: number;
  length: number;
  visible: boolean;
}

export interface TrenchCutawayLayout {
  sanitized: SanitizedTrenchDimensions;
  /** Representative normalized cutaway slice dimensions in world scene units. */
  sliceLength: number;
  earthTotalWidth: number;
  earthTotalHeight: number;
  cavityWidth: number;
  cavityDepth: number;
  floorThickness: number;
  wallThickness: number;
  /** Non-overlapping U-shaped cutaway earth segments (zero z-fighting). */
  earthFloor: BoxTransform;
  earthLeftWall: BoxTransform;
  earthRightWall: BoxTransform;
  /** Dynamic internal layers. */
  bedding: BoxTransform;
  pipe: PipeTransform;
  backfill: BoxTransform;
  /** Vertical Y-axis separation offsets when "Explode Layers" is active. */
  explodeOffsets: {
    beddingY: number;
    pipeY: number;
    backfillY: number;
  };
  /** World-space anchor coordinates for crisp CAD axis leader lines. */
  anchors: {
    topY: number;
    trenchFloorY: number;
    earthBottomY: number;
    cavityHalfWidth: number;
    earthHalfWidth: number;
    sliceHalfLength: number;
    pipeCenterY: number;
  };
}

/** Tiny separation between adjacent faces so coplanar polygons never z-fight. */
export const FACE_EPSILON = 0.012;

export const DEFAULT_CAMERA_POSITION: [number, number, number] = [7.2, 5.2, 8.0];
export const DEFAULT_CAMERA_TARGET: [number, number, number] = [0, 0.45, 0];

const MIN_CAVITY_WIDTH = 0.72;
const MAX_CAVITY_WIDTH = 3.4;
const MIN_CAVITY_DEPTH = 0.9;
const MAX_CAVITY_DEPTH = 3.6;
const MIN_SLICE_LENGTH = 3.8;
const MAX_SLICE_LENGTH = 5.4;
const WALL_THICKNESS_MIN = 0.95;
const WALL_THICKNESS_MAX = 1.35;
const FLOOR_THICKNESS = 0.72;

/** Standard 6-inch (0.5 ft) granular bedding cushion baseline for civil utility trenches. */
const NOMINAL_BEDDING_FT = 0.5;

function toFiniteNonNegative(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return value;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function scaleFromFeet(ft: number, minUnits: number, maxUnits: number): number {
  const linear = ft * 0.42;
  if (linear <= maxUnits * 0.72) {
    return clamp(linear, minUnits, maxUnits);
  }
  // Soft asymptotic compression for deep/wide excavations so 12ft vs 25ft remains distinguishable.
  const excess = linear - maxUnits * 0.72;
  const compressed = maxUnits * 0.72 + Math.tanh(excess / 3.5) * (maxUnits * 0.28);
  return clamp(compressed, minUnits, maxUnits);
}

/**
 * Sanitizes raw calculator inputs into finite, non-negative measurements and flags
 * whether visual proportions had to be clamped (e.g., a 36" pipe in a 2 ft trench).
 */
export function sanitizeTrenchInputs(input: TrenchVisualizerInput): SanitizedTrenchDimensions {
  const pipeRunLengthFt = toFiniteNonNegative(input.pipeRunLength);
  const cutDepthFt = toFiniteNonNegative(input.cutDepth);
  const trenchWidthFt = toFiniteNonNegative(input.trenchWidth);
  const pipeDiameterIn = toFiniteNonNegative(input.pipeDiameter);
  const pipeDiameterFt = pipeDiameterIn / 12;

  const beddingThicknessFt = cutDepthFt > 0 ? Math.min(NOMINAL_BEDDING_FT, cutDepthFt * 0.2) : 0;

  const proportionClamped =
    cutDepthFt === 0 ||
    trenchWidthFt === 0 ||
    pipeDiameterIn === 0 ||
    pipeDiameterFt > trenchWidthFt * 0.88 ||
    pipeDiameterFt + beddingThicknessFt > cutDepthFt * 0.92 ||
    cutDepthFt > 20 ||
    trenchWidthFt > 16;

  return {
    pipeRunLengthFt,
    cutDepthFt,
    trenchWidthFt,
    pipeDiameterIn,
    pipeDiameterFt,
    beddingThicknessFt,
    proportionClamped,
  };
}

/**
 * Maps real-world trench dimensions into a balanced, normalized 3D cutaway coordinate system.
 *
 * Coordinate convention:
 * - X: trench width (left-right cross-section)
 * - Y: elevation (vertical; Y = 0 sits at the vertical center of the earth cutaway block)
 * - Z: longitudinal pipe run cutaway slice
 *
 * The earth block is built from three disjoint boxes (bottom floor + left wall + right wall)
 * with explicit `FACE_EPSILON` clearances so no faces share a plane with each other or with
 * the internal bedding/backfill layers.
 */
export function computeTrenchCutawayLayout(input: TrenchVisualizerInput): TrenchCutawayLayout {
  const sanitized = sanitizeTrenchInputs(input);

  const logRunFactor =
    sanitized.pipeRunLengthFt > 0
      ? clamp((Math.log10(Math.max(10, sanitized.pipeRunLengthFt)) - 1) / 3, 0, 1)
      : 0.25;
  const sliceLength = MIN_SLICE_LENGTH + logRunFactor * (MAX_SLICE_LENGTH - MIN_SLICE_LENGTH);

  const effectiveWidthFt = sanitized.trenchWidthFt > 0 ? sanitized.trenchWidthFt : 1;
  const effectiveDepthFt = sanitized.cutDepthFt > 0 ? sanitized.cutDepthFt : 1;

  const cavityWidth = scaleFromFeet(effectiveWidthFt, MIN_CAVITY_WIDTH, MAX_CAVITY_WIDTH);
  const cavityDepth = scaleFromFeet(effectiveDepthFt, MIN_CAVITY_DEPTH, MAX_CAVITY_DEPTH);

  const wallThickness = clamp(cavityWidth * 0.48, WALL_THICKNESS_MIN, WALL_THICKNESS_MAX);
  const floorThickness = FLOOR_THICKNESS;

  const earthTotalWidth = cavityWidth + wallThickness * 2;
  const earthTotalHeight = cavityDepth + floorThickness;

  const earthBottomY = -earthTotalHeight / 2;
  const trenchFloorY = earthBottomY + floorThickness;
  const topY = earthTotalHeight / 2;

  const cavityHalfWidth = cavityWidth / 2;
  const earthHalfWidth = earthTotalWidth / 2;
  const sliceHalfLength = sliceLength / 2;

  const earthFloor: BoxTransform = {
    position: [0, earthBottomY + floorThickness / 2, 0],
    scale: [earthTotalWidth, floorThickness, sliceLength],
    visible: true,
  };

  const wallHeight = Math.max(0.05, cavityDepth - FACE_EPSILON);
  const wallCenterY = trenchFloorY + FACE_EPSILON + wallHeight / 2;
  const wallOffsetX = cavityHalfWidth + wallThickness / 2;

  const earthLeftWall: BoxTransform = {
    position: [-wallOffsetX, wallCenterY, 0],
    scale: [wallThickness, wallHeight, sliceLength],
    visible: true,
  };

  const earthRightWall: BoxTransform = {
    position: [wallOffsetX, wallCenterY, 0],
    scale: [wallThickness, wallHeight, sliceLength],
    visible: true,
  };

  const innerWidth = Math.max(0.1, cavityWidth - FACE_EPSILON * 2);
  const innerLength = Math.max(0.2, sliceLength - FACE_EPSILON * 2);

  const hasCavity = sanitized.cutDepthFt > 0 && sanitized.trenchWidthFt > 0;
  const beddingRatio = hasCavity ? clamp(sanitized.beddingThicknessFt / effectiveDepthFt, 0.08, 0.24) : 0.12;
  const beddingHeight = clamp(cavityDepth * beddingRatio, 0.14, Math.min(0.45, cavityDepth * 0.28));
  const beddingBottomY = trenchFloorY + FACE_EPSILON;
  const beddingTopY = beddingBottomY + beddingHeight;

  const bedding: BoxTransform = {
    position: [0, beddingBottomY + beddingHeight / 2, 0],
    scale: [innerWidth, beddingHeight, innerLength],
    visible: hasCavity,
  };

  const unitsPerFootX = cavityWidth / effectiveWidthFt;
  const unitsPerFootY = cavityDepth / effectiveDepthFt;
  const pipeScaleRef = Math.min(unitsPerFootX, unitsPerFootY);
  const rawPipeDiameterUnits = sanitized.pipeDiameterFt * pipeScaleRef;

  const maxAllowedPipeDiameter = Math.min(
    innerWidth * 0.84,
    Math.max(0.12, (topY - beddingTopY - FACE_EPSILON * 3) * 0.82),
  );
  const minVisiblePipeDiameter = Math.min(0.16, maxAllowedPipeDiameter);
  const pipeDiameterUnits =
    sanitized.pipeDiameterIn > 0
      ? clamp(rawPipeDiameterUnits, minVisiblePipeDiameter, maxAllowedPipeDiameter)
      : 0;
  const pipeRadius = pipeDiameterUnits / 2;
  const pipeLength = sliceLength + 0.22;
  const pipeCenterY = beddingTopY + FACE_EPSILON + pipeRadius;
  const pipeTopY = pipeCenterY + pipeRadius;

  const pipe: PipeTransform = {
    position: [0, pipeCenterY, 0],
    radius: pipeRadius,
    length: pipeLength,
    visible: hasCavity && pipeRadius > 0.01,
  };

  const backfillBottomY = (pipe.visible ? pipeTopY : beddingTopY) + FACE_EPSILON * 1.5;
  const availableBackfillHeight = topY - FACE_EPSILON - backfillBottomY;
  const backfillHeight = Math.max(0, availableBackfillHeight);
  const backfillVisible = hasCavity && backfillHeight > 0.05;

  const backfill: BoxTransform = {
    position: [0, backfillBottomY + backfillHeight / 2, 0],
    scale: [innerWidth, Math.max(0.05, backfillHeight), innerLength],
    visible: backfillVisible,
  };

  const explodeOffsets = {
    beddingY: 0.34,
    pipeY: 0.9 + pipeRadius * 0.25,
    backfillY: 1.56 + pipeRadius * 0.3,
  };

  return {
    sanitized,
    sliceLength,
    earthTotalWidth,
    earthTotalHeight,
    cavityWidth,
    cavityDepth,
    floorThickness,
    wallThickness,
    earthFloor,
    earthLeftWall,
    earthRightWall,
    bedding,
    pipe,
    backfill,
    explodeOffsets,
    anchors: {
      topY,
      trenchFloorY,
      earthBottomY,
      cavityHalfWidth,
      earthHalfWidth,
      sliceHalfLength,
      pipeCenterY,
    },
  };
}

/**
 * Probes whether WebGL is available in the current browser context without leaking a context.
 * Returns false in SSR, jsdom, or browsers with hardware acceleration disabled / blocked.
 */
export function isWebGLAvailable(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ??
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false }) ??
      canvas.getContext('experimental-webgl');
    if (!gl) return false;
    const loseExt = (gl as WebGLRenderingContext).getExtension?.('WEBGL_lose_context');
    loseExt?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/**
 * Formats a measurement for CAD dimension readouts using clean decimals without trailing noise.
 */
export function formatDimensionValue(value: number, maxDecimals = 1): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  });
}
