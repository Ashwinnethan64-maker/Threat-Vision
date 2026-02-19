import React, { useState, useCallback } from 'react';

// Algorithms
import { buildGraph, isLegitimateAccount } from './algorithms/graphBuilder.js';
import { detectCycles } from './algorithms/cycleDetector.js';
import { detectSmurfing } from './algorithms/smurfingDetector.js';
import { detectShellChains } from './algorithms/shellDetector.js';
import { calculateSuspicionScore, calculateRingRiskScore } from './algorithms/suspicionScorer.js';

// Utils
import { generateJSON, downloadJSON } from './utils/jsonExporter.js';

// Components
import CSVUploader from './components/CSVUploader.jsx';
import GraphVisualization from './components/GraphVisualization.jsx';
import FraudRingTable from './components/FraudRingTable.jsx';
import SummaryPanel from './components/SummaryPanel.jsx';
import TemporalHeatmap from './components/TemporalHeatmap.jsx';
import RiskExplanationPanel from './components/RiskExplanationPanel.jsx';
import RingOverlapVisualization from './components/RingOverlapVisualization.jsx';

const TABS = [
    { id: 'graph', label: '🕸 Graph View' },
    { id: 'table', label: '💍 Fraud Rings' },
    { id: 'heatmap', label: '🔥 Timeline Heatmap' },
    { id: 'overlap', label: '🔗 Ring Overlap' },
    { id: 'json', label: '📄 JSON Export' },
];

