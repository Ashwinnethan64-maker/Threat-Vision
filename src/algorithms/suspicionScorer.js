/**
 * Suspicion Scorer — calculates risk scores for suspicious accounts and rings.
 *
 * SCORING WEIGHTS:
 *   cycle_length_3 → +40
 *   cycle_length_4 → +35
 *   cycle_length_5 → +30
 *   fan_in         → +25
 *   fan_out        → +25
 *   shell_chain    → +20
 *   high_velocity  → +15
 *
 * BONUSES:
 *   2+ different rings → +10
 *   >50% round amounts → +5
 *   24hr cluster       → +8
 */

const PATTERN_WEIGHTS = {
    cycle_length_3: 40,
    cycle_length_4: 35,
    cycle_length_5: 30,
    fan_in: 25,
    fan_out: 25,
    shell_chain: 20,
    high_velocity: 15,
};

/**
 * Calculate suspicion score for an account.
 * @param {string} accountId
 * @param {string[]} detectedPatterns - array of pattern strings for this account
 * @param {Object} nodeStats - per-node stats
 * @param {Array} transactions - all parsed transactions
 * @param {number} ringCount - number of different rings this account belongs to
 * @returns {number} Float 0.0 – 100.0
 */
export function calculateSuspicionScore(accountId, detectedPatterns, nodeStats, transactions, ringCount = 1) {
    let score = 0;

    // Base pattern scores
    for (const pattern of detectedPatterns) {
        if (PATTERN_WEIGHTS[pattern] !== undefined) {
            score += PATTERN_WEIGHTS[pattern];
        }
    }

    const stats = nodeStats[accountId];
    if (!stats) return parseFloat(Math.min(score, 100).toFixed(1));

    // BONUS 1: Account appears in 2+ different rings
    const effectiveRingCount = ringCount || (stats.ringMemberships ? stats.ringMemberships.length : 1);
    if (effectiveRingCount >= 2) {
        score += 10;
    }

    // BONUS 2: >50% of transactions are round amounts (% 500 === 0 OR % 1000 === 0)
    const amounts = stats.amounts || [];
    if (amounts.length > 0) {
        const roundCount = amounts.filter(a => a % 500 === 0 || a % 1000 === 0).length;
        if (roundCount / amounts.length > 0.5) {
            score += 5;
        }
    }

    // BONUS 3: All transactions clustered within a 24-hour window
    const timestamps = stats.timestamps || [];
    if (timestamps.length >= 2) {
        const times = timestamps.map(t => (t instanceof Date ? t.getTime() : new Date(t).getTime()));
        const minTime = Math.min(...times);
        const maxTime = Math.max(...times);
        const MS_24H = 24 * 60 * 60 * 1000;
        if (maxTime - minTime <= MS_24H) {
            score += 8;
        }
    }

    const finalScore = parseFloat(Math.min(score, 100).toFixed(1));
    return finalScore;
}

/**
 * Get score breakdown for display in RiskExplanationPanel.
 * @param {string} accountId
 * @param {string[]} detectedPatterns
 * @param {Object} nodeStats
 * @param {number} ringCount
 * @returns {Object} { breakdown: [{label, score}], totalBeforeCap }
 */
export function getScoreBreakdown(accountId, detectedPatterns, nodeStats, ringCount = 1) {
    const breakdown = [];
    let total = 0;

    for (const pattern of detectedPatterns) {
        if (PATTERN_WEIGHTS[pattern] !== undefined) {
            const pts = PATTERN_WEIGHTS[pattern];
            breakdown.push({ label: pattern, score: pts });
            total += pts;
        }
    }

    const stats = nodeStats[accountId];
    if (stats) {
        const effectiveRingCount = ringCount || (stats.ringMemberships ? stats.ringMemberships.length : 1);
        if (effectiveRingCount >= 2) {
            breakdown.push({ label: 'Multi-ring membership bonus', score: 10 });
            total += 10;
        }

        const amounts = stats.amounts || [];
        if (amounts.length > 0) {
            const roundCount = amounts.filter(a => a % 500 === 0 || a % 1000 === 0).length;
            if (roundCount / amounts.length > 0.5) {
                breakdown.push({ label: 'Round amounts bonus (>50%)', score: 5 });
                total += 5;
            }
        }

        const timestamps = stats.timestamps || [];
        if (timestamps.length >= 2) {
            const times = timestamps.map(t => (t instanceof Date ? t.getTime() : new Date(t).getTime()));
            const minTime = Math.min(...times);
            const maxTime = Math.max(...times);
            if (maxTime - minTime <= 24 * 60 * 60 * 1000) {
                breakdown.push({ label: '24-hour cluster bonus', score: 8 });
                total += 8;
            }
        }
    }

    return { breakdown, totalBeforeCap: total };
}

/**
 * Calculate risk score for a fraud ring from member scores.
 * @param {number[]} memberScores - array of suspicion scores
 * @returns {number} Float 0.0 – 100.0
 */
export function calculateRingRiskScore(memberScores) {
    if (!memberScores || memberScores.length === 0) return 0.0;
    const avg = memberScores.reduce((a, b) => a + b, 0) / memberScores.length;
    return parseFloat(Math.min(avg, 100).toFixed(1));
}
