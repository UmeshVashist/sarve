import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import JSZip from 'jszip';
import {
  Folder, FolderPlus, UploadCloud, File, FileText, Image as ImageIcon,
  FileSpreadsheet, Trash2, Download, HardDrive,
  Search, ArrowLeft, RefreshCw, ChevronRight, CheckCircle2,
  AlertCircle, X, Plus, FolderOpen, Database, Eye, ArrowUpLeft,
  Edit3, Save, Bold, Italic, Underline, List, Heading1, Heading2, Pencil, FilePlus, MoreVertical, Copy, Check
} from 'lucide-react';
import { API_BASE_URL } from '../config';
import { openTrackedDocWindow } from '../utils/docWindowTracker';
import {
  isEditableTextFile,
  isEditableWordFile,
  isEditableDocument,
  extractWordToHtml,
  htmlElementToDocxBlob,
  htmlToWordDocBlob
} from '../utils/docEditorUtils';

// Utility to format bytes into readable KB/MB/GB
function formatBytes(bytes, decimals = 2) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

// Format last modified date & time cleanly for TXT and Word documents
function formatModifiedDateTime(value) {
  if (!value) return '—';
  const normalized = typeof value === 'string' && !value.includes('T') && !value.endsWith('Z')
    ? value.replace(' ', 'T') + 'Z'
    : value;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
}

// Helper to determine file icon by extension
function getFileIcon(fileName) {
  const ext = (fileName || '').split('.').pop().toLowerCase();
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].includes(ext)) {
    return <ImageIcon size={19} color="#0284C7" />;
  }
  if (['xls', 'xlsx', 'csv'].includes(ext)) {
    return <FileSpreadsheet size={19} color="#16A34A" />;
  }
  if (['pdf', 'doc', 'docx', 'txt', 'rtf'].includes(ext)) {
    return <FileText size={19} color="#EA580C" />;
  }
  return <File size={19} color="#64748B" />;
}

