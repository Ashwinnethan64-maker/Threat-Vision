import React, { useMemo } from 'react';
import { getScoreBreakdown } from '../algorithms/suspicionScorer.js';

/**
 * RiskExplanationPanel — slide-in right drawer with plain-English risk narrative.
 * Innovation Feature 2.
 */
export default function RiskExplanationPanel({ isOpen, onClose, accountId, suspiciousAccounts, nodeStats, transactions, fraudRings }) {
    const account = useMemo(() => {
        if (!accountId || !suspiciousAccounts) return null;
        return suspiciousAccounts.find(a => a.account_id === accountId) || null;
    }, [accountId, suspiciousAccounts]);

    const stats = account ? nodeStats[account.account_id] : null;
    const ring = account ? fraudRings.find(r => r.ring_id === account.ring_id) : null;

    const ringMemberships = useMemo(() => {
        if (!account || !stats) return [];
        return stats.ringMemberships || [];
    }, [account, stats]);

    const { breakdown } = useMemo(() => {
        if (!account) return { breakdown: [] };
        return getScoreBreakdown(account.account_id, account.detected_patterns || [], nodeStats, ringMemberships.length);
    }, [account, nodeStats, ringMemberships]);

    const scoreColor = (score) => {
        if (score >= 75) return '#EF4444';
        if (score >= 50) return '#F97316';
        if (score >= 25) return '#EAB308';
        return '#6B7280';
    };

    const riskLabel = (score) => {
        if (score >= 75) return 'CRITICAL';
        if (score >= 50) return 'HIGH';
        if (score >= 25) return 'MEDIUM';
        return 'LOW';
    };

    const formatTs = (ts) => {
        if (!ts) return 'N/A';
        const d = ts instanceof Date ? ts : new Date(ts);
        if (isNaN(d.getTime())) return 'N/A';
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
            ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    };

    const activePeriodDays = useMemo(() => {
        if (!stats || !stats.timestamps || stats.timestamps.length < 2) return 0;
        const times = stats.timestamps.map(t => (t instanceof Date ? t.getTime() : new Date(t).getTime()));
        return Math.round((Math.max(...times) - Math.min(...times)) / (24 * 60 * 60 * 1000));
    }, [stats]);

    // Account-specific tx data
    const accountTxs = useMemo(() => {
        if (!accountId) return [];
        return transactions.filter(t =>
            String(t.sender_id).trim() === accountId || String(t.receiver_id).trim() === accountId
        );
    }, [accountId, transactions]);

    const windowHours = useMemo(() => {
        if (!stats || !stats.timestamps || stats.timestamps.length < 2) return 0;
        const times = stats.timestamps.map(t => t instanceof Date ? t.getTime() : new Date(t).getTime());
        return Math.round((Math.max(...times) - Math.min(...times)) / (60 * 60 * 1000));
    }, [stats]);

    /**
     * Generate plain-English narrative from detected_patterns.
     */
    const narrative = useMemo(() => {
        if (!account || !stats) return [];
        const parts = [];
        const patterns = account.detected_patterns || [];
        const id = account.account_id;

        if (patterns.includes('cycle_length_3')) {
            parts.push(
                `This account is part of a 3-hop circular fund routing ring. Money flows from ${id} → [next] → [next] → back to ${id}, a classic layering technique used to obscure the origin of illicit funds. This is the highest-risk cycle pattern — money returns to its origin in just 3 hops.`
            );
        }
        if (patterns.includes('cycle_length_4')) {
            parts.push(
                `This account participates in a 4-hop circular routing ring, adding an extra layer of obfuscation compared to a 3-hop cycle. The extra hop makes the laundering trail harder to follow.`
            );
        }
        if (patterns.includes('cycle_length_5')) {
            parts.push(
                `This account is embedded in a 5-hop circular routing network — the most complex cycle pattern detected. Funds pass through 5 accounts before returning to origin, creating significant tracing difficulty.`
            );
        }
        if (patterns.includes('fan_in')) {
            const senders = stats.uniqueSenders ? stats.uniqueSenders.size : 0;
            const totalReceived = stats.totalReceived ? stats.totalReceived.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }) : '$0';
            parts.push(
                `This account received funds from ${senders} unique senders within a ${windowHours}-hour window totalling ${totalReceived} in suspicious inflows. This fan-in aggregation pattern is consistent with smurfing — breaking large sums into smaller deposits across many accounts to avoid reporting thresholds.`
            );
        }
        if (patterns.includes('fan_out')) {
            const receivers = stats.uniqueReceivers ? stats.uniqueReceivers.size : 0;
            parts.push(
                `This account rapidly dispersed funds to ${receivers} unique receivers within a ${windowHours}-hour window. This fan-out dispersal pattern suggests this account acts as a distribution hub, a key role in money mule networks.`
            );
        }
        if (patterns.includes('shell_chain')) {
            parts.push(
                `This account shows characteristics of a shell account — it has only ${stats.txCount} total transactions and acts purely as a pass-through node. Shell accounts are used to add layers between the criminal source and the final destination, making fund tracing harder.`
            );
        }
        if (patterns.includes('high_velocity')) {
            const txInWindow = accountTxs.length;
            parts.push(
                `The transaction velocity for this account is abnormally high — ${txInWindow} transactions occurred within a ${Math.min(windowHours, 6)}-hour window, suggesting automated or coordinated activity rather than normal human banking behavior.`
            );
        }

        // Score breakdown
        const breakdownText = breakdown.map(b => `${b.label}: +${b.score}`).join(', ');
        parts.push(
            `Suspicion score breakdown: ${breakdownText}. Final score: ${account.suspicion_score}/100.`
        );

        // Ring context
        if (ring) {
            parts.push(
                `This account is a member of ${ring.ring_id} (${ring.pattern_type} ring) containing ${(ring.member_accounts || []).length} accounts. Ring risk score: ${ring.risk_score}/100.`
            );
        }

        // Multi-ring warning
        if (ringMemberships.length > 1) {
            parts.push(
                `⚠ This account appears in ${ringMemberships.length} different fraud rings (${ringMemberships.join(', ')}), indicating it may be a central node in multiple overlapping criminal networks.`
            );
        }

        return parts;
    }, [account, stats, windowHours, breakdown, ring, ringMemberships, accountTxs]);

    const earliestTs = stats && stats.timestamps && stats.timestamps.length > 0
        ? new Date(Math.min(...stats.timestamps.map(t => t instanceof Date ? t.getTime() : new Date(t).getTime())))
        : null;
    const latestTs = stats && stats.timestamps && stats.timestamps.length > 0
        ? new Date(Math.max(...stats.timestamps.map(t => t instanceof Date ? t.getTime() : new Date(t).getTime())))
        : null;

    return (
        <>
            {/* Overlay */}
            {isOpen && (
                <div
                    className="fixed inset-0 z-40"
                    style={{ background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(2px)' }}
                    onClick={onClose}
                />
            )}

            {/* Panel */}
            <div
                className="fixed top-0 right-0 h-full z-50 overflow-y-auto"
                style={{
                    width: '420px',
                    maxWidth: '100vw',
                    background: '#1E293B',
                    borderLeft: '1px solid #334155',
                    transform: isOpen ? 'translateX(0)' : 'translateX(100%)',
                    transition: 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                    boxShadow: '-8px 0 40px rgba(0,0,0,0.5)',
                }}
            >
                {account ? (
                    <div className="p-5">
                        {/* Header */}
                        <div className="flex items-start justify-between mb-5">
                            <div>
                                <h2 className="text-lg font-bold" style={{ color: '#F1F5F9', fontFamily: 'Syne, sans-serif' }}>
                                    🔍 Risk Analysis
                                </h2>
                                <p className="text-sm mt-0.5" style={{ color: '#F59E0B', fontFamily: 'IBM Plex Mono, monospace' }}>
                                    {account.account_id}
                                </p>
                            </div>
                            <button
                                onClick={onClose}
                                className="text-2xl leading-none transition-colors hover:text-white"
                                style={{ color: '#94A3B8' }}
                            >
                                ×
                            </button>
                        </div>

                        {/* Score badge */}
                        <div className="flex items-center gap-4 mb-5" style={{ background: '#0F172A', borderRadius: '12px', padding: '16px' }}>
                            <div
                                className="flex items-center justify-center rounded-full font-bold text-white"
                                style={{
                                    width: '72px',
                                    height: '72px',
                                    minWidth: '72px',
                                    background: scoreColor(account.suspicion_score),
                                    fontFamily: 'Syne, sans-serif',
                                    fontSize: '22px',
                                    boxShadow: `0 0 20px ${scoreColor(account.suspicion_score)}66`,
                                }}
                            >
                                {account.suspicion_score}
                            </div>
                            <div>
                                <div className="text-xs mb-1" style={{ color: '#94A3B8' }}>Suspicion Score</div>
                                <div className="text-2xl font-bold" style={{ color: scoreColor(account.suspicion_score), fontFamily: 'Syne, sans-serif' }}>
                                    {riskLabel(account.suspicion_score)}
                                </div>
                                <div className="text-xs mt-1" style={{ color: '#64748B' }}>
                                    {account.ring_id || 'No ring assigned'}
                                </div>
                            </div>
                        </div>

                        {/* Patterns */}
                        <div className="flex flex-wrap gap-1.5 mb-5">
                            {(account.detected_patterns || []).map(p => (
                                <span key={p} className="px-2 py-1 rounded text-xs"
                                    style={{ background: '#334155', color: '#F59E0B', fontFamily: 'IBM Plex Mono, monospace' }}>
                                    {p}
                                </span>
                            ))}
                        </div>

                        {/* Score breakdown */}
                        <div className="mb-5 p-3 rounded-lg" style={{ background: '#0F172A', border: '1px solid #334155' }}>
                            <p className="text-xs font-semibold mb-2" style={{ color: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}>
                                SCORE BREAKDOWN
                            </p>
                            {breakdown.map((item, i) => (
                                <div key={i} className="flex justify-between items-center py-0.5">
                                    <span className="text-xs" style={{ color: '#94A3B8' }}>{item.label}</span>
                                    <span className="text-xs font-bold" style={{ color: '#10B981', fontFamily: 'IBM Plex Mono, monospace' }}>
                                        +{item.score}
                                    </span>
                                </div>
                            ))}
                            <div className="flex justify-between items-center pt-1 mt-1" style={{ borderTop: '1px solid #334155' }}>
                                <span className="text-xs font-semibold" style={{ color: '#F1F5F9' }}>Final Score</span>
                                <span className="text-sm font-bold" style={{ color: scoreColor(account.suspicion_score), fontFamily: 'IBM Plex Mono, monospace' }}>
                                    {account.suspicion_score}/100
                                </span>
                            </div>
                        </div>

                        {/* Narrative */}
                        <div className="mb-5">
                            <p className="text-xs font-semibold mb-3" style={{ color: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}>
                                RISK NARRATIVE
                            </p>
                            <div className="space-y-3">
                                {narrative.map((para, i) => (
                                    <p key={i} className="text-sm leading-relaxed"
                                        style={{
                                            color: para.startsWith('⚠') ? '#FCD34D' : '#94A3B8',
                                            fontFamily: 'Inter, sans-serif',
                                        }}>
                                        {para}
                                    </p>
                                ))}
                            </div>
                        </div>

                        {/* Stats grid */}
                        <div className="p-3 rounded-lg" style={{ background: '#0F172A', border: '1px solid #334155' }}>
                            <p className="text-xs font-semibold mb-3" style={{ color: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}>
                                ACCOUNT STATISTICS
                            </p>
                            <div className="grid grid-cols-2 gap-2">
                                {[
                                    { label: 'Total Transactions', value: stats?.txCount ?? 0 },
                                    {
                                        label: 'Total Sent', value: `$${(stats?.totalSent ?? 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}`
                                    },
                                    {
                                        label: 'Total Received', value: `$${(stats?.totalReceived ?? 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}`
                                    },
                                    {
                                        label: 'Unique Counterparties',
                                        value: ((stats?.uniqueSenders?.size ?? 0) + (stats?.uniqueReceivers?.size ?? 0))
                                    },
                                    { label: 'First Seen', value: formatTs(earliestTs) },
                                    { label: 'Last Seen', value: formatTs(latestTs) },
                                    { label: 'Active Period', value: `${activePeriodDays} days` },
                                    { label: 'Ring Memberships', value: ringMemberships.length },
                                ].map(item => (
                                    <div key={item.label} className="p-2 rounded" style={{ background: '#1E293B' }}>
                                        <div className="text-xs mb-0.5" style={{ color: '#64748B' }}>{item.label}</div>
                                        <div className="text-sm font-semibold" style={{ color: '#F1F5F9', fontFamily: 'IBM Plex Mono, monospace', wordBreak: 'break-all' }}>
                                            {String(item.value)}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Ring memberships */}
                        {ringMemberships.length > 0 && (
                            <div className="mt-4 p-3 rounded-lg" style={{ background: '#0F172A', border: '1px solid #334155' }}>
                                <p className="text-xs font-semibold mb-2" style={{ color: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}>
                                    RING MEMBERSHIPS
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                    {ringMemberships.map(r => (
                                        <span key={r} className="px-2 py-1 rounded text-xs"
                                            style={{ background: '#334155', color: '#D946EF', fontFamily: 'IBM Plex Mono, monospace' }}>
                                            {r}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Close button */}
                        <button
                            onClick={onClose}
                            className="w-full mt-5 py-3 rounded-xl font-semibold text-sm transition-all hover:opacity-80"
                            style={{ background: '#334155', color: '#F1F5F9' }}
                        >
                            Close Panel
                        </button>
                    </div>
                ) : (
                    <div className="p-5 flex flex-col items-center justify-center h-full">
                        <div className="text-4xl mb-3">🔍</div>
                        <p style={{ color: '#94A3B8', fontFamily: 'Syne, sans-serif' }}>
                            Select an account to see details
                        </p>
                        <button onClick={onClose} className="mt-6 px-4 py-2 rounded-lg text-sm" style={{ background: '#334155', color: '#F1F5F9' }}>
                            Close
                        </button>
                    </div>
                )}
            </div>
        </>
    );
}
