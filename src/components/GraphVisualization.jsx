import React, { useEffect, useRef, useState, useCallback } from 'react';
import cytoscape from 'cytoscape';

/**
 * GraphVisualization — Cytoscape.js graph with full styling and interactions.
 */
export default function GraphVisualization({ edges, suspiciousAccounts, nodeStats, fraudRings, onSelectAccount }) {
    const cyRef = useRef(null);
    const containerRef = useRef(null);
    const tooltipRef = useRef(null);
    const [tooltip, setTooltip] = useState(null);

    // Build lookup maps from props
    const accountMap = {};
    for (const acc of suspiciousAccounts) accountMap[acc.account_id] = acc;

    const getNodeColor = (accountId) => {
        const acc = accountMap[accountId];
        if (!acc) return '#6B7280';
        const stats = nodeStats[accountId];
        const multiRing = stats && stats.ringMemberships && stats.ringMemberships.length >= 2;
        if (multiRing) return '#D946EF';
        if (acc.suspicion_score >= 75) return '#EF4444';
        if (acc.suspicion_score >= 50) return '#F97316';
        if (acc.suspicion_score >= 25) return '#EAB308';
        return '#6B7280';
    };

    const getNodeSize = (accountId) => {
        const acc = accountMap[accountId];
        if (!acc) return 30;
        const stats = nodeStats[accountId];
        const multiRing = stats && stats.ringMemberships && stats.ringMemberships.length >= 2;
        if (multiRing) return 42;
        if (acc.suspicion_score >= 75) return 40;
        if (acc.suspicion_score >= 50) return 38;
        if (acc.suspicion_score >= 25) return 35;
        return 30;
    };

    const getNodeShape = (accountId) => {
        const stats = nodeStats[accountId];
        return stats && stats.ringMemberships && stats.ringMemberships.length >= 2 ? 'diamond' : 'ellipse';
    };

    useEffect(() => {
        if (!containerRef.current || !edges || edges.length === 0) return;

        // Collect all unique nodes
        const nodeSet = new Set();
        for (const e of edges) {
            nodeSet.add(e.sender_id);
            nodeSet.add(e.receiver_id);
        }

        const nodeCount = nodeSet.size;
        const useGrid = nodeCount > 2000;

        const elements = [];

        // Add nodes
        for (const id of nodeSet) {
            const acc = accountMap[id];
            const stats = nodeStats[id];
            const multiRing = stats && stats.ringMemberships && stats.ringMemberships.length >= 2;
            elements.push({
                group: 'nodes',
                data: {
                    id,
                    label: id.length > 10 ? id.slice(0, 10) + '…' : id,
                    suspicion_score: acc ? acc.suspicion_score : 0,
                    ring_id: acc ? acc.ring_id : null,
                    detected_patterns: acc ? acc.detected_patterns : [],
                    txCount: stats ? stats.txCount : 0,
                    ringMemberships: stats && stats.ringMemberships ? stats.ringMemberships.length : 0,
                    isSuspicious: !!acc,
                    isMultiRing: multiRing,
                    color: getNodeColor(id),
                    size: getNodeSize(id),
                    shape: getNodeShape(id),
                },
            });
        }

        // Add edges (deduplicate by sender→receiver pair to reduce clutter)
        const edgeSeen = new Set();
        for (const e of edges) {
            const eKey = `${e.sender_id}→${e.receiver_id}`;
            if (edgeSeen.has(eKey)) continue;
            edgeSeen.add(eKey);

            const srcSuspicious = !!accountMap[e.sender_id];
            const tgtSuspicious = !!accountMap[e.receiver_id];
            elements.push({
                group: 'edges',
                data: {
                    id: eKey,
                    source: e.sender_id,
                    target: e.receiver_id,
                    isSuspicious: srcSuspicious && tgtSuspicious,
                },
            });
        }

        // Initialize Cytoscape
        const cy = cytoscape({
            container: containerRef.current,
            elements,
            style: [
                {
                    selector: 'node',
                    style: {
                        'background-color': 'data(color)',
                        'width': 'data(size)',
                        'height': 'data(size)',
                        'shape': 'data(shape)',
                        'label': 'data(label)',
                        'font-size': '10px',
                        'font-family': 'IBM Plex Mono, monospace',
                        'color': '#F1F5F9',
                        'text-valign': 'bottom',
                        'text-halign': 'center',
                        'text-margin-y': 4,
                        'border-width': 0,
                        'border-color': '#FFFFFF',
                    },
                },
                {
                    selector: 'node[isSuspicious = true][suspicion_score >= 25]',
                    style: {
                        'border-width': 3,
                        'border-color': '#FFFFFF',
                    },
                },
                {
                    selector: 'node[isMultiRing = true]',
                    style: {
                        'border-width': 3,
                        'border-color': '#F59E0B',
                        'border-style': 'dashed',
                    },
                },
                {
                    selector: 'edge',
                    style: {
                        'line-color': '#334155',
                        'target-arrow-color': '#334155',
                        'target-arrow-shape': 'triangle',
                        'arrow-scale': 1,
                        'curve-style': 'bezier',
                        'width': 1,
                    },
                },
                {
                    selector: 'edge[isSuspicious = true]',
                    style: {
                        'line-color': '#EF4444',
                        'target-arrow-color': '#EF4444',
                        'width': 2,
                    },
                },
                {
                    selector: '.faded',
                    style: {
                        'opacity': 0.15,
                    },
                },
                {
                    selector: '.highlighted',
                    style: {
                        'opacity': 1,
                        'border-width': '4px',
                        'border-color': '#F59E0B',
                    },
                },
            ],
            layout: useGrid ? { name: 'grid' } : {
                name: 'cose',
                animate: false,
                randomize: false,
                nodeRepulsion: 400000,
                idealEdgeLength: 100,
                numIter: 1000,
            },
        });

        cyRef.current = cy;

        // HOVER: tooltip
        cy.on('mouseover', 'node', (evt) => {
            const node = evt.target;
            const data = node.data();
            const pos = evt.renderedPosition;
            const containerRect = containerRef.current.getBoundingClientRect();

            const tips = [
                `Account: ${data.id}`,
                `Score: ${data.suspicion_score}`,
                `Ring: ${data.ring_id || 'N/A'}`,
                `Patterns: ${(data.detected_patterns || []).join(', ') || 'none'}`,
                `Tx Count: ${data.txCount}`,
                `Rings: ${data.ringMemberships}`,
            ];

            setTooltip({
                x: containerRect.left + pos.x + 10,
                y: containerRect.top + pos.y - 10,
                text: tips.join('\n'),
            });
        });

        cy.on('mouseout', 'node', () => setTooltip(null));

        // CLICK: highlight ring + open panel
        cy.on('tap', 'node', (evt) => {
            const nodeId = evt.target.id();
            const acc = accountMap[nodeId];

            // Highlight ring members
            cy.elements().removeClass('faded highlighted');
            if (acc && acc.ring_id) {
                const ringMembers = new Set(
                    (fraudRings.find(r => r.ring_id === acc.ring_id) || {}).member_accounts || []
                );
                ringMembers.add(nodeId);

                cy.nodes().forEach(n => {
                    if (ringMembers.has(n.id())) {
                        n.addClass('highlighted');
                    } else {
                        n.addClass('faded');
                    }
                });
                cy.edges().forEach(e => {
                    if (ringMembers.has(e.source().id()) && ringMembers.has(e.target().id())) {
                        e.removeClass('faded');
                    } else {
                        e.addClass('faded');
                    }
                });
            }

            if (onSelectAccount && acc) {
                onSelectAccount(nodeId);
            }
        });

        // CLICK background: reset
        cy.on('tap', (evt) => {
            if (evt.target === cy) {
                cy.elements().removeClass('faded highlighted');
            }
        });

        return () => {
            cy.destroy();
            cyRef.current = null;
        };
    }, [edges, suspiciousAccounts, nodeStats, fraudRings]);

    return (
        <div className="fade-in">
            {/* Legend */}
            <div className="flex flex-wrap gap-3 mb-3">
                {[
                    { color: '#EF4444', label: 'Critical (≥75)' },
                    { color: '#F97316', label: 'High (≥50)' },
                    { color: '#EAB308', label: 'Medium (≥25)' },
                    { color: '#6B7280', label: 'Normal' },
                    { color: '#D946EF', label: 'Multi-Ring ◆' },
                ].map(item => (
                    <div key={item.label} className="flex items-center gap-1.5">
                        <div className="w-3 h-3 rounded-full" style={{ background: item.color }} />
                        <span className="text-xs" style={{ color: '#94A3B8', fontFamily: 'IBM Plex Mono, monospace' }}>
                            {item.label}
                        </span>
                    </div>
                ))}
                <div className="ml-auto text-xs" style={{ color: '#475569' }}>
                    Click node to highlight ring · Click background to reset
                </div>
            </div>

            <div
                ref={containerRef}
                id="cy-container"
                style={{
                    width: '100%',
                    height: '520px',
                    background: '#1E293B',
                    borderRadius: '12px',
                    border: '1px solid #334155',
                }}
            />

            {/* Tooltip */}
            {tooltip && (
                <div
                    className="tooltip"
                    style={{
                        position: 'fixed',
                        top: tooltip.y,
                        left: tooltip.x,
                        zIndex: 9999,
                    }}
                >
                    {tooltip.text.split('\n').map((line, i) => (
                        <div key={i}>{line}</div>
                    ))}
                </div>
            )}

            {edges.length > 2000 && (
                <p className="text-xs mt-2 text-center" style={{ color: '#475569' }}>
                    ⚡ Grid layout active (graph has {edges.length.toLocaleString()} edges — using grid for performance)
                </p>
            )}
        </div>
    );
}
