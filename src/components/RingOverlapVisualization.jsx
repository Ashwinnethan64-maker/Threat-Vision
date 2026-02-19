import React, { useState, useMemo } from 'react';

/**
 * RingOverlapVisualization — SVG Venn-style diagram showing ring overlaps.
 * Innovation Feature 4. Pure SVG + React, no external library.
 */
export default function RingOverlapVisualization({ fraudRings, suspiciousAccounts, nodeStats }) {
    const [hoveredRing, setHoveredRing] = useState(null);
    const [hoveredAccount, setHoveredAccount] = useState(null);

    const accountScoreMap = useMemo(() => {
        const map = {};
        for (const acc of suspiciousAccounts) map[acc.account_id] = acc.suspicion_score;
        return map;
    }, [suspiciousAccounts]);

    // Find overlap accounts
    const overlapAccounts = useMemo(() => {
        return suspiciousAccounts.filter(acc => {
            const stats = nodeStats[acc.account_id];
            return stats && stats.ringMemberships && stats.ringMemberships.length >= 2;
        });
    }, [suspiciousAccounts, nodeStats]);

    const sortedOverlap = useMemo(() => {
        return [...overlapAccounts].sort((a, b) => {
            const aRings = (nodeStats[a.account_id]?.ringMemberships || []).length;
            const bRings = (nodeStats[b.account_id]?.ringMemberships || []).length;
            if (bRings !== aRings) return bRings - aRings;
            return b.suspicion_score - a.suspicion_score;
        });
    }, [overlapAccounts, nodeStats]);

    // Compute ring circle positions (evenly spaced around center)
    const SVG_W = 600;
    const SVG_H = 400;
    const CX = SVG_W / 2;
    const CY = SVG_H / 2;
    const RING_ORBIT = 130;

    const ringPositions = useMemo(() => {
        const positions = {};
        fraudRings.forEach((ring, i) => {
            const angle = (2 * Math.PI * i) / fraudRings.length - Math.PI / 2;
            const radius = Math.min(80, 20 + (ring.member_accounts || []).length * 3);

            // Groups sharing accounts are pulled closer together
            const sharedWithOthers = fraudRings.some((other, j) => {
                if (i === j) return false;
                const setA = new Set(ring.member_accounts || []);
                return (other.member_accounts || []).some(m => setA.has(m));
            });

            const orbitDist = fraudRings.length <= 1 ? 0 : (sharedWithOthers ? RING_ORBIT * 0.75 : RING_ORBIT);

            positions[ring.ring_id] = {
                x: CX + orbitDist * Math.cos(angle),
                y: CY + orbitDist * Math.sin(angle),
                r: radius,
            };
        });
        return positions;
    }, [fraudRings]);

    const ringColor = (type) => {
        switch (type) {
            case 'cycle': return '#EF4444';
            case 'smurfing': return '#F97316';
            case 'shell': return '#EAB308';
            default: return '#6B7280';
        }
    };

    // Compute overlap diamond positions between pairs of rings
    const overlapDiamonds = useMemo(() => {
        const diamonds = [];
        for (const acc of overlapAccounts) {
            const memberships = nodeStats[acc.account_id]?.ringMemberships || [];
            if (memberships.length < 2) continue;

            // Place diamond at midpoint between first two rings it belongs to
            const posA = ringPositions[memberships[0]];
            const posB = ringPositions[memberships[1]];
            if (!posA || !posB) continue;

            diamonds.push({
                account_id: acc.account_id,
                x: (posA.x + posB.x) / 2,
                y: (posA.y + posB.y) / 2,
                memberships,
                score: acc.suspicion_score,
            });
        }
        return diamonds;
    }, [overlapAccounts, ringPositions, nodeStats]);

    // Compute connecting lines between rings that share ≥1 account
    const connectingLines = useMemo(() => {
        const lines = [];
        for (let i = 0; i < fraudRings.length; i++) {
            for (let j = i + 1; j < fraudRings.length; j++) {
                const rA = fraudRings[i];
                const rB = fraudRings[j];
                const setA = new Set(rA.member_accounts || []);
                const shared = (rB.member_accounts || []).filter(m => setA.has(m));
                if (shared.length > 0) {
                    const posA = ringPositions[rA.ring_id];
                    const posB = ringPositions[rB.ring_id];
                    if (posA && posB) {
                        lines.push({
                            x1: posA.x, y1: posA.y,
                            x2: posB.x, y2: posB.y,
                            count: shared.length,
                            midX: (posA.x + posB.x) / 2,
                            midY: (posA.y + posB.y) / 2,
                        });
                    }
                }
            }
        }
        return lines;
    }, [fraudRings, ringPositions]);

    if (fraudRings.length === 0) {
        return (
            <div className="rounded-xl p-10 text-center" style={{ background: '#1E293B', border: '1px solid #334155' }}>
                <p className="text-lg font-semibold" style={{ color: '#94A3B8', fontFamily: 'Syne, sans-serif' }}>
                    No fraud rings to visualize
                </p>
            </div>
        );
    }

    return (
        <div className="fade-in rounded-xl p-5" style={{ background: '#1E293B', border: '1px solid #334155' }}>
            <div className="mb-4">
                <h2 className="text-lg font-bold" style={{ color: '#F1F5F9', fontFamily: 'Syne, sans-serif' }}>
                    🔗 Ring Overlap Visualization
                </h2>
                <p className="text-xs mt-1" style={{ color: '#94A3B8' }}>
                    SVG diagram showing accounts belonging to multiple rings simultaneously — the "spine" of the criminal network.
                </p>
            </div>

            {/* SVG Canvas */}
            <div className="rounded-xl overflow-hidden" style={{ background: '#0F172A', border: '1px solid #334155' }}>
                <svg
                    viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                    width="100%"
                    style={{ maxHeight: '400px' }}
                >
                    <defs>
                        <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="10" refY="3.5" orient="auto">
                            <polygon points="0 0, 10 3.5, 0 7" fill="#7C3AED" />
                        </marker>
                    </defs>

                    {/* Connecting lines */}
                    {connectingLines.map((line, i) => (
                        <g key={i}>
                            <line
                                x1={line.x1} y1={line.y1}
                                x2={line.x2} y2={line.y2}
                                stroke="#7C3AED"
                                strokeWidth="2"
                                strokeDasharray="6 3"
                                opacity="0.7"
                            />
                            <rect
                                x={line.midX - 28} y={line.midY - 9}
                                width="56" height="18" rx="4"
                                fill="rgba(124,58,237,0.2)"
                                stroke="#7C3AED" strokeWidth="1"
                            />
                            <text
                                x={line.midX} y={line.midY + 4}
                                textAnchor="middle"
                                fill="#C4B5FD"
                                fontSize="10"
                                fontFamily="IBM Plex Mono, monospace"
                            >
                                {line.count} shared
                            </text>
                        </g>
                    ))}

                    {/* Ring circles */}
                    {fraudRings.map(ring => {
                        const pos = ringPositions[ring.ring_id];
                        if (!pos) return null;
                        const isHovered = hoveredRing === ring.ring_id;
                        const color = ringColor(ring.pattern_type);
                        const memberCount = (ring.member_accounts || []).length;

                        // Find rings this ring overlaps with
                        const overlappingRings = fraudRings
                            .filter(r => r.ring_id !== ring.ring_id)
                            .filter(r => {
                                const setA = new Set(ring.member_accounts || []);
                                return (r.member_accounts || []).some(m => setA.has(m));
                            })
                            .map(r => r.ring_id);

                        return (
                            <g key={ring.ring_id}>
                                <circle
                                    cx={pos.x} cy={pos.y} r={pos.r}
                                    fill={color + (isHovered ? 'CC' : '33')}
                                    stroke={color}
                                    strokeWidth={isHovered ? 3 : 2}
                                    style={{ cursor: 'pointer', transition: 'all 0.2s' }}
                                    onMouseEnter={() => setHoveredRing(ring.ring_id)}
                                    onMouseLeave={() => setHoveredRing(null)}
                                />
                                <text
                                    x={pos.x} y={pos.y - 5}
                                    textAnchor="middle"
                                    fill="#F1F5F9"
                                    fontSize="11"
                                    fontFamily="IBM Plex Mono, monospace"
                                    fontWeight="bold"
                                    style={{ pointerEvents: 'none' }}
                                >
                                    {ring.ring_id}
                                </text>
                                <text
                                    x={pos.x} y={pos.y + 10}
                                    textAnchor="middle"
                                    fill="#94A3B8"
                                    fontSize="9"
                                    fontFamily="IBM Plex Mono, monospace"
                                    style={{ pointerEvents: 'none' }}
                                >
                                    {memberCount} accts
                                </text>

                                {/* Hover tooltip for ring circle */}
                                {isHovered && (
                                    <foreignObject
                                        x={Math.min(pos.x + pos.r + 5, SVG_W - 160)}
                                        y={Math.max(pos.y - 60, 0)}
                                        width="155" height="120"
                                    >
                                        <div xmlns="http://www.w3.org/1999/xhtml"
                                            style={{
                                                background: '#0F172A',
                                                border: '1px solid #334155',
                                                borderRadius: '8px',
                                                padding: '8px',
                                                fontSize: '10px',
                                                fontFamily: 'IBM Plex Mono, monospace',
                                                color: '#F1F5F9',
                                            }}>
                                            <strong style={{ color: '#F59E0B' }}>{ring.ring_id}</strong><br />
                                            Type: {ring.pattern_type}<br />
                                            Members: {memberCount}<br />
                                            Risk: {ring.risk_score}<br />
                                            {overlappingRings.length > 0 && (
                                                <>Shared with: {overlappingRings.join(', ')}</>
                                            )}
                                        </div>
                                    </foreignObject>
                                )}
                            </g>
                        );
                    })}

                    {/* Overlap account diamonds */}
                    {overlapDiamonds.map((d, i) => {
                        const isHovered = hoveredAccount === d.account_id;
                        const size = 10;

                        return (
                            <g key={d.account_id}>
                                <polygon
                                    points={`${d.x},${d.y - size} ${d.x + size},${d.y} ${d.x},${d.y + size} ${d.x - size},${d.y}`}
                                    fill={isHovered ? '#D946EF' : 'white'}
                                    stroke="#EF4444"
                                    strokeWidth="2"
                                    style={{ cursor: 'pointer' }}
                                    onMouseEnter={() => setHoveredAccount(d.account_id)}
                                    onMouseLeave={() => setHoveredAccount(null)}
                                />

                                {/* Hover tooltip for overlap account */}
                                {isHovered && (
                                    <foreignObject
                                        x={Math.min(d.x + 14, SVG_W - 160)}
                                        y={Math.max(d.y - 50, 0)}
                                        width="155" height="90"
                                    >
                                        <div xmlns="http://www.w3.org/1999/xhtml"
                                            style={{
                                                background: '#0F172A',
                                                border: '1px solid #D946EF',
                                                borderRadius: '8px',
                                                padding: '8px',
                                                fontSize: '10px',
                                                fontFamily: 'IBM Plex Mono, monospace',
                                                color: '#F1F5F9',
                                            }}>
                                            <strong style={{ color: '#D946EF' }}>{d.account_id}</strong><br />
                                            Score: {d.score}<br />
                                            Rings: {d.memberships.join(', ')}
                                        </div>
                                    </foreignObject>
                                )}
                            </g>
                        );
                    })}
                </svg>
            </div>

            {/* Legend */}
            <div className="flex flex-wrap gap-4 mt-3">
                {[
                    { color: '#EF4444', label: 'Cycle Ring' },
                    { color: '#F97316', label: 'Smurfing Ring' },
                    { color: '#EAB308', label: 'Shell Ring' },
                ].map(item => (
                    <div key={item.label} className="flex items-center gap-1.5">
                        <div className="w-3 h-3 rounded-full" style={{ background: item.color, opacity: 0.6 }} />
                        <span className="text-xs" style={{ color: '#94A3B8', fontFamily: 'IBM Plex Mono, monospace' }}>{item.label}</span>
                    </div>
                ))}
                <div className="flex items-center gap-1.5">
                    <div style={{ width: 10, height: 10, background: 'white', borderRadius: 0, transform: 'rotate(45deg)', border: '1px solid #EF4444' }} />
                    <span className="text-xs" style={{ color: '#94A3B8', fontFamily: 'IBM Plex Mono, monospace' }}>Cross-Ring Account ◆</span>
                </div>
                <div className="flex items-center gap-1.5">
                    <div style={{ width: 20, height: 2, background: '#7C3AED', borderTop: '2px dashed #7C3AED' }} />
                    <span className="text-xs" style={{ color: '#94A3B8', fontFamily: 'IBM Plex Mono, monospace' }}>Shared Members</span>
                </div>
            </div>

            {/* Cross-ring ranked list */}
            <div className="mt-5 pt-4" style={{ borderTop: '1px solid #334155' }}>
                <h3 className="text-sm font-bold mb-3" style={{ color: '#F1F5F9', fontFamily: 'Syne, sans-serif' }}>
                    🔗 Cross-Ring Accounts (Most Dangerous Nodes)
                </h3>

                {sortedOverlap.length === 0 ? (
                    <p className="text-sm" style={{ color: '#94A3B8' }}>
                        No cross-ring account overlap detected in this dataset.
                    </p>
                ) : (
                    <div className="space-y-2">
                        {sortedOverlap.map((acc, i) => {
                            const memberships = nodeStats[acc.account_id]?.ringMemberships || [];
                            const isTop = i === 0;
                            return (
                                <div key={acc.account_id}
                                    className="flex items-center justify-between p-3 rounded-lg"
                                    style={{ background: '#0F172A', border: `1px solid ${isTop ? '#D946EF' : '#334155'}` }}>
                                    <div className="flex items-center gap-2 min-w-0">
                                        {isTop && (
                                            <span className="text-xs px-2 py-0.5 rounded font-bold"
                                                style={{ background: '#D946EF', color: 'white', whiteSpace: 'nowrap' }}>
                                                ⚠ HIGHEST RISK
                                            </span>
                                        )}
                                        <span className="font-mono text-sm truncate" style={{ color: '#F59E0B', fontFamily: 'IBM Plex Mono, monospace' }}>
                                            {acc.account_id}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-3 shrink-0 ml-2">
                                        <span className="text-xs" style={{ color: '#94A3B8' }}>
                                            {memberships.length} rings
                                        </span>
                                        <span className="text-xs font-bold" style={{ color: '#EF4444', fontFamily: 'IBM Plex Mono, monospace' }}>
                                            {acc.suspicion_score}
                                        </span>
                                        <div className="flex gap-1">
                                            {memberships.slice(0, 3).map(r => (
                                                <span key={r} className="px-1.5 py-0.5 rounded text-xs"
                                                    style={{ background: '#334155', color: '#D946EF', fontFamily: 'IBM Plex Mono, monospace' }}>
                                                    {r}
                                                </span>
                                            ))}
                                            {memberships.length > 3 && (
                                                <span className="text-xs" style={{ color: '#64748B' }}>+{memberships.length - 3}</span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
