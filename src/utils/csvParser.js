import Papa from 'papaparse';

const REQUIRED_COLUMNS = ['transaction_id', 'sender_id', 'receiver_id', 'amount', 'timestamp'];

/**
 * Parse a CSV file using PapaParse and validate required columns.
 * @param {File} file - the uploaded File object
 * @returns {Promise<{ transactions, rowCount, errors }>}
 */
export function parseCSV(file) {
    return new Promise((resolve, reject) => {
        Papa.parse(file, {
            header: true,
            dynamicTyping: true,
            skipEmptyLines: true,
            complete: (results) => {
                const { data, meta } = results;

                if (!data || data.length === 0) {
                    reject(new Error('The CSV file is empty or contains no data rows.'));
                    return;
                }

                // Validate required columns
                const headers = meta.fields || [];
                const missing = REQUIRED_COLUMNS.filter(col => !headers.includes(col));
                if (missing.length > 0) {
                    reject(new Error(`Missing required columns: ${missing.join(', ')}`));
                    return;
                }

                // Parse and sanitize rows
                const transactions = [];
                const rowErrors = [];

                for (let i = 0; i < data.length; i++) {
                    const row = data[i];

                    const txId = row.transaction_id != null ? String(row.transaction_id).trim() : '';
                    const senderId = row.sender_id != null ? String(row.sender_id).trim() : '';
                    const receiverId = row.receiver_id != null ? String(row.receiver_id).trim() : '';
                    const amount = row.amount;
                    const rawTs = row.timestamp;

                    // Skip rows with any missing/invalid required field
                    if (!txId || !senderId || !receiverId) {
                        rowErrors.push(`Row ${i + 2}: Missing transaction_id, sender_id, or receiver_id`);
                        continue;
                    }
                    if (amount == null || isNaN(Number(amount))) {
                        rowErrors.push(`Row ${i + 2}: Invalid amount`);
                        continue;
                    }
                    const timestamp = new Date(rawTs);
                    if (!rawTs || isNaN(timestamp.getTime())) {
                        rowErrors.push(`Row ${i + 2}: Invalid timestamp`);
                        continue;
                    }

                    transactions.push({
                        transaction_id: txId,
                        sender_id: senderId,
                        receiver_id: receiverId,
                        amount: Number(amount),
                        timestamp,
                    });
                }

                if (transactions.length === 0) {
                    reject(new Error('No valid transactions found in the CSV. Please check your data format.'));
                    return;
                }

                resolve({
                    transactions,
                    rowCount: transactions.length,
                    skippedRows: rowErrors.length,
                    errors: rowErrors.slice(0, 10), // Only show first 10 errors
                });
            },
            error: (error) => {
                reject(new Error(`CSV parse error: ${error.message}`));
            },
        });
    });
}
