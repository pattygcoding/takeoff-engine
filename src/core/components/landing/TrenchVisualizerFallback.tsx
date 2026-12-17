import { formatDimensionValue, type SanitizedTrenchDimensions } from './trenchVisualizerGeometry';

export interface TrenchVisualizerFallbackLabels {
  fallbackBadge: string;
  fallbackHeading: string;
  fallbackNotice: string;
  contextLostNotice: string;
  retryLabel: string;
  cutDepth: string;
  trenchWidth: string;
  pipeDiameter: string;
  pipeRunLength: string;
  bedding: string;
  pvcPipe: string;
  netBackfill: string;
  nativeEarth: string;
}

export interface TrenchVisualizerFallbackProps {
  dimensions: SanitizedTrenchDimensions;
  reason: 'unsupported' | 'error' | 'context-lost';
  onRetry?: () => void;
  labels: TrenchVisualizerFallbackLabels;
}

function SchematicCrossSection({
  dimensions,
  widthText,
  depthText,
}: Readonly<{ dimensions: SanitizedTrenchDimensions; widthText: string; depthText: string }>) {
  const clampedRatio = Math.min(
    1.8,
    Math.max(0.55, (dimensions.trenchWidthFt || 1) / Math.max(0.5, dimensions.cutDepthFt || 1)),
  );
  const cavityW = Math.round(92 * Math.min(1.45, Math.max(0.75, clampedRatio)));
  const cavityH = 112;
  const cavityX = Math.round((320 - cavityW) / 2);
  const cavityY = 34;
  const beddingH = 22;
  const pipeDiaPx = Math.round(
    Math.min(
      cavityW * 0.56,
      Math.max(16, (dimensions.pipeDiameterIn / 12 / Math.max(1, dimensions.trenchWidthFt || 1)) * cavityW),
    ),
  );
  const pipeR = Math.max(8, Math.round(pipeDiaPx / 2));
  const pipeCy = cavityY + cavityH - beddingH - pipeR - 2;
  const backfillH = Math.max(12, pipeCy - pipeR - cavityY - 4);
  const dimX = cavityX + cavityW + 14;

  return (
    <svg viewBox="0 0 320 184" className="h-44 w-full max-w-[340px]" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="trench-fallback-grid" width="16" height="16" patternUnits="userSpaceOnUse">
          <path d="M 16 0 L 0 0 0 16" fill="none" stroke="#1E293B" strokeWidth="0.75" />
        </pattern>
      </defs>
      <rect x="0" y="0" width="320" height="184" fill="url(#trench-fallback-grid)" />
      <path
        d={`M 24 ${cavityY} H ${cavityX} V ${cavityY + cavityH} H ${cavityX + cavityW} V ${cavityY} H 296 V 172 H 24 Z`}
        fill="#172033"
        stroke="#2563EB"
        strokeWidth="1.5"
      />
      <rect
        x={cavityX + 2}
        y={cavityY + 2}
        width={cavityW - 4}
        height={backfillH}
        fill="#475569"
        fillOpacity="0.58"
        stroke="#94A3B8"
        strokeWidth="1"
      />
      <rect
        x={cavityX + 2}
        y={cavityY + cavityH - beddingH}
        width={cavityW - 4}
        height={beddingH - 1}
        fill="#85755C"
        fillOpacity="0.88"
        stroke="#C7B89E"
        strokeWidth="1"
      />
      {dimensions.pipeDiameterIn > 0 && (
        <g>
          <circle cx="160" cy={pipeCy} r={pipeR} fill="#E2E8F0" stroke="#2563EB" strokeWidth="1.5" />
          <circle cx="160" cy={pipeCy} r={Math.max(3, pipeR - 4)} fill="#0B0F19" stroke="#94A3B8" strokeWidth="0.75" />
        </g>
      )}
      <line x1={cavityX} y1="18" x2={cavityX + cavityW} y2="18" stroke="#60A5FA" strokeWidth="1" />
      <line x1={cavityX} y1="14" x2={cavityX} y2="24" stroke="#60A5FA" strokeWidth="1" />
      <line x1={cavityX + cavityW} y1="14" x2={cavityX + cavityW} y2="24" stroke="#60A5FA" strokeWidth="1" />
      <text x="160" y="13" textAnchor="middle" fill="#E5E7EB" fontSize="10" fontFamily="'IBM Plex Mono', monospace">
        W: {widthText}
      </text>
      <line x1={dimX} y1={cavityY} x2={dimX} y2={cavityY + cavityH} stroke="#60A5FA" strokeWidth="1" />
      <line x1={dimX - 4} y1={cavityY} x2={dimX + 4} y2={cavityY} stroke="#60A5FA" strokeWidth="1" />
      <line x1={dimX - 4} y1={cavityY + cavityH} x2={dimX + 4} y2={cavityY + cavityH} stroke="#60A5FA" strokeWidth="1" />
      <text x={dimX + 8} y={cavityY + cavityH / 2 + 3} fill="#E5E7EB" fontSize="10" fontFamily="'IBM Plex Mono', monospace">
        D: {depthText}
      </text>
    </svg>
  );
}

