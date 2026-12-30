import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Bookmark, Compass, Download, Keyboard,
  LayoutPanelLeft, Link, PanelTop, Search, Settings2, Sparkles, X,
} from 'lucide-react';

interface ProductTourProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
}

const STEPS = [
  { title: 'Welcome to Vesper', target: '', icon: Sparkles,
    description: 'Take a quick look around. We’ll point out the controls you’ll use most often.',
    tip: 'You can replay this guide from Quick tour in the sidebar.' },
  { title: 'Search and navigate', target: 'address', icon: Search,
    description: 'Enter a search or web address in the top bar. Use the back, forward and reload buttons beside it.',
    tip: 'Ctrl + L focuses the address bar.' },
  { title: 'Open and organize tabs', target: 'new-tab', icon: PanelTop,
    description: 'Use New tab to open a page. Right-click a tab to pin or duplicate it, and drag tabs to reorder them.',
    tip: 'Ctrl + T opens a tab. Ctrl + Shift + T restores a closed tab.' },
  { title: 'Find tabs and workspaces', target: 'workspaces', icon: LayoutPanelLeft,
    description: 'The sidebar header lets you search open tabs or switch and create workspaces for different tasks.',
    tip: 'Ctrl + Shift + A searches tabs across workspaces.' },
  { title: 'Use quick links', target: 'quick-links', icon: Link,
    description: 'Quick links appear on the new tab page. Choose Customize there to add, edit or reorder your links.',
    tip: 'Open a new tab with Ctrl + T to see your quick links.' },
  { title: 'Save and revisit pages', target: 'address', icon: Bookmark,
    description: 'Bookmark the current page with Ctrl + D. Open your bookmarks or browsing history whenever you need them.',
    tip: 'Ctrl + Shift + B opens Bookmarks. Ctrl + H opens History.' },
  { title: 'Track downloads', target: 'downloads', icon: Download,
    description: 'Open Downloads to follow file progress and find your saved files. The folder link opens your download location.',
    tip: 'Ctrl + J opens Downloads.' },
  { title: 'More browsing tools', target: 'tab-list', icon: Compass,
    description: 'Use split view to compare two tabs. Find text on a page or adjust its zoom with the keyboard.',
    tip: 'Ctrl + \\ toggles split view. Ctrl + F finds text. Ctrl + 0 resets zoom.' },
  { title: 'Personalize Vesper', target: 'settings', icon: Settings2,
    description: 'Open Settings → Customize to adjust colors, grain, layout and new tab options. Profiles are also available in Settings.',
    tip: 'Ctrl + , opens Settings. Your appearance choices are saved locally.' },
];

type TargetRect = { left: number; top: number; width: number; height: number };

export const ProductTour: React.FC<ProductTourProps> = ({ isOpen, onClose, onOpenSettings }) => {
  const [step, setStep] = useState(0);
  const [rect, setRect] = useState<TargetRect | null>(null);
  const [cardSize, setCardSize] = useState({ width: 360, height: 280 });
  const cardRef = useRef<HTMLElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const current = STEPS[step];
  const Icon = current.icon;

  const complete = () => {
    localStorage.setItem('vesper_tutorial_seen', '1');
    setStep(0);
    onClose();
  };

  useLayoutEffect(() => {
    if (!isOpen) return;
    const measure = () => {
      const target = current.target ? document.querySelector<HTMLElement>('[data-tour="' + current.target + '"]') : null;
      const bounds = target?.getBoundingClientRect();
      const visible = bounds && bounds.width > 0 && bounds.height > 0 &&
        bounds.right > 0 && bounds.left < window.innerWidth && bounds.bottom > 0 && bounds.top < window.innerHeight;
      setRect(visible ? { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height } : null);
      const card = cardRef.current;
      if (card) setCardSize(previous => {
        const width = card.offsetWidth;
        const height = card.offsetHeight;
        return previous.width === width && previous.height === height ? previous : { width, height };
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (cardRef.current) observer.observe(cardRef.current);
    const target = current.target ? document.querySelector('[data-tour="' + current.target + '"]') : null;
    if (target) observer.observe(target);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [isOpen, current.target]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    nextRef.current?.focus();
    return () => previous?.focus();
  }, [isOpen]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); complete(); }
      else if (event.key === 'ArrowRight') { event.preventDefault(); setStep(value => Math.min(value + 1, STEPS.length - 1)); }
      else if (event.key === 'ArrowLeft') { event.preventDefault(); setStep(value => Math.max(value - 1, 0)); }
      else if (event.key === 'Tab' && cardRef.current) {
        const buttons = Array.from(cardRef.current.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
        if (!buttons.length) return;
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const margin = 16;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const clamp = (value: number, max: number) => Math.max(margin, Math.min(value, Math.max(margin, max)));
  let left = (vw - cardSize.width) / 2;
  let top = (vh - cardSize.height) / 2;
  if (rect) {
    if (rect.left + rect.width + 20 + cardSize.width < vw - margin) {
      left = rect.left + rect.width + 20;
      top = rect.top;
    } else if (rect.top + rect.height + 20 + cardSize.height < vh - margin) {
      left = rect.left;
      top = rect.top + rect.height + 20;
    } else {
      left = rect.left + rect.width - cardSize.width;
      top = rect.top - cardSize.height - 20;
    }
  }
  const last = step === STEPS.length - 1;

  return (
    <div className={'product-tour-layer' + (rect ? ' has-target' : '')} role="dialog" aria-modal="true" aria-labelledby="product-tour-title">
      {rect && <div className="product-tour-spotlight" aria-hidden="true" style={{
        left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8,
      }} />}
      <section ref={cardRef} className="product-tour-card" style={{
        left: clamp(left, vw - cardSize.width - margin),
        top: clamp(top, vh - cardSize.height - margin),
      }}>
        <header className="product-tour-header">
          <span><Sparkles size={15} /> Vesper guide</span>
          <button type="button" onClick={complete} aria-label="Close guide"><X size={17} /></button>
        </header>
        <div className="product-tour-progress" aria-label={'Step ' + (step + 1) + ' of ' + STEPS.length}>
          {STEPS.map((item, index) => <button key={item.title} type="button" onClick={() => setStep(index)}
            className={index <= step ? 'is-complete' : ''} aria-label={'Go to step ' + (index + 1)}
            aria-current={index === step ? 'step' : undefined} />)}
        </div>
        <div className="product-tour-content" key={step}>
          <div className="product-tour-icon"><Icon size={21} /></div>
          <p className="product-tour-count">Step {step + 1} of {STEPS.length}</p>
          <h2 id="product-tour-title">{current.title}</h2>
          <p className="product-tour-description">{current.description}</p>
          <div className="product-tour-tip"><Keyboard size={16} /><span>{current.tip}</span></div>
        </div>
        <footer className="product-tour-footer">
          <button type="button" className="product-tour-skip" onClick={complete}>Skip</button>
          <div>
            {step > 0 && <button type="button" className="product-tour-back" onClick={() => setStep(step - 1)} aria-label="Previous step"><ArrowLeft size={16} /></button>}
            <button ref={nextRef} type="button" className="product-tour-next" onClick={() => {
              if (last) { complete(); onOpenSettings(); }
              else setStep(step + 1);
            }}>{last ? 'Open settings' : 'Next'} <ArrowRight size={16} /></button>
          </div>
        </footer>
      </section>
    </div>
  );
};