export default function App() {
    const [csvData, setCsvData] = useState(null);       // parsed transactions array
    const [analysisResults, setAnalysisResults] = useState(null);
    const [isProcessing, setIsProcessing] = useState(false);
    const [error, setError] = useState('');
    const [activeTab, setActiveTab] = useState('graph');
    const [selectedAccount, setSelectedAccount] = useState(null);
    const [isPanelOpen, setIsPanelOpen] = useState(false);

    const runAnalysis = useCallback((transactions) => {
        setIsProcessing(true);
        setError('');

        // Defer to next tick to allow loading UI to render
        setTimeout(() => {
            try {
                const startTimeMs = Date.now();

                // STEP 1: Build graph
                const { graph, reverseGraph, nodeStats, allNodes, edges } = buildGraph(transactions);

                // STEP 2: Run all detectors
                const cycleRings = detectCycles(graph, nodeStats);
                const smurfingRings = detectSmurfing(transactions, nodeStats);
                const shellRings = detectShellChains(graph, nodeStats);

                // STEP 3: Collect and assign Ring IDs
                const allRings = [...cycleRings, ...smurfingRings, ...shellRings];

                // Deduplicate rings by canonical key
                const ringMap = new Map(); // canonicalKey → ring object
                for (const ring of allRings) {
                    const key = [...ring.members].sort().join('|');
                    if (!ringMap.has(key)) {
                        ringMap.set(key, ring);
                    } else {
                        // Merge detected_patterns
                        const existing = ringMap.get(key);
                        const merged = new Set([...existing.detected_patterns, ...ring.detected_patterns]);
                        existing.detected_patterns = [...merged];
                    }
                }

                const uniqueRings = [...ringMap.values()];

                // Assign Ring IDs, sorted by risk (we'll compute scores first)
                // First pass: collect all account patterns
                const accountPatternsMap = {}; // accountId → Set of patterns
                const accountRingsMap = {};    // accountId → [ring canonical keys]

                for (const [key, ring] of ringMap.entries()) {
                    for (const member of ring.members) {
                        if (!accountPatternsMap[member]) accountPatternsMap[member] = new Set();
                        for (const p of ring.detected_patterns) accountPatternsMap[member].add(p);
                        if (!accountRingsMap[member]) accountRingsMap[member] = [];
                        accountRingsMap[member].push(key);
                    }
                }

                // Compute preliminary suspicion scores (ring count = 1 for first pass)
                const prelimScores = {};
                for (const [accountId, patternsSet] of Object.entries(accountPatternsMap)) {
                    if (isLegitimateAccount(accountId, nodeStats)) continue;
                    const ringCount = accountRingsMap[accountId]?.length || 1;
                    prelimScores[accountId] = calculateSuspicionScore(
                        accountId,
                        [...patternsSet],
                        nodeStats,
                        transactions,
                        ringCount
                    );
                }

                // Compute preliminary ring risk scores
                const ringPrelimScores = {};
                for (const [key, ring] of ringMap.entries()) {
                    const memberScores = ring.members
                        .filter(m => !isLegitimateAccount(m, nodeStats))
                        .map(m => prelimScores[m] || 0);
                    ringPrelimScores[key] = calculateRingRiskScore(memberScores);
                }

                // Sort rings by risk score descending, assign Ring IDs
                const sortedRingKeys = [...ringMap.keys()].sort((a, b) => (ringPrelimScores[b] || 0) - (ringPrelimScores[a] || 0));

                const ringIdMap = {}; // canonicalKey → ring_id string
                sortedRingKeys.forEach((key, i) => {
                    ringIdMap[key] = `RING_${String(i + 1).padStart(3, '0')}`;
                });

                // Populate nodeStats ringMemberships with ALL ring_ids
                for (const [key, ring] of ringMap.entries()) {
                    const ringId = ringIdMap[key];
                    for (const member of ring.members) {
                        if (isLegitimateAccount(member, nodeStats)) continue;
                        if (!nodeStats[member].ringMemberships) nodeStats[member].ringMemberships = [];
                        if (!nodeStats[member].ringMemberships.includes(ringId)) {
                            nodeStats[member].ringMemberships.push(ringId);
                        }
                    }
                }

                // Final suspicion score computation (with correct ring counts)
                const finalScores = {};
                for (const [accountId, patternsSet] of Object.entries(accountPatternsMap)) {
                    if (isLegitimateAccount(accountId, nodeStats)) continue;
                    const ringCount = nodeStats[accountId]?.ringMemberships?.length || 1;
                    finalScores[accountId] = calculateSuspicionScore(
                        accountId,
                        [...patternsSet],
                        nodeStats,
                        transactions,
                        ringCount
                    );
                }

                // Build fraud rings final array
                const fraudRings = sortedRingKeys.map(key => {
                    const ring = ringMap.get(key);
                    const ringId = ringIdMap[key];
                    const suspiciousMembers = ring.members.filter(m => !isLegitimateAccount(m, nodeStats));
                    const memberScores = suspiciousMembers.map(m => finalScores[m] || 0);
                    const riskScore = calculateRingRiskScore(memberScores);
                    return {
                        ring_id: ringId,
                        member_accounts: suspiciousMembers,
                        pattern_type: ring.pattern_type,
                        risk_score: riskScore,
                        detected_patterns: ring.detected_patterns,
                        // smurfing-specific
                        windowStartTime: ring.windowStartTime,
                        windowEndTime: ring.windowEndTime,
                    };
                });

                // Build suspicious accounts — primary ring = highest risk ring
                const suspiciousAccounts = [];
                for (const [accountId, patternsSet] of Object.entries(accountPatternsMap)) {
                    if (isLegitimateAccount(accountId, nodeStats)) continue;
                    const score = finalScores[accountId] || 0;
                    const memberships = nodeStats[accountId]?.ringMemberships || [];

                    // Assign primary ring = highest risk membership
                    let primaryRing = memberships[0] || null;
                    let maxRisk = 0;
                    for (const rid of memberships) {
                        const ring = fraudRings.find(r => r.ring_id === rid);
                        if (ring && ring.risk_score > maxRisk) {
                            maxRisk = ring.risk_score;
                            primaryRing = rid;
                        }
                    }

                    suspiciousAccounts.push({
                        account_id: accountId,
                        suspicion_score: score,
                        detected_patterns: [...patternsSet].filter(p => [
                            'cycle_length_3', 'cycle_length_4', 'cycle_length_5',
                            'fan_in', 'fan_out', 'shell_chain', 'high_velocity',
                        ].includes(p)),
                        ring_id: primaryRing,
                        ring_memberships: memberships,
                    });
                }

                // Sort suspicious accounts by score descending
                suspiciousAccounts.sort((a, b) => b.suspicion_score - a.suspicion_score);

                // Build smurfing windows summary for SummaryPanel
                const smurfingWindows = smurfingRings.map(ring => ({
                    start: ring.windowStartTime,
                    end: ring.windowEndTime,
                    txCount: ring.members.length,
                    accounts: ring.members.length,
                })).filter(w => w.start && w.end);

                // Generate JSON output
                const jsonOutput = generateJSON(suspiciousAccounts, fraudRings, allNodes.size, startTimeMs);
                const processingTime = jsonOutput.summary.processing_time_seconds;

                // Build suspiciousAccountIds set for heatmap
                const suspiciousAccountIds = new Set(suspiciousAccounts.map(a => a.account_id));

                setAnalysisResults({
                    suspiciousAccounts,
                    fraudRings,
                    allNodes,
                    edges,
                    nodeStats,
                    processingTime,
                    cycleCount: cycleRings.length,
                    smurfingCount: smurfingRings.length,
                    shellCount: shellRings.length,
                    smurfingWindows,
                    jsonOutput,
                    suspiciousAccountIds,
                    transactions,
                });

                setIsProcessing(false);
            } catch (err) {
                console.error('Analysis error:', err);
                setError(`Analysis failed: ${err.message}`);
                setIsProcessing(false);
            }
        }, 0);
    }, []);

    const handleParsed = useCallback((transactions) => {
        setCsvData(transactions);
        runAnalysis(transactions);
    }, [runAnalysis]);

    const handleSelectAccount = useCallback((accountId) => {
        setSelectedAccount(accountId);
        setIsPanelOpen(true);
    }, []);

    const handleReset = useCallback(() => {
        setCsvData(null);
        setAnalysisResults(null);
        setIsProcessing(false);
        setError('');
        setSelectedAccount(null);
        setIsPanelOpen(false);
        setActiveTab('graph');
    }, []);

    const handleDownload = useCallback(() => {
        if (analysisResults?.jsonOutput) {
            downloadJSON(analysisResults.jsonOutput);
        }
    }, [analysisResults]);

    // ── UPLOAD SCREEN ─────────────────────────────────────────────────────────
    if (!csvData || !analysisResults) {
        return (
            <>
                <CSVUploader onParsed={handleParsed} isProcessing={isProcessing} />
                {error && (
                    <div className="fixed bottom-4 right-4 p-4 rounded-xl max-w-sm z-50"
                        style={{ background: '#2d1515', border: '1px solid #7f1d1d' }}>
                        <p className="text-sm" style={{ color: '#f87171' }}>{error}</p>
                    </div>
                )}
            </>
        );
    }

    const { suspiciousAccounts, fraudRings, nodeStats, edges, suspiciousAccountIds, transactions } = analysisResults;

    // ── RESULTS SCREEN ────────────────────────────────────────────────────────
    return (
        <div style={{ minHeight: '100vh', background: '#0F172A', color: '#F1F5F9' }}>
            {/* Top nav bar */}
            <header style={{ background: '#1E293B', borderBottom: '1px solid #334155' }}>
                <div className="max-w-screen-xl mx-auto px-4 py-3 flex items-center justify-between flex-wrap gap-3">
                    <div className="flex items-center gap-3">
                        <span className="text-2xl">💰</span>
                        <div>
                            <h1 className="text-lg font-bold leading-tight" style={{ fontFamily: 'Syne, sans-serif', color: '#F1F5F9' }}>
                                Financial Forensics Engine
                            </h1>
                            <p className="text-xs" style={{ color: '#94A3B8' }}>
                                Money Muling Detection · RIFT 2026
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <span className="text-xs" style={{ color: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}>
                            {(analysisResults.allNodes?.size || 0).toLocaleString()} accounts · {(edges?.length || 0).toLocaleString()} transactions
                        </span>
                        <button
                            onClick={handleReset}
                            className="px-4 py-2 rounded-lg text-sm font-semibold transition-all hover:opacity-80"
                            style={{ background: '#334155', color: '#F1F5F9' }}
                        >
                            ↑ Upload New File
                        </button>
                    </div>
                </div>
            </header>

            <main className="max-w-screen-xl mx-auto px-4 py-6">
                {/* Summary Panel — always visible */}
                <div className="mb-6">
                    <SummaryPanel analysisResults={analysisResults} onDownload={handleDownload} />
                </div>

                {/* Tab navigation */}
                <div className="flex gap-1 mb-5 overflow-x-auto" style={{ borderBottom: '1px solid #334155', paddingBottom: '0' }}>
                    {TABS.map(tab => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className="px-4 py-2.5 text-sm font-semibold whitespace-nowrap transition-all duration-200"
                            style={{
                                fontFamily: 'Inter, sans-serif',
                                background: activeTab === tab.id ? '#0F172A' : 'transparent',
                                color: activeTab === tab.id ? '#F59E0B' : '#94A3B8',
                                borderBottom: activeTab === tab.id ? '2px solid #F59E0B' : '2px solid transparent',
                                borderRadius: '4px 4px 0 0',
                                cursor: 'pointer',
                            }}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>

                {/* Tab content */}
                <div className="min-h-96">
                    {activeTab === 'graph' && (
                        <GraphVisualization
                            edges={edges}
                            suspiciousAccounts={suspiciousAccounts}
                            nodeStats={nodeStats}
                            fraudRings={fraudRings}
                            onSelectAccount={handleSelectAccount}
                        />
                    )}

                    {activeTab === 'table' && (
                        <FraudRingTable
                            fraudRings={fraudRings}
                            suspiciousAccounts={suspiciousAccounts}
                            onSelectAccount={handleSelectAccount}
                        />
                    )}

                    {activeTab === 'heatmap' && (
                        <TemporalHeatmap
                            transactions={transactions}
                            suspiciousAccountIds={suspiciousAccountIds}
                        />
                    )}

                    {activeTab === 'overlap' && (
                        <RingOverlapVisualization
                            fraudRings={fraudRings}
                            suspiciousAccounts={suspiciousAccounts}
                            nodeStats={nodeStats}
                        />
                    )}

                    {activeTab === 'json' && (
                        <div className="fade-in">
                            {/* JSON preview */}
                            <div className="rounded-xl overflow-hidden" style={{ background: '#0F172A', border: '1px solid #334155' }}>
                                <div className="flex items-center justify-between px-4 py-3" style={{ background: '#1E293B', borderBottom: '1px solid #334155' }}>
                                    <span className="text-sm font-semibold" style={{ color: '#94A3B8', fontFamily: 'IBM Plex Mono, monospace' }}>
                                        fraud_analysis.json
                                    </span>
                                    <button
                                        onClick={handleDownload}
                                        className="px-4 py-1.5 rounded-lg text-sm font-semibold"
                                        style={{ background: '#F59E0B', color: '#0F172A' }}
                                    >
                                        ⬇ Download
                                    </button>
                                </div>
                                <pre
                                    className="p-4 overflow-auto text-xs"
                                    style={{
                                        color: '#94A3B8',
                                        fontFamily: 'IBM Plex Mono, monospace',
                                        maxHeight: '500px',
                                        lineHeight: '1.6',
                                    }}
                                >
                                    {JSON.stringify(analysisResults.jsonOutput, null, 2)}
                                </pre>
                            </div>
                        </div>
                    )}
                </div>
            </main>

            {/* Risk Explanation Panel (overlay) */}
            <RiskExplanationPanel
                isOpen={isPanelOpen}
                onClose={() => setIsPanelOpen(false)}
                accountId={selectedAccount}
                suspiciousAccounts={suspiciousAccounts}
                nodeStats={nodeStats}
                transactions={transactions}
                fraudRings={fraudRings}
            />
        </div>
    );
}
