/**
 * JSON Exporter — generates the final fraud analysis JSON output.
 *
 * Output format exactly matches the specification.
 */

/**
 * Generate the fraud analysis JSON and trigger a download.
 * @param {Array} suspiciousAccounts - array of account objects from analysis
 * @param {Array} fraudRings - array of ring objects with ring_id assigned
 * @param {number} totalAccounts - total unique account IDs in the dataset
 * @param {number} startTimeMs - Date.now() at start of analysis
 * @returns {Object} the JSON output object (for preview display)
 */
export function generateJSON(suspiciousAccounts, fraudRings, totalAccounts, startTimeMs) {
    const ALLOWED_PATTERNS = new Set([
        'cycle_length_3', 'cycle_length_4', 'cycle_length_5',
        'fan_in', 'fan_out', 'shell_chain', 'high_velocity',
    ]);
    const ALLOWED_TYPES = new Set(['cycle', 'smurfing', 'shell']);

    // Build suspicious accounts array — sorted by suspicion_score DESCENDING
    const suspiciousArr = suspiciousAccounts
        .filter(acc => acc && acc.account_id)
        .map(acc => ({
            account_id: String(acc.account_id),
            suspicion_score: parseFloat(Number(acc.suspicion_score).toFixed(1)),
            detected_patterns: (acc.detected_patterns || []).filter(p => ALLOWED_PATTERNS.has(p)),
            ring_id: acc.ring_id || null,
        }))
        .sort((a, b) => b.suspicion_score - a.suspicion_score);

    // Build a set of account_ids that are in suspicious_accounts for filtering ring members
    const suspiciousAccountIds = new Set(suspiciousArr.map(a => a.account_id));

    // Build fraud rings array — only include members that are in suspicious_accounts
    const ringsArr = fraudRings
        .filter(ring => ring && ring.ring_id)
        .map(ring => ({
            ring_id: String(ring.ring_id),
            member_accounts: (ring.member_accounts || []).filter(m => suspiciousAccountIds.has(m)),
            pattern_type: ALLOWED_TYPES.has(ring.pattern_type) ? ring.pattern_type : 'cycle',
            risk_score: parseFloat(Number(ring.risk_score).toFixed(1)),
        }))
        .filter(ring => ring.member_accounts.length > 0);

    const output = {
        suspicious_accounts: suspiciousArr,
        fraud_rings: ringsArr,
        summary: {
            total_accounts_analyzed: totalAccounts,
            suspicious_accounts_flagged: suspiciousArr.length,
            fraud_rings_detected: ringsArr.length,
            processing_time_seconds: parseFloat(((Date.now() - startTimeMs) / 1000).toFixed(1)),
        },
    };

    return output;
}

/**
 * Trigger browser download of the JSON output.
 * @param {Object} output - the JSON object to download
 */
export function downloadJSON(output) {
    const blob = new Blob([JSON.stringify(output, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fraud_analysis.json';
    a.click();
    URL.revokeObjectURL(url);
}
