"use client";

import { useEffect, useRef, useState } from "react";
import { type Point, niceScale } from "@/lib/pos/dashboard";

export interface Series {
  id: string;
  label: string;
  points: Point[];
  color: string;
  width?: number;
}

export interface TooltipRow {
  label: string;
  value: string;
  color: string;
}

interface Props {
  series: Series[];
  xDomain: [number, number];
  xTicks: { value: number; label: string }[];
  yFormat: (v: number) => string;
  /** Titik x yang bisa di-hover (jam atau hari). */
  hoverXs: number[];
  tooltip: (x: number) => { title: string; rows: TooltipRow[] };
  marker?: { x: number; label: string };
  height?: number;
  ariaLabel: string;
}

const PAD = { top: 24, right: 12, bottom: 28, left: 64 };

/** Grafik garis sederhana: segmen lurus, tanpa fill, 4 garis bantu, sumbu Y bulat. */
export function LineChart({ series, xDomain, xTicks, yFormat, hoverXs, tooltip, marker, height = 240, ariaLabel }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const maxY = Math.max(0, ...series.flatMap((s) => s.points.map((p) => p.y)));
  const { top, step } = niceScale(maxY, 4);
  const yTicks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);

  const innerW = Math.max(width - PAD.left - PAD.right, 1);
  const innerH = height - PAD.top - PAD.bottom;
  const sx = (x: number) => PAD.left + ((x - xDomain[0]) / (xDomain[1] - xDomain[0] || 1)) * innerW;
  const sy = (y: number) => PAD.top + innerH - (y / top) * innerH;
  const path = (pts: Point[]) => pts.map((p, i) => `${i ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join("");

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    let best = hoverXs[0];
    for (const x of hoverXs) if (Math.abs(sx(x) - px) < Math.abs(sx(best) - px)) best = x;
    setHover(best ?? null);
  }

  // label sumbu X dijarangkan kalau terlalu rapat (min. 64px), langkahnya tetap seragam
  const spacing = xTicks.length > 1 ? innerW / (xTicks.length - 1) : innerW;
  const stride = Math.max(1, Math.ceil(64 / Math.max(spacing, 1)));
  const shownTicks = xTicks.filter((_, i) => i % stride === 0);

  const tip = hover !== null ? tooltip(hover) : null;
  const tipLeft = hover !== null ? sx(hover) : 0;
  const flip = tipLeft > width - 200;

  return (
    <div ref={wrap} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={ariaLabel}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
          className="block touch-pan-y"
        >
          {yTicks.map((t) => (
            <g key={t}>
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={sy(t)}
                y2={sy(t)}
                stroke={t === 0 ? "#cfcfcf" : "var(--grid)"}
                strokeWidth={1}
              />
              <text x={PAD.left - 10} y={sy(t)} dy="0.32em" textAnchor="end" fontSize={12} fill="var(--muted)" className="num">
                {yFormat(t)}
              </text>
            </g>
          ))}

          {shownTicks.map((t, i) => (
            <text
              key={t.value}
              x={sx(t.value)}
              y={height - 8}
              fontSize={12}
              fill="var(--muted)"
              textAnchor={i === 0 ? "start" : t.value === xTicks[xTicks.length - 1].value ? "end" : "middle"}
              className="num"
            >
              {t.label}
            </text>
          ))}

          {marker && (
            <g>
              <line x1={sx(marker.x)} x2={sx(marker.x)} y1={PAD.top - 6} y2={PAD.top + innerH} stroke="#9a9a9a" strokeDasharray="3 3" />
              <text
                x={sx(marker.x)}
                y={PAD.top - 12}
                fontSize={12}
                fill="var(--muted)"
                textAnchor={sx(marker.x) > width - 80 ? "end" : "middle"}
                className="num"
              >
                {marker.label}
              </text>
            </g>
          )}

          {series.map((s) => (
            <path
              key={s.id}
              d={path(s.points)}
              fill="none"
              stroke={s.color}
              strokeWidth={s.width ?? 2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}

          {hover !== null && (
            <g pointerEvents="none">
              <line x1={sx(hover)} x2={sx(hover)} y1={PAD.top} y2={PAD.top + innerH} stroke="#bdbdbd" strokeDasharray="2 3" />
              {series.map((s) => {
                const p = s.points.find((q) => Math.abs(q.x - hover) < 1e-6);
                return p ? <circle key={s.id} cx={sx(p.x)} cy={sy(p.y)} r={4} fill="#fff" stroke={s.color} strokeWidth={2} /> : null;
              })}
            </g>
          )}
        </svg>
      )}

      {tip && (
        <div
          className="pointer-events-none absolute top-2 z-10 min-w-[180px] rounded-md border border-border bg-surface px-3 py-2 shadow-[0_4px_16px_rgba(0,0,0,0.08)]"
          style={flip ? { right: width - tipLeft + 12 } : { left: tipLeft + 12 }}
        >
          <p className="text-xs text-muted">{tip.title}</p>
          {tip.rows.map((r) => (
            <p key={r.label} className="mt-1 flex items-center justify-between gap-4">
              <span className="flex items-center gap-2">
                <span className="inline-block h-0.5 w-3" style={{ background: r.color }} />
                {r.label}
              </span>
              <span className="num font-medium">{r.value}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
