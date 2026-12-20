import React, { useState, useEffect, useRef } from 'react';
import { Copy, Check, RefreshCw, Trash2 } from 'lucide-react';
import { API_BASE_URL } from '../config';

export default function DashboardPage({ onSelectOption }) {
  const [noteText, setNoteText] = useState('');
  const [loadingNote, setLoadingNote] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [copied, setCopied] = useState(false);
  const [noteStatus, setNoteStatus] = useState('');
  const autoSaveTimerRef = useRef(null);
  const statusTimerRef = useRef(null);

  const showStatus = (msg) => {
    setNoteStatus(msg);
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => setNoteStatus(''), 2000);
  };

  // Fetch saved dashboard note from database
  const fetchDashboardNote = async (showFeedback = false) => {
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    setLoadingNote(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/dashboard/note?_t=${Date.now()}`);
      const data = await res.json();
      if (data.success) {
        setNoteText(data.content || '');
        if (showFeedback) showStatus('Refreshed');
      }
    } catch (err) {
      console.warn('Failed to fetch dashboard note:', err);
      if (showFeedback) showStatus('Refresh failed');
    } finally {
      setLoadingNote(false);
    }
  };

  useEffect(() => {
    fetchDashboardNote(false);
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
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

  // Handle typing or pasting with automatic debounced save
  const handleNoteChange = (e) => {
    const nextVal = e.target.value;
    setNoteText(nextVal);
    setNoteStatus('Saving...');
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      persistNote(nextVal, 'Auto-saved');
    }, 500);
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
    }
  ];

  return (
    <div className="dashboard-container animate-fade-in">
      {/* Quick Shared Clipboard Input Box with Auto-Save & Icon-Only Action Bar */}
      <div style={{
        maxWidth: '780px',
        width: '100%',
        margin: '0 auto 28px auto',
        background: 'rgba(255, 255, 255, 0.96)',
        backdropFilter: 'blur(12px)',
        borderRadius: '18px',
        border: '1.5px solid #E2E8F0',
        boxShadow: '0 10px 28px -8px rgba(15, 23, 42, 0.12)',
        padding: '16px 18px 14px 18px'
      }}>
        <textarea
          value={noteText}
          onChange={handleNoteChange}
          placeholder="Type or paste your text here (auto-saves automatically)..."
          rows={3}
          style={{
            width: '100%',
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

        {/* Icon-Only Action Buttons Row (Copy, Refresh, Clear) */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginTop: '10px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {/* Copy Icon Button */}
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

            {/* Refresh Icon Button */}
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

            {/* Clear Icon Button */}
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
