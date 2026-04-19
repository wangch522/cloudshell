export default function TabBar({ tabs, activeId, onSelect, onNew, onClose }) {
  return (
    <div className="flex items-center bg-gray-900 border-b border-gray-700 px-2 h-9 gap-1 overflow-x-auto">
      {tabs.map((tab) => (
        <div
          key={tab.id}
          onClick={() => onSelect(tab.id)}
          className={`flex items-center gap-2 px-3 py-1 rounded-t font-mono text-sm cursor-pointer select-none whitespace-nowrap
            ${tab.id === activeId
              ? 'bg-gray-800 text-green-400 border border-gray-600 border-b-gray-800'
              : 'text-gray-400 hover:text-gray-200'
            }`}
        >
          <span>{tab.title}</span>
          <button
            onClick={(e) => { e.stopPropagation(); onClose(tab.id); }}
            className="text-gray-500 hover:text-red-400 leading-none"
          >
            ×
          </button>
        </div>
      ))}
      <button
        onClick={onNew}
        className="text-gray-400 hover:text-green-400 px-2 font-mono text-lg leading-none"
        title="New terminal"
      >
        +
      </button>
    </div>
  );
}
