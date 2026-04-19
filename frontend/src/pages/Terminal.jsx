import { useState, useCallback } from 'react';
import { v4 as uuidv4 } from 'uuid';
import TabBar from '../components/TabBar';
import TerminalPane from '../components/TerminalPane';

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

function createTab(sessionId = null) {
  return { id: uuidv4(), sessionId, title: 'Terminal' };
}

export default function Terminal() {
  const [tabs, setTabs] = useState(() => {
    const saved = loadTabs();
    if (saved.length > 0) return saved;
    return [createTab()];
  });
  const [activeId, setActiveId] = useState(() => tabs[0]?.id);

  function updateTabs(newTabs) {
    setTabs(newTabs);
    saveTabs(newTabs);
  }

  function handleNew() {
    const tab = createTab();
    const newTabs = [...tabs, tab];
    updateTabs(newTabs);
    setActiveId(tab.id);
  }

  function handleClose(id) {
    const newTabs = tabs.filter((t) => t.id !== id);
    if (newTabs.length === 0) {
      const tab = createTab();
      updateTabs([tab]);
      setActiveId(tab.id);
    } else {
      updateTabs(newTabs);
      if (activeId === id) setActiveId(newTabs[newTabs.length - 1].id);
    }
  }

  const handleSessionCreated = useCallback((tabId, sessionId) => {
    setTabs((prev) => {
      const updated = prev.map((t) => t.id === tabId ? { ...t, sessionId } : t);
      saveTabs(updated);
      return updated;
    });
  }, []);

  return (
    <div className="flex flex-col h-screen bg-gray-950">
      <TabBar
        tabs={tabs}
        activeId={activeId}
        onSelect={setActiveId}
        onNew={handleNew}
        onClose={handleClose}
      />
      <div className="flex-1 overflow-hidden">
        {tabs.map((tab) => (
          <TerminalPane
            key={tab.id}
            sessionId={tab.sessionId}
            isActive={tab.id === activeId}
            onSessionCreated={(sid) => handleSessionCreated(tab.id, sid)}
          />
        ))}
      </div>
    </div>
  );
}
