import React, { useState, useRef, useCallback } from 'react';
import { parseCSV } from '../utils/csvParser.js';

/**
 * CSVUploader component — drag-and-drop + browse button file upload.
 * Validates the CSV and calls onParsed(transactions) on success.
 */
export default function CSVUploader({ onParsed, isProcessing }) {
    const [isDragging, setIsDragging] = useState(false);
    const [fileName, setFileName] = useState('');
    const [rowCount, setRowCount] = useState(0);
    const [error, setError] = useState('');
    const [localLoading, setLocalLoading] = useState(false);
    const fileInputRef = useRef(null);

    const handleFile = useCallback(async (file) => {
        if (!file) return;

        // Validate file extension
        if (!file.name.toLowerCase().endsWith('.csv')) {
            setError('Invalid file type. Please upload a .csv file.');
            return;
        }

        setError('');
        setLocalLoading(true);
        setFileName(file.name);

        try {
            const result = await parseCSV(file);
            setRowCount(result.rowCount);
            setLocalLoading(false);
            onParsed(result.transactions);
        } catch (err) {
            setLocalLoading(false);
            setError(err.message);
            setFileName('');
            setRowCount(0);
        }
    }, [onParsed]);

    const handleDrop = useCallback((e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files[0];
        handleFile(file);
    }, [handleFile]);

    const handleDragOver = useCallback((e) => {
        e.preventDefault();
        setIsDragging(true);
    }, []);

    const handleDragLeave = useCallback(() => {
        setIsDragging(false);
    }, []);

    const handleInputChange = useCallback((e) => {
        const file = e.target.files[0];
        handleFile(file);
    }, [handleFile]);

    const loading = localLoading || isProcessing;

    return (
        <div className="min-h-screen flex flex-col items-center justify-center px-4 py-12" style={{ background: '#0F172A' }}>
            {/* Header */}
            <div className="text-center mb-10">
                <div className="text-5xl mb-3">💰</div>
                <h1 className="text-4xl md:text-5xl font-bold mb-2" style={{ fontFamily: 'Syne, sans-serif', color: '#F1F5F9' }}>
                    Financial Forensics Engine
                </h1>
                <p className="text-lg" style={{ color: '#94A3B8', fontFamily: 'Inter, sans-serif' }}>
                    Money Muling Detection · Graph Theory Track · RIFT 2026
                </p>
                <div className="flex gap-3 justify-center mt-4 flex-wrap">
                    {['Cycle Detection', 'Smurfing Analysis', 'Shell Networks', 'Temporal Heatmap'].map(tag => (
                        <span key={tag} className="px-3 py-1 rounded-full text-xs font-medium"
                            style={{ background: '#1E293B', color: '#F59E0B', border: '1px solid #334155', fontFamily: 'IBM Plex Mono, monospace' }}>
                            {tag}
                        </span>
                    ))}
                </div>
            </div>

            {/* Upload Card */}
            <div className="w-full max-w-xl">
                <div
                    onDrop={handleDrop}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    className="rounded-2xl p-10 text-center cursor-pointer transition-all duration-300"
                    style={{
                        background: '#1E293B',
                        border: `2px dashed ${isDragging ? '#F59E0B' : '#334155'}`,
                        boxShadow: isDragging ? '0 0 30px rgba(245,158,11,0.2)' : '0 4px 30px rgba(0,0,0,0.4)',
                        transform: isDragging ? 'scale(1.02)' : 'scale(1)',
                    }}
                    onClick={() => !loading && fileInputRef.current?.click()}
                >
                    {loading ? (
                        <div className="flex flex-col items-center gap-4">
                            <div className="w-12 h-12 rounded-full border-4 border-t-transparent animate-spin"
                                style={{ borderColor: '#F59E0B', borderTopColor: 'transparent' }} />
                            <p className="text-lg font-semibold" style={{ color: '#F1F5F9', fontFamily: 'Syne, sans-serif' }}>
                                {localLoading ? 'Parsing CSV...' : 'Running analysis...'}
                            </p>
                            <p className="text-sm" style={{ color: '#94A3B8' }}>
                                {isProcessing ? 'Detecting fraud patterns. This may take a few seconds.' : ''}
                            </p>

                            {/* Skeleton rows */}
                            <div className="w-full space-y-2 mt-4">
                                {[1, 2, 3].map(i => (
                                    <div key={i} className="skeleton h-4 rounded" style={{ opacity: 1 - (i - 1) * 0.2 }} />
                                ))}
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="text-5xl mb-4">📂</div>
                            <h2 className="text-xl font-bold mb-2" style={{ color: '#F1F5F9', fontFamily: 'Syne, sans-serif' }}>
                                {isDragging ? 'Drop your CSV here' : 'Upload Transaction CSV'}
                            </h2>
                            <p className="mb-5 text-sm" style={{ color: '#94A3B8' }}>
                                Drag &amp; drop your CSV file here, or click to browse
                            </p>

                            <button
                                type="button"
                                className="px-6 py-3 rounded-lg font-semibold text-sm transition-all duration-200 hover:opacity-90"
                                style={{ background: '#F59E0B', color: '#0F172A', fontFamily: 'Inter, sans-serif' }}
                                onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
                            >
                                Browse File
                            </button>

                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".csv"
                                className="hidden"
                                onChange={handleInputChange}
                            />

                            <div className="mt-6 pt-5" style={{ borderTop: '1px solid #334155' }}>
                                <p className="text-xs mb-2" style={{ color: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}>
                                    Required CSV columns:
                                </p>
                                <div className="flex flex-wrap gap-2 justify-center">
                                    {['transaction_id', 'sender_id', 'receiver_id', 'amount', 'timestamp'].map(col => (
                                        <span key={col} className="px-2 py-1 rounded text-xs"
                                            style={{ background: '#0F172A', color: '#94A3B8', fontFamily: 'IBM Plex Mono, monospace', border: '1px solid #334155' }}>
                                            {col}
                                        </span>
                                    ))}
                                </div>
                                <p className="text-xs mt-2" style={{ color: '#64748B' }}>
                                    Timestamp format: YYYY-MM-DD HH:MM:SS
                                </p>
                            </div>
                        </>
                    )}
                </div>

                {/* Success box */}
                {fileName && !error && !loading && (
                    <div className="mt-4 p-4 rounded-xl flex items-center gap-3"
                        style={{ background: '#022c22', border: '1px solid #166534' }}>
                        <span className="text-green-400 text-xl">✓</span>
                        <div>
                            <p className="font-semibold text-sm" style={{ color: '#4ade80' }}>{fileName}</p>
                            <p className="text-xs" style={{ color: '#86efac' }}>{rowCount.toLocaleString()} valid transactions loaded</p>
                        </div>
                    </div>
                )}

                {/* Error box */}
                {error && (
                    <div className="mt-4 p-4 rounded-xl"
                        style={{ background: '#2d1515', border: '1px solid #7f1d1d' }}>
                        <div className="flex items-start gap-2">
                            <span className="text-red-400 text-xl mt-0.5">⚠</span>
                            <div>
                                <p className="font-semibold text-sm" style={{ color: '#f87171' }}>Upload Error</p>
                                <p className="text-xs mt-1" style={{ color: '#fca5a5', fontFamily: 'IBM Plex Mono, monospace' }}>{error}</p>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Sample format hint */}
            <div className="mt-8 max-w-xl w-full p-4 rounded-xl" style={{ background: '#1E293B', border: '1px solid #334155' }}>
                <p className="text-xs font-semibold mb-2" style={{ color: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}>
                    SAMPLE CSV FORMAT
                </p>
                <code className="text-xs" style={{ color: '#94A3B8', fontFamily: 'IBM Plex Mono, monospace' }}>
                    transaction_id,sender_id,receiver_id,amount,timestamp<br />
                    TXN_001,ACC_001,ACC_002,5000.00,2024-01-15 09:30:00<br />
                    TXN_002,ACC_002,ACC_003,4800.00,2024-01-15 11:45:00
                </code>
            </div>
        </div>
    );
}
