import { isLegitimateAccount } from './graphBuilder.js';

/**
 * Shell Network Detector — finds chains of pass-through shell accounts.
 * Shell node: txCount 2-3, has both incoming AND outgoing edges.
 * Uses BFS to find chains of 3+ consecutive shell nodes.
 *
 * @param {Object} graph - adjacency list { nodeId: [neighbor, ...] }
 * @param {Object} nodeStats - per-node stats from graphBuilder
 * @returns {Array} Array of shell ring objects
 */
export function detectShellChains(graph, nodeStats) {
    const reverseGraph = {};

    // Build reverse graph from graph
    for (const [node, neighbors] of Object.entries(graph)) {
        for (const neighbor of neighbors) {
            if (!reverseGraph[neighbor]) reverseGraph[neighbor] = [];
            if (!reverseGraph[neighbor].includes(node)) {
                reverseGraph[neighbor].push(node);
            }
        }
    }

    /**
     * A shell node has:
     * - txCount between 2 and 3 (inclusive)
     * - At least one incoming edge (has predecessors)
     * - At least one outgoing edge (has successors)
     * - Does NOT pass isLegitimateAccount()
     */
    function isShellNode(id) {
        const stats = nodeStats[id];
        if (!stats) return false;
        if (isLegitimateAccount(id, nodeStats)) return false;
        const hasIncoming = (reverseGraph[id] || []).length > 0;
        const hasOutgoing = (graph[id] || []).length > 0;
        return stats.txCount >= 2 && stats.txCount <= 3 && hasIncoming && hasOutgoing;
    }

    const chains = [];
    const seenChainKeys = new Set();

    // Find all shell nodes as potential chain starters
    const shellNodes = Object.keys(nodeStats).filter(isShellNode);

    for (const startShell of shellNodes) {
        // BFS from this shell node to find chains of 3+ consecutive shells
        // Chain format: source → shell1 → shell2 → ... → shellN → destination
        // We look at chains where startShell is the first shell

        // Only start BFS from shells that don't have a shell predecessor
        // (i.e., startShell is the "entry" to the chain)
        const predecessors = reverseGraph[startShell] || [];
        const nonShellPredecessors = predecessors.filter(p => !isShellNode(p));

        if (nonShellPredecessors.length === 0 && predecessors.length > 0) {
            // All predecessors are also shells — not the start of a chain
            continue;
        }

        // BFS to find the longest shell chain starting from startShell
        const queue = [{ path: [startShell], current: startShell }];
        const completedChains = [];

        while (queue.length > 0) {
            const { path, current } = queue.shift();
            const successors = graph[current] || [];

            for (const next of successors) {
                if (path.includes(next)) continue; // Avoid cycles

                if (isShellNode(next)) {
                    // Continue the chain
                    if (path.length < 20) { // Safety limit
                        queue.push({ path: [...path, next], current: next });
                    }
                } else {
                    // next is a destination (non-shell)
                    // chain = source(s) → shell1 → ... → shellN → destination
                    // Only record if we have >= 3 consecutive shells in path
                    if (path.length >= 3) {
                        const fullChain = [...path, next];

                        // Add the source nodes (non-shell predecessors of the first shell)
                        const sources = (reverseGraph[startShell] || []).filter(p => !isShellNode(p));
                        if (sources.length > 0) {
                            for (const source of sources) {
                                const chainWithSource = [source, ...fullChain];
                                completedChains.push(chainWithSource);
                            }
                        } else {
                            completedChains.push(fullChain);
                        }
                    }
                }
            }

            // If no successors and path has >=3 shells, it's a dangling chain (still record it)
            if (successors.length === 0 && path.length >= 3) {
                completedChains.push([...path]);
            }
        }

        // Record completed chains
        for (const chain of completedChains) {
            if (chain.length < 4) continue; // Min 4 nodes (source + 3 shells + dest, or source + 3 shells)

            const key = [...chain].sort().join('|');
            if (!seenChainKeys.has(key)) {
                seenChainKeys.add(key);
                chains.push({
                    members: chain,
                    pattern_type: 'shell',
                    detected_patterns: ['shell_chain'],
                });
            }
        }
    }

    return chains;
}
