import { useEffect, useRef } from 'react';

export default function FileContextMenu({ x, y, entry, currentPath, token, onClose, onRefresh }) {
  const menuRef = useRef(null);

  useEffect(() => {
    function handleClick(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) onClose();
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [onClose]);

  const fullPath = currentPath.replace(/\/$/, '') + '/' + entry.name;

  async function apiPost(url, body) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    return res.json();
  }

  async function handleDownload() {
    onClose();
    const url = `/api/files/download?path=${encodeURIComponent(fullPath)}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = entry.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function handleRename() {
    onClose();
    const newName = window.prompt('新名称：', entry.name);
    if (!newName || newName === entry.name) return;
    await apiPost('/api/files/rename', { path: fullPath, newName });
    onRefresh();
  }

  async function handleMove() {
    onClose();
    const dest = window.prompt('移动到（绝对路径）：', currentPath);
    if (!dest) return;
    const destFull = dest.replace(/\/$/, '') + '/' + entry.name;
    await apiPost('/api/files/move', { src: fullPath, dest: destFull });
    onRefresh();
  }

  async function handleDelete() {
    onClose();
    const label = entry.type === 'dir' ? `文件夹 "${entry.name}" 及其所有内容` : `文件 "${entry.name}"`;
    if (!window.confirm(`确认删除 ${label}？`)) return;
    await fetch(`/api/files?path=${encodeURIComponent(fullPath)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    onRefresh();
  }

  const menuStyle = {
    position: 'fixed',
    top: y,
    left: x,
    zIndex: 1000,
  };

  return (
    <div
      ref={menuRef}
      style={menuStyle}
      className="bg-white border border-gray-200 rounded-lg shadow-lg py-1 min-w-[140px]"
    >
      {entry.type === 'file' && (
        <button
          onClick={handleDownload}
          className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
        >
          下载
        </button>
      )}
      <button
        onClick={handleRename}
        className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
      >
        重命名
      </button>
      <button
        onClick={handleMove}
        className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
      >
        移动到…
      </button>
      <div className="border-t border-gray-100 my-1" />
      <button
        onClick={handleDelete}
        className="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50"
      >
        删除
      </button>
    </div>
  );
}
