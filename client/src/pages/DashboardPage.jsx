import React, { useState, useEffect, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Copy, Check, RefreshCw, Trash2, QrCode, ExternalLink } from 'lucide-react';
import { API_BASE_URL } from '../config';

function normalizeUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function formatLastEdited(raw) {
  if (!raw) return '';
  try {
    const str = String(raw).trim();
    // Handle SQLite UTC format "YYYY-MM-DD HH:MM:SS" if not ISO
    const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(str)
      ? str.replace(' ', 'T') + 'Z'
      : str;
    const d = new Date(normalized);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  } catch {
    return '';
  }
}

export default function DashboardPage({ onSelectOption }) {
  const [noteText, setNoteText] = useState('');
  const [noteUpdatedAt, setNoteUpdatedAt] = useState(null);
  const [qrUrl, setQrUrl] = useState('');
  const [loadingNote, setLoadingNote] = useState(false);
  const [loadingQr, setLoadingQr] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [copied, setCopied] = useState(false);
  const [noteStatus, setNoteStatus] = useState('');
  const [qrStatus, setQrStatus] = useState('');
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.innerWidth < 860 : false));

  const autoSaveTimerRef = useRef(null);
  const qrAutoSaveTimerRef = useRef(null);
  const statusTimerRef = useRef(null);
  const qrStatusTimerRef = useRef(null);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 860);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const showStatus = (msg) => {
    setNoteStatus(msg);
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => setNoteStatus(''), 2000);
  };

  const showQrStatus = (msg) => {
    setQrStatus(msg);
    if (qrStatusTimerRef.current) clearTimeout(qrStatusTimerRef.current);
    qrStatusTimerRef.current = setTimeout(() => setQrStatus(''), 2000);
  };

  // Fetch saved dashboard note & QR URL from database
  const fetchDashboardNote = async (showFeedback = false) => {
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    setLoadingNote(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/dashboard/note?_t=${Date.now()}`);
      const data = await res.json();
      if (data.success) {
        setNoteText(data.content || '');
        setNoteUpdatedAt(data.updated_at || null);
        if (!showFeedback) {
          setQrUrl(data.qr_url || '');
        }
        if (showFeedback) showStatus('Refreshed');
      }
    } catch (err) {
      console.warn('Failed to fetch dashboard note:', err);
      if (showFeedback) showStatus('Refresh failed');
    } finally {
      setLoadingNote(false);
    }
  };

  // Reload only the Quick URL QR from database
  const fetchQrUrl = async () => {
    if (qrAutoSaveTimerRef.current) clearTimeout(qrAutoSaveTimerRef.current);
    setLoadingQr(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/dashboard/note?_t=${Date.now()}`);
      const data = await res.json();
      if (data.success) {
        setQrUrl(data.qr_url || '');
        showQrStatus('Refreshed');
      }
    } catch (err) {
      console.warn('Failed to refresh QR URL:', err);
      showQrStatus('Refresh failed');
    } finally {
      setLoadingQr(false);
    }
  };

  useEffect(() => {
    fetchDashboardNote(false);
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      if (qrAutoSaveTimerRef.current) clearTimeout(qrAutoSaveTimerRef.current);
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
      if (qrStatusTimerRef.current) clearTimeout(qrStatusTimerRef.current);
    };
  }, []);

  // Save note content to database
  const persistNote = async (textToSave, feedbackLabel = 'Saved') => {
    setSavingNote(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/dashboard/note`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: textToSave })
      });
      const data = await res.json();
      if (data.success) {
        if (data.updated_at) setNoteUpdatedAt(data.updated_at);
        showStatus(feedbackLabel);
      } else {
        showStatus('Save failed');
      }
    } catch {
      showStatus('Save failed');
    } finally {
      setSavingNote(false);
    }
  };

  // Save QR URL to database
  const persistQrUrl = async (urlToSave, feedbackLabel = 'Auto-saved') => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/dashboard/note`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qr_url: urlToSave })
      });
      const data = await res.json();
      if (data.success) {
        showQrStatus(feedbackLabel);
      } else {
        showQrStatus('Save failed');
      }
    } catch {
      showQrStatus('Save failed');
    }
  };

  // Handle typing or pasting in Copy Board with automatic debounced save
  const handleNoteChange = (e) => {
    const nextVal = e.target.value;
    setNoteText(nextVal);
    setNoteStatus('Saving...');
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      persistNote(nextVal, 'Auto-saved');
    }, 500);
  };

  // Handle typing or pasting in QR URL box with automatic debounced save
  const handleQrUrlChange = (e) => {
    const nextUrl = e.target.value;
    setQrUrl(nextUrl);
    setQrStatus('Saving...');
    if (qrAutoSaveTimerRef.current) clearTimeout(qrAutoSaveTimerRef.current);
    qrAutoSaveTimerRef.current = setTimeout(() => {
      persistQrUrl(nextUrl, 'Auto-saved');
    }, 500);
  };

  // Clear QR URL and save cleared state to database
  const handleClearQrUrl = async () => {
    if (qrAutoSaveTimerRef.current) clearTimeout(qrAutoSaveTimerRef.current);
    setQrUrl('');
    await persistQrUrl('', 'Cleared!');
  };

  // Copy all text in the input box
  const handleCopy = async () => {
    if (!noteText) {
      showStatus('Nothing to copy');
      return;
    }
    try {
      await navigator.clipboard.writeText(noteText);
      setCopied(true);
      showStatus('Copied!');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showStatus('Copy failed');
    }
  };

  // Clear text in input box AND save cleared state to database
  const handleClear = async () => {
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    setNoteText('');
    await persistNote('', 'Cleared!');
  };

  const normalizedQrUrl = normalizeUrl(qrUrl);

  const options = [
    {
      id: 'prisoner',
      title: 'Prisoner Survey',
      tag: 'Active Module',
      isPrimary: true
    },
    {
      id: 'new_prisoner',
      title: 'New Prisoner',
      tag: 'Active Module',
      isPrimary: true
    },
    {
      id: 'advocate',
      title: 'Advocate Survey',
      tag: 'Active Module',
      isPrimary: true
    },
    {
      id: 'web_review',
      title: 'Web Review',
      tag: 'Active Module',
      isPrimary: true
    },
    {
      id: 'raasta',
      title: 'Raasta Function',
      tag: 'Active Module',
      isPrimary: true
    },
    {
      id: 'work_role',
      title: 'Work Role',
      tag: 'Active Module',
      isPrimary: true
    },
    {
      id: 'doc_store',
      title: 'Doc Store',
      tag: 'R2 Cloud Storage',
      isPrimary: true
    },
    {
      id: 'pass_ms',
      title: 'Pass MS',
      tag: 'Password Vault',
      isPrimary: true
    },
    {
      id: 'one_to_one',
      title: '1 to 1',
      tag: 'Group Chat App',
      isPrimary: true
    },
    {
      id: 'ops',
      title: 'OPS Task',
      tag: 'Operations & Tasks',
      isPrimary: true
    },
    {
      id: 'investment',
      title: 'Investment',
      tag: 'Finance & Tracking',
      isPrimary: true
    },
    {
      id: 'api',
      title: 'API',
      tag: 'Endpoints & Keys',
      isPrimary: true
    }
  ];

  return (
    <div className="dashboard-container animate-fade-in">
      {/* Top Split Row: Left Copy Board (spans 2 columns up to Advocate Survey's left edge) + Right URL QR Generator */}
      <div style={{
        width: '100%',
        display: 'grid',
        gridTemplateColumns: isMobile ? '1fr' : '2fr 1fr',
        gap: '24px',
        marginBottom: '26px',
        alignItems: 'stretch'
      }}>
        {/* LEFT: Copy Board */}
        <div style={{
          background: 'rgba(255, 255, 255, 0.96)',
          backdropFilter: 'blur(12px)',
          borderRadius: '18px',
          border: '1.5px solid #E2E8F0',
          boxShadow: '0 10px 28px -8px rgba(15, 23, 42, 0.12)',
          padding: '16px 18px 14px 18px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between'
        }}>
          <textarea
            value={noteText}
            onChange={handleNoteChange}
            placeholder="Type or paste your text here (auto-saves automatically)..."
            rows={4}
            style={{
              width: '100%',
              flex: 1,
              minHeight: '104px',
              padding: '12px 14px',
              borderRadius: '12px',
              border: '1.5px solid #CBD5E1',
              background: '#F8FAFC',
              color: '#0F172A',
              fontSize: '14px',
              lineHeight: '1.55',
              resize: 'vertical',
              outline: 'none',
              transition: 'border-color 0.2s, box-shadow 0.2s, background 0.2s',
              boxSizing: 'border-box'
            }}
            onFocus={(e) => {
              e.target.style.borderColor = '#3B82F6';
              e.target.style.background = '#FFFFFF';
              e.target.style.boxShadow = '0 0 0 3px rgba(59, 130, 246, 0.14)';
            }}
            onBlur={(e) => {
              e.target.style.borderColor = '#CBD5E1';
              e.target.style.background = '#F8FAFC';
              e.target.style.boxShadow = 'none';
            }}
          />

          {/* Icon-Only Action Buttons Row (Copy, Refresh, Clear) + Last Edited */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
            marginTop: '10px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button
                type="button"
                onClick={handleCopy}
                title="Copy"
                aria-label="Copy"
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '12px',
                  border: '1.5px solid #BFDBFE',
                  background: copied ? '#DCFCE7' : '#EFF6FF',
                  color: copied ? '#15803D' : '#2563EB',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  boxShadow: '0 2px 6px rgba(37, 99, 235, 0.08)'
                }}
              >
                {copied ? <Check size={18} /> : <Copy size={18} />}
              </button>

              <button
                type="button"
                onClick={() => fetchDashboardNote(true)}
                disabled={loadingNote}
                title="Refresh"
                aria-label="Refresh"
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '12px',
                  border: '1.5px solid #DDD6FE',
                  background: '#F5F3FF',
                  color: '#7C3AED',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: loadingNote ? 'wait' : 'pointer',
                  transition: 'all 0.15s ease',
                  boxShadow: '0 2px 6px rgba(124, 58, 237, 0.08)'
                }}
              >
                <RefreshCw size={18} className={loadingNote ? 'spin' : ''} />
              </button>

              <button
                type="button"
                onClick={handleClear}
                disabled={savingNote}
                title="Clear"
                aria-label="Clear"
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '12px',
                  border: '1.5px solid #FECACA',
                  background: '#FEF2F2',
                  color: '#DC2626',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: savingNote ? 'wait' : 'pointer',
                  transition: 'all 0.15s ease',
                  boxShadow: '0 2px 6px rgba(220, 38, 38, 0.08)'
                }}
              >
                <Trash2 size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              {noteUpdatedAt && formatLastEdited(noteUpdatedAt) && (
                <span style={{
                  fontSize: '11.5px',
                  fontWeight: 600,
                  color: '#64748B',
                  background: '#F8FAFC',
                  padding: '4px 10px',
                  borderRadius: '999px',
                  border: '1px solid #E2E8F0',
                  whiteSpace: 'nowrap'
                }}>
                  Last edited: {formatLastEdited(noteUpdatedAt)}
                </span>
              )}

              {noteStatus && (
                <span style={{
                  fontSize: '12px',
                  fontWeight: 700,
                  color: '#0F172A',
                  background: '#F1F5F9',
                  padding: '4px 10px',
                  borderRadius: '999px',
                  border: '1px solid #E2E8F0'
                }}>
                  {noteStatus}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT: URL Input + Live Clickable QR Code */}
        <div style={{
          background: 'rgba(255, 255, 255, 0.96)',
          backdropFilter: 'blur(12px)',
          borderRadius: '18px',
          border: '1.5px solid #E2E8F0',
          boxShadow: '0 10px 28px -8px rgba(15, 23, 42, 0.12)',
          padding: '16px 18px 14px 18px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: '12px'
        }}>
          {/* URL Input + Clear Button */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ fontSize: '12.5px', fontWeight: 700, color: '#334155', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <QrCode size={15} color="#2563EB" />
                <span>Quick URL QR</span>
              </span>
              {qrStatus && (
                <span style={{
                  fontSize: '11.5px',
                  fontWeight: 700,
                  color: '#0F172A',
                  background: '#F1F5F9',
                  padding: '2px 8px',
                  borderRadius: '999px',
                  border: '1px solid #E2E8F0'
                }}>
                  {qrStatus}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input
                type="text"
                value={qrUrl}
                onChange={handleQrUrlChange}
                placeholder="Paste website URL (auto-saves)..."
                style={{
                  flex: 1,
                  height: '40px',
                  padding: '0 12px',
                  borderRadius: '11px',
                  border: '1.5px solid #CBD5E1',
                  background: '#F8FAFC',
                  color: '#0F172A',
                  fontSize: '13.5px',
                  outline: 'none',
                  transition: 'border-color 0.2s, box-shadow 0.2s, background 0.2s',
                  minWidth: 0
                }}
                onFocus={(e) => {
                  e.target.style.borderColor = '#3B82F6';
                  e.target.style.background = '#FFFFFF';
                  e.target.style.boxShadow = '0 0 0 3px rgba(59, 130, 246, 0.14)';
                }}
                onBlur={(e) => {
                  e.target.style.borderColor = '#CBD5E1';
                  e.target.style.background = '#F8FAFC';
                  e.target.style.boxShadow = 'none';
                }}
              />
              <button
                type="button"
                onClick={fetchQrUrl}
                disabled={loadingQr}
                title="Reload QR URL"
                aria-label="Reload QR URL"
                style={{
                  width: '40px',
                  height: '40px',
                  flexShrink: 0,
                  borderRadius: '11px',
                  border: '1.5px solid #DDD6FE',
                  background: '#F5F3FF',
                  color: '#7C3AED',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: loadingQr ? 'wait' : 'pointer',
                  transition: 'all 0.15s ease',
                  boxShadow: '0 2px 6px rgba(124, 58, 237, 0.08)'
                }}
              >
                <RefreshCw size={17} className={loadingQr ? 'spin' : ''} />
              </button>
              <button
                type="button"
                onClick={handleClearQrUrl}
                title="Clear URL"
                aria-label="Clear URL"
                style={{
                  width: '40px',
                  height: '40px',
                  flexShrink: 0,
                  borderRadius: '11px',
                  border: '1.5px solid #FECACA',
                  background: '#FEF2F2',
                  color: '#DC2626',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  boxShadow: '0 2px 6px rgba(220, 38, 38, 0.08)'
                }}
              >
                <Trash2 size={17} />
              </button>
            </div>
          </div>

          {/* Clickable QR Code Display */}
          <div style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '116px',
            borderRadius: '12px',
            background: '#F8FAFC',
            border: '1.5px dashed #CBD5E1',
            padding: '10px'
          }}>
            {normalizedQrUrl ? (
              <a
                href={normalizedQrUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={`Click to open ${normalizedQrUrl} in new tab`}
                style={{
                  display: 'inline-flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px',
                  borderRadius: '10px',
                  background: '#FFFFFF',
                  border: '1px solid #E2E8F0',
                  boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                  cursor: 'pointer',
                  textDecoration: 'none',
                  transition: 'transform 0.15s ease, box-shadow 0.15s ease'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = 'scale(1.03)';
                  e.currentTarget.style.boxShadow = '0 8px 18px rgba(37, 99, 235, 0.16)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = 'scale(1)';
                  e.currentTarget.style.boxShadow = '0 4px 12px rgba(15, 23, 42, 0.08)';
                }}
              >
                <QRCodeSVG value={normalizedQrUrl} size={96} level="M" includeMargin={false} />
                <span style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  color: '#2563EB',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px'
                }}>
                  <ExternalLink size={11} />
                  <span>Scan or Click</span>
                </span>
              </a>
            ) : (
              <div style={{ textAlign: 'center', color: '#94A3B8', fontSize: '12.5px', fontWeight: 600 }}>
                <QrCode size={28} color="#CBD5E1" style={{ margin: '0 auto 4px', display: 'block' }} />
                <span>Enter URL to generate QR</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Option Cards Grid */}
      <div className="cards-grid-4 cards-grid-5 cards-grid-6 cards-grid-7 cards-grid-8 cards-grid-9">
        {options.map((opt) => (
          <button
            key={opt.id}
            className="option-card-big"
            onClick={() => onSelectOption(opt.id)}
            title={`Open ${opt.title}`}
          >
            <span className="option-card-title">{opt.title}</span>
            <span className="option-card-tag">{opt.tag}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
