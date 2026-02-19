import React, { useState, useMemo } from 'react';

/**
 * SummaryPanel — displays key stats and breakdown of the analysis.
 * Also has the Download JSON button.
 */
export default function SummaryPanel({ analysisResults, onDownload }) {
    const {
        suspiciousAccounts = [],
        fraudRings = [],
        allNodes,
        processingTime = 0,
        cycleCount = 0,
        smurfingCount = 0,
        shellCount = 0,
        smurfingWindows = [],
        jsonOutput,
    } = analysisResults;

    const totalAccounts = allNodes ? allNodes.size : 0;
    const crossRingAccounts = suspiciousAccounts.filter(
        a => a.ring_memberships && a.ring_memberships.length >= 2
    ).length;

    // Find peak suspicious window from smurfingWindows
    const topWindows = useMemo(() => {
        return [...smurfingWindows]
            .sort((a, b) => b.txCount - a.txCount)
            .slice(0, 3);
    }, [smurfingWindows]);

    const formatDate = (d) => {
        if (!d) return 'N/A';
        const date = d instanceof Date ? d : new Date(d);
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    };

    const formatDateRange = (start, end) => {
        if (!start || !end) return 'N/A';
        return `${formatDate(start)}–${formatDate(end)}`;
    };

    const statCards = [
        {
            label: 'Total Accounts Analyzed',
            value: totalAccounts.toLocaleString(),
            icon: '🔍',
            color: '#3B82F6',
        },
        {
            label: 'Suspicious Accounts Flagged',
            value: suspiciousAccounts.length.toLocaleString(),
            icon: '⚠',
            color: '#EF4444',
        },
        {
            label: 'Fraud Rings Detected',
            value: fraudRings.length.toLocaleString(),
            icon: '💍',
            color: '#F59E0B',
        },
        {
            label: 'Processing Time',
            value: `${processingTime}s`,
            icon: '⚡',
            color: '#10B981',
        },
    ];

    return (
        <div className="w-full fade-in">
            {/* Stat cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                {statCards.map((card) => (
                    <div key={card.label} className="rounded-xl p-4 flex flex-col gap-2"
                        style={{ background: '#1E293B', border: '1px solid #334155' }}>
                        <div className="flex items-center gap-2">
                            <span className="text-xl">{card.icon}</span>
                            <span className="text-xs" style={{ color: '#94A3B8', fontFamily: 'Inter, sans-serif' }}>
                                {card.label}
                            </span>
                        </div>
                        <div className="text-2xl font-bold" style={{ color: card.color, fontFamily: 'Syne, sans-serif' }}>
                            {card.value}
                        </div>
                    </div>
                ))}
            </div>

            {/* Bottom row: breakdown + download */}
            <div className="flex flex-col md:flex-row gap-4">
                {/* Pattern breakdown */}
                <div className="flex-1 rounded-xl p-5" style={{ background: '#1E293B', border: '1px solid #334155' }}>
                    <h3 className="text-sm font-semibold mb-4" style={{ color: '#94A3B8', fontFamily: 'Syne, sans-serif', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        Detection Breakdown
                    </h3>
                    <div className="space-y-3">
                        {[
                            { label: 'Cycle Rings Detected', value: cycleCount, icon: '🔄', color: '#EF4444' },
                            { label: 'Smurfing Patterns', value: smurfingCount, icon: '🌊', color: '#F97316' },
                            { label: 'Shell Chains', value: shellCount, icon: '🐚', color: '#EAB308' },
                            { label: 'Cross-Ring Overlap Accounts', value: crossRingAccounts, icon: '🔗', color: '#D946EF' },
                        ].map(item => (
                            <div key={item.label} className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <span>{item.icon}</span>
                                    <span className="text-sm" style={{ color: '#94A3B8' }}>{item.label}</span>
                                </div>
                                <span className="font-bold font-mono text-sm" style={{ color: item.color, fontFamily: 'IBM Plex Mono, monospace' }}>
                                    {item.value}
                                </span>
                            </div>
                        ))}
                    </div>

                    {/* Smurfing windows */}
                    {topWindows.length > 0 && (
                        <div className="mt-4 pt-4" style={{ borderTop: '1px solid #334155' }}>
                            <p className="text-xs font-semibold mb-2" style={{ color: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}>
                                TOP SMURFING WINDOWS
                            </p>
                            <div className="space-y-1">
                                {topWindows.map((w, i) => (
                                    <div key={i} className="text-xs" style={{ color: '#94A3B8', fontFamily: 'IBM Plex Mono, monospace' }}>
                                        {formatDateRange(w.start, w.end)}: {w.txCount} suspicious txs across {w.accounts} accounts
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Download section */}
                <div className="md:w-64 rounded-xl p-5 flex flex-col justify-between"
                    style={{ background: '#1E293B', border: '1px solid #334155' }}>
                    <div>
                        <h3 className="text-sm font-semibold mb-2" style={{ color: '#94A3B8', fontFamily: 'Syne, sans-serif', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            Export Results
                        </h3>
                        <p className="text-xs mb-4" style={{ color: '#64748B' }}>
                            Download the complete fraud analysis as a structured JSON report.
                        </p>
                    </div>
                    <button
                        onClick={onDownload}
                        className="w-full py-3 px-4 rounded-xl font-semibold text-sm transition-all duration-200 hover:opacity-90 active:scale-95 flex items-center justify-center gap-2"
                        style={{ background: '#F59E0B', color: '#0F172A', fontFamily: 'Inter, sans-serif', fontWeight: 700 }}
                    >
                        <span>⬇</span> Download JSON
                    </button>
                    <p className="text-xs mt-2 text-center" style={{ color: '#475569' }}>
                        fraud_analysis.json
                    </p>
                </div>
            </div>
        </div>
    );
}
