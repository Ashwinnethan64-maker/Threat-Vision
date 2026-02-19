import { isLegitimateAccount } from './graphBuilder.js';

/**
 * Smurfing Detector — finds fan-in (many→one) and fan-out (one→many) patterns
 * using a proper 72-hour two-pointer sliding window algorithm.
 *
 * Innovation Feature 3: 72-hour sliding window
 *
 * @param {Array} transactions - parsed transactions with Date timestamps
 * @param {Object} nodeStats - per-node stats from graphBuilder
 * @returns {Array} Array of smurfing ring objects
 */
export function detectSmurfing(transactions, nodeStats) {
    const MS_72H = 72 * 60 * 60 * 1000;
    const MS_6H = 6 * 60 * 60 * 1000;
    const MIN_COUNTERPARTIES = 10;
    const HIGH_VEL_MIN_TXS = 5;

    // STEP 1: Sort all transactions by timestamp ascending
    const sorted = [...transactions].sort((a, b) => {
        const ta = a.timestamp instanceof Date ? a.timestamp.getTime() : new Date(a.timestamp).getTime();
        const tb = b.timestamp instanceof Date ? b.timestamp.getTime() : new Date(b.timestamp).getTime();
        return ta - tb;
    });

    const normalizeTimestamp = (ts) => ts instanceof Date ? ts : new Date(ts);

    const fanInRings = [];
    const fanOutRings = [];

    // STEP 2: FAN-IN detection (many senders → one receiver)
    const byReceiver = {};
    for (const tx of sorted) {
        const rid = String(tx.receiver_id).trim();
        if (!byReceiver[rid]) byReceiver[rid] = [];
        byReceiver[rid].push({ ...tx, timestamp: normalizeTimestamp(tx.timestamp) });
    }

    for (const [receiverId, txList] of Object.entries(byReceiver)) {
        if (isLegitimateAccount(receiverId, nodeStats)) continue;

        // Sort by timestamp
        txList.sort((a, b) => a.timestamp - b.timestamp);

        let left = 0;
        let right = 0;
        let bestWindow = null;
        let bestSenders = null;

        while (right < txList.length) {
            const windowDuration = txList[right].timestamp - txList[left].timestamp;

            if (windowDuration > MS_72H) {
                left++;
            } else {
                const windowTxs = txList.slice(left, right + 1);
                const uniqueSendersInWindow = new Set(windowTxs.map(t => String(t.sender_id).trim()));

                if (uniqueSendersInWindow.size >= MIN_COUNTERPARTIES) {
                    // Found suspicious window — capture the worst (most senders)
                    if (!bestSenders || uniqueSendersInWindow.size > bestSenders.size) {
                        bestWindow = { txs: windowTxs, duration: windowDuration };
                        bestSenders = uniqueSendersInWindow;
                    }
                }
                right++;
            }
        }

        if (bestWindow && bestSenders) {
            const patterns = ['fan_in'];
            if (
                bestWindow.duration < MS_6H &&
                bestWindow.txs.length > HIGH_VEL_MIN_TXS
            ) {
                patterns.push('high_velocity');
            }

            const windowTxsSorted = bestWindow.txs.sort((a, b) => a.timestamp - b.timestamp);
            const members = [receiverId, ...Array.from(bestSenders)].filter(
                id => !isLegitimateAccount(id, nodeStats)
            );

            fanInRings.push({
                members,
                pattern_type: 'smurfing',
                detected_patterns: patterns,
                subtype: 'fan_in',
                windowStartTime: windowTxsSorted[0].timestamp,
                windowEndTime: windowTxsSorted[windowTxsSorted.length - 1].timestamp,
                _centralNode: receiverId,
                _counterparties: bestSenders.size,
                _txCount: bestWindow.txs.length,
                _duration: bestWindow.duration,
            });
        }
    }

    // STEP 3: FAN-OUT detection (one sender → many receivers)
    const bySender = {};
    for (const tx of sorted) {
        const sid = String(tx.sender_id).trim();
        if (!bySender[sid]) bySender[sid] = [];
        bySender[sid].push({ ...tx, timestamp: normalizeTimestamp(tx.timestamp) });
    }

    for (const [senderId, txList] of Object.entries(bySender)) {
        if (isLegitimateAccount(senderId, nodeStats)) continue;

        txList.sort((a, b) => a.timestamp - b.timestamp);

        let left = 0;
        let right = 0;
        let bestWindow = null;
        let bestReceivers = null;

        while (right < txList.length) {
            const windowDuration = txList[right].timestamp - txList[left].timestamp;

            if (windowDuration > MS_72H) {
                left++;
            } else {
                const windowTxs = txList.slice(left, right + 1);
                const uniqueReceiversInWindow = new Set(windowTxs.map(t => String(t.receiver_id).trim()));

                if (uniqueReceiversInWindow.size >= MIN_COUNTERPARTIES) {
                    if (!bestReceivers || uniqueReceiversInWindow.size > bestReceivers.size) {
                        bestWindow = { txs: windowTxs, duration: windowDuration };
                        bestReceivers = uniqueReceiversInWindow;
                    }
                }
                right++;
            }
        }

        if (bestWindow && bestReceivers) {
            const patterns = ['fan_out'];
            if (
                bestWindow.duration < MS_6H &&
                bestWindow.txs.length > HIGH_VEL_MIN_TXS
            ) {
                patterns.push('high_velocity');
            }

            const windowTxsSorted = bestWindow.txs.sort((a, b) => a.timestamp - b.timestamp);
            const members = [senderId, ...Array.from(bestReceivers)].filter(
                id => !isLegitimateAccount(id, nodeStats)
            );

            fanOutRings.push({
                members,
                pattern_type: 'smurfing',
                detected_patterns: patterns,
                subtype: 'fan_out',
                windowStartTime: windowTxsSorted[0].timestamp,
                windowEndTime: windowTxsSorted[windowTxsSorted.length - 1].timestamp,
                _centralNode: senderId,
                _counterparties: bestReceivers.size,
                _txCount: bestWindow.txs.length,
                _duration: bestWindow.duration,
            });
        }
    }

    // STEP 4: Deduplication — merge fan_in + fan_out rings sharing >50% members
    const mergedRings = [...fanInRings];
    const usedFanOut = new Set();

    for (const fanOut of fanOutRings) {
        let merged = false;

        for (let i = 0; i < mergedRings.length; i++) {
            const existing = mergedRings[i];
            if (existing.subtype !== 'fan_in') continue;

            const setA = new Set(existing.members);
            const setB = new Set(fanOut.members);
            const intersection = [...setA].filter(m => setB.has(m));
            const union = new Set([...setA, ...setB]);

            if (intersection.length / Math.min(setA.size, setB.size) > 0.5) {
                // Merge
                const mergedPatterns = new Set([
                    ...existing.detected_patterns,
                    ...fanOut.detected_patterns,
                ]);
                mergedRings[i] = {
                    members: [...union],
                    pattern_type: 'smurfing',
                    detected_patterns: [...mergedPatterns],
                    subtype: 'both',
                    windowStartTime: existing.windowStartTime < fanOut.windowStartTime
                        ? existing.windowStartTime
                        : fanOut.windowStartTime,
                    windowEndTime: existing.windowEndTime > fanOut.windowEndTime
                        ? existing.windowEndTime
                        : fanOut.windowEndTime,
                };
                usedFanOut.add(fanOut._centralNode);
                merged = true;
                break;
            }
        }

        if (!merged) {
            mergedRings.push({
                members: fanOut.members,
                pattern_type: 'smurfing',
                detected_patterns: fanOut.detected_patterns,
                subtype: fanOut.subtype,
                windowStartTime: fanOut.windowStartTime,
                windowEndTime: fanOut.windowEndTime,
            });
        }
    }

    // Clean up internal fields
    return mergedRings.map(ring => ({
        members: ring.members,
        pattern_type: ring.pattern_type,
        detected_patterns: ring.detected_patterns,
        subtype: ring.subtype,
        windowStartTime: ring.windowStartTime,
        windowEndTime: ring.windowEndTime,
    }));
}
