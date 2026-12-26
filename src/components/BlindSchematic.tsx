import { getSplitPartMechanismSides } from '../data/catalog';
import { useI18n } from '../i18n/I18nContext';
import type { MechanismSide, ShadeCategory, SplitParts, UnitSystem } from '../types';

interface BlindSchematicProps {
  category: ShadeCategory;
  width: number;
  height: number;
  unitSystem: UnitSystem;
  widthInches: number;
  heightInches: number;
  swatchHex: string;
  withPelmet: boolean;
  mountType: 'Inside Mount' | 'Outside Mount';
  controlSide: 'Left' | 'Right' | 'Motorized';
  mechanismSide?: MechanismSide;
  splitParts?: SplitParts;
}

export function BlindSchematic({
  category,
  width,
  height,
  unitSystem,
  widthInches,
  heightInches,
  swatchHex,
  withPelmet,
  mountType,
  controlSide,
  mechanismSide,
  splitParts = 1,
}: BlindSchematicProps) {
  const { t } = useI18n();
  const safeW = Math.max(12, Math.min(240, widthInches || 48));
  const safeH = Math.max(12, Math.min(180, heightInches || 60));
  const aspect = safeW / safeH;

  // Map proportions into a clean 220x190 viewport box
  const maxBoxW = 190;
  const maxBoxH = 155;
  let drawW = maxBoxW;
  let drawH = drawW / aspect;
  if (drawH > maxBoxH) {
    drawH = maxBoxH;
    drawW = drawH * aspect;
  }
  drawW = Math.max(70, drawW);
  drawH = Math.max(60, drawH);

  const originX = (280 - drawW) / 2;
  const originY = 44;
  const pelmetH = withPelmet ? 18 : 7;

  const altUnit = unitSystem === 'in' ? 'cm' : 'in';
  const altW = unitSystem === 'in' ? (width * 2.54).toFixed(1) : (width / 2.54).toFixed(1);
  const altH = unitSystem === 'in' ? (height * 2.54).toFixed(1) : (height / 2.54).toFixed(1);

  const effectiveSide: MechanismSide =
    mechanismSide ?? (controlSide === 'Left' ? 'Left' : 'Right');
  const partSides = getSplitPartMechanismSides(splitParts, effectiveSide);
  const mountLabel = mountType === 'Inside Mount' ? t.cfgInsideMount : t.cfgOutsideMount;
  const controlLabel =
    partSides.length > 1
      ? `${controlSide === 'Motorized' ? t.cfgMotorised : 'Auto Chain'} (${partSides
          .map((s) => (controlSide === 'Motorized' ? (s === 'Left' ? 'M-L' : 'M-R') : s === 'Left' ? 'L' : 'R'))
          .join('·')})`
      : controlSide === 'Motorized'
        ? `${t.cfgMotorised} (${effectiveSide === 'Left' ? t.qoLeftShort : t.qoRightShort})`
        : effectiveSide === 'Left'
          ? t.cfgLeftChain
          : t.cfgRightChain;

  return (
    <div className="bg-[#F6F7F8] border border-[#E2E5E9] rounded-lg p-4">
      <div className="flex items-center justify-between gap-2 text-xs text-[#525C68] mb-2">
        <span className="font-medium text-[#11161D]">{t.cfgSchematicTitle}</span>
        <span className="font-mono tabular-nums text-right truncate">
          {mountLabel} · {controlLabel}
        </span>
      </div>

      <svg
        viewBox="0 0 280 235"
        className="w-full h-auto max-h-60 select-none"
        role="img"
        aria-label={`${t.cfgSchematicTitle}: ${t.categoryNames[category]}`}
      >
        {/* Architectural wall recess / window frame */}
        <rect
          x={originX - (mountType === 'Outside Mount' ? 6 : 0)}
          y={originY - (mountType === 'Outside Mount' ? 6 : 0)}
          width={drawW + (mountType === 'Outside Mount' ? 12 : 0)}
          height={drawH + (mountType === 'Outside Mount' ? 12 : 0)}
          fill="#FFFFFF"
          stroke="#CBD5E1"
          strokeWidth="1.2"
          strokeDasharray={mountType === 'Outside Mount' ? '4 2' : undefined}
        />

        {/* Window glass background */}
        <rect
          x={originX}
          y={originY}
          width={drawW}
          height={drawH}
          fill="#EDF2F7"
          stroke="#94A3B8"
          strokeWidth="1"
        />

        {/* Fabric / Slat rendering */}
        {(category === 'Roller Ready (With Pelmet)' ||
          category === 'Roller Ready (Without Pelmet)') && (
          <g>
            <rect
              x={originX + 2}
              y={originY + pelmetH}
              width={drawW - 4}
              height={(drawH - pelmetH) * 0.78}
              fill={swatchHex}
              fillOpacity="0.88"
            />
            <rect
              x={originX + 2}
              y={originY + pelmetH + (drawH - pelmetH) * 0.78 - 4}
              width={drawW - 4}
              height="4"
              fill="#1E293B"
            />
          </g>
        )}

        {category === 'Zebra Blind' && (
          <g>
            {Array.from({ length: 7 }).map((_, i) => {
              const bandH = ((drawH - pelmetH) * 0.84) / 7;
              const y = originY + pelmetH + i * bandH;
              return (
                <g key={i}>
                  <rect
                    x={originX + 2}
                    y={y}
                    width={drawW - 4}
                    height={bandH * 0.55}
                    fill={swatchHex}
                    fillOpacity="0.92"
                  />
                  <rect
                    x={originX + 2}
                    y={y + bandH * 0.55}
                    width={drawW - 4}
                    height={bandH * 0.45}
                    fill="#FFFFFF"
                    fillOpacity="0.55"
                  />
                </g>
              );
            })}
          </g>
        )}

        {category === 'Roman Blind' && (
          <g>
            <rect
              x={originX + 2}
              y={originY + pelmetH}
              width={drawW - 4}
              height={(drawH - pelmetH) * 0.8}
              fill={swatchHex}
              fillOpacity="0.9"
            />
            {Array.from({ length: 5 }).map((_, i) => {
              const step = ((drawH - pelmetH) * 0.8) / 5;
              const y = originY + pelmetH + (i + 1) * step;
              return (
                <line
                  key={i}
                  x1={originX + 2}
                  y1={y}
                  x2={originX + drawW - 2}
                  y2={y}
                  stroke="#0F172A"
                  strokeOpacity="0.22"
                  strokeWidth="1"
                />
              );
            })}
          </g>
        )}

        {category === 'Wooden Blind' && (
          <g>
            {Array.from({ length: 11 }).map((_, i) => {
              const step = ((drawH - pelmetH) * 0.86) / 11;
              const y = originY + pelmetH + 3 + i * step;
              return (
                <rect
                  key={i}
                  x={originX + 2}
                  y={y}
                  width={drawW - 4}
                  height={Math.max(3, step * 0.52)}
                  fill={swatchHex}
                />
              );
            })}
          </g>
        )}

        {/* Pelmet Fascia Box vs Open Headrail */}
        {withPelmet ? (
          <g>
            <rect
              x={originX - 2}
              y={originY}
              width={drawW + 4}
              height={pelmetH}
              fill="#1E2631"
              stroke="#11161D"
              strokeWidth="1.2"
            />
            <line
              x1={originX}
              y1={originY + pelmetH - 3}
              x2={originX + drawW}
              y2={originY + pelmetH - 3}
              stroke="#64748B"
              strokeWidth="0.8"
            />
            <text
              x={originX + drawW / 2}
              y={originY + 12}
              textAnchor="middle"
              fontSize="7.5"
              fill="#F8FAFC"
              fontFamily="JetBrains Mono, Noto Sans Gujarati, monospace"
            >
              {t.cfgPelmetBoxSvg}
            </text>
          </g>
        ) : (
          <g>
            <rect
              x={originX}
              y={originY}
              width={drawW}
              height={pelmetH}
              fill="#94A3B8"
              stroke="#475569"
              strokeWidth="1"
            />
            <rect x={originX - 2} y={originY} width="5" height="9" fill="#334155" />
            <rect x={originX + drawW - 3} y={originY} width="5" height="9" fill="#334155" />
          </g>
        )}

        {/* Vertical Split Dividers when Blind is made in 2/3/4 parts */}
        {splitParts > 1 &&
          Array.from({ length: splitParts - 1 }).map((_, idx) => {
            const x = originX + (drawW / splitParts) * (idx + 1);
            return (
              <line
                key={`split-${idx}`}
                x1={x}
                y1={originY + pelmetH}
                x2={x}
                y2={originY + drawH * 0.86}
                stroke="#0F172A"
                strokeWidth="1.5"
                strokeDasharray="3 2"
              />
            );
          })}

        {/* Control chain / motor wire per part */}
        {partSides.map((partSide, partIdx) => {
          const panelW = drawW / partSides.length;
          const panelX = originX + panelW * partIdx;
          const chainOffset = Math.min(7, Math.max(4, panelW * 0.12));
          const wireOffset = Math.min(8, Math.max(4, panelW * 0.14));
          const xPos =
            controlSide !== 'Motorized'
              ? partSide === 'Left'
                ? panelX + chainOffset
                : panelX + panelW - chainOffset
              : partSide === 'Left'
                ? panelX + wireOffset
                : panelX + panelW - wireOffset;
          return controlSide !== 'Motorized' ? (
            <line
              key={`ctrl-${partIdx}`}
              x1={xPos}
              y1={originY + pelmetH}
              x2={xPos}
              y2={originY + drawH * 0.72}
              stroke="#334155"
              strokeWidth="1.2"
              strokeDasharray="2 2"
            />
          ) : (
            <g key={`ctrl-${partIdx}`}>
              <circle cx={xPos} cy={originY + pelmetH / 2} r="3" fill="#1D4ED8" />
              <line
                x1={xPos}
                y1={originY + pelmetH}
                x2={xPos}
                y2={originY + pelmetH + 14}
                stroke="#1D4ED8"
                strokeWidth="1.2"
              />
            </g>
          );
        })}

        {/* Width Dimension Callout (Top) */}
        <line
          x1={originX}
          y1={24}
          x2={originX + drawW}
          y2={24}
          stroke="#1D4ED8"
          strokeWidth="1"
        />
        <line x1={originX} y1={20} x2={originX} y2={28} stroke="#1D4ED8" strokeWidth="1" />
        <line
          x1={originX + drawW}
          y1={20}
          x2={originX + drawW}
          y2={28}
          stroke="#1D4ED8"
          strokeWidth="1"
        />
        <text
          x={originX + drawW / 2}
          y={16}
          textAnchor="middle"
          fontSize="9.5"
          fontWeight="600"
          fill="#1D4ED8"
          fontFamily="JetBrains Mono, monospace"
        >
          W: {width} {unitSystem} ({altW} {altUnit})
        </text>

        {/* Height Dimension Callout (Right) */}
        <line
          x1={originX + drawW + 14}
          y1={originY}
          x2={originX + drawW + 14}
          y2={originY + drawH}
          stroke="#1D4ED8"
          strokeWidth="1"
        />
        <line
          x1={originX + drawW + 10}
          y1={originY}
          x2={originX + drawW + 18}
          y2={originY}
          stroke="#1D4ED8"
          strokeWidth="1"
        />
        <line
          x1={originX + drawW + 10}
          y1={originY + drawH}
          x2={originX + drawW + 18}
          y2={originY + drawH}
          stroke="#1D4ED8"
          strokeWidth="1"
        />
        <text
          x={originX + drawW / 2}
          y={originY + drawH + 20}
          textAnchor="middle"
          fontSize="9.5"
          fontWeight="600"
          fill="#11161D"
          fontFamily="JetBrains Mono, Noto Sans Gujarati, monospace"
        >
          H: {height} {unitSystem} ({altH} {altUnit}) · {((widthInches * heightInches) / 144).toFixed(1)} {t.cfgSqFt}
        </text>
      </svg>
    </div>
  );
}
