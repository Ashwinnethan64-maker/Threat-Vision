import React, { useState, useMemo } from 'react';

const CELL_W = 20;
const CELL_H = 18;

const SUSPICIOUS_COLORS = [
    { max: 0, color: '#1E293B' },
    { max: 2, color: '#FEF3C7' },
    { max: 5, color: '#FCD34D' },
    { max: 10, color: '#F97316' },
    { max: 20, color: '#EF4444' },
    { max: Infinity, color: '#991B1B' },
];

const NORMAL_COLORS = [
    { max: 0, color: '#1E293B' },
    { max: 2, color: '#EFF6FF' },
    { max: 5, color: '#93C5FD' },
    { max: 10, color: '#3B82F6' },
    { max: 20, color: '#1D4ED8' },
    { max: Infinity, color: '#1E3A8A' },
];

function getColor(count, colors) {
    if (count === 0) return colors[0].color;
    for (const { max, color } of colors.slice(1)) {
        if (count <= max) return color;
    }
    return colors[colors.length - 1].color;
}

function formatDateLabel(dateStr) {
    const [y, m, d] = dateStr.split('-');
    const date = new Date(Number(y), Number(m) - 1, Number(d));
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/**
 * TemporalHeatmap — day/hour grid heatmap of suspicious vs normal transactions.
 * Innovation Feature 1.
 */
export default function TemporalHeatmap({ transactions, suspiciousAccountIds }) {
    const [showNormal, setShowNormal] = useState(false);
    const [hoveredCell, setHoveredCell] = useState(null);

    const { suspGrid, normalGrid, days, peakCell, peakDay } = useMemo(() => {
        const suspGrid = {};  // { "YYYY-MM-DD": { 0: count, 1: count, ... 23: count } }
        const normalGrid = {};
        const daySet = new Set();

        for (const tx of transactions) {
            const ts = tx.timestamp instanceof Date ? tx.timestamp : new Date(tx.timestamp);
            if (isNaN(ts.getTime())) continue;

            const pad = n => String(n).padStart(2, '0');
            const dateKey = `${ts.getFullYear()}-${pad(ts.getMonth() + 1)}-${pad(ts.getDate())}`;
            const hour = ts.getHours();
            daySet.add(dateKey);

            const isSuspicious =
                (suspiciousAccountIds instanceof Set
                    ? suspiciousAccountIds.has(tx.sender_id) || suspiciousAccountIds.has(tx.receiver_id)
                    : false);

            const grid = isSuspicious ? suspGrid : normalGrid;
            if (!grid[dateKey]) grid[dateKey] = {};
            grid[dateKey][hour] = (grid[dateKey][hour] || 0) + 1;
        }

        // Also ensure all days appear in suspGrid
        for (const d of daySet) {
            if (!suspGrid[d]) suspGrid[d] = {};
            if (!normalGrid[d]) normalGrid[d] = {};
        }

        const days = [...daySet].sort();

        // Find peak cell
        let peakCell = { dateKey: null, hour: null, count: 0 };
        let peakDay = { dateKey: null, count: 0 };

        for (const dateKey of days) {
            let dayTotal = 0;
            for (let h = 0; h < 24; h++) {
                const c = suspGrid[dateKey][h] || 0;
                dayTotal += c;
                if (c > peakCell.count) {
                    peakCell = { dateKey, hour: h, count: c };
                }
            }
            if (dayTotal > peakDay.count) {
                peakDay = { dateKey, count: dayTotal };
            }
        }

        return { suspGrid, normalGrid, days, peakCell, peakDay };
    }, [transactions, suspiciousAccountIds]);

    const HOUR_LABELS = { 0: '12AM', 6: '6AM', 12: '12PM', 18: '6PM' };

    if (days.length === 0) {
        return (
            <div className="rounded-xl p-10 text-center" style={{ background: '#1E293B', border: '1px solid #334155' }}>
                <p className="text-lg font-semibold" style={{ color: '#94A3B8', fontFamily: 'Syne, sans-serif' }}>
                    No transaction data to display
                </p>
            </div>
        );
    }

    return (
        <div className="fade-in rounded-xl p-5" style={{ background: '#1E293B', border: '1px solid #334155' }}>
            {/* Header */}
            <div className="flex justify-between items-start mb-4 flex-wrap gap-3">
                <div>
                    <h2 className="text-lg font-bold" style={{ color: '#F1F5F9', fontFamily: 'Syne, sans-serif' }}>
                        🔥 Suspicious Transaction Temporal Heatmap
                    </h2>
                    <p className="text-xs mt-1" style={{ color: '#94A3B8' }}>
                        Each cell = transaction count for that day + hour. Darker red = more suspicious activity.
                    </p>
                </div>
                <button
                    onClick={() => setShowNormal(v => !v)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all"
                    style={{
                        background: showNormal ? '#1D4ED8' : '#334155',
                        color: showNormal ? '#DBEAFE' : '#94A3B8',
                    }}
                >
                    {showNormal ? '🔵 Hide Normal Traffic' : '⬜ Show Normal Traffic'}
                </button>
            </div>

            {/* Heatmap grid */}
            <div className="overflow-x-auto">
                <div style={{ minWidth: `${24 * CELL_W + 80}px` }}>
                    {/* Hour axis labels */}
                    <div className="flex" style={{ marginLeft: '80px', marginBottom: '4px' }}>
                        {Array.from({ length: 24 }, (_, h) => (
                            <div
                                key={h}
                                style={{
                                    width: CELL_W,
                                    textAlign: 'center',
                                    fontSize: '9px',
                                    color: HOUR_LABELS[h] ? '#94A3B8' : '#334155',
                                    fontFamily: 'IBM Plex Mono, monospace',
                                }}
                            >
                                {HOUR_LABELS[h] || ''}
                            </div>
                        ))}
                    </div>

                    {/* Grid rows */}
                    {days.map(dateKey => (
                        <div key={dateKey} className="flex items-center" style={{ marginBottom: '2px' }}>
                            <div style={{
                                width: '76px',
                                fontSize: '10px',
                                color: '#94A3B8',
                                fontFamily: 'IBM Plex Mono, monospace',
                                textAlign: 'right',
                                paddingRight: '8px',
                                whiteSpace: 'nowrap',
                            }}>
                                {formatDateLabel(dateKey)}
                            </div>
                            {Array.from({ length: 24 }, (_, h) => {
                                const suspCount = (suspGrid[dateKey] && suspGrid[dateKey][h]) || 0;
                                const normalCount = (normalGrid[dateKey] && normalGrid[dateKey][h]) || 0;
                                const isHovered = hoveredCell && hoveredCell.dateKey === dateKey && hoveredCell.hour === h;

                                let bgColor;
                                if (showNormal && normalCount > 0) {
                                    bgColor = getColor(normalCount, NORMAL_COLORS);
                                } else {
                                    bgColor = getColor(suspCount, SUSPICIOUS_COLORS);
                                }

                                const displayCount = showNormal ? normalCount : suspCount;

                                return (
                                    <div
                                        key={h}
                                        onMouseEnter={() => setHoveredCell({ dateKey, hour: h, suspCount, normalCount })}
                                        onMouseLeave={() => setHoveredCell(null)}
                                        style={{
                                            width: CELL_W,
                                            height: CELL_H,
                                            background: bgColor,
                                            borderRadius: '2px',
                                            marginRight: '1px',
                                            cursor: 'pointer',
                                            border: isHovered ? '1px solid #F59E0B' : '1px solid transparent',
                                            transition: 'border-color 0.1s',
                                        }}
                                    />
                                );
                            })}
                        </div>
                    ))}
                </div>
            </div>

            {/* Hover tooltip */}
            {hoveredCell && (
                <div className="mt-3 px-3 py-2 rounded-lg text-xs"
                    style={{ background: '#0F172A', border: '1px solid #334155', fontFamily: 'IBM Plex Mono, monospace', color: '#F1F5F9' }}>
                    📅 Date: <strong>{formatDateLabel(hoveredCell.dateKey)}</strong>
                    &nbsp;|&nbsp;
                    🕐 Hour: <strong>{hoveredCell.hour}:00</strong>
                    &nbsp;|&nbsp;
                    🔴 Suspicious Txs: <strong style={{ color: '#EF4444' }}>{hoveredCell.suspCount}</strong>
                    {showNormal && (
                        <>&nbsp;|&nbsp;🔵 Normal Txs: <strong style={{ color: '#3B82F6' }}>{hoveredCell.normalCount}</strong></>
                    )}
                </div>
            )}

            {/* Legend */}
            <div className="mt-4 flex items-center gap-2 flex-wrap">
                <span className="text-xs" style={{ color: '#64748B' }}>Suspicious intensity:</span>
                {[
                    { label: '0', color: '#1E293B' },
                    { label: '1-2', color: '#FEF3C7' },
                    { label: '3-5', color: '#FCD34D' },
                    { label: '6-10', color: '#F97316' },
                    { label: '11-20', color: '#EF4444' },
                    { label: '21+', color: '#991B1B' },
                ].map(item => (
                    <div key={item.label} className="flex items-center gap-1">
                        <div style={{ width: 12, height: 12, background: item.color, borderRadius: 2, border: '1px solid #334155' }} />
                        <span style={{ fontSize: '9px', color: '#94A3B8', fontFamily: 'IBM Plex Mono, monospace' }}>{item.label}</span>
                    </div>
                ))}
                {showNormal && (
                    <>
                        <span className="text-xs ml-3" style={{ color: '#64748B' }}>Normal:</span>
                        {[
                            { label: '1-2', color: '#93C5FD' },
                            { label: '6-10', color: '#3B82F6' },
                            { label: '21+', color: '#1E3A8A' },
                        ].map(item => (
                            <div key={item.label} className="flex items-center gap-1">
                                <div style={{ width: 12, height: 12, background: item.color, borderRadius: 2, border: '1px solid #334155' }} />
                                <span style={{ fontSize: '9px', color: '#94A3B8', fontFamily: 'IBM Plex Mono, monospace' }}>{item.label}</span>
                            </div>
                        ))}
                    </>
                )}
            </div>

            {/* Peak detection summary */}
            <div className="mt-4 pt-4" style={{ borderTop: '1px solid #334155' }}>
                {peakCell.dateKey && (
                    <p className="text-sm mb-1" style={{ color: '#94A3B8', fontFamily: 'Inter, sans-serif' }}>
                        🎯 <strong style={{ color: '#EF4444' }}>Peak suspicious activity:</strong>{' '}
                        {formatDateLabel(peakCell.dateKey)} at {peakCell.hour}:00 with{' '}
                        <strong style={{ color: '#F59E0B' }}>{peakCell.count}</strong> transactions
                    </p>
                )}
                {peakDay.dateKey && (
                    <p className="text-sm" style={{ color: '#94A3B8', fontFamily: 'Inter, sans-serif' }}>
                        📅 <strong style={{ color: '#F97316' }}>Most active day:</strong>{' '}
                        {formatDateLabel(peakDay.dateKey)} with{' '}
                        <strong style={{ color: '#F59E0B' }}>{peakDay.count}</strong> total suspicious transactions
                    </p>
                )}
            </div>
        </div>
    );
}
