import { useState, useEffect, useRef, useCallback } from 'react';
import FileContextMenu from './FileContextMenu';

function formatSize(bytes, type) {
  if (type === 'dir') return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTime(mtime) {
  if (!mtime) return '';
  return new Date(mtime).toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export default function FilePanel({ token }) {
  const [currentPath, setCurrentPath] = useState(null);
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [contextMenu, setContextMenu] = useState(null); // { x, y, entry }
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  const fetchDir = useCallback(async (p) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/files?path=${encodeURIComponent(p)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to list directory');
      setCurrentPath(data.path);
      setEntries(data.entries.sort((a, b) => {
        if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
        return a.name.localeCompare(b.name);
      }));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  // Load home directory on mount
  useEffect(() => {
    fetch('/api/files', { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => { if (d.path) fetchDir(d.path); })
      .catch(() => {});
  }, [fetchDir, token]);

  function breadcrumbs() {
    if (!currentPath) return [];
    const parts = currentPath.split('/').filter(Boolean);
    return parts.map((p, i) => ({
      label: p,
      path: '/' + parts.slice(0, i + 1).join('/'),
    }));
  }

  function handleNavigate(p) {
    fetchDir(p);
    setContextMenu(null);
  }

  function handleContextMenu(e, entry) {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, entry });
  }

  async function handleCreateFolder() {
    if (!newFolderName.trim()) return;
    const newPath = currentPath.replace(/\/$/, '') + '/' + newFolderName.trim();
    await fetch('/api/files/mkdir', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ path: newPath }),
    });
    setCreatingFolder(false);
    setNewFolderName('');
    fetchDir(currentPath);
  }

  async function handleUpload(e) {
    const files = e.target.files;
    if (!files.length) return;
    setUploading(true);
    const formData = new FormData();
    formData.append('path', currentPath);
    for (const f of files) formData.append('file[]', f);
    await fetch('/api/files/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
    setUploading(false);
    fetchDir(currentPath);
    e.target.value = '';
  }

  const crumbs = breadcrumbs();

  return (
    <div className="flex flex-col h-full bg-white border-l border-gray-200 w-80 flex-shrink-0 text-sm">
      {/* Header */}
      <div className="px-3 py-2 border-b border-gray-200 font-semibold text-gray-700 flex-shrink-0">
        文件管理
      </div>

      {/* Breadcrumb */}
      <div className="px-3 py-1.5 border-b border-gray-100 flex flex-wrap gap-1 text-xs text-gray-500 flex-shrink-0 min-h-[32px] items-center">
        <button
          onClick={() => handleNavigate('/')}
          className="hover:text-blue-600 hover:underline"
        >
          /
        </button>
        {crumbs.map((c, i) => (
          <span key={c.path} className="flex items-center gap-1">
            <span className="text-gray-300">/</span>
            <button
              onClick={() => handleNavigate(c.path)}
              className={i === crumbs.length - 1 ? 'text-gray-700 font-medium' : 'hover:text-blue-600 hover:underline'}
            >
              {c.label}
            </button>
          </span>
        ))}
      </div>

      {/* Toolbar */}
      <div className="px-3 py-1.5 border-b border-gray-100 flex gap-2 flex-shrink-0">
        <button
          onClick={() => { setCreatingFolder(true); setNewFolderName(''); }}
          className="px-2 py-1 text-xs bg-gray-100 hover:bg-gray-200 rounded text-gray-700 transition-colors"
        >
          + 文件夹
        </button>
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="px-2 py-1 text-xs bg-gray-100 hover:bg-gray-200 rounded text-gray-700 transition-colors disabled:opacity-50"
        >
          {uploading ? '上传中…' : '↑ 上传'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={handleUpload}
        />
      </div>

      {/* Inline new folder input */}
      {creatingFolder && (
        <div className="px-3 py-2 border-b border-gray-100 flex gap-2 flex-shrink-0">
          <input
            autoFocus
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreateFolder();
              if (e.key === 'Escape') setCreatingFolder(false);
            }}
            placeholder="文件夹名称"
            className="flex-1 border border-gray-300 rounded px-2 py-1 text-xs focus:outline-none focus:border-blue-500"
          />
          <button
            onClick={handleCreateFolder}
            className="text-xs px-2 py-1 bg-blue-600 text-white rounded hover:bg-blue-500"
          >
            确定
          </button>
          <button
            onClick={() => setCreatingFolder(false)}
            className="text-xs px-2 py-1 bg-gray-100 text-gray-600 rounded hover:bg-gray-200"
          >
            取消
          </button>
        </div>
      )}

      {/* File list */}
      <div className="flex-1 overflow-y-auto">
        {loading && (
          <div className="px-3 py-4 text-xs text-gray-400 text-center">加载中…</div>
        )}
        {error && (
          <div className="px-3 py-2 text-xs text-red-500">{error}</div>
        )}
        {!loading && !error && (
          <table className="w-full">
            <tbody>
              {currentPath !== '/' && (
                <tr
                  className="hover:bg-gray-50 cursor-pointer"
                  onClick={() => handleNavigate(currentPath.split('/').slice(0, -1).join('/') || '/')}
                >
                  <td className="px-3 py-1.5 text-gray-400" colSpan={3}>.. 上级目录</td>
                </tr>
              )}
              {entries.map((entry) => (
                <tr
                  key={entry.name}
                  className="hover:bg-gray-50 cursor-pointer select-none"
                  onClick={() => entry.type === 'dir' && handleNavigate(currentPath.replace(/\/$/, '') + '/' + entry.name)}
                  onContextMenu={(e) => handleContextMenu(e, entry)}
                >
                  <td className="px-3 py-1.5 truncate max-w-[140px]">
                    <span className="mr-1.5">{entry.type === 'dir' ? '📁' : '📄'}</span>
                    <span className={entry.type === 'dir' ? 'text-blue-700' : 'text-gray-700'}>{entry.name}</span>
                  </td>
                  <td className="px-2 py-1.5 text-gray-400 text-right whitespace-nowrap">{formatSize(entry.size, entry.type)}</td>
                  <td className="px-3 py-1.5 text-gray-400 whitespace-nowrap">{formatTime(entry.mtime)}</td>
                </tr>
              ))}
              {entries.length === 0 && !loading && (
                <tr>
                  <td colSpan={3} className="px-3 py-4 text-xs text-gray-400 text-center">空目录</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Context menu */}
      {contextMenu && (
        <FileContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          entry={contextMenu.entry}
          currentPath={currentPath}
          token={token}
          onClose={() => setContextMenu(null)}
          onRefresh={() => fetchDir(currentPath)}
        />
      )}
    </div>
  );
}
