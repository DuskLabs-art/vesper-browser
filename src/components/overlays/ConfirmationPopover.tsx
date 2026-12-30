import { useEffect, useId, useRef } from 'react';
import { Check, X } from 'lucide-react';

interface ConfirmationPopoverProps {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onDismiss: () => void;
}

export function ConfirmationPopover({
  title, description, confirmLabel = 'Save', cancelLabel = 'Not now',
  onConfirm, onDismiss,
}: ConfirmationPopoverProps) {
  const headingId = useId();
  const descriptionId = useId();
  const dialog = useRef<HTMLElement>(null);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        dismissRef.current();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previous?.focus();
    };
  }, []);

  return (
    <section
      ref={dialog}
      role="dialog"
      aria-labelledby={headingId}
      aria-describedby={descriptionId}
      tabIndex={-1}
      className="fixed right-4 top-14 z-50 w-[min(340px,calc(100vw-2rem))] rounded-2xl border border-white/15 bg-[#24212e] p-4 text-neutral-100 shadow-2xl outline-none animate-entrance"
    >
      <div className="flex items-start gap-3">
        <span className="rounded-xl bg-purple-500/20 p-2 text-purple-300"><Check size={19} /></span>
        <div className="min-w-0 flex-1">
          <h2 id={headingId} className="text-sm font-semibold">{title}</h2>
          <p id={descriptionId} className="mt-1 text-xs leading-relaxed text-neutral-300">{description}</p>
        </div>
        <button type="button" onClick={onDismiss} aria-label="Close" className="rounded-lg p-1 text-neutral-400 hover:bg-white/10 hover:text-white"><X size={16} /></button>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={onDismiss} className="rounded-lg px-3 py-1.5 text-xs text-neutral-300 hover:bg-white/10">{cancelLabel}</button>
        <button type="button" onClick={onConfirm} className="rounded-lg bg-purple-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-400">{confirmLabel}</button>
      </div>
    </section>
  );
}
