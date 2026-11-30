import { useState } from 'react'
import { Filter } from 'lucide-react'
import type {
  AdsSourceBarItem,
  QuickFilterChip,
  StatusGaugeSegment
} from '@shared/kpi'

export function AppointmentGaugeCard({
  total,
  segments,
  activeFilter,
  onSelectFilter
}: {
  total: number
  segments: StatusGaugeSegment[]
  activeFilter: QuickFilterChip
  onSelectFilter: (chip: QuickFilterChip) => void
}): JSX.Element {
  const [hoveredStatus, setHoveredStatus] = useState<string | null>(null)

  const radius = 66
  const cx = 120
  const cy = 100
  const circumference = 2 * Math.PI * radius
  const sweepDeg = 260
  const arcLength = (circumference * sweepDeg) / 360

  let cumulativeFraction = 0
  const renderedArcs =
    total > 0
      ? segments
          .filter((seg) => seg.count > 0)
          .map((seg) => {
            const fraction = seg.count / total
            const segLen = arcLength * fraction
            const startAngleDeg = 140 + cumulativeFraction * sweepDeg
            cumulativeFraction += fraction
            const endAngleDeg = 140 + cumulativeFraction * sweepDeg
            return {
              ...seg,
              segLen,
              startAngleDeg,
              endAngleDeg
            }
          })
      : []

  const hoveredSegment = segments.find((s) => s.status === hoveredStatus) ?? null

  // Optional white divider badge position after first segment (matching screenshot style)
  const firstDivider =
    renderedArcs.length > 1 ? renderedArcs[0].endAngleDeg : null
  const dividerCoords =
    firstDivider !== null
      ? {
          x: cx + radius * Math.cos((firstDivider * Math.PI) / 180),
          y: cy + radius * Math.sin((firstDivider * Math.PI) / 180)
        }
      : null

  const statusToFilter = (status: StatusGaugeSegment['status']): QuickFilterChip => {
    if (status === 'Đã hẹn đến tập') return 'booked'
    if (status === 'Đang cân nhắc') return 'considering'
    return 'unbooked'
  }

  return (
    <div className="hw-card flex flex-col justify-between p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[14px] font-bold text-[#1E293B] dark:text-slate-100">
            Tỷ lệ trạng thái hẹn
          </h3>
          <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
            {total > 0 ? `${total} hội thoại đã phân tích` : 'Chưa có dữ liệu quét'}
          </p>
        </div>

        {(activeFilter === 'booked' ||
          activeFilter === 'considering' ||
          activeFilter === 'unbooked') && (
          <button
            type="button"
            onClick={() => onSelectFilter('all')}
            className="rounded-lg bg-[#EEF5FF] px-2 py-1 text-[12.5px] font-semibold text-[#0D6EFD] transition-colors duration-150 hover:bg-[#DCEBFF] dark:bg-sky-950 dark:text-sky-300"
          >
            Bỏ lọc
          </button>
        )}
      </div>

      {/* Semi-circle / Horseshoe Arc Gauge */}
      <div className="my-1 flex flex-col items-center">
        <svg
          viewBox="0 0 240 168"
          className="h-40 w-full max-w-[235px] overflow-visible"
          role="img"
          aria-label="Biểu đồ tỷ lệ trạng thái hẹn"
        >
          {/* Background Track */}
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={15}
            strokeLinecap="round"
            strokeDasharray={`${arcLength} ${circumference}`}
            transform={`rotate(140 ${cx} ${cy})`}
            className="text-[#E6ECF5] dark:text-slate-800"
          />

          {/* Proportional Status Segments */}
          {renderedArcs.map((arc) => {
            const chip = statusToFilter(arc.status)
            const isHighlighted =
              hoveredStatus === arc.status || activeFilter === chip

            return (
              <circle
                key={arc.status}
                cx={cx}
                cy={cy}
                r={radius}
                fill="none"
                stroke={arc.color}
                strokeWidth={isHighlighted ? 17.5 : 15}
                strokeLinecap="round"
                strokeDasharray={`${Math.max(2, arc.segLen)} ${circumference}`}
                transform={`rotate(${arc.startAngleDeg} ${cx} ${cy})`}
                onMouseEnter={() => setHoveredStatus(arc.status)}
                onMouseLeave={() => setHoveredStatus(null)}
                onClick={() =>
                  onSelectFilter(activeFilter === chip ? 'all' : chip)
                }
                className="cursor-pointer transition-all duration-150"
              />
            )
          })}

          {/* Crisp White Divider Pill on Primary Split */}
          {dividerCoords && (
            <g transform={`translate(${dividerCoords.x}, ${dividerCoords.y})`}>
              <circle
                r={8.5}
                fill="#FFFFFF"
                stroke="#E2E8F0"
                strokeWidth={1.2}
              />
              <text
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="7"
                fontWeight="700"
                fill="#475569"
              >
                &lt;&gt;
              </text>
            </g>
          )}

          {/* Center Readout */}
          <text
            x={cx}
            y={cy - 10}
            textAnchor="middle"
            className="fill-[#64748B] text-[12.5px] font-medium dark:fill-slate-400"
          >
            {hoveredSegment ? hoveredSegment.label : 'Tổng cộng'}
          </text>
          <text
            x={cx}
            y={cy + 14}
            textAnchor="middle"
            className="fill-[#1E293B] text-[22px] font-extrabold dark:fill-slate-100"
          >
            {total === 0
              ? '0%'
              : hoveredSegment
                ? `${hoveredSegment.percent}%`
                : '100%'}
          </text>
          <text
            x={cx}
            y={cy + 31}
            textAnchor="middle"
            className="fill-[#64748B] text-[12px] dark:fill-slate-400"
          >
            {hoveredSegment ? `${hoveredSegment.count} khách` : `${total} khách hàng`}
          </text>
        </svg>

        {/* Clean Dot Legends Below Gauge */}
        <div className="mt-1 flex flex-wrap items-center justify-center gap-3 text-xs">
          {segments.map((seg) => {
            const chip = statusToFilter(seg.status)
            const isChipActive = activeFilter === chip

            return (
              <button
                key={seg.status}
                type="button"
                onClick={() => onSelectFilter(isChipActive ? 'all' : chip)}
                onMouseEnter={() => setHoveredStatus(seg.status)}
                onMouseLeave={() => setHoveredStatus(null)}
                className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 transition-colors duration-150 ${
                  isChipActive
                    ? 'bg-[#EEF5FF] font-bold text-[#0D6EFD] ring-1 ring-[#BBD6FF] dark:bg-sky-950 dark:text-sky-300'
                    : 'text-[#475569] hover:bg-[#F3F6FA] dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <span
                  style={{ backgroundColor: seg.color }}
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                />
                <span>{seg.label}</span>
                <span className="font-bold text-[#1E293B] dark:text-slate-100">
                  {seg.percent}%
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export function AdsSourceBarChartCard({
  bars,
  selectedAdsSource,
  onSelectAdsSource
}: {
  bars: AdsSourceBarItem[]
  selectedAdsSource: string
  onSelectAdsSource: (adName: string) => void
}): JSX.Element {
  const [hoveredBar, setHoveredBar] = useState<AdsSourceBarItem | null>(null)

  const rawMax = bars.reduce((acc, item) => Math.max(acc, item.total), 0)
  const yMax = rawMax <= 4 ? 4 : Math.ceil(rawMax / 4) * 4
  const ticks = [0, yMax / 4, yMax / 2, (yMax * 3) / 4, yMax]

  const chartLeft = 34
  const chartRight = 368
  const chartTop = 14
  const chartBottom = 148
  const plotWidth = chartRight - chartLeft
  const plotHeight = chartBottom - chartTop

  return (
    <div className="hw-card relative flex flex-col justify-between p-4">
      {/* Header + Top-Right Filter Icon */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[14px] font-bold text-[#1E293B] dark:text-slate-100">
            Phân bổ khách theo Nguồn Ads
          </h3>
          {/* Blue-toned Stacked Legend Row (matching reference screenshot) */}
          <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[12.5px] text-[#64748B] dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px] bg-[#0B5ED7]" />
              Đã hẹn đến tập
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px] bg-[#2589F5]" />
              Đang cân nhắc
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px] bg-[#93C5FD]" />
              Chưa hẹn
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onSelectAdsSource('all')}
          title={
            selectedAdsSource !== 'all'
              ? `Đang lọc: ${selectedAdsSource} — Nhấn để hiện tất cả`
              : 'Nhấn vào cột bất kỳ để lọc theo Nguồn Ads'
          }
          className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[12.5px] font-semibold transition-colors duration-150 ${
            selectedAdsSource !== 'all'
              ? 'bg-[#EEF5FF] text-[#0D6EFD] dark:bg-sky-950 dark:text-sky-300'
              : 'text-slate-400 hover:bg-[#F3F6FA] hover:text-slate-700 dark:hover:bg-slate-800'
          }`}
        >
          <Filter className="h-3.5 w-3.5" />
          {selectedAdsSource !== 'all' && <span>Bỏ lọc</span>}
        </button>
      </div>

      {/* Hover Tooltip Pill */}
      {hoveredBar && (
        <div className="pointer-events-none absolute top-12 right-4 z-20 rounded-xl border border-[#E6ECF5] bg-white px-3 py-2 text-xs shadow-[0_6px_20px_rgba(15,23,42,0.1)] dark:border-slate-700 dark:bg-slate-800">
          <p className="max-w-[210px] truncate font-bold text-[#1E293B] dark:text-slate-100">
            {hoveredBar.matchedMarker ? `${hoveredBar.matchedMarker} ` : ''}
            {hoveredBar.adName}
          </p>
          <div className="mt-1 flex items-center gap-2.5 text-[12.5px] text-[#64748B] dark:text-slate-300">
            <span>
              Tổng: <strong className="text-[#1E293B] dark:text-white">{hoveredBar.total}</strong>
            </span>
            <span className="text-[#0B5ED7] dark:text-sky-400">
              Hẹn: <strong>{hoveredBar.booked}</strong>
            </span>
            <span className="text-emerald-600 dark:text-emerald-400">
              SĐT: <strong>{hoveredBar.withPhone}</strong>
            </span>
          </div>
        </div>
      )}

      {/* Pure SVG Stacked Vertical Bar Chart */}
      {bars.length === 0 ? (
        <div className="my-2 flex h-40 flex-col items-center justify-center rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC]/80 px-4 text-center dark:border-slate-800 dark:bg-slate-950/40">
          <p className="text-xs font-semibold text-[#475569] dark:text-slate-300">
            Chưa có thống kê Nguồn Ads
          </p>
          <p className="mt-0.5 text-[12.5px] text-[#64748B] dark:text-slate-500">
            Biểu đồ cột xanh phân bổ theo bài quảng cáo sẽ hiển thị ngay sau khi quét hội thoại.
          </p>
        </div>
      ) : (
        <div className="mt-2">
          <svg
            viewBox="0 0 380 176"
            className="h-44 w-full overflow-visible"
            role="img"
            aria-label="Biểu đồ phân bổ khách theo Nguồn Ads"
          >
            {/* Horizontal Gridlines & Y-axis Ticks */}
            {ticks.map((tick) => {
              const y = chartBottom - (tick / yMax) * plotHeight
              return (
                <g key={tick}>
                  <line
                    x1={chartLeft}
                    y1={y}
                    x2={chartRight}
                    y2={y}
                    stroke="currentColor"
                    strokeDasharray={tick === 0 ? undefined : '3 3'}
                    className="text-[#E6ECF5] dark:text-slate-800"
                  />
                  <text
                    x={chartLeft - 6}
                    y={y + 3.5}
                    textAnchor="end"
                    className="fill-[#64748B] font-mono text-[9.5px] dark:fill-slate-400"
                  >
                    {tick}
                  </text>
                </g>
              )
            })}

            {/* Stacked Blue Columns */}
            {bars.map((bar, idx) => {
              const slotWidth = plotWidth / Math.max(bars.length, 3)
              const barWidth = Math.min(34, Math.max(18, slotWidth * 0.52))
              const x = chartLeft + idx * slotWidth + (slotWidth - barWidth) / 2

              const bookedH = (bar.booked / yMax) * plotHeight
              const consideringH = (bar.considering / yMax) * plotHeight
              const unbookedH = (bar.unbooked / yMax) * plotHeight

              const yBooked = chartBottom - bookedH
              const yConsidering = yBooked - consideringH
              const yUnbooked = yConsidering - unbookedH

              const isSelected = selectedAdsSource === bar.adName
              const isDimmed =
                selectedAdsSource !== 'all' && !isSelected

              return (
                <g
                  key={bar.adName}
                  onMouseEnter={() => setHoveredBar(bar)}
                  onMouseLeave={() => setHoveredBar(null)}
                  onClick={() => {
                    if (bar.isAggregatedOther) return
                    onSelectAdsSource(isSelected ? 'all' : bar.adName)
                  }}
                  className={`${
                    bar.isAggregatedOther ? 'cursor-default' : 'cursor-pointer'
                  } transition-opacity duration-150 ${isDimmed ? 'opacity-45' : 'opacity-100'}`}
                >
                  {/* Soft Column Background Track (matching reference chart) */}
                  <rect
                    x={x}
                    y={chartTop}
                    width={barWidth}
                    height={plotHeight}
                    rx={4}
                    className="fill-[#F3F6FA] dark:fill-slate-800/50"
                  />

                  {/* Bottom: Booked (#0B5ED7) */}
                  {bookedH > 0 && (
                    <rect
                      x={x}
                      y={yBooked}
                      width={barWidth}
                      height={bookedH}
                      rx={consideringH === 0 && unbookedH === 0 ? 4 : 0}
                      fill="#0B5ED7"
                    />
                  )}

                  {/* Middle: Considering (#2589F5) */}
                  {consideringH > 0 && (
                    <rect
                      x={x}
                      y={yConsidering}
                      width={barWidth}
                      height={consideringH}
                      rx={unbookedH === 0 ? 4 : 0}
                      fill="#2589F5"
                    />
                  )}

                  {/* Top: Unbooked (#93C5FD) */}
                  {unbookedH > 0 && (
                    <rect
                      x={x}
                      y={yUnbooked}
                      width={barWidth}
                      height={unbookedH}
                      rx={3}
                      fill="#93C5FD"
                    />
                  )}

                  {/* Active Selection Indicator */}
                  {isSelected && (
                    <rect
                      x={x - 2}
                      y={chartTop - 2}
                      width={barWidth + 4}
                      height={plotHeight + 4}
                      rx={6}
                      fill="none"
                      stroke="#0D6EFD"
                      strokeWidth={1.5}
                    />
                  )}

                  {/* X-axis Short Label */}
                  <text
                    x={x + barWidth / 2}
                    y={chartBottom + 16}
                    textAnchor="middle"
                    className="fill-[#475569] text-[9.5px] font-semibold dark:fill-slate-300"
                  >
                    {bar.shortLabel}
                  </text>
                </g>
              )
            })}
          </svg>
        </div>
      )}
    </div>
  )
}
