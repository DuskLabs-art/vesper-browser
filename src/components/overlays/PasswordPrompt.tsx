import React, { useEffect, useState } from 'react';
import { KeyRound, LockKeyhole, X } from 'lucide-react';
import type { PasswordPrompt as PasswordPromptData } from '../../lib/electronBridge';

export const PasswordPrompt: React.FC = () => {
  const [prompt, setPrompt] = useState<PasswordPromptData | null>(null);

  useEffect(() => window.electronAPI?.passwords.onPrompt(setPrompt), []);

  if (!prompt) return null;
  let host = prompt.origin;
  try { host = new URL(prompt.origin).hostname; } catch { /* The main process validates the origin. */ }
  const usernames = prompt.usernames ?? [];
  const finish = (choice: number | null) => {
    window.electronAPI?.passwords.respond(prompt.id, choice);
    setPrompt(null);
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px] animate-entrance" onClick={() => finish(null)}>
    <section
      role="dialog"
      aria-modal="true"
      aria-labelledby="password-prompt-title"
      onClick={event => event.stopPropagation()}
      className="w-[min(420px,calc(100vw-32px))] overflow-hidden rounded-2xl border shadow-2xl"
      style={{ background: 'linear-gradient(145deg, rgba(37, 28, 51, .98), rgba(19, 17, 27, .98))', borderColor: 'rgba(189, 134, 255, .32)', boxShadow: '0 22px 70px rgba(0,0,0,.48), 0 0 30px rgba(139,92,246,.10)' }}
    >
      <div className="flex items-start gap-3 p-4 pb-3">
        <span className="mt-0.5 rounded-xl p-2.5" style={{ color: 'var(--vesper-accent, #bd86ff)', background: 'rgba(189,134,255,.13)' }}>
          {prompt.kind === 'save' ? <LockKeyhole size={19} /> : <KeyRound size={19} />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="password-prompt-title" className="text-sm font-semibold text-white">
            {prompt.kind === 'save' ? 'Save this sign-in?' : 'Fill a saved sign-in?'}
          </h2>
          <p className="mt-1 truncate text-xs" style={{ color: '#b9b1c8' }}>{host}</p>
          {prompt.kind === 'save' && prompt.username && <p className="mt-2 text-xs" style={{ color: '#ddd7e8' }}>Username <span className="font-medium text-white">{prompt.username}</span></p>}
          <p className="mt-2 text-[11px] leading-relaxed" style={{ color: '#9890a6' }}>
            {prompt.kind === 'save'
              ? 'Vesper encrypts saved passwords on this device. You can remove them anytime in Settings → Passwords.'
              : 'Choose whether Vesper should fill the password saved for this site.'}
          </p>
        </div>
        <button type="button" aria-label="Dismiss password prompt" onClick={() => finish(null)} className="rounded-lg p-1.5 text-neutral-400 transition hover:bg-white/10 hover:text-white">
          <X size={16} />
        </button>
      </div>

      {prompt.kind === 'autofill' && usernames.length > 1 && (
        <div className="space-y-1 px-4 pb-2">
          {usernames.slice(0, 5).map((username, index) => (
            <button key={`${username}-${index}`} type="button" onClick={() => finish(index)} className="w-full rounded-lg px-3 py-2 text-left text-xs font-medium text-white transition hover:bg-white/10">
              Fill as {username || 'Saved sign-in'}
            </button>
          ))}
        </div>
      )}

      <div className="flex justify-end gap-2 border-t px-4 py-3" style={{ borderColor: 'rgba(255,255,255,.08)', background: 'rgba(255,255,255,.025)' }}>
        <button type="button" onClick={() => finish(null)} className="rounded-lg px-3 py-2 text-xs font-medium transition hover:bg-white/10" style={{ color: '#c7bfd4' }}>
          Not now
        </button>
        {(prompt.kind === 'save' || usernames.length <= 1) && (
          <button type="button" autoFocus onClick={() => finish(0)} className="rounded-lg px-3.5 py-2 text-xs font-semibold text-white transition hover:brightness-110" style={{ background: 'linear-gradient(135deg, var(--vesper-accent, #bd86ff), #8750d8)', boxShadow: '0 5px 18px rgba(139,92,246,.25)' }}>
            {prompt.kind === 'save' ? 'Save password' : 'Fill sign-in'}
          </button>
        )}
      </div>
    </section>
    </div>
  );
};
