import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Bookmark, Compass, Download, Keyboard, LockKeyhole, Puzzle, Search, Settings2, Shield, Sparkles, UserRound, X } from 'lucide-react';

interface ProductTourProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
}

const TOUR_STEPS = [
  {
    title: 'Welcome to Vesper',
    eyebrow: 'A quick tour · 1 of 7',
    description: 'Your browser is ready. This tour points out the everyday tools, privacy controls, and personalization options so you can find them when you need them.',
    icon: Sparkles,
    tip: 'You can replay this tour any time from Help in the sidebar.',
  },
  {
    title: 'Search or go anywhere',
    eyebrow: 'Find your way · 2 of 7',
    description: 'Use the address bar at the top for a web address or a search. On a new tab, the large search field and quick links are ready for your most visited sites.',
    icon: Search,
    tip: 'Press Ctrl + L to focus the address bar from anywhere.',
  },
  {
    title: 'Keep work organized',
    eyebrow: 'Tabs & workspaces · 3 of 7',
    description: 'Open a tab with Ctrl + T. Tabs live in the sidebar, where you can switch workspaces to keep different tasks grouped.',
    icon: Compass,
    tip: 'Drag a tab to reorder it. Use Ctrl + Tab to move between tabs.',
  },
  {
    title: 'Save pages for later',
    eyebrow: 'Bookmarks & history · 4 of 7',
    description: 'Bookmark the current page with Ctrl + D. Open Bookmarks from the sidebar menu, or use Ctrl + Shift + B. Your visited pages are in History with Ctrl + H.',
    icon: Bookmark,
    tip: 'Bookmarks and history stay on this device and are separated by browser profile.',
  },
  {
    title: 'Find your downloads',
    eyebrow: 'Downloads · 5 of 7',
    description: 'Choose Downloads near the bottom of the sidebar to see progress, pause or resume a download, and open finished files.',
    icon: Download,
    tip: 'Ctrl + J opens the downloads panel.',
  },
  {
    title: 'Privacy controls are yours',
    eyebrow: 'Privacy & protection · 6 of 7',
    description: 'Vesper Shield blocks many known trackers. In Settings → Data & Privacy you can manage site permissions, clear website data, or clear local history.',
    icon: Shield,
    tip: 'A permission is allowed only for the specific site you choose.',
  },
  {
    title: 'Make Vesper yours',
    eyebrow: 'Profiles, extensions & passkeys · 7 of 7',
    description: 'Settings → Profiles keeps site sign-ins, bookmarks, and tabs separate. Extensions lets you add compatible extensions. Passkeys use your site and device authenticator; Vesper does not store passkey secrets.',
    icon: UserRound,
    tip: 'Passkeys are created by the website and your device, such as Windows Hello or a security key.',
  },
];

export const ProductTour: React.FC<ProductTourProps> = ({ isOpen, onClose, onOpenSettings }) => {
  const [step, setStep] = useState(0);
  const complete = () => {
    localStorage.setItem('vesper_tutorial_seen', '1');
    setStep(0);
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') complete();
      if (event.key === 'ArrowRight') setStep(current => Math.min(current + 1, TOUR_STEPS.length - 1));
      if (event.key === 'ArrowLeft') setStep(current => Math.max(current - 1, 0));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  if (!isOpen) return null;
  const current = TOUR_STEPS[step];
  const Icon = current.icon;

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center px-5 py-8" style={{ background: 'rgba(5,4,10,.70)', backdropFilter: 'blur(14px)' }} role="dialog" aria-modal="true" aria-labelledby="product-tour-title">
      <section className="product-tour-card w-full max-w-[540px] overflow-hidden rounded-[24px]" style={{ color: '#f4effb', background: 'linear-gradient(145deg, rgba(35,27,48,.98), rgba(16,16,23,.98))', border: '1px solid rgba(199,166,255,.24)', boxShadow: '0 32px 100px rgba(0,0,0,.58), 0 0 70px rgba(116,57,185,.14)' }}>
        <header className="flex items-center justify-between px-6 pt-5">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[.16em]" style={{ color: '#b9a1d8' }}><Sparkles className="h-3.5 w-3.5" /> Vesper guide</div>
          <button onClick={complete} className="rounded-lg p-2 transition hover:bg-white/10" aria-label="Close tour"><X className="h-4 w-4" /></button>
        </header>
        <div className="px-7 pb-7 pt-4">
          <div className="mb-6 flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl" style={{ color: '#d4b6ff', background: 'linear-gradient(145deg, rgba(153,95,229,.28), rgba(74,42,107,.22))', border: '1px solid rgba(192,151,255,.27)' }}><Icon className="h-6 w-6" /></div>
            <div><p className="text-[11px] font-semibold uppercase tracking-[.15em]" style={{ color: '#a992c5' }}>{current.eyebrow}</p><h2 id="product-tour-title" className="mt-1 text-[25px] font-semibold tracking-tight">{current.title}</h2></div>
          </div>
          <p className="min-h-[76px] text-[15px] leading-7" style={{ color: '#d1c9dc' }}>{current.description}</p>
          <div className="mt-5 flex items-start gap-3 rounded-xl px-4 py-3.5" style={{ background: 'rgba(132,81,183,.13)', border: '1px solid rgba(172,128,221,.14)' }}>
            {step === 6 ? <Puzzle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: '#c6a1ff' }} /> : step === 5 ? <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0" style={{ color: '#c6a1ff' }} /> : <Keyboard className="mt-0.5 h-4 w-4 shrink-0" style={{ color: '#c6a1ff' }} />}
            <p className="text-[12px] leading-5" style={{ color: '#bcafcc' }}>{current.tip}</p>
          </div>
          <div className="mt-7 flex items-center justify-between">
            <button onClick={complete} className="text-xs transition hover:text-white" style={{ color: '#978aa5' }}>Skip tour</button>
            <div className="flex items-center gap-2" aria-label={`Step ${step + 1} of ${TOUR_STEPS.length}`}>
              {TOUR_STEPS.map((item, index) => <button key={item.title} onClick={() => setStep(index)} aria-label={`Go to step ${index + 1}`} className="h-1.5 rounded-full transition-all" style={{ width: index === step ? 22 : 6, background: index === step ? '#c18cff' : 'rgba(201,180,223,.28)' }} />)}
            </div>
            <div className="flex items-center gap-2">
              {step > 0 && <button onClick={() => setStep(step - 1)} className="flex h-10 w-10 items-center justify-center rounded-xl transition hover:bg-white/10" aria-label="Previous step"><ArrowLeft className="h-4 w-4" /></button>}
              {step === TOUR_STEPS.length - 1 ? <button onClick={() => { complete(); onOpenSettings(); }} className="flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold" style={{ color: '#fff', background: 'linear-gradient(120deg,#9454dd,#713cba)' }}>Explore Settings <Settings2 className="h-4 w-4" /></button> : <button onClick={() => setStep(step + 1)} className="flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold" style={{ color: '#fff', background: 'linear-gradient(120deg,#9454dd,#713cba)' }}>Next <ArrowRight className="h-4 w-4" /></button>}
            </div>
          </div>
          <p className="mt-3 text-right text-[10px]" style={{ color: '#746b80' }}>Use ← → to move · Esc to close</p>
        </div>
      </section>
    </div>
  );
};
