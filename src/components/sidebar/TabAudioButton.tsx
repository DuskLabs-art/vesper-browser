import { Volume2, VolumeX } from 'lucide-react';
import type { Tab } from '../../types/browser';
import { useBrowserStore } from '../../store/browserStore';

export function TabAudioButton({ tab }: { tab: Tab }) {
  const toggleMute = useBrowserStore(s => s.toggleMute);
  if (!tab.isAudible && !tab.isMuted) return null;
  const label = tab.isMuted ? 'Unmute tab' : 'Mute tab';
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={tab.isMuted}
      className="p-1 rounded-md text-purple-300 hover:text-white hover:bg-white/10"
      onClick={event => { event.stopPropagation(); toggleMute(tab.id); }}>
      {tab.isMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
    </button>
  );
}
