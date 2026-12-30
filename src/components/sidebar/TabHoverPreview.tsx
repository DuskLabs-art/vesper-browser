import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { captureTabPreview } from '../../lib/webviewRegistry';
import { isElectron } from '../../lib/electronBridge';
import { useBrowserStore } from '../../store/browserStore';
import type { Tab } from '../../types/browser';

export function TabHoverPreview({ tab }: { tab: Tab }) {
  const marker = useRef<HTMLSpanElement>(null);
  const reduceMotion = useBrowserStore(s => s.settings.reduceMotion);
  const [preview, setPreview] = useState<{ image: string; x: number; y: number } | null>(null);
  useEffect(() => {
    const row = marker.current?.parentElement;
    if (!row || !isElectron()) return;
    let timer = 0;
    let hovering = false;
    const enter = () => {
      hovering = true;
      timer = window.setTimeout(async () => {
        const image = await captureTabPreview(tab.id);
        const rect = row.getBoundingClientRect();
        if (hovering && image) setPreview({ image, x: rect.right + 8, y: Math.max(8, Math.min(rect.top, window.innerHeight - 180)) });
      }, 650);
    };
    const leave = () => { hovering = false; window.clearTimeout(timer); setPreview(null); };
    row.addEventListener('mouseenter', enter);
    row.addEventListener('mouseleave', leave);
    return () => { leave(); row.removeEventListener('mouseenter', enter); row.removeEventListener('mouseleave', leave); };
  }, [tab.id]);
  return <><span ref={marker} hidden />{preview && createPortal(
    <div data-reduce-motion={reduceMotion ? 'true' : 'false'} className="desktop-tab-preview fixed z-[90] w-64 rounded-xl overflow-hidden border border-white/15 bg-[#211e2b] shadow-2xl pointer-events-none"
      style={{ left: preview.x, top: preview.y }}>
      <img src={preview.image} alt="" className="w-full h-32 object-cover object-top" />
      <div className="p-2 text-xs text-zinc-200 truncate">{tab.title}</div>
    </div>, document.body)}</>;
}
