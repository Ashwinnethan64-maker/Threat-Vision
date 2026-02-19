import React, { useState, useMemo } from 'react';

/**
 * FraudRingTable — sortable, paginated table of all detected fraud rings.
 * Clicking a row opens the RiskExplanationPanel for the top member.
 */
export default function FraudRingTable({ fraudRings, suspiciousAccounts, onSelectAccount }) {
    const [sortCol, setSortCol] = useState('risk_score');
    const [sortDir, setSortDir] = useState('desc');
    const [page, setPage] = useState(0);
    const PAGE_SIZE = 10;

    const accountScoreMap = useMemo(() => {
        const map = {};
        for (const acc of suspiciousAccounts) {
            map[acc.account_id] = acc.suspicion_score;
        }
        return map;
    }, [suspiciousAccounts]);

    const sorted = useMemo(() => {
        const arr = [...fraudRings];
        arr.sort((a, b) => {
            let av, bv;
            switch (sortCol) {
                case 'ring_id': av = a.ring_id; bv = b.ring_id; break;
                case 'pattern_type': av = a.pattern_type; bv = b.pattern_type; break;
                case 'member_count': av = (a.member_accounts || []).length; bv = (b.member_accounts || []).length; break;
                case 'risk_score': av = a.risk_score; bv = b.risk_score; break;
                default: av = a.risk_score; bv = b.risk_score;
            }
            if (typeof av === 'string') {
                return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
            }
            return sortDir === 'asc' ? av - bv : bv - av;
        });
        return arr;
    }, [fraudRings, sortCol, sortDir]);

    const totalPages = Math.ceil(sorted.length / PAGE_SIZE);
    const pageData = sorted.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

    const handleSort = (col) => {
        if (sortCol === col) {
            setSortDir(d => d === 'asc' ? 'desc' : 'asc');
        } else {
            setSortCol(col);
            setSortDir('desc');
        }
        setPage(0);
    };

    const handleRowClick = (ring) => {
        const members = ring.member_accounts || [];
        if (members.length === 0) return;
        // Find highest-score member
        const top = members.reduce((best, id) => {
            const score = accountScoreMap[id] || 0;
            return score > (accountScoreMap[best] || 0) ? id : best;
        }, members[0]);
        onSelectAccount(top);
    };

    const getRowStyle = (risk) => {
        if (risk >= 80) return { background: 'rgba(239,68,68,0.12)', borderLeft: '3px solid #EF4444' };
        if (risk >= 60) return { background: 'rgba(249,115,22,0.10)', borderLeft: '3px solid #F97316' };
        if (risk >= 40) return { background: 'rgba(234,179,8,0.09)', borderLeft: '3px solid #EAB308' };
        return { background: 'transparent', borderLeft: '3px solid transparent' };
    };

    const getPatternBadgeStyle = (type) => {
        switch (type) {
            case 'cycle': return { background: 'rgba(239,68,68,0.2)', color: '#FCA5A5' };
            case 'smurfing': return { background: 'rgba(249,115,22,0.2)', color: '#FED7AA' };
            case 'shell': return { background: 'rgba(234,179,8,0.2)', color: '#FDE68A' };
            default: return { background: 'rgba(100,116,139,0.2)', color: '#94A3B8' };
        }
    };

    const SortIcon = ({ col }) => {
        if (sortCol !== col) return <span style={{ color: '#475569' }}>↕</span>;
        return <span style={{ color: '#F59E0B' }}>{sortDir === 'asc' ? '↑' : '↓'}</span>;
    };

    const columns = [
        { key: 'ring_id', label: 'Ring ID' },
        { key: 'pattern_type', label: 'Pattern Type' },
        { key: 'member_count', label: 'Members' },
        { key: 'risk_score', label: 'Risk Score' },
        { key: 'accounts', label: 'Member Accounts' },
    ];

    if (fraudRings.length === 0) {
        return (
            <div className="rounded-xl p-10 text-center" style={{ background: '#1E293B', border: '1px solid #334155' }}>
                <div className="text-4xl mb-3">🔍</div>
                <p className="text-lg font-semibold" style={{ color: '#94A3B8', fontFamily: 'Syne, sans-serif' }}>
                    No Fraud Rings Detected
                </p>
                <p className="text-sm mt-2" style={{ color: '#475569' }}>
                    Upload a CSV with more transaction data to detect patterns.
                </p>
            </div>
        );
    }

    return (
        <div className="fade-in">
            <div className="rounded-xl overflow-hidden" style={{ border: '1px solid #334155' }}>
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr style={{ background: '#0F172A' }}>
                                {columns.map(col => (
                                    <th
                                        key={col.key}
                                        onClick={() => col.key !== 'accounts' && handleSort(col.key)}
                                        className="px-4 py-3 text-left font-semibold text-xs uppercase tracking-wider"
                                        style={{
                                            color: '#94A3B8',
                                            fontFamily: 'IBM Plex Mono, monospace',
                                            cursor: col.key !== 'accounts' ? 'pointer' : 'default',
                                            userSelect: 'none',
                                            whiteSpace: 'nowrap',
                                        }}
                                    >
                                        {col.label} {col.key !== 'accounts' && <SortIcon col={col.key} />}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {pageData.map((ring, idx) => {
                                const members = ring.member_accounts || [];
                                const shown = members.slice(0, 5);
                                const extra = members.length - 5;
                                return (
                                    <tr
                                        key={ring.ring_id}
                                        onClick={() => handleRowClick(ring)}
                                        className="transition-all duration-150 cursor-pointer hover:brightness-125"
                                        style={{
                                            ...getRowStyle(ring.risk_score),
                                            borderBottom: '1px solid #334155',
                                        }}
                                    >
                                        {/* Ring ID */}
                                        <td className="px-4 py-3">
                                            <span className="font-bold font-mono" style={{ color: '#F59E0B', fontFamily: 'IBM Plex Mono, monospace' }}>
                                                {ring.ring_id}
                                            </span>
                                        </td>

                                        {/* Pattern Type */}
                                        <td className="px-4 py-3">
                                            <span className="px-2 py-1 rounded text-xs font-semibold"
                                                style={getPatternBadgeStyle(ring.pattern_type)}>
                                                {ring.pattern_type}
                                            </span>
                                        </td>

                                        {/* Member Count */}
                                        <td className="px-4 py-3">
                                            <span style={{ color: '#F1F5F9', fontFamily: 'IBM Plex Mono, monospace' }}>
                                                {members.length}
                                            </span>
                                        </td>

                                        {/* Risk Score */}
                                        <td className="px-4 py-3">
                                            <div className="flex items-center gap-2">
                                                <div className="w-16 h-1.5 rounded-full overflow-hidden" style={{ background: '#334155' }}>
                                                    <div
                                                        className="h-full rounded-full"
                                                        style={{
                                                            width: `${ring.risk_score}%`,
                                                            background: ring.risk_score >= 80 ? '#EF4444' : ring.risk_score >= 60 ? '#F97316' : '#EAB308',
                                                        }}
                                                    />
                                                </div>
                                                <span className="font-mono text-xs" style={{ color: '#F1F5F9', fontFamily: 'IBM Plex Mono, monospace' }}>
                                                    {ring.risk_score}
                                                </span>
                                            </div>
                                        </td>

                                        {/* Member Accounts */}
                                        <td className="px-4 py-3">
                                            <div className="flex flex-wrap gap-1">
                                                {shown.map(id => (
                                                    <span key={id} className="px-1.5 py-0.5 rounded text-xs"
                                                        style={{ background: '#0F172A', color: '#94A3B8', fontFamily: 'IBM Plex Mono, monospace', border: '1px solid #334155' }}>
                                                        {id}
                                                    </span>
                                                ))}
                                                {extra > 0 && (
                                                    <span className="px-1.5 py-0.5 rounded text-xs"
                                                        style={{ background: '#334155', color: '#F59E0B', fontFamily: 'IBM Plex Mono, monospace' }}>
                                                        +{extra} more
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                    <div className="flex items-center justify-between px-4 py-3" style={{ background: '#0F172A', borderTop: '1px solid #334155' }}>
                        <span className="text-xs" style={{ color: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}>
                            Showing {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, sorted.length)} of {sorted.length} rings
                        </span>
                        <div className="flex gap-2">
                            <button
                                onClick={() => setPage(p => Math.max(0, p - 1))}
                                disabled={page === 0}
                                className="px-3 py-1 rounded text-xs font-semibold transition-all"
                                style={{
                                    background: page === 0 ? '#1E293B' : '#334155',
                                    color: page === 0 ? '#475569' : '#F1F5F9',
                                    cursor: page === 0 ? 'not-allowed' : 'pointer',
                                }}
                            >
                                ← Previous
                            </button>
                            <span className="px-3 py-1 text-xs" style={{ color: '#94A3B8', fontFamily: 'IBM Plex Mono, monospace' }}>
                                {page + 1} / {totalPages}
                            </span>
                            <button
                                onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
                                disabled={page >= totalPages - 1}
                                className="px-3 py-1 rounded text-xs font-semibold transition-all"
                                style={{
                                    background: page >= totalPages - 1 ? '#1E293B' : '#334155',
                                    color: page >= totalPages - 1 ? '#475569' : '#F1F5F9',
                                    cursor: page >= totalPages - 1 ? 'not-allowed' : 'pointer',
                                }}
                            >
                                Next →
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
