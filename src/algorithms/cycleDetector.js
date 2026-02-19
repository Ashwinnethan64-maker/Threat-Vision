import { isLegitimateAccount } from './graphBuilder.js';

/**
 * Cycle Detector — finds circular fund routing cycles of length 3, 4, or 5.
 * Uses iterative DFS with an explicit stack (no recursion) to avoid stack overflow.
 *
 * @param {Object} graph - adjacency list { nodeId: [neighbor, ...] }
 * @param {Object} nodeStats - per-node stats from graphBuilder
 * @returns {Array} Array of cycle objects
 */
export function detectCycles(graph, nodeStats) {
    const cycles = [];
    const seenKeys = new Set();
    const nodes = Object.keys(graph);

    for (const startNode of nodes) {
        // Skip if this is a legitimate account
        if (isLegitimateAccount(startNode, nodeStats)) continue;

        // Iterative DFS using explicit stack
        // Stack entries: { path: [node, ...], current: node }
        const stack = [{ path: [startNode], current: startNode }];

        while (stack.length > 0) {
            const { path, current } = stack.pop();

            if (path.length > 5) continue; // Max cycle depth

            const neighbors = graph[current] || [];
            for (const neighbor of neighbors) {
                if (neighbor === startNode && path.length >= 3 && path.length <= 5) {
                    // Found a valid cycle
                    const cycleMembers = [...path];

                    // Deduplicate: rotate to start with lexicographically smallest node
                    const minIdx = cycleMembers.indexOf(
                        cycleMembers.reduce((a, b) => (a < b ? a : b))
                    );
                    const canonical = [
                        ...cycleMembers.slice(minIdx),
                        ...cycleMembers.slice(0, minIdx),
                    ];
                    const key = canonical.join('|');

                    if (!seenKeys.has(key)) {
                        seenKeys.add(key);

                        // Exclude if ALL members are legitimate
                        const allLegit = cycleMembers.every(m => isLegitimateAccount(m, nodeStats));
                        if (!allLegit) {
                            const len = cycleMembers.length;
                            cycles.push({
                                members: cycleMembers,
                                length: len,
                                pattern_type: 'cycle',
                                detected_patterns: [`cycle_length_${len}`],
                            });
                        }
                    }
                } else if (
                    !path.includes(neighbor) &&
                    path.length < 5
                ) {
                    // Continue exploring
                    stack.push({ path: [...path, neighbor], current: neighbor });
                }
            }
        }
    }

    return cycles;
}
