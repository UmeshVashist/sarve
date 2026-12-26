import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import * as XLSX from 'xlsx';
import {
  TrendingUp, IndianRupee, Plus, Search, RefreshCw, ArrowLeft,
  Download, Trash2, Edit3, X, CheckCircle2, AlertCircle, Save, Calendar
} from 'lucide-react';
import { API_BASE_URL } from '../config';

function getTodayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function InvestmentHome({ onBackToDashboard }) {
  const [entries, setEntries] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusBanner, setStatusBanner] = useState(null);

  // Add / Edit Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);
  const [formData, setFormData] = useState({
    inv_date: getTodayDateString(),
    title: '',
    amount: '',
    role_name: '',
    remark: ''
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const titleInputRef = useRef(null);

  const showBanner = (type, message) => {
    setStatusBanner({ type, message });
    setTimeout(() => setStatusBanner(null), 4000);
  };

  // Fetch Investment entries from database
  const fetchInvestments = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/investments/list?_t=${Date.now()}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setEntries(data.data);
      } else {
        setEntries([]);
      }
    } catch (err) {
      console.error('Failed to fetch investments:', err);
      showBanner('error', 'Failed to load investment data: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  // Fetch Roles from Work Role module ("Manage Roles")
  const fetchWorkRoles = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/work-roles/roles?_t=${Date.now()}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setRoles(data.data);
      }
    } catch (err) {
      console.warn('Failed to fetch work roles:', err);
    }
  };

  useEffect(() => {
    fetchInvestments();
    fetchWorkRoles();
  }, []);

  // Escape key closes modal
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && isModalOpen && !saving) {
        setIsModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isModalOpen, saving]);

  // Filtered entries
  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((item) =>
      (item.title || '').toLowerCase().includes(q) ||
      (item.role_name || '').toLowerCase().includes(q) ||
      (item.remark || '').toLowerCase().includes(q) ||
      (item.inv_date || '').toLowerCase().includes(q)
    );
  }, [entries, searchQuery]);

  // 2 KPI Counts: Total Investment & Sum of Amount Investment
  const totalCount = entries.length;
  const totalAmount = useMemo(() => {
    return entries.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  }, [entries]);

  // Open Add Modal (today's date by default, Role "Select" by default)
  const handleOpenAdd = () => {
    fetchWorkRoles();
    setEditingEntry(null);
    setFormData({
      inv_date: getTodayDateString(),
      title: '',
      amount: '',
      role_name: '',
      remark: ''
    });
    setFormError('');
    setIsModalOpen(true);
    setTimeout(() => titleInputRef.current?.focus(), 60);
  };

  // Open Edit Modal
  const handleOpenEdit = (item) => {
    fetchWorkRoles();
    setEditingEntry(item);
    setFormData({
      inv_date: item.inv_date || getTodayDateString(),
      title: item.title || '',
      amount: item.amount ?? '',
      role_name: item.role_name || '',
      remark: item.remark || ''
    });
    setFormError('');
    setIsModalOpen(true);
    setTimeout(() => titleInputRef.current?.focus(), 60);
  };

  // Save Add / Edit to Database
  const handleSaveForm = async (e) => {
    e.preventDefault();
    const invDate = String(formData.inv_date || '').trim();
    const cleanTitle = String(formData.title || '').trim();
    const numericAmount = Number(formData.amount);
    const cleanRole = String(formData.role_name || '').trim();
    const cleanRemark = String(formData.remark || '').trim();

    if (!invDate) {
      setFormError('Date is required!');
      return;
    }
    if (!cleanTitle) {
      setFormError('Title is required!');
      return;
    }
    if (formData.amount === '' || Number.isNaN(numericAmount) || numericAmount < 0) {
      setFormError('Please enter a valid Amount!');
      return;
    }
    if (!cleanRole) {
      setFormError('Please select a Role!');
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      const isEdit = Boolean(editingEntry);
      const url = isEdit
        ? `${API_BASE_URL}/api/investments/${editingEntry.id}`
        : `${API_BASE_URL}/api/investments`;
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inv_date: invDate,
          title: cleanTitle,
          amount: numericAmount,
          role_name: cleanRole,
          remark: cleanRemark
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to save investment');
      }

      setIsModalOpen(false);
      showBanner('success', isEdit ? 'Investment updated successfully!' : 'Investment added successfully!');
      fetchInvestments();
    } catch (err) {
      setFormError(err.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  // Delete Investment Entry
  const handleDelete = async (item) => {
    if (!window.confirm(`Are you sure you want to delete "${item.title}"?`)) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/investments/${item.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Delete failed');
      }
      setEntries((prev) => prev.filter((x) => x.id !== item.id));
      showBanner('success', `"${item.title}" deleted successfully!`);
    } catch (err) {
      showBanner('error', 'Delete failed: ' + err.message);
    }
  };

  // Export to Excel (.xlsx)
  const handleExportExcel = () => {
    if (filteredEntries.length === 0) {
      alert('No investment data available to export!');
      return;
    }

    const rowsToExport = filteredEntries.map((item, idx) => ({
      'Sr. No.': idx + 1,
      Date: item.inv_date || '',
      Title: item.title || '',
      Amount: Number(item.amount) || 0,
      Role: item.role_name || '',
      Remark: item.remark || ''
    }));

    const worksheet = XLSX.utils.json_to_sheet(rowsToExport);
    worksheet['!cols'] = [{ wch: 8 }, { wch: 14 }, { wch: 30 }, { wch: 15 }, { wch: 24 }, { wch: 35 }];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Investments');

    const dateStr = getTodayDateString();
    XLSX.writeFile(workbook, `Investment_Report_${dateStr}.xlsx`);
  };

  return (
    <div className="survey-page-container animate-fade-in">
      {/* 1. Top Navigation Bar */}
      <div className="page-top-nav">
        <button className="btn-back-nav" onClick={onBackToDashboard}>
          <ArrowLeft size={16} />
          <span>Back to Dashboard</span>
        </button>

        <button
          className="btn-back-nav"
          onClick={() => {
            fetchInvestments();
            fetchWorkRoles();
          }}
          disabled={loading}
          title="Refresh investment data"
        >
          <RefreshCw size={15} className={loading ? 'spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Floating Toast Notification */}
      {statusBanner && (
        <div className={`doc-status-banner ${statusBanner.type === 'error' ? 'error' : 'success'} animate-fade-in`}>
          {statusBanner.type === 'error' ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
          <span>{statusBanner.message}</span>
          <button className="banner-close-btn" onClick={() => setStatusBanner(null)}>
            <X size={15} />
          </button>
        </div>
      )}

      {/* 2. Two KPI Count Cards: 1) Total Investment, 2) Sum of Amount Investment */}
      <div className="stats-banner">
        <div className="stat-card">
          <div className="stat-icon blue">
            <TrendingUp size={22} />
          </div>
          <div>
            <div className="stat-value">{totalCount}</div>
            <div className="stat-label">Total Investment</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon" style={{ background: '#DCFCE7', color: '#16A34A' }}>
            <IndianRupee size={22} />
          </div>
          <div>
            <div className="stat-value" style={{ color: '#059669' }}>
              ₹{totalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
            </div>
            <div className="stat-label">Sum of Amount Investment</div>
          </div>
        </div>
      </div>

      {/* 3. Action Bar: Add Data, Export Excel, Search Bar */}
      <div className="survey-action-bar">
        <div className="action-buttons-group">
          <button className="btn-add-data" onClick={handleOpenAdd}>
            <Plus size={18} />
            <span>Add Data</span>
          </button>

          <button className="btn-download-excel" onClick={handleExportExcel}>
            <Download size={17} />
            <span>Export Excel</span>
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', flex: '1 1 320px', justifyContent: 'flex-end' }}>
          <div className="search-container" style={{ margin: 0, minWidth: '220px', flex: '1 1 260px' }}>
            <Search size={18} className="search-icon" />
            <input
              type="text"
              className="search-input"
              placeholder="Search by Title, Role, Date or Remark..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear-btn"
                title="Clear search"
                onClick={() => setSearchQuery('')}
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 4. Saved Investment Data Table with Scrollbar */}
      <div style={{ background: '#FFFFFF', borderRadius: '18px', border: '1px solid #E2E8F0', boxShadow: '0 4px 14px rgba(0,0,0,0.06)', overflow: 'hidden', marginTop: '16px' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px 24px', color: '#64748B' }}>
            <RefreshCw size={28} className="spin" style={{ margin: '0 auto 10px', display: 'block' }} />
            <div style={{ fontWeight: 600, fontSize: '14px' }}>Loading Investment Data...</div>
          </div>
        ) : filteredEntries.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '48px 24px', color: '#64748B' }}>
            <TrendingUp size={42} color="#CBD5E1" style={{ margin: '0 auto 12px', display: 'block' }} />
            <div style={{ fontWeight: 700, fontSize: '16px', color: '#334155', marginBottom: '6px' }}>
              No investment records found
            </div>
            <div style={{ fontSize: '13.5px', color: '#64748B' }}>
              {searchQuery
                ? `No records match "${searchQuery}".`
                : 'Click "+ Add Data" above to record your first investment.'}
            </div>
          </div>
        ) : (
          <div style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: '440px', background: '#FFFFFF' }}>
            <table className="survey-table" style={{ width: '100%', borderCollapse: 'collapse', background: '#FFFFFF' }}>
              <thead style={{ position: 'sticky', top: 0, zIndex: 2, background: '#F8FAFC', boxShadow: '0 1px 0 #E2E8F0' }}>
                <tr style={{ background: '#F8FAFC', borderBottom: '1.5px solid #E2E8F0' }}>
                  <th style={{ width: '50px' }}>#</th>
                  <th style={{ width: '125px' }}>Date</th>
                  <th>Title</th>
                  <th style={{ width: '140px' }}>Amount</th>
                  <th style={{ width: '180px' }}>Role</th>
                  <th>Remark</th>
                  <th style={{ width: '120px', textAlign: 'center' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredEntries.map((item, idx) => (
                  <tr key={item.id} style={{ background: '#FFFFFF', borderBottom: '1px solid #F1F5F9' }}>
                    <td style={{ color: '#94A3B8', fontWeight: 600 }}>{idx + 1}</td>
                    <td style={{ whiteSpace: 'nowrap', color: '#334155', fontWeight: 600 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                        <Calendar size={13} color="#64748B" />
                        {item.inv_date}
                      </span>
                    </td>
                    <td style={{ fontWeight: 700, color: '#0F172A', wordBreak: 'break-word' }}>
                      {item.title}
                    </td>
                    <td style={{ fontWeight: 800, color: '#059669', whiteSpace: 'nowrap' }}>
                      ₹{(Number(item.amount) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </td>
                    <td>
                      <span style={{
                        display: 'inline-block',
                        padding: '3px 10px',
                        borderRadius: '12px',
                        fontSize: '12px',
                        fontWeight: 700,
                        background: '#EEF2FF',
                        color: '#4338CA',
                        border: '1px solid #C7D2FE'
                      }}>
                        {item.role_name}
                      </span>
                    </td>
                    <td style={{ color: '#475569', wordBreak: 'break-word' }}>
                      {item.remark || <span style={{ color: '#94A3B8' }}>—</span>}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <button
                          type="button"
                          className="btn-doc-action"
                          onClick={() => handleOpenEdit(item)}
                          title="Edit investment"
                          style={{ color: '#2563EB', borderColor: '#BFDBFE', background: '#EFF6FF' }}
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn-doc-action delete"
                          onClick={() => handleDelete(item)}
                          title="Delete investment"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 5. Add / Edit Investment Modal */}
      {isModalOpen && createPortal(
        <div
          className="wizard-backdrop animate-fade-in"
          onClick={() => { if (!saving) setIsModalOpen(false); }}
          style={{
            position: 'fixed',
            inset: 0,
            width: '100vw',
            height: '100vh',
            background: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            zIndex: 1000000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
        >
          <div
            className="modal-card animate-scale-up"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '520px', width: '100%' }}
          >
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ background: '#DCFCE7', color: '#16A34A', padding: '8px', borderRadius: '10px' }}>
                  <TrendingUp size={20} />
                </div>
                <div>
                  <h3 className="modal-title" style={{ margin: 0 }}>
                    {editingEntry ? 'Edit Investment' : 'Add New Investment'}
                  </h3>
                  <p style={{ margin: 0, fontSize: '12px', color: '#64748B' }}>
                    Record investment Date, Title, Amount, Role & optional Remark
                  </p>
                </div>
              </div>
              <button
                className="wizard-close-btn"
                onClick={() => { if (!saving) setIsModalOpen(false); }}
                disabled={saving}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveForm}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {formError && (
                  <div style={{ background: '#FEF2F2', color: '#DC2626', padding: '10px 12px', borderRadius: '10px', fontSize: '13px', fontWeight: 600, border: '1px solid #FECACA' }}>
                    {formError}
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label className="form-label">Date *</label>
                    <input
                      type="date"
                      className="form-control"
                      style={{ paddingLeft: '14px' }}
                      value={formData.inv_date}
                      onChange={(e) => setFormData((prev) => ({ ...prev, inv_date: e.target.value }))}
                      disabled={saving}
                      required
                    />
                  </div>

                  <div>
                    <label className="form-label">Amount (₹) *</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      className="form-control"
                      style={{ paddingLeft: '14px' }}
                      placeholder="e.g. 5000"
                      value={formData.amount}
                      onChange={(e) => setFormData((prev) => ({ ...prev, amount: e.target.value }))}
                      disabled={saving}
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="form-label">Title *</label>
                  <input
                    ref={titleInputRef}
                    type="text"
                    className="form-control"
                    style={{ paddingLeft: '14px' }}
                    placeholder="Enter investment title..."
                    value={formData.title}
                    onChange={(e) => setFormData((prev) => ({ ...prev, title: e.target.value }))}
                    disabled={saving}
                    required
                  />
                </div>

                <div>
                  <label className="form-label">Role (from Work Role) *</label>
                  <select
                    className="form-control"
                    style={{ paddingLeft: '14px', cursor: 'pointer' }}
                    value={formData.role_name}
                    onChange={(e) => setFormData((prev) => ({ ...prev, role_name: e.target.value }))}
                    disabled={saving}
                    required
                  >
                    <option value="">Select Role</option>
                    {roles.map((r) => {
                      const rName = typeof r === 'string' ? r : r.name;
                      return (
                        <option key={r.id || rName} value={rName}>
                          {rName}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label className="form-label">Remark (Optional)</label>
                  <textarea
                    className="form-control"
                    rows={3}
                    style={{ paddingLeft: '14px', paddingTop: '10px', resize: 'vertical' }}
                    placeholder="Optional remark or notes..."
                    value={formData.remark}
                    onChange={(e) => setFormData((prev) => ({ ...prev, remark: e.target.value }))}
                    disabled={saving}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setIsModalOpen(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary-coral"
                  style={{ width: 'auto', padding: '10px 22px' }}
                  disabled={saving}
                >
                  <Save size={15} />
                  <span>{saving ? 'Saving...' : (editingEntry ? 'Update Investment' : 'Save Investment')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
