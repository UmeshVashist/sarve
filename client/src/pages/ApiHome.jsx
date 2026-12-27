import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft, RefreshCw, Plus, Download, Search, X,
  Edit3, Trash2, CheckCircle2, AlertCircle, Link2, Key, Copy, Check, Eye, EyeOff, Code2
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { API_BASE_URL } from '../config';

export default function ApiHome({ onBackToDashboard }) {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formTitle, setFormTitle] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formKey, setFormKey] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Key visibility & copy feedback
  const [visibleKeys, setVisibleKeys] = useState({});
  const [copiedId, setCopiedId] = useState(null);

  // Floating Toast
  const [toast, setToast] = useState(null);

  const showToast = (type, text) => {
    setToast({ type, text });
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const fetchApis = useCallback(async (q = '') => {
    setLoading(true);
    try {
      const url = `${API_BASE_URL}/api/apis/list?q=${encodeURIComponent(q)}&_t=${Date.now()}`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.success) {
        setEntries(data.data || []);
      } else {
        showToast('error', data.message || 'API records load karne me error aaya.');
      }
    } catch {
      showToast('error', 'Server se connect nahi ho paya.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchApis(searchQuery);
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery, fetchApis]);

  const openAddModal = () => {
    setEditingId(null);
    setFormTitle('');
    setFormUrl('');
    setFormKey('');
    setShowModal(true);
  };

  const openEditModal = (item) => {
    setEditingId(item.id);
    setFormTitle(item.title || '');
    setFormUrl(item.url || '');
    setFormKey(item.api_key || '');
    setShowModal(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!formTitle.trim() || !formUrl.trim() || !formKey.trim()) {
      showToast('error', 'Title, URL aur Key teeno fields zaroori hain!');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = editingId
        ? `${API_BASE_URL}/api/apis/${editingId}`
        : `${API_BASE_URL}/api/apis`;
      const method = editingId ? 'PUT' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: formTitle.trim(),
          url: formUrl.trim(),
          api_key: formKey.trim()
        })
      });
      const data = await res.json();
      if (data.success) {
        showToast('success', data.message || (editingId ? 'API updated!' : 'API saved!'));
        setShowModal(false);
        fetchApis(searchQuery);
      } else {
        showToast('error', data.message || 'Save failed.');
      }
    } catch {
      showToast('error', 'Network error while saving API entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Kya aap "${item.title}" ko delete karna chahte hain?`)) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/apis/${item.id}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (data.success) {
        showToast('success', `"${item.title}" deleted successfully.`);
        setEntries((prev) => prev.filter((x) => x.id !== item.id));
      } else {
        showToast('error', data.message || 'Delete failed.');
      }
    } catch {
      showToast('error', 'Network error while deleting.');
    }
  };

  const handleCopy = async (text, marker) => {
    try {
      await navigator.clipboard.writeText(text || '');
      setCopiedId(marker);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      showToast('error', 'Copy failed.');
    }
  };

  const toggleKeyVisibility = (id) => {
    setVisibleKeys((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleExportExcel = () => {
    if (!entries.length) {
      showToast('error', 'Export karne ke liye koi API record nahi hai.');
      return;
    }
    const rows = entries.map((item, idx) => ({
      'Sr. No.': idx + 1,
      'Title': item.title || '',
      'URL': item.url || '',
      'Key': item.api_key || '',
      'Created Date': item.created_at ? new Date(item.created_at).toLocaleDateString() : ''
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [{ wch: 8 }, { wch: 28 }, { wch: 45 }, { wch: 40 }, { wch: 16 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'API Keys');
    XLSX.writeFile(wb, `API_Records_${new Date().toISOString().slice(0, 10)}.xlsx`);
    showToast('success', 'Excel file downloaded!');
  };

  return (
    <div className="survey-page-container animate-fade-in">
      {/* Floating Toast */}
      {toast && (
        <div className={`floating-toast ${toast.type === 'error' ? 'floating-toast-error' : 'floating-toast-success'}`}>
          {toast.type === 'error' ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', marginLeft: '6px' }}>
            <X size={15} />
          </button>
        </div>
      )}

      {/* Top Bar */}
      <div className="survey-top-bar">
        <button type="button" className="btn-back" onClick={onBackToDashboard}>
          <ArrowLeft size={16} />
          <span>Back to All Categories</span>
        </button>

        <button type="button" className="btn-refresh" onClick={() => fetchApis(searchQuery)} disabled={loading}>
          <RefreshCw size={15} className={loading ? 'spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Action Bar */}
      <div
        style={{
          background: '#FFFFFF',
          borderRadius: '18px',
          padding: '18px 22px',
          border: '1px solid #E2E8F0',
          boxShadow: '0 4px 16px rgba(15, 23, 42, 0.04)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '14px',
          marginBottom: '20px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={openAddModal}
            style={{
              padding: '11px 20px',
              borderRadius: '12px',
              border: 'none',
              background: 'linear-gradient(135deg, #0EA5E9 0%, #2563EB 100%)',
              color: '#FFFFFF',
              fontWeight: 700,
              fontSize: '14px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: '0 4px 14px rgba(37, 99, 235, 0.25)'
            }}
          >
            <Plus size={18} />
            <span>Add API</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            style={{
              padding: '11px 18px',
              borderRadius: '12px',
              border: 'none',
              background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
              color: '#FFFFFF',
              fontWeight: 700,
              fontSize: '14px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: '0 4px 14px rgba(16, 185, 129, 0.22)'
            }}
          >
            <Download size={17} />
            <span>Export Excel</span>
          </button>

          <div
            style={{
              padding: '8px 14px',
              borderRadius: '10px',
              background: '#F8FAFC',
              border: '1px solid #E2E8F0',
              fontSize: '13px',
              fontWeight: 700,
              color: '#334155',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px'
            }}
          >
            <Code2 size={16} color="#0284C7" />
            <span>Total APIs: {entries.length}</span>
          </div>
        </div>

        {/* Search by Title */}
        <div style={{ position: 'relative', minWidth: '270px', flex: '0 1 340px' }}>
          <Search
            size={17}
            style={{
              position: 'absolute',
              left: '14px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: '#64748B',
              pointerEvents: 'none'
            }}
          />
          <input
            type="text"
            placeholder="Search by Title..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              width: '100%',
              padding: '10px 36px 10px 40px',
              borderRadius: '12px',
              border: '1.5px solid #CBD5E1',
              background: '#F8FAFC',
              color: '#0F172A',
              fontSize: '13.5px',
              outline: 'none',
              boxSizing: 'border-box'
            }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              title="Clear search"
              style={{
                position: 'absolute',
                right: '10px',
                top: '50%',
                transform: 'translateY(-50%)',
                background: '#E2E8F0',
                border: 'none',
                borderRadius: '50%',
                width: '20px',
                height: '20px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#475569',
                cursor: 'pointer'
              }}
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Saved Data Table with Vertical Scrollbar */}
      <div
        style={{
          background: '#FFFFFF',
          borderRadius: '18px',
          border: '1px solid #E2E8F0',
          boxShadow: '0 6px 22px rgba(15, 23, 42, 0.05)',
          overflow: 'hidden'
        }}
      >
        <div style={{ maxHeight: '440px', overflowY: 'auto', overflowX: 'auto' }}>
          <table className="records-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead style={{ position: 'sticky', top: 0, zIndex: 2, background: '#F8FAFC' }}>
              <tr>
                <th style={{ width: '60px', textAlign: 'center' }}>#</th>
                <th>TITLE</th>
                <th>URL</th>
                <th>API KEY</th>
                <th style={{ width: '130px' }}>ADDED DATE</th>
                <th style={{ width: '130px', textAlign: 'center' }}>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '40px', color: '#64748B', fontWeight: 600 }}>
                    Loading API records...
                  </td>
                </tr>
              ) : entries.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '44px', color: '#64748B' }}>
                    {searchQuery
                      ? `"${searchQuery}" title se koi API record nahi mila.`
                      : 'Abhi koi API record save nahi hai. "+ Add API" button par click karke add karein.'}
                  </td>
                </tr>
              ) : (
                entries.map((item, idx) => {
                  const isVisible = Boolean(visibleKeys[item.id]);
                  const masked = item.api_key
                    ? `${item.api_key.slice(0, 6)}${'•'.repeat(Math.min(14, Math.max(4, item.api_key.length - 6)))}`
                    : '';

                  return (
                    <tr key={item.id}>
                      <td style={{ textAlign: 'center', fontWeight: 700, color: '#64748B' }}>{idx + 1}</td>
                      <td style={{ fontWeight: 700, color: '#0F172A' }}>{item.title}</td>
                      <td>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', maxWidth: '320px' }}>
                          <Link2 size={14} color="#0284C7" style={{ flexShrink: 0 }} />
                          <a
                            href={/^https?:\/\//i.test(item.url) ? item.url : `https://${item.url}`}
                            target="_blank"
                            rel="noreferrer"
                            title={item.url}
                            style={{
                              color: '#2563EB',
                              fontWeight: 600,
                              textDecoration: 'none',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            {item.url}
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopy(item.url, `url-${item.id}`)}
                            title="Copy URL"
                            style={{
                              border: '1px solid #E2E8F0',
                              background: '#F8FAFC',
                              borderRadius: '6px',
                              padding: '3px 6px',
                              cursor: 'pointer',
                              color: copiedId === `url-${item.id}` ? '#16A34A' : '#475569',
                              display: 'inline-flex',
                              alignItems: 'center'
                            }}
                          >
                            {copiedId === `url-${item.id}` ? <Check size={13} /> : <Copy size={13} />}
                          </button>
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', maxWidth: '300px' }}>
                          <Key size={14} color="#7C3AED" style={{ flexShrink: 0 }} />
                          <code
                            style={{
                              fontSize: '12.5px',
                              background: '#F8FAFC',
                              padding: '3px 8px',
                              borderRadius: '6px',
                              border: '1px solid #E2E8F0',
                              color: '#334155',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap'
                            }}
                            title={isVisible ? item.api_key : 'Click eye to view key'}
                          >
                            {isVisible ? item.api_key : masked}
                          </code>
                          <button
                            type="button"
                            onClick={() => toggleKeyVisibility(item.id)}
                            title={isVisible ? 'Hide Key' : 'Show Key'}
                            style={{
                              border: '1px solid #E2E8F0',
                              background: '#F8FAFC',
                              borderRadius: '6px',
                              padding: '3px 6px',
                              cursor: 'pointer',
                              color: '#475569',
                              display: 'inline-flex',
                              alignItems: 'center'
                            }}
                          >
                            {isVisible ? <EyeOff size={13} /> : <Eye size={13} />}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopy(item.api_key, `key-${item.id}`)}
                            title="Copy Key"
                            style={{
                              border: '1px solid #E2E8F0',
                              background: '#F8FAFC',
                              borderRadius: '6px',
                              padding: '3px 6px',
                              cursor: 'pointer',
                              color: copiedId === `key-${item.id}` ? '#16A34A' : '#475569',
                              display: 'inline-flex',
                              alignItems: 'center'
                            }}
                          >
                            {copiedId === `key-${item.id}` ? <Check size={13} /> : <Copy size={13} />}
                          </button>
                        </div>
                      </td>
                      <td style={{ color: '#64748B', fontSize: '13px', whiteSpace: 'nowrap' }}>
                        {item.created_at ? new Date(item.created_at).toLocaleDateString() : 'Today'}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            title="Edit"
                            style={{
                              padding: '6px 9px',
                              borderRadius: '8px',
                              border: '1px solid #BFDBFE',
                              background: '#EFF6FF',
                              color: '#2563EB',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center'
                            }}
                          >
                            <Edit3 size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            title="Delete"
                            style={{
                              padding: '6px 9px',
                              borderRadius: '8px',
                              border: '1px solid #FECACA',
                              background: '#FEF2F2',
                              color: '#DC2626',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center'
                            }}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {showModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
          onClick={() => setShowModal(false)}
        >
          <div
            className="animate-slide-up"
            style={{
              width: '100%',
              maxWidth: '460px',
              background: '#FFFFFF',
              borderRadius: '18px',
              boxShadow: '0 24px 60px rgba(15, 23, 42, 0.25)',
              border: '1px solid #E2E8F0',
              overflow: 'hidden'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                padding: '18px 22px',
                background: 'linear-gradient(135deg, #0F172A 0%, #1E293B 100%)',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Code2 size={20} color="#38BDF8" />
                <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>
                  {editingId ? 'Edit API Record' : 'Add New API'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                style={{
                  background: 'rgba(255,255,255,0.12)',
                  border: 'none',
                  borderRadius: '8px',
                  width: '32px',
                  height: '32px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FFFFFF',
                  cursor: 'pointer'
                }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSave} style={{ padding: '20px 22px' }}>
              <div className="form-group" style={{ marginBottom: '14px' }}>
                <label className="form-label">Title *</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. Resend OTP API"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              <div className="form-group" style={{ marginBottom: '14px' }}>
                <label className="form-label">URL *</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="https://api.example.com/v1"
                  value={formUrl}
                  onChange={(e) => setFormUrl(e.target.value)}
                  required
                />
              </div>

              <div className="form-group" style={{ marginBottom: '18px' }}>
                <label className="form-label">Key *</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="Enter API Key / Token"
                  value={formKey}
                  onChange={(e) => setFormKey(e.target.value)}
                  required
                />
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  style={{
                    padding: '10px 16px',
                    borderRadius: '10px',
                    border: '1px solid #CBD5E1',
                    background: '#FFFFFF',
                    color: '#475569',
                    fontWeight: 700,
                    fontSize: '13.5px',
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    padding: '10px 18px',
                    borderRadius: '10px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #0EA5E9 0%, #2563EB 100%)',
                    color: '#FFFFFF',
                    fontWeight: 700,
                    fontSize: '13.5px',
                    cursor: submitting ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <CheckCircle2 size={16} />
                  <span>{submitting ? 'Saving...' : editingId ? 'Update API' : 'Save API'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