/**
 * Clean 2D CAD cross-section fallback rendered when WebGL is unavailable,
 * fails to initialize, or loses its GPU context.
 */
export default function TrenchVisualizerFallback({
  dimensions,
  reason,
  onRetry,
  labels,
}: Readonly<TrenchVisualizerFallbackProps>) {
  const depthText = `${formatDimensionValue(dimensions.cutDepthFt, 1)} FT`;
  const widthText = `${formatDimensionValue(dimensions.trenchWidthFt, 1)} FT`;
  const diameterText = `${formatDimensionValue(dimensions.pipeDiameterIn, 1)}"`;
  const runText = `${formatDimensionValue(dimensions.pipeRunLengthFt, 0)} LF`;
  const noticeText = reason === 'context-lost' ? labels.contextLostNotice : labels.fallbackNotice;

  const dimensionCards = [
    { key: 'depth', label: labels.cutDepth, value: depthText },
    { key: 'width', label: labels.trenchWidth, value: widthText },
    { key: 'diameter', label: labels.pipeDiameter, value: diameterText },
    { key: 'run', label: labels.pipeRunLength, value: runText },
  ];

  return (
    <div className="flex h-full min-h-[340px] flex-col justify-between bg-[#0B0F19] p-4 sm:p-5 text-[#E5E7EB]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A3446] pb-3">
        <span className="inline-flex items-center border border-[#2563EB] bg-[#14213D] px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#93C5FD]">
          {labels.fallbackBadge}
        </span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[44px] min-w-[44px] border border-[#64748B] bg-[#111827] px-3 py-2 font-mono text-xs font-semibold uppercase tracking-[0.05em] text-[#F3F4F6] hover:border-[#93C5FD] hover:bg-[#1E3A8A] focus-visible:outline-3 focus-visible:outline-white focus-visible:outline-offset-2"
          >
            {labels.retryLabel}
          </button>
        )}
      </div>

      <div className="my-3 flex flex-1 flex-col items-center justify-center gap-3">
        <SchematicCrossSection dimensions={dimensions} widthText={widthText} depthText={depthText} />
        <div className="max-w-md text-center">
          <p className="text-sm font-semibold text-[#F3F4F6]">{labels.fallbackHeading}</p>
          <p className="mt-1 text-xs text-[#CBD5E1]">{noticeText}</p>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-2 border-t border-[#2A3446] pt-3 sm:grid-cols-4">
        {dimensionCards.map((item) => (
          <div key={item.key} className="border border-[#2A3446] bg-[#111827] px-2.5 py-2">
            <dt className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#CBD5E1]">{item.label}</dt>
            <dd className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-white">{item.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
