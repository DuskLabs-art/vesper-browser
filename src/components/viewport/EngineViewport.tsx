import React, { useRef, useState, useCallback, useEffect } from 'react';
import { useBrowserStore } from '../../store/browserStore';
import { WebviewPane } from './WebviewPane';
import { X } from 'lucide-react';
import { NativeViewportSuspended } from '../../lib/rustShell';

export const EngineViewport: React.FC<{ suspended?: boolean }> = ({ suspended = false }) => {
  const {
    tabs,
    activeTabId,
    splitTabId,
    splitRatio,
    setSplitRatio,
    activePane,
    setActivePane,
    toggleSplitView,
  } = useBrowserStore();

  const containerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const leftTab = tabs.find((t) => t.id === activeTabId);
  const rightTab = splitTabId ? tabs.find((t) => t.id === splitTabId) : null;

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!isDragging || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      setSplitRatio((e.clientX - rect.left) / rect.width);
    },
    [isDragging, setSplitRatio]
  );

  const handleMouseUp = useCallback(() => setIsDragging(false), []);

  useEffect(() => {
    if (!isDragging) return;
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, handleMouseMove, handleMouseUp]);

  if (!leftTab) {
    return (
      <div className="w-full h-full flex items-center justify-center" style={{ backgroundColor: '#1c1d22', color: '#6e6880', fontFamily: 'monospace', fontSize: 12 }}>
        No active tab
      </div>
    );
  }

  return (
    <NativeViewportSuspended.Provider value={suspended || isDragging}><div
      ref={containerRef}
      className={`w-full h-full flex relative overflow-hidden ${isDragging ? 'cursor-col-resize select-none' : ''}`}
      style={{ backgroundColor: '#1c1d22' }}
    >
      {rightTab && (
          <div
            onMouseDown={(e) => { e.preventDefault(); setIsDragging(true); }}
            className="w-2.5 h-full absolute z-20 flex items-center justify-center cursor-col-resize group"
            style={{ left: `calc(${splitRatio * 100}% - 5px)`, backgroundColor: '#131316', borderLeft: '1px solid #27272a', borderRight: '1px solid #27272a' }}
          >
            <div className="w-1 h-8 rounded-full bg-zinc-600 group-hover:bg-purple-400" />
            <button
              onClick={(e) => { e.stopPropagation(); toggleSplitView(); }}
              title="Exit Split View (Ctrl+\\)"
              className="absolute top-1 opacity-0 group-hover:opacity-100 p-1 rounded-full bg-zinc-800 text-zinc-300 hover:text-white hover:bg-rose-600"
            >
              <X className="w-2.5 h-2.5" />
            </button>
          </div>
      )}

      {/* Keep each tab under the same parent and key when its visibility changes. */}
      {tabs.filter(tab => !tab.deferred || tab.id === activeTabId || tab.id === splitTabId).map((tab) => {
        const isLeft = tab.id === activeTabId;
        const isRight = !!rightTab && tab.id === rightTab.id;
        const hidden = !isLeft && !isRight;
        return (
        <div
          key={`${tab.id}:${tab.url.startsWith('vesper://') ? 'i' : 'w'}`}
          className="overflow-hidden"
          style={{
            position: 'absolute',
            left: isRight ? `calc(${splitRatio * 100}% + 5px)` : 0,
            top: 0,
            width: rightTab && isLeft ? `calc(${splitRatio * 100}% - 5px)` : isRight ? `calc(${(1 - splitRatio) * 100}% - 5px)` : '100%',
            height: '100%',
            visibility: hidden ? 'hidden' : 'visible',
            pointerEvents: hidden ? 'none' : undefined,
          }}
          onClick={() => { if (!hidden) setActivePane(isRight ? 'right' : 'left'); }}
        >
          <WebviewPane tab={tab} paneType={isRight ? 'right' : 'left'} isActivePane={!hidden && (isRight ? activePane === 'right' : !rightTab || activePane === 'left')} hidden={hidden} />
        </div>
      );})}
    </div></NativeViewportSuspended.Provider>
  );
};
