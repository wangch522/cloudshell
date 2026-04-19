import { useState, useCallback } from 'react';
import { v4 as uuidv4 } from 'uuid';
import SessionCard from '../components/SessionCard';
import TerminalPane from '../components/TerminalPane';
import FilePanel from '../components/FilePanel';

function loadTabs() {
  try {
    const saved = localStorage.getItem('cloudshell_tabs');
    if (saved) return JSON.parse(saved);
  } catch {}
  return [];
}

function saveTabs(tabs) {
  localStorage.setItem('cloudshell_tabs', JSON.stringify(tabs));
}

function createTab() {
  const count = JSON.parse(localStorage.getItem('cloudshell_tabs') || '[]').length + 1;
  return { id: uuidv4(), sessionId: null, title: `Terminal ${count}` };
}

export default function Terminal() {
  const [tabs, setTabs] = useState(() => {
    const saved = loadTabs();
    return saved.length > 0 ? saved : [];
  });
  const [openedTabId, setOpenedTabId] = useState(null);
  const [statuses, setStatuses] = useState({});
  const [filePanelOpen, setFilePanelOpen] = useState(false);

  function updateTabs(newTabs) {
    setTabs(newTabs);
    saveTabs(newTabs);
  }

  function handleNew() {
    const tab = createTab();
    const newTabs = [...tabs, tab];
    updateTabs(newTabs);
    setOpenedTabId(tab.id);
  }

  function handleOpen(id) {
    setOpenedTabId(id);
  }

  function handleBack() {
    setOpenedTabId(null);
    setFilePanelOpen(false);
  }

  function handleClose(id) {
    const newTabs = tabs.filter((t) => t.id !== id);
    updateTabs(newTabs);
    if (openedTabId === id) {
      setOpenedTabId(null);
      setFilePanelOpen(false);
    }
    setStatuses((prev) => {
      const tab = tabs.find((t) => t.id === id);
      if (!tab?.sessionId) return prev;
      const next = { ...prev };
      delete next[tab.sessionId];
      return next;
    });
  }

  const handleSessionCreated = useCallback((tabId, sessionId) => {
    setTabs((prev) => {
      const updated = prev.map((t) => t.id === tabId ? { ...t, sessionId } : t);
      saveTabs(updated);
      return updated;
    });
  }, []);

  const handleStatusUpdate = useCallback((data) => {
    setStatuses((prev) => ({ ...prev, [data.sessionId]: data }));
  }, []);

  const openedTab = tabs.find((t) => t.id === openedTabId);
  const openedStatus = openedTab?.sessionId ? statuses[openedTab.sessionId] : null;
  const token = localStorage.getItem('cloudshell_token') || '';

  // Card view
  if (!openedTabId) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col">
        <header className="bg-white border-b border-gray-200 px-6 py-3 flex items-center justify-between">
          <span className="text-lg font-semibold text-gray-800">CloudShell</span>
          <button
            onClick={handleNew}
            className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-sm rounded-lg transition-colors"
          >
            + 新建终端
          </button>
        </header>
        <main className="flex-1 p-6">
          {tabs.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-64 text-gray-400">
              <p className="text-lg mb-4">暂无终端会话</p>
              <button
                onClick={handleNew}
                className="px-6 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors"
              >
                + 新建终端
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {tabs.map((tab) => (
                <SessionCard
                  key={tab.id}
                  tab={tab}
                  status={tab.sessionId ? statuses[tab.sessionId] : null}
                  onOpen={() => handleOpen(tab.id)}
                  onClose={() => handleClose(tab.id)}
                />
              ))}
            </div>
          )}
        </main>
        {/* Keep TerminalPanes mounted but hidden to preserve scrollback */}
        <div className="hidden">
          {tabs.map((tab) => (
            <TerminalPane
              key={tab.id}
              sessionId={tab.sessionId}
              onSessionCreated={(sid) => handleSessionCreated(tab.id, sid)}
              onStatusUpdate={handleStatusUpdate}
            />
          ))}
        </div>
      </div>
    );
  }

  // Terminal detail view
  const statusDotColor = {
    connected: 'bg-green-500',
    connecting: 'bg-yellow-400',
    disconnected: 'bg-gray-400',
  }[openedStatus?.status || 'connecting'] || 'bg-yellow-400';

  return (
    <div className="flex flex-col h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-4 py-2 flex items-center gap-3 flex-shrink-0">
        <button
          onClick={handleBack}
          className="text-gray-500 hover:text-gray-800 font-medium text-sm px-2 py-1 rounded hover:bg-gray-100 transition-colors"
        >
          ← 返回
        </button>
        <div className="flex items-center gap-2 min-w-0">
          <span className={`inline-block w-2 h-2 rounded-full flex-shrink-0 ${statusDotColor}`} />
          <span className="font-semibold text-gray-800 text-sm">{openedTab?.title}</span>
          {openedStatus?.cwd && (
            <span className="font-mono text-xs text-blue-600 bg-blue-50 px-2 py-0.5 rounded truncate">
              {openedStatus.cwd}
            </span>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={() => setFilePanelOpen((v) => !v)}
            className={`text-sm px-2 py-1 rounded transition-colors ${
              filePanelOpen
                ? 'bg-blue-100 text-blue-700 hover:bg-blue-200'
                : 'text-gray-500 hover:text-gray-800 hover:bg-gray-100'
            }`}
          >
            📁 文件
          </button>
          <button
            onClick={() => handleClose(openedTabId)}
            className="text-gray-400 hover:text-red-500 text-sm px-2 py-1 rounded hover:bg-gray-100 transition-colors"
          >
            关闭会话
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-hidden flex">
        <div className="flex-1 overflow-hidden relative">
          {tabs.map((tab) => (
            <div
              key={tab.id}
              className="absolute inset-0"
              style={{ display: tab.id === openedTabId ? 'block' : 'none' }}
            >
              <TerminalPane
                key={tab.id}
                sessionId={tab.sessionId}
                onSessionCreated={(sid) => handleSessionCreated(tab.id, sid)}
                onStatusUpdate={handleStatusUpdate}
                isVisible={tab.id === openedTabId}
              />
            </div>
          ))}
        </div>
        {filePanelOpen && <FilePanel token={token} />}
      </div>
    </div>
  );
}
