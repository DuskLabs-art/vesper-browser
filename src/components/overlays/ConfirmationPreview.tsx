import { useState } from 'react';
import { ConfirmationPopover } from './ConfirmationPopover';

export function ConfirmationPreview() {
  const [open, setOpen] = useState(true);
  const [status, setStatus] = useState('');
  return (
    <main className="min-h-screen bg-[#191720] p-8 text-neutral-100">
      <h1 className="text-lg font-semibold">Confirmation preview</h1>
      <p className="mt-2 text-sm text-neutral-400">Visual preview only.</p>
      <button type="button" onClick={() => { setStatus(''); setOpen(true); }} className="mt-4 rounded-lg bg-purple-500 px-4 py-2 text-sm">Show popup</button>
      <p role="status" className="mt-3 text-sm text-neutral-300">{status}</p>
      {open && <ConfirmationPopover
        title="Save changes?"
        description="Would you like to save these changes for later?"
        onConfirm={() => { setOpen(false); setStatus('Save selected.'); }}
        onDismiss={() => { setOpen(false); setStatus('Dismissed.'); }}
      />}
    </main>
  );
}
