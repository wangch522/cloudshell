function timeAgo(ts) {
  if (!ts) return '';
  const diff = Math.floor((Date.now() - ts) / 1000);
  if (diff < 60) return `${diff}秒前`;
  if (diff < 3600) return `${Math.floor(diff / 60)}分钟前`;
  return `${Math.floor(diff / 3600)}小时前`;
}

function StatusDot({ status }) {
  const colors = {
    connected: 'bg-green-500',
    connecting: 'bg-yellow-400',
    disconnected: 'bg-gray-400',
  };
  return (
    <span className={`inline-block w-2 h-2 rounded-full ${colors[status] || colors.disconnected}`} />
  );
}

function statusLabel(status) {
  if (status === 'connected') return '已连接';
  if (status === 'connecting') return '连接中';
  return '已断开';
}

export default function SessionCard({ tab, status, onOpen, onClose }) {
  const s = status || { status: 'disconnected', cwd: '', lastLine: '', lastActive: null };

  return (
    <div
      onClick={onOpen}
      className="bg-white border border-gray-200 rounded-xl shadow-sm hover:shadow-md hover:border-blue-400 transition-all cursor-pointer p-4 flex flex-col gap-2 min-w-0"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <StatusDot status={s.status} />
          <span className="font-semibold text-gray-800 truncate">{tab.title}</span>
        </div>
        <button
          onClick={(e) => { e.stopPropagation(); onClose(); }}
          className="text-gray-400 hover:text-red-500 text-lg leading-none flex-shrink-0"
          title="关闭会话"
        >
          ×
        </button>
      </div>

      {/* Status label */}
      <div className="text-xs text-gray-500">{statusLabel(s.status)}</div>

      {/* cwd */}
      {s.cwd && (
        <div className="text-xs font-mono text-blue-600 bg-blue-50 rounded px-2 py-0.5 truncate">
          {s.cwd}
        </div>
      )}

      {/* lastLine */}
      {s.lastLine && (
        <div className="text-xs font-mono text-gray-500 bg-gray-50 rounded px-2 py-0.5 truncate">
          {s.lastLine}
        </div>
      )}

      {/* lastActive */}
      <div className="text-xs text-gray-400 mt-auto">{timeAgo(s.lastActive)}</div>
    </div>
  );
}