export default function DocStoreHome({ onBackToDashboard }) {
  const [currentFolder, setCurrentFolder] = useState('/');
  const [subfolders, setSubfolders] = useState([]);
  const [files, setFiles] = useState([]);
  const [stats, setStats] = useState({ total_files: 0, total_size_bytes: 0, total_folders: 1, r2_active: true });
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [dataTypeFilter, setDataTypeFilter] = useState('all'); // 'all' | 'files' | 'folder'
  const searchTimeoutRef = useRef(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgressMsg, setUploadProgressMsg] = useState('');
  const [statusBanner, setStatusBanner] = useState(null);

  // New Folder Modal
  const [isNewFolderModalOpen, setIsNewFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  // Rename File / Folder Modal
  const [renameTarget, setRenameTarget] = useState(null); // { type: 'file'|'folder', item, currentName }
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);
  const renameInputRef = useRef(null);

  // Create Live Document Modal (.txt or .docx)
  const [isCreateDocModalOpen, setIsCreateDocModalOpen] = useState(false);
  const [createDocName, setCreateDocName] = useState('');
  const [createDocType, setCreateDocType] = useState('txt'); // 'txt' | 'docx'
  const [createDocText, setCreateDocText] = useState('');
  const [createDocSaving, setCreateDocSaving] = useState(false);
  const createDocNameRef = useRef(null);
  const createDocEditorRef = useRef(null);

  // 3-Dots File Action Menu State ({ file, top, left })
  const [activeFileMenu, setActiveFileMenu] = useState(null);

  // Live Document Editor Modal (only for .txt, .doc, .docx)
  const [editingFile, setEditingFile] = useState(null);
  const [previewFile, setPreviewFile] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState(null); // { kind: 'text'|'html'|'blob', content: string, plainText?: string }
  const [previewCopied, setPreviewCopied] = useState(false);
  const [previewCopying, setPreviewCopying] = useState(false);
  const previewCacheRef = useRef(new Map());
  const prefetchTimerRef = useRef(null);
  const [editorLoading, setEditorLoading] = useState(false);
  const [editorSaving, setEditorSaving] = useState(false);
  const [editorText, setEditorText] = useState('');
  const [editorInitialHtml, setEditorInitialHtml] = useState('');
  const editorContentRef = useRef(null);

  // Cleanup preview cache blob URLs on unmount
  useEffect(() => {
    const cache = previewCacheRef.current;
    return () => {
      if (prefetchTimerRef.current) clearTimeout(prefetchTimerRef.current);
      cache.forEach((entry) => {
        if (entry?.kind === 'blob' && entry.content) {
          try { URL.revokeObjectURL(entry.content); } catch {}
        }
      });
      cache.clear();
    };
  }, []);

  const getPreviewCacheKey = (file) => `${file.file_key}::${file.modified_at || file.created_at || ''}`;

  const loadPreviewContent = async (file) => {
    const cacheKey = getPreviewCacheKey(file);
    if (previewCacheRef.current.has(cacheKey)) {
      return previewCacheRef.current.get(cacheKey);
    }

    const v = encodeURIComponent(file.modified_at || file.created_at || '1');
    const url = `${API_BASE_URL}/api/docs/file/${encodeURIComponent(file.file_key)}?name=${encodeURIComponent(file.file_name)}&v=${v}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    let entry;
    if (isEditableTextFile(file.file_name) || /\.(csv|json|md|log|xml)$/i.test(file.file_name || '')) {
      const text = await res.text();
      entry = { kind: 'text', content: text, plainText: text };
    } else if (isEditableWordFile(file.file_name)) {
      const blob = await res.blob();
      const html = await extractWordToHtml(blob, file.file_name);
      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = html || '';
      const plainText = tempDiv.innerText || tempDiv.textContent || '';
      entry = { kind: 'html', content: html || '', plainText };
    } else {
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      entry = { kind: 'blob', content: objectUrl };
    }

    // Keep cache bounded to 15 most recent files
    if (previewCacheRef.current.size >= 15) {
      const oldestKey = previewCacheRef.current.keys().next().value;
      const oldestVal = previewCacheRef.current.get(oldestKey);
      if (oldestVal?.kind === 'blob' && oldestVal.content) {
        try { URL.revokeObjectURL(oldestVal.content); } catch {}
      }
      previewCacheRef.current.delete(oldestKey);
    }
    previewCacheRef.current.set(cacheKey, entry);
    return entry;
  };

  const handleOpenPreview = async (file) => {
    setPreviewFile(file);
    setPreviewCopied(false);
    const cacheKey = getPreviewCacheKey(file);
    const cached = previewCacheRef.current.get(cacheKey);
    if (cached) {
      setPreviewData(cached);
      setPreviewLoading(false);
      return;
    }
    setPreviewData(null);
    setPreviewLoading(true);
    try {
      const loaded = await loadPreviewContent(file);
      setPreviewData(loaded);
    } catch {
      // Fallback to direct streaming URL in iframe/img if fetch fails
      const fallbackUrl = `${API_BASE_URL}/api/docs/file/${encodeURIComponent(file.file_key)}?name=${encodeURIComponent(file.file_name)}`;
      setPreviewData({ kind: 'blob', content: fallbackUrl });
    } finally {
      setPreviewLoading(false);
    }
  };

  const handlePrefetchFile = (file) => {
    if (!file || (file.file_size && Number(file.file_size) > 5 * 1024 * 1024)) return;
    if (previewCacheRef.current.has(getPreviewCacheKey(file))) return;
    if (prefetchTimerRef.current) clearTimeout(prefetchTimerRef.current);
    prefetchTimerRef.current = setTimeout(() => {
      loadPreviewContent(file).catch(() => {});
    }, 100);
  };

  // Hidden File & Folder Inputs
  const fileInputRef = useRef(null);
  const folderInputRef = useRef(null);
  const newFolderInputRef = useRef(null);

  // Escape key handler for modal
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (activeFileMenu) setActiveFileMenu(null);
        else if (previewFile) setPreviewFile(null);
        else if (renameTarget && !renaming) setRenameTarget(null);
        else if (isCreateDocModalOpen && !createDocSaving) setIsCreateDocModalOpen(false);
        else if (editingFile && !editorSaving) setEditingFile(null);
        else if (isNewFolderModalOpen) setIsNewFolderModalOpen(false);
      }
    };
    const handleGlobalClick = () => {
      if (activeFileMenu) setActiveFileMenu(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('click', handleGlobalClick);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('click', handleGlobalClick);
    };
  }, [isNewFolderModalOpen, editingFile, editorSaving, renameTarget, renaming, isCreateDocModalOpen, createDocSaving, activeFileMenu]);

  // Populate contentEditable editor when Word HTML loads
  useEffect(() => {
    if (editingFile && isEditableWordFile(editingFile.file_name) && !editorLoading && editorContentRef.current) {
      editorContentRef.current.innerHTML = editorInitialHtml || '<p><br></p>';
    }
  }, [editingFile, editorLoading, editorInitialHtml]);

  // Load files and folders from Cloudflare Database / R2
  const fetchDocStore = async (folder = currentFolder, query = searchQuery) => {
    setLoading(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    try {
      const params = new URLSearchParams();
      params.append('folder', folder);
      if (query.trim()) params.append('q', query.trim());
      params.append('_t', Date.now());

      const res = await fetch(`${API_BASE_URL}/api/docs/list?${params.toString()}`, {
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (res.status === 404) {
        setStatusBanner({
          type: 'error',
          message: 'Worker R2 API endpoint not active yet. Please deploy the updated worker.js in Cloudflare Dashboard.'
        });
        setFiles([]);
        setSubfolders([]);
        return;
      }

      const data = await res.json();
      if (data.success) {
        setFiles(data.files || []);
        setSubfolders(data.folders || []);
        if (data.stats) {
          setStats(data.stats);
        }
      } else {
        setFiles([]);
        setSubfolders([]);
      }
    } catch (err) {
      clearTimeout(timeoutId);
      console.warn('Doc Store fetch error:', err);
      // Fail gracefully without locking UI
      setFiles([]);
      setSubfolders([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDocStore(currentFolder, searchQuery);
  }, [currentFolder]);

  // Toggle single file checkbox and persist in database
  const toggleFileSelection = async (file) => {
    const nextChecked = file.is_checked ? 0 : 1;
    setFiles((prev) =>
      prev.map((f) => (f.file_key === file.file_key ? { ...f, is_checked: nextChecked } : f))
    );
    try {
      await fetch(`${API_BASE_URL}/api/docs/file/check`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_key: file.file_key, is_checked: nextChecked })
      });
    } catch (err) {
      console.error('Failed to persist file checkbox:', err);
    }
  };

  // Toggle Select All / Deselect All files in current folder and persist in database
  const toggleSelectAllFiles = async () => {
    if (files.length === 0) return;
    const allSelected = files.every((f) => Boolean(f.is_checked));
    const nextChecked = allSelected ? 0 : 1;
    const keys = files.map((f) => f.file_key);
    setFiles((prev) => prev.map((f) => ({ ...f, is_checked: nextChecked })));
    try {
      await fetch(`${API_BASE_URL}/api/docs/files/check-bulk`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_keys: keys, is_checked: nextChecked })
      });
    } catch (err) {
      console.error('Failed to persist bulk file checkboxes:', err);
    }
  };

  // Handle Search Input
  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchQuery(val);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    if (!val.trim()) {
      fetchDocStore(currentFolder, '');
      return;
    }
    searchTimeoutRef.current = setTimeout(() => {
      fetchDocStore(currentFolder, val);
    }, 250);
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchDocStore(currentFolder, searchQuery);
  };

  // Upload Files (Single / Multi)
  const handleFileUpload = async (e) => {
    const selectedFiles = e.target.files;
    if (!selectedFiles || selectedFiles.length === 0) return;

    setIsUploading(true);
    setUploadProgressMsg(`Uploading ${selectedFiles.length} file(s) directly to Cloudflare R2...`);

    const formData = new FormData();
    formData.append('folder_path', currentFolder);
    for (let i = 0; i < selectedFiles.length; i++) {
      formData.append('files', selectedFiles[i]);
    }

    try {
      const res = await fetch(`${API_BASE_URL}/api/docs/upload`, {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (data.success) {
        setStatusBanner({ type: 'success', message: data.message || 'Files uploaded to Cloudflare R2 successfully!' });
        fetchDocStore(currentFolder, searchQuery);
      } else {
        setStatusBanner({ type: 'error', message: data.message || 'Upload failed' });
      }
    } catch (err) {
      setStatusBanner({ type: 'error', message: 'Upload network error: ' + err.message });
    } finally {
      setIsUploading(false);
      setUploadProgressMsg('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      setTimeout(() => setStatusBanner(null), 6000);
    }
  };

  // Upload Folder (Directory batch upload)
  const handleFolderUpload = async (e) => {
    const selectedFiles = e.target.files;
    if (!selectedFiles || selectedFiles.length === 0) return;

    setIsUploading(true);
    setUploadProgressMsg(`Uploading folder directory (${selectedFiles.length} files) to Cloudflare R2...`);

    const formData = new FormData();
    formData.append('folder_path', currentFolder);

    const relativePaths = [];
    for (let i = 0; i < selectedFiles.length; i++) {
      const file = selectedFiles[i];
      const relPath = file.webkitRelativePath || file.name;
      // 3rd arg ensures browser does not pass folder slash inside file.name
      formData.append('files', file, file.name);
      formData.append('rel_paths', relPath);
      relativePaths.push(relPath);
    }
    formData.append('relative_paths', JSON.stringify(relativePaths));

    try {
      const res = await fetch(`${API_BASE_URL}/api/docs/upload`, {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (data.success) {
        setStatusBanner({ type: 'success', message: data.message || 'Folder uploaded to Cloudflare R2 successfully!' });
        fetchDocStore(currentFolder, searchQuery);
      } else {
        setStatusBanner({ type: 'error', message: data.message || 'Folder upload failed' });
      }
    } catch (err) {
      setStatusBanner({ type: 'error', message: 'Folder upload network error: ' + err.message });
    } finally {
      setIsUploading(false);
      setUploadProgressMsg('');
      if (folderInputRef.current) folderInputRef.current.value = '';
      setTimeout(() => setStatusBanner(null), 6000);
    }
  };

  // Create New Subfolder
  const handleCreateFolder = async (e) => {
    e.preventDefault();
    const cleanName = newFolderName.trim();
    if (!cleanName) return;

    try {
      const res = await fetch(`${API_BASE_URL}/api/docs/folder/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          folder_name: cleanName,
          parent_folder: currentFolder
        })
      });
      const data = await res.json();
      if (data.success) {
        setStatusBanner({ type: 'success', message: data.message });
        setIsNewFolderModalOpen(false);
        setNewFolderName('');
        fetchDocStore(currentFolder, searchQuery);
      } else {
        setStatusBanner({ type: 'error', message: data.message || 'Failed to create folder' });
      }
    } catch (err) {
      setStatusBanner({ type: 'error', message: 'Create folder error: ' + err.message });
    } finally {
      setTimeout(() => setStatusBanner(null), 5000);
    }
  };

  // Delete File from R2 & Database
  const handleDeleteFile = async (file) => {
    if (!window.confirm(`Are you sure you want to permanently delete "${file.file_name}" from Cloudflare R2?`)) return;

    try {
      const res = await fetch(`${API_BASE_URL}/api/docs/file/${encodeURIComponent(file.file_key)}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (data.success) {
        setStatusBanner({ type: 'success', message: `"${file.file_name}" deleted from Cloudflare R2.` });
        fetchDocStore(currentFolder, searchQuery);
      } else {
        setStatusBanner({ type: 'error', message: data.message || 'Failed to delete file' });
      }
    } catch (err) {
      setStatusBanner({ type: 'error', message: 'Delete error: ' + err.message });
    } finally {
      setTimeout(() => setStatusBanner(null), 4000);
    }
  };

  // Delete Entire Folder from R2 & Database
  const handleDeleteFolder = async (folderPath) => {
    const folderDisplay = folderPath.replace(currentFolder, '').replace(/\/$/, '') || folderPath;
    if (!window.confirm(`Are you sure you want to permanently delete folder "${folderDisplay}" and ALL its files from Cloudflare R2?`)) return;

    try {
      const res = await fetch(`${API_BASE_URL}/api/docs/folder?folder_path=${encodeURIComponent(folderPath)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folder_path: folderPath })
      });
      const data = await res.json();
      if (data.success) {
        setStatusBanner({ type: 'success', message: data.message });
        fetchDocStore(currentFolder, searchQuery);
      } else {
        setStatusBanner({ type: 'error', message: data.message || 'Failed to delete folder' });
      }
    } catch (err) {
      setStatusBanner({ type: 'error', message: 'Delete folder error: ' + err.message });
    } finally {
      setTimeout(() => setStatusBanner(null), 5000);
    }
  };

  // Trigger a guaranteed browser file download from a Blob (never opens/views in tab)
  const triggerBlobDownload = (blob, fileName) => {
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = fileName || 'download';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
  };

  // Download Single File as Blob (forces download, never views in browser)
  const handleDownloadFile = async (file) => {
    try {
      setStatusBanner({ type: 'success', message: `Downloading "${file.file_name}"...` });
      const res = await fetch(`${API_BASE_URL}/api/docs/file/${encodeURIComponent(file.file_key)}?download=1&_t=${Date.now()}`);
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const errData = await res.json();
        throw new Error(errData.message || 'File binary not available in R2');
      }
      const blob = await res.blob();
      triggerBlobDownload(blob, file.file_name);
      setStatusBanner({ type: 'success', message: `Downloaded "${file.file_name}" successfully.` });
    } catch (err) {
      setStatusBanner({ type: 'error', message: 'Download error: ' + err.message });
    } finally {
      setTimeout(() => setStatusBanner(null), 4000);
    }
  };

  // Download Entire Folder as a single .zip archive (never views files inside)
  const handleDownloadFolder = async (folderPath) => {
    try {
      setStatusBanner({ type: 'success', message: `Preparing ZIP archive for "${folderPath}"...` });
      const res = await fetch(`${API_BASE_URL}/api/docs/folder/files?folder_path=${encodeURIComponent(folderPath)}&_t=${Date.now()}`);
      const data = await res.json();

      if (!data.success || !Array.isArray(data.files) || data.files.length === 0) {
        alert('No files found inside this folder to download.');
        setStatusBanner(null);
        return;
      }

      setStatusBanner({ type: 'success', message: `Packing ${data.files.length} file(s) from "${folderPath}" into ZIP...` });

      const zip = new JSZip();
      const basePrefix = folderPath === '/' ? '/' : (folderPath.endsWith('/') ? folderPath : `${folderPath}/`);
      let addedCount = 0;

      for (let i = 0; i < data.files.length; i++) {
        const f = data.files[i];
        const fileRes = await fetch(`${API_BASE_URL}/api/docs/file/${encodeURIComponent(f.file_key)}?download=1&_t=${Date.now()}`);
        if (!fileRes.ok) continue;
        const cType = fileRes.headers.get('content-type') || '';
        if (cType.includes('application/json')) continue;

        const arrayBuffer = await fileRes.arrayBuffer();
        const fFolder = f.folder_path || '/';
        let relDir = fFolder.startsWith(basePrefix) ? fFolder.slice(basePrefix.length) : '';
        relDir = relDir.replace(/^\/+/, '');
        const entryPath = `${relDir}${f.file_name}`;
        zip.file(entryPath, arrayBuffer);
        addedCount++;
      }

      if (addedCount === 0) {
        throw new Error('No downloadable binary files found inside this folder.');
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const folderName = folderPath === '/'
        ? 'DocStore_All_Files'
        : folderPath.replace(/\/$/, '').split('/').pop() || 'folder';

      triggerBlobDownload(zipBlob, `${folderName}.zip`);
      setStatusBanner({ type: 'success', message: `Downloaded "${folderName}.zip" (${addedCount} files).` });
    } catch (err) {
      setStatusBanner({ type: 'error', message: 'Folder download error: ' + err.message });
    } finally {
      setTimeout(() => setStatusBanner(null), 5000);
    }
  };

  // Open Live Document Editor (only for .txt, .doc, .docx)
  const handleOpenEditor = async (file) => {
    if (!isEditableDocument(file?.file_name)) return;
    setEditingFile(file);
    setEditorLoading(true);
    setEditorText('');
    setEditorInitialHtml('');

    try {
      const res = await fetch(`${API_BASE_URL}/api/docs/file/${encodeURIComponent(file.file_key)}?download=1&_t=${Date.now()}`);
      if (!res.ok) throw new Error(`Failed to load file (${res.status})`);
      const cType = res.headers.get('content-type') || '';
      if (cType.includes('application/json')) {
        const errData = await res.json();
        throw new Error(errData.message || 'File content unavailable');
      }

      if (isEditableTextFile(file.file_name)) {
        const text = await res.text();
        setEditorText(text);
      } else {
        const buffer = await res.arrayBuffer();
        const html = await extractWordToHtml(buffer, file.file_name);
        setEditorInitialHtml(html);
      }
    } catch (err) {
      setStatusBanner({ type: 'error', message: 'Could not open file for editing: ' + err.message });
      setEditingFile(null);
      setTimeout(() => setStatusBanner(null), 5000);
    } finally {
      setEditorLoading(false);
    }
  };

  // Save Live Document Edits back to R2 & Database
  const handleSaveEditor = async () => {
    if (!editingFile || editorSaving) return;
    setEditorSaving(true);

    try {
      let blob;
      let contentType;

      if (isEditableTextFile(editingFile.file_name)) {
        contentType = 'text/plain; charset=utf-8';
        blob = new Blob([editorText], { type: contentType });
      } else {
        const ext = (editingFile.file_name || '').split('.').pop().toLowerCase();
        if (ext === 'doc') {
          contentType = 'application/msword';
          const html = editorContentRef.current ? editorContentRef.current.innerHTML : editorInitialHtml;
          blob = htmlToWordDocBlob(html, editingFile.file_name);
        } else {
          contentType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
          blob = await htmlElementToDocxBlob(editorContentRef.current);
        }
      }

      const formData = new FormData();
      formData.append('file', blob, editingFile.file_name);
      formData.append('content_type', contentType);

      const res = await fetch(`${API_BASE_URL}/api/docs/file/${encodeURIComponent(editingFile.file_key)}`, {
        method: 'PUT',
        body: formData
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to save changes');
      }

      setStatusBanner({ type: 'success', message: `"${editingFile.file_name}" saved successfully!` });
      setEditingFile(null);
      fetchDocStore(currentFolder, searchQuery);
    } catch (err) {
      setStatusBanner({ type: 'error', message: 'Save error: ' + err.message });
    } finally {
      setEditorSaving(false);
      setTimeout(() => setStatusBanner(null), 5000);
    }
  };

  // Rich-text toolbar command for Word editor
  const execFormatCmd = (command, value = null, targetRef = editorContentRef) => {
    if (targetRef.current) {
      targetRef.current.focus();
      document.execCommand(command, false, value);
    }
  };

  // Open Create Live Document Modal
  const openCreateDocModal = () => {
    setCreateDocName('');
    setCreateDocType('txt');
    setCreateDocText('');
    setIsCreateDocModalOpen(true);
    setTimeout(() => {
      if (createDocEditorRef.current) {
        createDocEditorRef.current.innerHTML = '<p><br></p>';
      }
      createDocNameRef.current?.focus();
    }, 60);
  };

  // Create & Upload Live TXT / Word (.docx) Document
  const handleCreateLiveDoc = async (e) => {
    e.preventDefault();
    if (createDocSaving) return;

    const rawName = createDocName.replace(/[\/\\]/g, '').trim();
    if (!rawName) return;

    const expectedExt = createDocType === 'docx' ? '.docx' : '.txt';
    const baseName = rawName.replace(/\.(txt|docx|doc)$/i, '');
    const finalFileName = `${baseName}${expectedExt}`;

    setCreateDocSaving(true);
    try {
      let blob;
      if (createDocType === 'txt') {
        blob = new Blob([createDocText], { type: 'text/plain; charset=utf-8' });
      } else {
        blob = await htmlElementToDocxBlob(createDocEditorRef.current);
      }

      const formData = new FormData();
      formData.append('folder_path', currentFolder);
      formData.append('files', blob, finalFileName);

      const res = await fetch(`${API_BASE_URL}/api/docs/upload`, {
        method: 'POST',
        body: formData
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to create document');
      }

      setStatusBanner({ type: 'success', message: `"${finalFileName}" created and saved to Cloudflare R2!` });
      setIsCreateDocModalOpen(false);
      fetchDocStore(currentFolder, searchQuery);
    } catch (err) {
      setStatusBanner({ type: 'error', message: 'Create document error: ' + err.message });
    } finally {
      setCreateDocSaving(false);
      setTimeout(() => setStatusBanner(null), 5000);
    }
  };

  // Open Rename Modal for File or Folder
  const openRenameModal = (type, item, currentName) => {
    setRenameTarget({ type, item, currentName });
    setRenameValue(currentName || '');
    setTimeout(() => {
      if (renameInputRef.current) {
        renameInputRef.current.focus();
        renameInputRef.current.select();
      }
    }, 60);
  };

  // Submit Rename for File or Folder
  const handleRenameSubmit = async (e) => {
    e.preventDefault();
    if (!renameTarget || renaming) return;
    const cleanNew = renameValue.replace(/[\/\\]/g, '').trim();
    if (!cleanNew) return;

    if (cleanNew === renameTarget.currentName) {
      setRenameTarget(null);
      return;
    }

    setRenaming(true);
    try {
      const isFile = renameTarget.type === 'file';
      const url = isFile
        ? `${API_BASE_URL}/api/docs/file/rename`
        : `${API_BASE_URL}/api/docs/folder/rename`;
      const payload = isFile
        ? { file_key: renameTarget.item.file_key, new_name: cleanNew }
        : { folder_path: renameTarget.item, new_name: cleanNew };

      const res = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Rename failed');
      }

      setStatusBanner({ type: 'success', message: data.message || `Renamed to "${cleanNew}" successfully!` });
      const wasCurrentFolder = !isFile && renameTarget.item === currentFolder;
      setRenameTarget(null);

      if (wasCurrentFolder && data.new_folder_path) {
        setCurrentFolder(data.new_folder_path);
      } else {
        fetchDocStore(currentFolder, searchQuery);
      }
    } catch (err) {
      setStatusBanner({ type: 'error', message: 'Rename error: ' + err.message });
    } finally {
      setRenaming(false);
      setTimeout(() => setStatusBanner(null), 5000);
    }
  };

  // Navigate to Parent Directory
  const handleGoUp = () => {
    if (currentFolder === '/') return;
    const parts = currentFolder.split('/').filter(Boolean);
    parts.pop();
    const parentPath = parts.length === 0 ? '/' : '/' + parts.join('/') + '/';
    setCurrentFolder(parentPath);
  };

  const folderParts = currentFolder.split('/').filter(Boolean);

  return (
    <div className="survey-page-container animate-fade-in">
      {/* 1. Top Navigation Bar (Identical to Web Review / Work Role) */}
      <div className="page-top-nav">
        <button className="btn-back-nav" onClick={onBackToDashboard}>
          <ArrowLeft size={16} />
          <span>Back to All Categories</span>
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button
            className="btn-back-nav"
            onClick={() => fetchDocStore(currentFolder, searchQuery)}
            title="Refresh Data from Cloudflare R2"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 2. KPI Quick Stats Banner (Horizontal 4-card grid) */}
      <div className="stats-banner" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
        <div className="stat-card">
          <div className="stat-icon green">
            <FileText size={22} />
          </div>
          <div>
            <div className="stat-value">{stats.total_files || 0}</div>
            <div className="stat-label">Total Files Stored</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon blue">
            <Folder size={22} />
          </div>
          <div>
            <div className="stat-value">{stats.total_folders || 1}</div>
            <div className="stat-label">Directories / Folders</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon purple">
            <HardDrive size={22} />
          </div>
          <div>
            <div className="stat-value">{formatBytes(stats.total_size_bytes)}</div>
            <div className="stat-label">R2 Storage Consumed</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon orange">
            <Database size={22} />
          </div>
          <div>
            <div className="stat-value" style={{ fontSize: '15px', color: '#059669', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span className="status-dot-pulse"></span>
              Live R2 Storage
            </div>
            <div className="stat-label">Bucket: survey-doc-store</div>
          </div>
        </div>
      </div>

      {/* Notification Banner */}
      {statusBanner && (
        <div className={`doc-status-banner ${statusBanner.type === 'error' ? 'error' : 'success'} animate-fade-in`}>
          {statusBanner.type === 'error' ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
          <span>{statusBanner.message}</span>
          <button className="banner-close-btn" onClick={() => setStatusBanner(null)}>
            <X size={15} />
          </button>
        </div>
      )}

      {/* Uploading Status Banner */}
      {isUploading && (
        <div className="doc-upload-banner animate-fade-in">
          <RefreshCw size={18} className="animate-spin" />
          <span>{uploadProgressMsg}</span>
        </div>
      )}

      {/* 3. Actions and Search Bar (Matching other modules) */}
      <div className="survey-action-bar">
        {/* Hidden File & Folder Inputs */}
        <input
          type="file"
          ref={fileInputRef}
          multiple
          onChange={handleFileUpload}
          style={{ display: 'none' }}
        />
        <input
          type="file"
          ref={folderInputRef}
          webkitdirectory="true"
          directory="true"
          multiple
          onChange={handleFolderUpload}
          style={{ display: 'none' }}
        />

        {/* Buttons Group */}
        <div className="action-buttons-group">
          {/* Upload Files */}
          <button
            className="btn-add-data"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            title="Upload single or multiple files to Cloudflare R2"
          >
            <UploadCloud size={18} />
            <span>Upload Files</span>
          </button>

          {/* Upload Folder */}
          <button
            className="btn-download-excel"
            onClick={() => folderInputRef.current?.click()}
            disabled={isUploading}
            style={{ background: '#0284C7', borderColor: '#0369A1' }}
            title="Upload entire folder directory structure"
          >
            <FolderPlus size={18} />
            <span>Upload Folder</span>
          </button>

          {/* Create New Folder */}
          <button
            className="btn-case-types"
            onClick={() => {
              setIsNewFolderModalOpen(true);
              setTimeout(() => newFolderInputRef.current?.focus(), 100);
            }}
            title="Create a new directory"
          >
            <Plus size={17} />
            <span>New Folder</span>
          </button>

          {/* Create Live Document (.txt / .docx) */}
          <button
            className="btn-case-types"
            onClick={openCreateDocModal}
            style={{ background: '#059669', borderColor: '#047857', color: '#FFFFFF' }}
            title="Create a new live TXT or Word (.docx) document"
          >
            <FilePlus size={17} />
            <span>Create Doc</span>
          </button>
        </div>

        {/* Data Type Filter & Search Container */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', flex: '1 1 360px', justifyContent: 'flex-end' }}>
          {/* Data Type Dropdown Filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <label
              htmlFor="doc-data-type-filter"
              style={{
                fontSize: '12.5px',
                fontWeight: 700,
                color: '#475569',
                whiteSpace: 'nowrap'
              }}
            >
              Data Type:
            </label>
            <select
              id="doc-data-type-filter"
              value={dataTypeFilter}
              onChange={(e) => setDataTypeFilter(e.target.value)}
              style={{
                height: '40px',
                padding: '0 12px',
                borderRadius: '10px',
                border: '1.5px solid #E2E8F0',
                backgroundColor: '#F8FAFC',
                color: '#0F172A',
                fontSize: '13.5px',
                fontWeight: 600,
                cursor: 'pointer',
                outline: 'none'
              }}
            >
              <option value="all">All</option>
              <option value="files">Files</option>
              <option value="folder">Folder</option>
            </select>
          </div>

          <form onSubmit={handleSearchSubmit} className="search-container" style={{ margin: 0, minWidth: '220px', flex: '1 1 240px' }}>
            <Search size={18} className="search-icon" />
            <input
              type="text"
              className="search-input"
              placeholder="Search files or folders..."
              value={searchQuery}
              onChange={handleSearchChange}
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear-btn"
                title="Clear search"
                onClick={() => {
                  if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
                  setSearchQuery('');
                  fetchDocStore(currentFolder, '');
                }}
              >
                <X size={13} />
              </button>
            )}
          </form>
        </div>
      </div>

      {/* 4. Breadcrumb Navigation Bar */}
      <div className="doc-nav-container" style={{ margin: '14px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
        <div className="doc-breadcrumbs">
          <button
            className={`breadcrumb-item ${folderParts.length === 0 ? 'active' : ''}`}
            onClick={() => setCurrentFolder('/')}
            title="Root Directory"
          >
            <FolderOpen size={15} />
            <span>Doc Store (Root)</span>
          </button>

          {folderParts.map((part, idx) => {
            const pathUpToThis = '/' + folderParts.slice(0, idx + 1).join('/') + '/';
            const isLast = idx === folderParts.length - 1;
            return (
              <React.Fragment key={pathUpToThis}>
                <ChevronRight size={14} className="breadcrumb-separator" />
                <button
                  className={`breadcrumb-item ${isLast ? 'active' : ''}`}
                  onClick={() => setCurrentFolder(pathUpToThis)}
                  title={pathUpToThis}
                >
                  <span>{part}</span>
                </button>
              </React.Fragment>
            );
          })}
        </div>

        {/* Current Folder Action Buttons */}
        {currentFolder !== '/' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              className="btn-folder-action"
              onClick={handleGoUp}
              title="Go up to parent folder"
            >
              <ArrowUpLeft size={14} />
              <span>Up One Level</span>
            </button>
            <button
              className="btn-folder-action"
              onClick={() => handleDownloadFolder(currentFolder)}
              title="Download all files in current folder"
            >
              <Download size={14} />
              <span>Download Folder</span>
            </button>
            <button
              className="btn-folder-action"
              onClick={() => openRenameModal('folder', currentFolder, folderParts[folderParts.length - 1] || '')}
              title="Rename current folder"
            >
              <Pencil size={14} />
              <span>Rename Folder</span>
            </button>
            <button
              className="btn-folder-action delete"
              onClick={() => {
                handleDeleteFolder(currentFolder);
                handleGoUp();
              }}
              title="Delete current folder"
            >
              <Trash2 size={14} />
              <span>Delete Folder</span>
            </button>
          </div>
        )}
      </div>

      {/* 5. Subfolders Section */}
      {dataTypeFilter !== 'files' && subfolders.length > 0 && !searchQuery && (
        <div className="doc-folders-section" style={{ marginBottom: '18px' }}>
          <div className="doc-section-title">
            <Folder size={17} color="#0D9488" />
            <span>Folders & Directories ({subfolders.length})</span>
          </div>
          <div className="doc-folders-grid">
            {subfolders.map((folderPath) => {
              const displayName = folderPath.replace(currentFolder, '').replace(/\/$/, '');
              return (
                <div
                  key={folderPath}
                  className="doc-folder-card"
                  onClick={() => setCurrentFolder(folderPath)}
                  title={`Open folder: ${folderPath}`}
                >
                  <div className="folder-card-icon">
                    <Folder size={24} color="#0D9488" />
                  </div>
                  <div className="folder-card-text" title={displayName}>
                    <span className="folder-name" title={displayName}>{displayName}</span>
                    <span className="folder-meta">Subdirectory</span>
                  </div>

                  {/* Actions for folder: Rename, Download & Delete */}
                  <div className="folder-card-actions" onClick={(e) => e.stopPropagation()}>
                    <button
                      className="btn-folder-mini-action"
                      onClick={() => openRenameModal('folder', folderPath, displayName)}
                      title={`Rename folder "${displayName}"`}
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      className="btn-folder-mini-action"
                      onClick={() => handleDownloadFolder(folderPath)}
                      title={`Download all files in "${displayName}"`}
                    >
                      <Download size={13} />
                    </button>
                    <button
                      className="btn-folder-mini-action delete"
                      onClick={() => handleDeleteFolder(folderPath)}
                      title={`Delete folder "${displayName}"`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 6. Files Table */}
      <div className="table-wrapper" style={{ background: '#FFFFFF', borderRadius: '18px', border: '1px solid #E2E8F0', boxShadow: '0 4px 14px rgba(0,0,0,0.06)', overflow: 'hidden', marginTop: '16px' }}>
        {loading ? (
          <div className="table-empty-state">
            <RefreshCw size={36} className="animate-spin empty-icon" />
            <p className="empty-title">Loading Doc Store...</p>
            <p className="empty-desc">Connecting to Cloudflare R2 object storage...</p>
          </div>
        ) : (dataTypeFilter === 'files' ? files.length === 0 : dataTypeFilter === 'folder' ? subfolders.length === 0 : (files.length === 0 && subfolders.length === 0)) ? (
          <div className="table-empty-state">
            <FolderOpen size={48} className="empty-icon" />
            <p className="empty-title">
              {dataTypeFilter === 'files'
                ? 'No files in this folder'
                : dataTypeFilter === 'folder'
                  ? 'No folders in this directory'
                  : 'This folder is empty'}
            </p>
            <p className="empty-desc">
              {searchQuery
                ? `No documents match "${searchQuery}". Try a different keyword.`
                : dataTypeFilter !== 'all'
                  ? `Switch "Data Type" to "All" or upload new ${dataTypeFilter === 'files' ? 'files' : 'folders'}.`
                  : 'Click "+ Upload Files" or "📁 Upload Folder" above to store files in Cloudflare R2.'}
            </p>
            <div style={{ display: 'flex', gap: '10px', marginTop: '16px', justifyContent: 'center' }}>
              <button
                className="btn-primary-coral"
                style={{ width: 'auto', padding: '10px 18px' }}
                onClick={() => fileInputRef.current?.click()}
              >
                <UploadCloud size={16} />
                <span>Upload First File</span>
              </button>
            </div>
          </div>
        ) : (
          <div style={{ overflowX: 'hidden', overflowY: 'auto', maxHeight: '420px', background: '#FFFFFF' }}>
            <table className="survey-table" style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', background: '#FFFFFF' }}>
              <thead style={{ position: 'sticky', top: 0, zIndex: 2, background: '#F8FAFC', boxShadow: '0 1px 0 #E2E8F0' }}>
                <tr style={{ background: '#F8FAFC', borderBottom: '1.5px solid #E2E8F0' }}>
                  <th style={{ width: '38px', textAlign: 'center' }}>
                    {dataTypeFilter !== 'folder' && files.length > 0 && (
                      <input
                        type="checkbox"
                        checked={files.length > 0 && files.every((f) => Boolean(f.is_checked))}
                        onChange={toggleSelectAllFiles}
                        title="Select / Deselect all files"
                        style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#2563EB' }}
                      />
                    )}
                  </th>
                  <th style={{ width: '42px' }}>#</th>
                  <th>File Name</th>
                  <th style={{ width: '135px' }}>Directory Path</th>
                  <th style={{ width: '85px' }}>Size</th>
                  <th style={{ width: '72px' }}>Type</th>
                  <th style={{ width: '112px' }}>Uploaded Date</th>
                  <th style={{ width: '145px' }}>Modified</th>
                  <th style={{ textAlign: 'center', width: '130px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {/* 1. Subfolder Rows in Table (Click to open folder) */}
                {dataTypeFilter !== 'files' && subfolders.map((folderPath) => {
                  const displayName = folderPath.replace(currentFolder, '').replace(/\/$/, '');
                  return (
                    <tr
                      key={folderPath}
                      onClick={() => setCurrentFolder(folderPath)}
                      style={{ background: '#F8FAFC', cursor: 'pointer', borderBottom: '1px solid #E2E8F0', transition: 'background 0.15s ease' }}
                      className="folder-table-row"
                      title={`Click to open folder: ${displayName}`}
                    >
                      <td style={{ width: '40px' }}></td>
                      <td style={{ textAlign: 'center' }}>
                        <Folder size={17} color="#0D9488" />
                      </td>
                      <td style={{ overflow: 'hidden' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                          <span className="doc-type-icon" style={{ background: '#CCFBF1', color: '#0D9488', borderRadius: '8px', padding: '6px', display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                            <Folder size={18} />
                          </span>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontWeight: 700, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                              <span
                                title={displayName}
                                style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'block' }}
                              >
                                {displayName}
                              </span>
                              <span style={{ fontSize: '11px', background: '#CCFBF1', color: '#0D9488', padding: '2px 8px', borderRadius: '12px', fontWeight: 700, flexShrink: 0 }}>Folder</span>
                            </div>
                            <span style={{ fontSize: '11.5px', color: '#0D9488', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                              <FolderOpen size={13} /> Click to open this folder
                            </span>
                          </div>
                        </div>
                      </td>
                      <td style={{ overflow: 'hidden' }}>
                        <span
                          className="doc-folder-pill"
                          title={folderPath}
                          style={{ maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        >
                          <Folder size={12} style={{ flexShrink: 0 }} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{folderPath}</span>
                        </span>
                      </td>
                      <td style={{ color: '#64748B', fontSize: '13px' }}>—</td>
                      <td>
                        <span className="doc-ext-badge" style={{ background: '#CCFBF1', color: '#0D9488' }}>FOLDER</span>
                      </td>
                      <td style={{ color: '#64748B', fontSize: '13px' }}>—</td>
                      <td style={{ color: '#64748B', fontSize: '13px' }}>—</td>
                      <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <button
                            className="btn-doc-action"
                            onClick={() => setCurrentFolder(folderPath)}
                            title={`Open folder: ${displayName}`}
                          >
                            <FolderOpen size={15} color="#0D9488" />
                          </button>
                          <button
                            className="btn-doc-action"
                            onClick={() => openRenameModal('folder', folderPath, displayName)}
                            title={`Rename folder "${displayName}"`}
                          >
                            <Pencil size={15} color="#D97706" />
                          </button>
                          <button
                            className="btn-doc-action"
                            onClick={() => handleDownloadFolder(folderPath)}
                            title={`Download all files in "${displayName}"`}
                          >
                            <Download size={15} />
                          </button>
                          <button
                            className="btn-doc-action delete"
                            onClick={() => handleDeleteFolder(folderPath)}
                            title={`Delete folder "${displayName}"`}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {/* 2. Files List */}
                {dataTypeFilter !== 'folder' && files.map((file, idx) => {
                  const isChecked = Boolean(file.is_checked);
                  return (
                  <tr key={file.id || file.file_key} style={{ background: isChecked ? '#EFF6FF' : '#FFFFFF', borderBottom: '1px solid #F1F5F9' }}>
                    <td style={{ width: '40px', textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleFileSelection(file)}
                        title={`Select ${file.file_name}`}
                        style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#2563EB' }}
                      />
                    </td>
                    <td style={{ color: '#94A3B8', fontWeight: 600 }}>{idx + 1}</td>
                    <td style={{ overflow: 'hidden' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                        <span className="doc-type-icon" style={{ flexShrink: 0 }}>{getFileIcon(file.file_name)}</span>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            title={`Click to view ${file.file_name}`}
                            onClick={() => handleOpenPreview(file)}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.color = '#2563EB';
                              e.currentTarget.style.textDecoration = 'underline';
                              handlePrefetchFile(file);
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.color = '#0F172A';
                              e.currentTarget.style.textDecoration = 'none';
                            }}
                            style={{
                              fontWeight: 600,
                              color: '#0F172A',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              cursor: 'pointer',
                              transition: 'color 0.15s ease'
                            }}
                          >
                            {file.file_name}
                          </div>
                          <span
                            title={file.file_key}
                            style={{
                              fontSize: '11px',
                              color: '#64748B',
                              display: 'block',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}
                          >
                            Key: {file.file_key}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td style={{ overflow: 'hidden' }}>
                      <span
                        className="doc-folder-pill"
                        title={file.folder_path || '/'}
                        style={{ maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                      >
                        <Folder size={12} style={{ flexShrink: 0 }} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{file.folder_path || '/'}</span>
                      </span>
                    </td>
                    <td style={{ fontWeight: 600, color: '#334155', whiteSpace: 'nowrap' }}>
                      {formatBytes(file.file_size)}
                    </td>
                    <td>
                      <span className="doc-ext-badge">
                        {(file.file_name.split('.').pop() || 'FILE').toUpperCase()}
                      </span>
                    </td>
                    <td style={{ color: '#64748B', fontSize: '13px', whiteSpace: 'nowrap' }}>
                      {file.created_at ? new Date(file.created_at).toLocaleDateString() : 'Today'}
                    </td>
                    <td style={{ color: '#475569', fontSize: '12.5px', whiteSpace: 'nowrap', fontWeight: isEditableDocument(file.file_name) && file.modified_at ? 600 : 400 }}>
                      {isEditableDocument(file.file_name) && file.modified_at
                        ? formatModifiedDateTime(file.modified_at)
                        : '—'}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                        {/* Preview in In-App View Modal (auto-closes on logout/inactivity) */}
                        <button
                          type="button"
                          onClick={() => handleOpenPreview(file)}
                          onMouseEnter={() => handlePrefetchFile(file)}
                          className="btn-doc-action"
                          title="View file"
                        >
                          <Eye size={15} />
                        </button>

                        {/* Live Edit Button (ONLY for TXT and Word files) */}
                        {isEditableDocument(file.file_name) && (
                          <button
                            type="button"
                            className="btn-doc-action"
                            onClick={() => handleOpenEditor(file)}
                            title="Edit document live"
                            style={{ color: '#2563EB', borderColor: '#BFDBFE', background: '#EFF6FF' }}
                          >
                            <Edit3 size={15} />
                          </button>
                        )}

                        {/* 3-Dots More Actions Menu (Rename, Download, Delete) */}
                        <button
                          type="button"
                          className="btn-doc-action"
                          title="More actions (Rename, Download, Delete)"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (activeFileMenu?.file?.file_key === file.file_key) {
                              setActiveFileMenu(null);
                              return;
                            }
                            const rect = e.currentTarget.getBoundingClientRect();
                            const menuHeight = 132;
                            const openUp = rect.bottom + menuHeight > window.innerHeight - 16;
                            setActiveFileMenu({
                              file,
                              top: openUp ? rect.top - menuHeight - 6 : rect.bottom + 6,
                              left: Math.max(12, Math.min(rect.right - 156, window.innerWidth - 168))
                            });
                          }}
                        >
                          <MoreVertical size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 7. New Folder Modal Dialog */}
      {isNewFolderModalOpen && createPortal(
        <div
          className="wizard-backdrop animate-fade-in"
          onClick={() => setIsNewFolderModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            width: '100vw',
            height: '100vh',
            background: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            zIndex: 999999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            overflowY: 'auto'
          }}
        >
          <div
            className="modal-card animate-scale-up"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: '440px',
              width: '100%',
              margin: 'auto',
              background: '#FFFFFF',
              borderRadius: '16px',
              boxShadow: '0 25px 60px -15px rgba(0, 0, 0, 0.45)',
              position: 'relative',
              zIndex: 1000000
            }}
          >
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ background: '#CCFBF1', color: '#0D9488', padding: '8px', borderRadius: '10px' }}>
                  <FolderPlus size={20} />
                </div>
                <div>
                  <h3 className="modal-title">Create New Folder</h3>
                  <p className="modal-subtitle">Directory: {currentFolder}</p>
                </div>
              </div>
              <button className="wizard-close-btn" onClick={() => setIsNewFolderModalOpen(false)}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateFolder}>
              <div className="modal-body" style={{ padding: '20px 24px' }}>
                <label className="form-label" style={{ fontWeight: 600, color: '#334155', marginBottom: '8px', display: 'block' }}>
                  Folder Name *
                </label>
                <input
                  ref={newFolderInputRef}
                  type="text"
                  className="form-control"
                  style={{ paddingLeft: '14px' }}
                  placeholder="e.g. Case Documents, Affidavits, Invoices"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  required
                />
              </div>

              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', padding: '16px 24px' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setIsNewFolderModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary-coral"
                  style={{ width: 'auto', padding: '10px 20px' }}
                  disabled={!newFolderName.trim()}
                >
                  Create Folder
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* 8. Live Document Editor Modal (TXT & Word Files Only) */}
      {editingFile && createPortal(
        <div
          className="wizard-backdrop animate-fade-in"
          onClick={() => { if (!editorSaving) setEditingFile(null); }}
          style={{
            position: 'fixed',
            inset: 0,
            width: '100vw',
            height: '100vh',
            background: 'rgba(15, 23, 42, 0.78)',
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
            style={{
              maxWidth: '880px',
              width: '100%',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              background: '#FFFFFF',
              borderRadius: '16px',
              boxShadow: '0 25px 60px -15px rgba(0, 0, 0, 0.5)',
              overflow: 'hidden'
            }}
          >
            {/* Editor Header */}
            <div className="modal-header" style={{ padding: '14px 20px', borderBottom: '1px solid #E2E8F0', background: '#F8FAFC' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <div style={{ background: '#DBEAFE', color: '#2563EB', padding: '8px', borderRadius: '10px', flexShrink: 0 }}>
                  <Edit3 size={19} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <h3 className="modal-title" style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0F172A', wordBreak: 'break-word' }}>
                    Live Editor: {editingFile.file_name}
                  </h3>
                  <p className="modal-subtitle" style={{ margin: 0, fontSize: '12px', color: '#64748B' }}>
                    {isEditableTextFile(editingFile.file_name) ? 'Plain Text (.txt)' : 'Word Document'} • Folder: {editingFile.folder_path || '/'}
                  </p>
                </div>
              </div>
              <button
                className="wizard-close-btn"
                onClick={() => { if (!editorSaving) setEditingFile(null); }}
                disabled={editorSaving}
                title="Close editor"
              >
                <X size={18} />
              </button>
            </div>

            {/* Formatting Toolbar for Word Documents */}
            {!editorLoading && isEditableWordFile(editingFile.file_name) && (
              <div style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 20px',
                borderBottom: '1px solid #E2E8F0',
                background: '#FFFFFF'
              }}>
                <button type="button" className="btn-doc-action" onClick={() => execFormatCmd('bold')} title="Bold">
                  <Bold size={15} />
                </button>
                <button type="button" className="btn-doc-action" onClick={() => execFormatCmd('italic')} title="Italic">
                  <Italic size={15} />
                </button>
                <button type="button" className="btn-doc-action" onClick={() => execFormatCmd('underline')} title="Underline">
                  <Underline size={15} />
                </button>
                <span style={{ width: '1px', height: '20px', background: '#E2E8F0', margin: '0 4px' }} />
                <button type="button" className="btn-doc-action" onClick={() => execFormatCmd('formatBlock', '<h1>')} title="Heading 1">
                  <Heading1 size={15} />
                </button>
                <button type="button" className="btn-doc-action" onClick={() => execFormatCmd('formatBlock', '<h2>')} title="Heading 2">
                  <Heading2 size={15} />
                </button>
                <button type="button" className="btn-doc-action" onClick={() => execFormatCmd('formatBlock', '<p>')} title="Normal Paragraph" style={{ fontSize: '11px', fontWeight: 700, padding: '0 8px' }}>
                  P
                </button>
                <span style={{ width: '1px', height: '20px', background: '#E2E8F0', margin: '0 4px' }} />
                <button type="button" className="btn-doc-action" onClick={() => execFormatCmd('insertUnorderedList')} title="Bullet List">
                  <List size={15} />
                </button>
              </div>
            )}

            {/* Editor Body */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px', background: '#F1F5F9' }}>
              {editorLoading ? (
                <div style={{ textAlign: 'center', padding: '60px 20px', color: '#475569' }}>
                  <RefreshCw size={28} className="spin" style={{ marginBottom: '10px' }} />
                  <div style={{ fontWeight: 600 }}>Loading document content...</div>
                </div>
              ) : isEditableTextFile(editingFile.file_name) ? (
                <textarea
                  value={editorText}
                  onChange={(e) => setEditorText(e.target.value)}
                  placeholder="Type your text here..."
                  style={{
                    width: '100%',
                    minHeight: '420px',
                    padding: '16px',
                    borderRadius: '10px',
                    border: '1px solid #CBD5E1',
                    background: '#FFFFFF',
                    color: '#0F172A',
                    fontSize: '14px',
                    lineHeight: '1.6',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                    resize: 'vertical',
                    outline: 'none'
                  }}
                />
              ) : (
                <div
                  ref={editorContentRef}
                  contentEditable
                  suppressContentEditableWarning
                  style={{
                    minHeight: '420px',
                    padding: '28px 32px',
                    borderRadius: '10px',
                    border: '1px solid #CBD5E1',
                    background: '#FFFFFF',
                    color: '#0F172A',
                    fontSize: '14.5px',
                    lineHeight: '1.65',
                    fontFamily: 'Calibri, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
                    outline: 'none',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.06)'
                  }}
                />
              )}
            </div>

            {/* Editor Footer */}
            <div className="modal-footer" style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '12px 20px',
              borderTop: '1px solid #E2E8F0',
              background: '#FFFFFF'
            }}>
              <span style={{ fontSize: '12px', color: '#64748B' }}>
                {isEditableTextFile(editingFile.file_name)
                  ? `${editorText.length} characters • ${editorText.split(/\r?\n/).length} lines`
                  : 'Changes will be saved directly to Cloudflare R2'}
              </span>
              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setEditingFile(null)}
                  disabled={editorSaving}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-primary-coral"
                  style={{ width: 'auto', padding: '10px 20px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  onClick={handleSaveEditor}
                  disabled={editorLoading || editorSaving}
                >
                  <Save size={15} />
                  <span>{editorSaving ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* 9. Rename File / Folder Modal */}
      {renameTarget && createPortal(
        <div
          className="wizard-backdrop animate-fade-in"
          onClick={() => { if (!renaming) setRenameTarget(null); }}
          style={{
            position: 'fixed',
            inset: 0,
            width: '100vw',
            height: '100vh',
            background: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            zIndex: 1000001,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
        >
          <div
            className="modal-card animate-scale-up"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: '440px',
              width: '100%',
              margin: 'auto',
              background: '#FFFFFF',
              borderRadius: '16px',
              boxShadow: '0 25px 60px -15px rgba(0, 0, 0, 0.45)',
              overflow: 'hidden'
            }}
          >
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ background: '#FEF3C7', color: '#D97706', padding: '8px', borderRadius: '10px' }}>
                  <Pencil size={19} />
                </div>
                <div>
                  <h3 className="modal-title">
                    {renameTarget.type === 'folder' ? 'Rename Folder' : 'Rename File'}
                  </h3>
                  <p className="modal-subtitle" style={{ wordBreak: 'break-word' }}>
                    Current: {renameTarget.currentName}
                  </p>
                </div>
              </div>
              <button
                className="wizard-close-btn"
                onClick={() => { if (!renaming) setRenameTarget(null); }}
                disabled={renaming}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleRenameSubmit}>
              <div className="modal-body" style={{ padding: '20px 24px' }}>
                <label className="form-label" style={{ fontWeight: 600, color: '#334155', marginBottom: '8px', display: 'block' }}>
                  New {renameTarget.type === 'folder' ? 'Folder' : 'File'} Name *
                </label>
                <input
                  ref={renameInputRef}
                  type="text"
                  className="form-control"
                  style={{ paddingLeft: '14px' }}
                  placeholder={renameTarget.type === 'folder' ? 'Enter new folder name' : 'Enter new file name'}
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  disabled={renaming}
                  required
                />
              </div>

              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', padding: '16px 24px' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setRenameTarget(null)}
                  disabled={renaming}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary-coral"
                  style={{ width: 'auto', padding: '10px 20px' }}
                  disabled={renaming || !renameValue.trim()}
                >
                  {renaming ? 'Renaming...' : 'Save Name'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* 10. Create Live Document Modal (TXT or Word .docx) */}
      {isCreateDocModalOpen && createPortal(
        <div
          className="wizard-backdrop animate-fade-in"
          onClick={() => { if (!createDocSaving) setIsCreateDocModalOpen(false); }}
          style={{
            position: 'fixed',
            inset: 0,
            width: '100vw',
            height: '100vh',
            background: 'rgba(15, 23, 42, 0.78)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            zIndex: 1000002,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
        >
          <div
            className="modal-card animate-scale-up"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: '880px',
              width: '100%',
              maxHeight: '92vh',
              display: 'flex',
              flexDirection: 'column',
              background: '#FFFFFF',
              borderRadius: '16px',
              boxShadow: '0 25px 60px -15px rgba(0, 0, 0, 0.5)',
              overflow: 'hidden'
            }}
          >
            {/* Header */}
            <div className="modal-header" style={{ padding: '14px 20px', borderBottom: '1px solid #E2E8F0', background: '#F8FAFC' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ background: '#D1FAE5', color: '#059669', padding: '8px', borderRadius: '10px' }}>
                  <FilePlus size={19} />
                </div>
                <div>
                  <h3 className="modal-title" style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>
                    Create Live Document
                  </h3>
                  <p className="modal-subtitle" style={{ margin: 0, fontSize: '12px', color: '#64748B' }}>
                    Folder: {currentFolder} • Create TXT or Word (.docx) file directly
                  </p>
                </div>
              </div>
              <button
                className="wizard-close-btn"
                onClick={() => { if (!createDocSaving) setIsCreateDocModalOpen(false); }}
                disabled={createDocSaving}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateLiveDoc} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              {/* Document Name & Type Selector */}
              <div style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '12px',
                padding: '14px 20px',
                borderBottom: '1px solid #E2E8F0',
                background: '#FFFFFF',
                alignItems: 'flex-end'
              }}>
                <div style={{ flex: '1 1 260px' }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '12.5px', color: '#334155', marginBottom: '5px', display: 'block' }}>
                    Document Name *
                  </label>
                  <input
                    ref={createDocNameRef}
                    type="text"
                    className="form-control"
                    style={{ paddingLeft: '12px' }}
                    placeholder={createDocType === 'txt' ? 'e.g. Case Notes' : 'e.g. Legal Draft'}
                    value={createDocName}
                    onChange={(e) => setCreateDocName(e.target.value)}
                    disabled={createDocSaving}
                    required
                  />
                </div>

                <div style={{ flex: '0 0 210px' }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '12.5px', color: '#334155', marginBottom: '5px', display: 'block' }}>
                    File Format
                  </label>
                  <select
                    className="form-control"
                    value={createDocType}
                    onChange={(e) => setCreateDocType(e.target.value)}
                    disabled={createDocSaving}
                    style={{ fontWeight: 600, cursor: 'pointer' }}
                  >
                    <option value="txt">Plain Text (.txt)</option>
                    <option value="docx">Word Document (.docx)</option>
                  </select>
                </div>
              </div>

              {/* Formatting Toolbar for Word (.docx) */}
              {createDocType === 'docx' && (
                <div style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px 20px',
                  borderBottom: '1px solid #E2E8F0',
                  background: '#F8FAFC'
                }}>
                  <button type="button" className="btn-doc-action" onClick={() => execFormatCmd('bold', null, createDocEditorRef)} title="Bold">
                    <Bold size={15} />
                  </button>
                  <button type="button" className="btn-doc-action" onClick={() => execFormatCmd('italic', null, createDocEditorRef)} title="Italic">
                    <Italic size={15} />
                  </button>
                  <button type="button" className="btn-doc-action" onClick={() => execFormatCmd('underline', null, createDocEditorRef)} title="Underline">
                    <Underline size={15} />
                  </button>
                  <span style={{ width: '1px', height: '20px', background: '#E2E8F0', margin: '0 4px' }} />
                  <button type="button" className="btn-doc-action" onClick={() => execFormatCmd('formatBlock', '<h1>', createDocEditorRef)} title="Heading 1">
                    <Heading1 size={15} />
                  </button>
                  <button type="button" className="btn-doc-action" onClick={() => execFormatCmd('formatBlock', '<h2>', createDocEditorRef)} title="Heading 2">
                    <Heading2 size={15} />
                  </button>
                  <button type="button" className="btn-doc-action" onClick={() => execFormatCmd('formatBlock', '<p>', createDocEditorRef)} title="Normal Paragraph" style={{ fontSize: '11px', fontWeight: 700, padding: '0 8px' }}>
                    P
                  </button>
                  <span style={{ width: '1px', height: '20px', background: '#E2E8F0', margin: '0 4px' }} />
                  <button type="button" className="btn-doc-action" onClick={() => execFormatCmd('insertUnorderedList', null, createDocEditorRef)} title="Bullet List">
                    <List size={15} />
                  </button>
                </div>
              )}

              {/* Live Editor Area */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px', background: '#F1F5F9' }}>
                {createDocType === 'txt' ? (
                  <textarea
                    value={createDocText}
                    onChange={(e) => setCreateDocText(e.target.value)}
                    placeholder="Start typing your text document here..."
                    disabled={createDocSaving}
                    style={{
                      width: '100%',
                      minHeight: '340px',
                      padding: '16px',
                      borderRadius: '10px',
                      border: '1px solid #CBD5E1',
                      background: '#FFFFFF',
                      color: '#0F172A',
                      fontSize: '14px',
                      lineHeight: '1.6',
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                      resize: 'vertical',
                      outline: 'none'
                    }}
                  />
                ) : (
                  <div
                    ref={createDocEditorRef}
                    contentEditable={!createDocSaving}
                    suppressContentEditableWarning
                    style={{
                      minHeight: '340px',
                      padding: '28px 32px',
                      borderRadius: '10px',
                      border: '1px solid #CBD5E1',
                      background: '#FFFFFF',
                      color: '#0F172A',
                      fontSize: '14.5px',
                      lineHeight: '1.65',
                      fontFamily: 'Calibri, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
                      outline: 'none',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.06)'
                    }}
                  />
                )}
              </div>

              {/* Footer */}
              <div className="modal-footer" style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '12px 20px',
                borderTop: '1px solid #E2E8F0',
                background: '#FFFFFF'
              }}>
                <span style={{ fontSize: '12px', color: '#64748B' }}>
                  {createDocName.trim()
                    ? `Will save as: ${createDocName.replace(/[\/\\]/g, '').trim().replace(/\.(txt|docx|doc)$/i, '')}.${createDocType}`
                    : `Format: .${createDocType}`}
                </span>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setIsCreateDocModalOpen(false)}
                    disabled={createDocSaving}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn-primary-coral"
                    style={{ width: 'auto', padding: '10px 20px', display: 'inline-flex', alignItems: 'center', gap: '6px', background: '#059669' }}
                    disabled={createDocSaving || !createDocName.trim()}
                  >
                    <Save size={15} />
                    <span>{createDocSaving ? 'Creating...' : 'Create & Save'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* 11. 3-Dots File Action Dropdown Menu Portal */}
      {activeFileMenu && createPortal(
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            top: `${activeFileMenu.top}px`,
            left: `${activeFileMenu.left}px`,
            width: '156px',
            backgroundColor: '#FFFFFF',
            borderRadius: '12px',
            border: '1px solid #E2E8F0',
            boxShadow: '0 14px 32px -6px rgba(15, 23, 42, 0.22)',
            padding: '6px',
            zIndex: 1000010,
            display: 'flex',
            flexDirection: 'column',
            gap: '2px'
          }}
        >
          <button
            type="button"
            onClick={() => {
              const targetFile = activeFileMenu.file;
              setActiveFileMenu(null);
              openRenameModal('file', targetFile, targetFile.file_name);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '9px',
              width: '100%',
              padding: '8px 10px',
              border: 'none',
              borderRadius: '8px',
              background: 'transparent',
              color: '#0F172A',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              textAlign: 'left'
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = '#FEF3C7'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
          >
            <Pencil size={14} color="#D97706" />
            <span>Rename</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const targetFile = activeFileMenu.file;
              setActiveFileMenu(null);
              handleDownloadFile(targetFile);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '9px',
              width: '100%',
              padding: '8px 10px',
              border: 'none',
              borderRadius: '8px',
              background: 'transparent',
              color: '#0F172A',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              textAlign: 'left'
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = '#EFF6FF'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
          >
            <Download size={14} color="#2563EB" />
            <span>Download</span>
          </button>

          <div style={{ height: '1px', background: '#F1F5F9', margin: '2px 4px' }} />

          <button
            type="button"
            onClick={() => {
              const targetFile = activeFileMenu.file;
              setActiveFileMenu(null);
              handleDeleteFile(targetFile);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '9px',
              width: '100%',
              padding: '8px 10px',
              border: 'none',
              borderRadius: '8px',
              background: 'transparent',
              color: '#DC2626',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              textAlign: 'left'
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = '#FEF2F2'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
          >
            <Trash2 size={14} color="#DC2626" />
            <span>Delete</span>
          </button>
        </div>,
        document.body
      )}

      {/* In-App File View Modal (auto-closes cleanly when session logs out) */}
      {previewFile && createPortal(
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(15, 23, 42, 0.7)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
          onClick={() => setPreviewFile(null)}
        >
          <div
            className="animate-slide-up"
            style={{
              width: '100%',
              maxWidth: '960px',
              maxHeight: '90vh',
              background: '#FFFFFF',
              borderRadius: '16px',
              boxShadow: '0 24px 60px rgba(15, 23, 42, 0.35)',
              border: '1px solid #E2E8F0',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                padding: '14px 18px',
                background: '#EAD3F1',
                color: '#1E293B',
                borderBottom: '1px solid #D8B4E2',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <Eye size={18} color="#6D28D9" style={{ flexShrink: 0 }} />
                <span style={{ fontWeight: 700, fontSize: '15px', color: '#1E1B4B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {previewFile.file_name}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                {isEditableDocument(previewFile.file_name) && (
                  <button
                    type="button"
                    disabled={previewCopying || previewLoading}
                    onClick={async () => {
                      setPreviewCopying(true);
                      try {
                        let textToCopy = previewData?.plainText;
                        if (typeof textToCopy !== 'string') {
                          const loaded = await loadPreviewContent(previewFile);
                          textToCopy = loaded?.plainText || '';
                        }
                        await navigator.clipboard.writeText(textToCopy);
                        setPreviewCopied(true);
                        setTimeout(() => setPreviewCopied(false), 2000);
                      } catch {
                        showBanner('error', 'File content copy karne me error aaya.');
                      } finally {
                        setPreviewCopying(false);
                      }
                    }}
                    style={{
                      padding: '6px 13px',
                      borderRadius: '9px',
                      border: previewCopied ? '1px solid #10B981' : '1px solid #C4B5FD',
                      background: previewCopied
                        ? 'linear-gradient(135deg, #059669 0%, #10B981 100%)'
                        : '#FFFFFF',
                      color: previewCopied ? '#FFFFFF' : '#4C1D95',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      cursor: previewCopying ? 'wait' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      boxShadow: '0 2px 6px rgba(76, 29, 149, 0.1)',
                      transition: 'all 0.15s ease'
                    }}
                    title="Copy document text"
                  >
                    {previewCopied ? <Check size={14} /> : <Copy size={14} />}
                    <span>{previewCopying ? 'Copying...' : previewCopied ? 'Copied!' : 'Copy'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleDownloadFile(previewFile)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#2563EB',
                    color: '#FFFFFF',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <Download size={14} />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewFile(null)}
                  style={{
                    background: 'rgba(30, 27, 75, 0.1)',
                    border: 'none',
                    borderRadius: '8px',
                    width: '32px',
                    height: '32px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#1E1B4B',
                    cursor: 'pointer'
                  }}
                  title="Close"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div style={{ flex: 1, background: '#F8FAFC', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'auto', minHeight: '420px' }}>
              {previewLoading ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', color: '#475569' }}>
                  <RefreshCw size={28} className="spin" color="#2563EB" />
                  <span style={{ fontSize: '13.5px', fontWeight: 600 }}>Loading file preview...</span>
                </div>
              ) : previewData?.kind === 'text' ? (
                <pre
                  style={{
                    width: '100%',
                    height: '78vh',
                    margin: 0,
                    padding: '20px 24px',
                    overflow: 'auto',
                    background: '#FFFFFF',
                    color: '#0F172A',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                    fontSize: '13.5px',
                    lineHeight: '1.6',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    boxSizing: 'border-box'
                  }}
                >
                  {previewData.content}
                </pre>
              ) : previewData?.kind === 'html' ? (
                <div
                  style={{
                    width: '100%',
                    height: '78vh',
                    padding: '24px 28px',
                    overflow: 'auto',
                    background: '#FFFFFF',
                    color: '#0F172A',
                    fontSize: '14px',
                    lineHeight: '1.65',
                    boxSizing: 'border-box'
                  }}
                  dangerouslySetInnerHTML={{ __html: previewData.content }}
                />
              ) : /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(previewFile.file_name || '') ? (
                <img
                  src={previewData?.content || `${API_BASE_URL}/api/docs/file/${encodeURIComponent(previewFile.file_key)}`}
                  alt={previewFile.file_name}
                  style={{ maxWidth: '100%', maxHeight: '78vh', objectFit: 'contain' }}
                />
              ) : (
                <iframe
                  src={previewData?.content || `${API_BASE_URL}/api/docs/file/${encodeURIComponent(previewFile.file_key)}`}
                  title={previewFile.file_name}
                  style={{ width: '100%', height: '78vh', border: 'none', background: '#FFFFFF' }}
                />
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
