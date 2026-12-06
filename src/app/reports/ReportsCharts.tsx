"use client";

import React, { useState } from "react";
import type { ChartDataPoint } from "@/lib/reports-types";

// -------------------------------------------------------------
// 1. AREA / LINE CHART (Enrollment Growth & Trends)
// -------------------------------------------------------------
export function AreaLineChart({
  data,
  title,
  subtitle,
  height = 240,
  strokeColor = "#061D42",
  fillColor = "rgba(6, 29, 66, 0.12)",
  unit = "",
}: {
  data: ChartDataPoint[];
  title: string;
  subtitle?: string;
  height?: number;
  strokeColor?: string;
  fillColor?: string;
  unit?: string;
}) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return <EmptyChartPlaceholder title={title} />;
  }

  const values = data.map((d) => d.value);
  const maxVal = Math.max(...values, 10);
  const minVal = 0;
  const paddingX = 40;
  const paddingY = 30;
  const width = 600;
  const chartWidth = width - paddingX * 2;
  const chartHeight = height - paddingY * 2;

  const points = data.map((d, i) => {
    const x =
      paddingX +
      (i / Math.max(data.length - 1, 1)) * chartWidth;
    const y =
      height -
      paddingY -
      ((d.value - minVal) / (maxVal - minVal)) * chartHeight;

    return { x, y, label: d.label, value: d.value };
  });

  const pathD = points.reduce((acc, pt, i) => {
    return i === 0
      ? `M ${pt.x} ${pt.y}`
      : `${acc} L ${pt.x} ${pt.y}`;
  }, "");

  const areaD = `${pathD} L ${
    points[points.length - 1].x
  } ${height - paddingY} L ${points[0].x} ${
    height - paddingY
  } Z`;

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:shadow-md">
      <div className="mb-4 flex items-start justify-between">
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700">
            {title}
          </h3>

          {subtitle && (
            <p className="mt-0.5 text-xs text-slate-400">
              {subtitle}
            </p>
          )}
        </div>

        {hoverIndex !== null && (
          <span className="rounded-lg bg-[#061D42] px-2.5 py-1 text-xs font-semibold text-white shadow-sm">
            {data[hoverIndex].label}:{" "}
            {data[hoverIndex].value.toLocaleString()} {unit}
          </span>
        )}
      </div>

      <div className="relative w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full overflow-visible"
        >
          {[0, 0.25, 0.5, 0.75, 1].map((pct, idx) => {
            const y = height - paddingY - pct * chartHeight;
            const val = Math.round(
              minVal + pct * (maxVal - minVal)
            );

            return (
              <g key={idx}>
                <line
                  x1={paddingX}
                  y1={y}
                  x2={width - paddingX}
                  y2={y}
                  stroke="#F1F5F9"
                  strokeDasharray="4 4"
                  strokeWidth="1"
                />

                <text
                  x={paddingX - 8}
                  y={y + 3}
                  textAnchor="end"
                  fontSize="10"
                  fill="#94A3B8"
                  className="font-mono"
                >
                  {val >= 1000
                    ? `${(val / 1000).toFixed(1)}k`
                    : val}
                </text>
              </g>
            );
          })}

          <path d={areaD} fill={fillColor} />

          <path
            d={pathD}
            fill="none"
            stroke={strokeColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {points.map((pt, i) => (
            <g
              key={i}
              className="cursor-pointer transition"
              onMouseEnter={() => setHoverIndex(i)}
              onMouseLeave={() => setHoverIndex(null)}
            >
              <circle
                cx={pt.x}
                cy={pt.y}
                r={hoverIndex === i ? 6 : 4}
                fill={
                  hoverIndex === i ? "#FFA928" : strokeColor
                }
                stroke="#FFFFFF"
                strokeWidth="2"
                className="transition-all duration-150"
              />

              <text
                x={pt.x}
                y={height - 8}
                textAnchor="middle"
                fontSize="10"
                fill="#64748B"
                className="font-medium"
              >
                {pt.label.length > 7
                  ? pt.label.slice(2, 7)
                  : pt.label}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}

// -------------------------------------------------------------
// 2. VERTICAL BAR CHART (Monthly Fee, Admissions, Classes)
// -------------------------------------------------------------
export function BarChartWidget({
  data,
  title,
  subtitle,
  height = 240,
  barColor = "#FFA928",
  isCurrency = false,
}: {
  data: ChartDataPoint[];
  title: string;
  subtitle?: string;
  height?: number;
  barColor?: string;
  isCurrency?: boolean;
}) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return <EmptyChartPlaceholder title={title} />;
  }

  const values = data.map((d) => d.value);
  const maxVal = Math.max(...values, 10);
  const paddingX = 40;
  const paddingY = 32;
  const width = 600;
  const chartWidth = width - paddingX * 2;
  const chartHeight = height - paddingY * 2;
  const barWidth = Math.min(
    36,
    Math.max(14, (chartWidth / data.length) * 0.55)
  );

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:shadow-md">
      <div className="mb-4 flex items-start justify-between">
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700">
            {title}
          </h3>

          {subtitle && (
            <p className="mt-0.5 text-xs text-slate-400">
              {subtitle}
            </p>
          )}
        </div>

        {hoverIndex !== null && (
          <span className="rounded-lg bg-[#FFA928] px-2.5 py-1 text-xs font-semibold text-[#061D42] shadow-sm">
            {data[hoverIndex].label}:{" "}
            {isCurrency
              ? `PKR ${data[hoverIndex].value.toLocaleString()}`
              : data[hoverIndex].value.toLocaleString()}
          </span>
        )}
      </div>

      <div className="relative w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full overflow-visible"
        >
          {[0, 0.33, 0.66, 1].map((pct, idx) => {
            const y = height - paddingY - pct * chartHeight;
            const val = Math.round(pct * maxVal);

            return (
              <g key={idx}>
                <line
                  x1={paddingX}
                  y1={y}
                  x2={width - paddingX}
                  y2={y}
                  stroke="#F1F5F9"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />

                <text
                  x={paddingX - 8}
                  y={y + 3}
                  textAnchor="end"
                  fontSize="10"
                  fill="#94A3B8"
                  className="font-mono"
                >
                  {isCurrency && val >= 1000
                    ? `${(val / 1000).toFixed(0)}k`
                    : val}
                </text>
              </g>
            );
          })}

          {data.map((d, i) => {
            const slotWidth = chartWidth / data.length;
            const x =
              paddingX +
              i * slotWidth +
              (slotWidth - barWidth) / 2;

            const barHeight = Math.max(
              3,
              (d.value / maxVal) * chartHeight
            );

            const y = height - paddingY - barHeight;
            const isHovered = hoverIndex === i;

            return (
              <g
                key={i}
                className="cursor-pointer transition-all duration-150"
                onMouseEnter={() => setHoverIndex(i)}
                onMouseLeave={() => setHoverIndex(null)}
              >
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={barHeight}
                  rx="4"
                  fill={isHovered ? "#061D42" : barColor}
                  className="transition-colors duration-150"
                />

                <text
                  x={x + barWidth / 2}
                  y={height - 10}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#64748B"
                  className="font-medium"
                >
                  {d.label.length > 8
                    ? `${d.label.slice(0, 6)}..`
                    : d.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

// -------------------------------------------------------------
// 3. COMPARISON DOUBLE BAR CHART (Income vs Expense)
// -------------------------------------------------------------
export function DoubleBarChartWidget({
  data,
  title,
  subtitle,
  height = 240,
  labelPrimary = "Income",
  labelSecondary = "Expense",
}: {
  data: ChartDataPoint[];
  title: string;
  subtitle?: string;
  height?: number;
  labelPrimary?: string;
  labelSecondary?: string;
}) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return <EmptyChartPlaceholder title={title} />;
  }

  const allVals = data.flatMap((d) => [
    d.value,
    d.secondaryValue || 0,
  ]);

  const maxVal = Math.max(...allVals, 10);
  const paddingX = 40;
  const paddingY = 32;
  const width = 600;
  const chartWidth = width - paddingX * 2;
  const chartHeight = height - paddingY * 2;
  const groupWidth = chartWidth / data.length;

  const singleBarWidth = Math.min(
    16,
    (groupWidth * 0.7) / 2
  );

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:shadow-md">
      <div className="mb-4 flex items-start justify-between">
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700">
            {title}
          </h3>

          {subtitle && (
            <p className="mt-0.5 text-xs text-slate-400">
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex items-center gap-4 text-xs font-semibold">
          <div className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-[#061D42]" />
            <span className="text-slate-600">
              {labelPrimary}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-[#FFA928]" />
            <span className="text-slate-600">
              {labelSecondary}
            </span>
          </div>
        </div>
      </div>

      <div className="relative w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full overflow-visible"
        >
          {[0, 0.33, 0.66, 1].map((pct, idx) => {
            const y = height - paddingY - pct * chartHeight;
            const val = Math.round(pct * maxVal);

            return (
              <g key={idx}>
                <line
                  x1={paddingX}
                  y1={y}
                  x2={width - paddingX}
                  y2={y}
                  stroke="#F1F5F9"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />

                <text
                  x={paddingX - 8}
                  y={y + 3}
                  textAnchor="end"
                  fontSize="10"
                  fill="#94A3B8"
                  className="font-mono"
                >
                  {val >= 1000
                    ? `${(val / 1000).toFixed(0)}k`
                    : val}
                </text>
              </g>
            );
          })}

          {data.map((d, i) => {
            const startX =
              paddingX +
              i * groupWidth +
              (groupWidth - singleBarWidth * 2 - 4) / 2;

            const h1 = Math.max(
              3,
              (d.value / maxVal) * chartHeight
            );

            const y1 = height - paddingY - h1;

            const h2 = Math.max(
              3,
              ((d.secondaryValue || 0) / maxVal) *
                chartHeight
            );

            const y2 = height - paddingY - h2;

            return (
              <g
                key={i}
                className="cursor-pointer"
                onMouseEnter={() => setHoverIndex(i)}
                onMouseLeave={() => setHoverIndex(null)}
              >
                <rect
                  x={startX}
                  y={y1}
                  width={singleBarWidth}
                  height={h1}
                  rx="3"
                  fill="#061D42"
                />

                <rect
                  x={startX + singleBarWidth + 4}
                  y={y2}
                  width={singleBarWidth}
                  height={h2}
                  rx="3"
                  fill="#FFA928"
                />

                <text
                  x={startX + singleBarWidth + 2}
                  y={height - 10}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#64748B"
                  className="font-medium"
                >
                  {d.label.length > 7
                    ? d.label.slice(2, 7)
                    : d.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {hoverIndex !== null && (
        <div className="mt-2 text-center text-xs text-slate-500">
          <strong className="text-slate-700">
            {data[hoverIndex].label}:
          </strong>{" "}
          {labelPrimary}: PKR{" "}
          {data[hoverIndex].value.toLocaleString()} |{" "}
          {labelSecondary}: PKR{" "}
          {(data[hoverIndex].secondaryValue || 0).toLocaleString()}
        </div>
      )}
    </div>
  );
}

// -------------------------------------------------------------
// 4. DONUT CHART (Gender Distribution & Status Breakdown)
// -------------------------------------------------------------
export function DonutChartWidget({
  data,
  title,
  subtitle,
  size = 220,
}: {
  data: ChartDataPoint[];
  title: string;
  subtitle?: string;
  size?: number;
}) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  if (
    !data ||
    data.length === 0 ||
    data.every((d) => d.value === 0)
  ) {
    return <EmptyChartPlaceholder title={title} />;
  }

  const total = data.reduce(
    (acc, d) => acc + d.value,
    0
  );

  const colors = [
    "#061D42",
    "#FFA928",
    "#38BDF8",
    "#A855F7",
    "#10B981",
  ];

  const center = size / 2;
  const radius = size * 0.38;
  const innerRadius = size * 0.24;

  // Immutable accumulator avoids mutating currentAngle.
  const slices = data.reduce<
    {
      slices: {
        pathD: string;
        label: string;
        value: number;
        percentage: number;
        color: string;
      }[];
      currentAngle: number;
    }
  >(
    (acc, d, i) => {
      const fraction = total > 0 ? d.value / total : 0;
      const angle = fraction * 2 * Math.PI;

      const startAngle = acc.currentAngle;
      const endAngle = startAngle + angle;

      const x1 =
        center + radius * Math.cos(startAngle);
      const y1 =
        center + radius * Math.sin(startAngle);

      const x2 =
        center + radius * Math.cos(endAngle);
      const y2 =
        center + radius * Math.sin(endAngle);

      const ix1 =
        center + innerRadius * Math.cos(endAngle);
      const iy1 =
        center + innerRadius * Math.sin(endAngle);

      const ix2 =
        center + innerRadius * Math.cos(startAngle);
      const iy2 =
        center + innerRadius * Math.sin(startAngle);

      const largeArc = angle > Math.PI ? 1 : 0;

      const pathD = `
        M ${x1} ${y1}
        A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2}
        L ${ix1} ${iy1}
        A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${ix2} ${iy2}
        Z
      `;

      return {
        currentAngle: endAngle,
        slices: [
          ...acc.slices,
          {
            pathD,
            label: d.label,
            value: d.value,
            percentage: Math.round(fraction * 100),
            color: d.color || colors[i % colors.length],
          },
        ],
      };
    },
    {
      slices: [],
      currentAngle: -Math.PI / 2,
    }
  ).slices;

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:shadow-md">
      <div className="mb-4">
        <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700">
          {title}
        </h3>

        {subtitle && (
          <p className="mt-0.5 text-xs text-slate-400">
            {subtitle}
          </p>
        )}
      </div>

      <div className="flex flex-col items-center justify-around gap-4 sm:flex-row">
        <div
          className="relative"
          style={{ width: size, height: size }}
        >
          <svg
            viewBox={`0 0 ${size} ${size}`}
            className="h-full w-full"
          >
            {slices.map((slice, i) => (
              <path
                key={i}
                d={slice.pathD}
                fill={slice.color}
                opacity={
                  hoverIndex === null || hoverIndex === i
                    ? 1
                    : 0.6
                }
                stroke="#FFFFFF"
                strokeWidth="2"
                className="cursor-pointer transition-opacity duration-150"
                onMouseEnter={() => setHoverIndex(i)}
                onMouseLeave={() => setHoverIndex(null)}
              />
            ))}
          </svg>

          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-xs text-slate-400">
              Total
            </span>

            <span className="text-lg font-bold text-[#061D42]">
              {total.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="space-y-2">
          {slices.map((slice, i) => (
            <div
              key={i}
              className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1 text-xs transition ${
                hoverIndex === i
                  ? "bg-slate-100 font-semibold"
                  : "text-slate-600"
              }`}
              onMouseEnter={() => setHoverIndex(i)}
              onMouseLeave={() => setHoverIndex(null)}
            >
              <span
                className="h-3 w-3 shrink-0 rounded-full"
                style={{ backgroundColor: slice.color }}
              />

              <span className="min-w-[70px]">
                {slice.label}
              </span>

              <span className="font-mono text-slate-400">
                {slice.value.toLocaleString()}
              </span>

              <span className="font-semibold text-slate-700">
                ({slice.percentage}%)
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// -------------------------------------------------------------
// EMPTY STATE PLACEHOLDER
// -------------------------------------------------------------
function EmptyChartPlaceholder({
  title,
}: {
  title: string;
}) {
  return (
    <div className="flex min-h-[240px] flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white p-6 text-center shadow-sm">
      <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700">
        {title}
      </h3>

      <div className="mt-6 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
        <svg
          className="h-6 w-6"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.5"
            d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
          />
        </svg>
      </div>

      <p className="mt-3 text-xs font-medium text-slate-500">
        No recorded database statistics available
      </p>

      <p className="mt-1 text-[11px] text-slate-400">
        Data will populate as entries are added to the system.
      </p>
    </div>
  );
}