import { useEffect, useState } from 'react';
import { Camera, MapPin, Mic, Bell, Clipboard, ShieldCheck } from 'lucide-react';
import type { SitePermissionRequest } from '../../lib/electronBridge';
import { useBrowserStore } from '../../store/browserStore';
import { isElectron } from '../../lib/electronBridge';

const labels = {
  camera: { label: 'use your camera', Icon: Camera },
  microphone: { label: 'use your microphone', Icon: Mic },
  notifications: { label: 'send notifications', Icon: Bell },
  geolocation: { label: 'access your location', Icon: MapPin },
  'clipboard-sanitized-write': { label: 'copy to your clipboard', Icon: Clipboard },
} as const;

export function SitePermissionPrompt() {
  const reduceMotion = useBrowserStore(s => s.settings.reduceMotion);
  const [request, setRequest] = useState<SitePermissionRequest | null>(null);
  const [queue, setQueue] = useState<SitePermissionRequest[]>([]);
  useEffect(() => {
    if (!isElectron()) return;
    return window.electronAPI!.permissions.onRequest(next => {
      setQueue(items => [...items, next]);
    });
  }, []);
  useEffect(() => {
    if (!request && queue.length) {
      setRequest(queue[0]);
      setQueue(items => items.slice(1));
    }
  }, [request, queue]);
  if (!request) return null;
  const answer = (allow: boolean, remember = false) => {
    window.electronAPI!.permissions.respond(request.id, allow, remember);
    setRequest(null);
  };
  const items = request.permissions.map(permission => ({ permission, ...labels[permission] }));
  return <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/55 p-5"
    onMouseDown={() => answer(false)} data-reduce-motion={reduceMotion ? 'true' : 'false'}>
    <section role="dialog" aria-modal="true" aria-labelledby="site-permission-title"
      className="site-permission-card w-full max-w-md rounded-2xl border border-white/15 bg-[#211e2b] p-5 text-zinc-100 shadow-2xl"
      onMouseDown={event => event.stopPropagation()}>
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-500/15 text-purple-300"><ShieldCheck size={20} /></span>
        <div className="min-w-0"><p className="text-xs text-zinc-400">Site permission</p><h2 id="site-permission-title" className="truncate font-semibold">{request.origin}</h2></div>
      </div>
      <p className="mb-3 text-sm">This website wants to:</p>
      <ul className="mb-5 space-y-2">
        {items.map(({ permission, label, Icon }) => <li key={permission} className="flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2 text-sm"><Icon size={16} className="text-purple-300" />{label}</li>)}
      </ul>
      <p className="mb-4 text-xs text-zinc-400">You can change this later in Settings → Data &amp; Privacy.</p>
      <div className="grid grid-cols-3 gap-2">
        <button className="rounded-lg bg-white/10 px-3 py-2 text-sm hover:bg-white/15" onClick={() => answer(false)}>Block</button>
        <button className="rounded-lg bg-purple-500/20 px-3 py-2 text-sm text-purple-200 hover:bg-purple-500/30" onClick={() => answer(true)}>Allow once</button>
        <button className="rounded-lg bg-purple-600 px-3 py-2 text-sm font-semibold hover:bg-purple-500" onClick={() => answer(true, true)}>Always allow</button>
      </div>
    </section>
  </div>;
}
