/**
 * Graph Builder — builds the transaction graph and computes per-node statistics.
 * Also exports the isLegitimateAccount() false-positive guard.
 */

/**
 * Checks whether an account should be excluded from flagging (false positive guard).
 * @param {string} accountId
 * @param {Object} nodeStats
 * @returns {boolean} true if this is a legitimate account, false if it may be suspicious
 */
export function isLegitimateAccount(accountId, nodeStats) {
    const stats = nodeStats[accountId];
    if (!stats) return false;

    const { txCount, uniqueSenders, uniqueReceivers, uniqueReceiversList, amounts, sentTimestamps } = stats;

    // Rule 1: High-volume accounts with many counterparties (merchants, banks)
    const totalCounterparties = (uniqueSenders ? uniqueSenders.size : 0) + (uniqueReceivers ? uniqueReceivers.size : 0);
    if (txCount > 200 && totalCounterparties > 80) return true;

    // Rule 2: txCount > 500 — system/aggregator accounts
    if (txCount > 500) return true;

    // Rule 3: Payroll pattern — 50+ unique receivers, nearly identical amounts, ~7 days apart
    if (uniqueReceivers && uniqueReceivers.size >= 50 && amounts && amounts.length >= 50) {
        // Check if amounts are nearly identical (within 5% of each other)
        const sentAmounts = stats.sentAmounts || [];
        if (sentAmounts.length >= 50) {
            const avg = sentAmounts.reduce((a, b) => a + b, 0) / sentAmounts.length;
            const allNearlyIdentical = sentAmounts.every(a => Math.abs(a - avg) / avg < 0.05);

            if (allNearlyIdentical && sentTimestamps && sentTimestamps.length >= 2) {
                // Check if gaps are ~7 days
                const sorted = [...sentTimestamps].sort((a, b) => a - b);
                const gaps = [];
                for (let i = 1; i < sorted.length; i++) {
                    gaps.push(sorted[i] - sorted[i - 1]);
                }
                const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
                const avgGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
                if (Math.abs(avgGap - sevenDaysMs) < sevenDaysMs * 0.2) {
                    return true; // Payroll pattern
                }
            }
        }
    }

    return false;
}

/**
 * Builds the transaction graph from an array of parsed transactions.
 * @param {Array} transactions
 * @returns {{ graph, reverseGraph, nodeStats, allNodes, edges }}
 */
export function buildGraph(transactions) {
    const graph = {};        // adjacency list: nodeId → [neighbor, ...]
    const reverseGraph = {}; // reverse adjacency: nodeId → [predecessor, ...]
    const nodeStats = {};    // per-node statistics
    const allNodes = new Set();
    const edges = [];

    function initNode(id) {
        if (!nodeStats[id]) {
            nodeStats[id] = {
                txCount: 0,
                totalSent: 0,
                totalReceived: 0,
                uniqueSenders: new Set(),
                uniqueReceivers: new Set(),
                timestamps: [],
                sentTimestamps: [],
                receivedTimestamps: [],
                amounts: [],
                sentAmounts: [],
                receivedAmounts: [],
                hourlyBuckets: {},
                ringMemberships: [],
            };
        }
        if (!graph[id]) graph[id] = [];
        if (!reverseGraph[id]) reverseGraph[id] = [];
        allNodes.add(id);
    }

    for (const tx of transactions) {
        const sender = String(tx.sender_id).trim();
        const receiver = String(tx.receiver_id).trim();
        const amount = Number(tx.amount);
        const timestamp = tx.timestamp instanceof Date ? tx.timestamp : new Date(tx.timestamp);
        const txId = String(tx.transaction_id).trim();

        if (!sender || !receiver || isNaN(amount) || !(timestamp instanceof Date) || isNaN(timestamp.getTime())) {
            continue;
        }

        initNode(sender);
        initNode(receiver);

        // Build adjacency lists (directed: sender → receiver)
        if (!graph[sender].includes(receiver)) {
            graph[sender].push(receiver);
        }
        if (!reverseGraph[receiver].includes(sender)) {
            reverseGraph[receiver].push(sender);
        }

        // Track edge
        edges.push({ sender_id: sender, receiver_id: receiver, amount, timestamp, transaction_id: txId });

        // Hourly bucket key for heatmap
        const pad = n => String(n).padStart(2, '0');
        const bucketKey = `${timestamp.getFullYear()}-${pad(timestamp.getMonth() + 1)}-${pad(timestamp.getDate())}-${pad(timestamp.getHours())}`;

        // Update sender stats
        const sStats = nodeStats[sender];
        sStats.txCount++;
        sStats.totalSent += amount;
        sStats.uniqueReceivers.add(receiver);
        sStats.timestamps.push(timestamp);
        sStats.sentTimestamps.push(timestamp);
        sStats.amounts.push(amount);
        sStats.sentAmounts.push(amount);
        sStats.hourlyBuckets[bucketKey] = (sStats.hourlyBuckets[bucketKey] || 0) + 1;

        // Update receiver stats
        const rStats = nodeStats[receiver];
        rStats.txCount++;
        rStats.totalReceived += amount;
        rStats.uniqueSenders.add(sender);
        rStats.timestamps.push(timestamp);
        rStats.receivedTimestamps.push(timestamp);
        rStats.amounts.push(amount);
        rStats.receivedAmounts.push(amount);
        rStats.hourlyBuckets[bucketKey] = (rStats.hourlyBuckets[bucketKey] || 0) + 1;
    }

    return { graph, reverseGraph, nodeStats, allNodes, edges };
}
