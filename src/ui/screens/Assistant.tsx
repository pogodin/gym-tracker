// AI assistant panel: type a change, it applies at once (AI-2); undo and reset (AI-8).
import { useState } from 'react';
import { useAction } from '../../features/data';
import { applyAssistantOps, askAssistant, resetToDefault, undoLastChange, useAssistantStore } from '../../features/assistant';
import { useLayout } from '../../features/data';
import { Sheet } from '../kit/Sheet';
import { Icon } from '../kit/Icon';
import { tid } from '../kit/tid';
import type { CommonProps } from '../layout/blocks';
import { iconShape, textColor } from '../kit/blockStyle';

export function AssistantButton({ screen, props = {} }: { screen: string; props?: CommonProps }) {
  const setOpen = useAssistantStore((s) => s.setOpen);
  return (
    <button {...tid('assistant-open')} aria-label="Change the interface with AI" onClick={() => setOpen(true, screen)}
      className={`${iconShape(props)} p-2 ${textColor(props.color ?? 'purple')} active:bg-purple-50 dark:active:bg-purple-900/30`}>
      <Icon name="sparkles" className="h-6 w-6" />
    </button>
  );
}

export function AssistantPanel() {
  const { open, screen, lines, setOpen, add } = useAssistantStore();
  const layout = useLayout();
  const run = useAction();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setText('');
    add({ from: 'user', text: t });
    setBusy(true);
    const answer = await askAssistant(t, screen, layout);
    setBusy(false);
    if (answer.kind === 'apply') {
      const ok = await run((ctx) => applyAssistantOps(ctx, answer.ops, answer.requestId));
      add({ from: 'assistant', text: ok ? answer.summary : 'Sorry, that change did not pass the safety checks, so nothing changed.' });
    } else if (answer.kind === 'cannot') {
      if (answer.partialOps?.length) await run((ctx) => applyAssistantOps(ctx, answer.partialOps!, answer.requestId));
      add({ from: 'assistant', text: answer.summary });
    } else if (answer.kind === 'limit') {
      add({ from: 'assistant', text: `You have used today's 20 requests. The assistant is available again ${new Date(answer.retryAt).toLocaleString('en-US', { weekday: 'long', hour: 'numeric', minute: '2-digit' })}.` });
    } else {
      add({ from: 'assistant', text: answer.message });
    }
  };

  const lastAssistant = lines.map((l, i) => (l.from === 'assistant' ? i : -1)).filter((i) => i >= 0).pop();

  return (
    <Sheet open={open} onClose={() => setOpen(false)} title="Change the interface" testId="assistant">
      <p className="mb-3 text-sm text-gray-500">Tell me how you want this screen to look, for example “remove the rest timer” or “make the finish button round”. I never change your workouts.</p>
      <div className="mb-3 max-h-64 space-y-2 overflow-y-auto">
        {lines.map((l, i) => (
          <div key={i} {...(i === lastAssistant ? tid('assistant-reply') : {})}
            className={`rounded-xl px-3 py-2 text-sm ${l.from === 'user' ? 'ml-8 bg-accent-600 text-white' : 'mr-8 bg-gray-100 dark:bg-gray-800'}`}>
            {l.text}
          </div>
        ))}
        {busy && <div className="mr-8 rounded-xl bg-gray-100 px-3 py-2 text-sm text-gray-500 dark:bg-gray-800">Thinking…</div>}
      </div>
      <div className="flex gap-2">
        <input {...tid('assistant-input')} value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a change…"
          onKeyDown={(e) => { if (e.key === 'Enter') void send(); }}
          className="min-w-0 flex-1 rounded-xl bg-gray-100 px-3 py-3 focus:outline-none focus:ring-2 focus:ring-purple-500 dark:bg-gray-800" />
        <button {...tid('assistant-send')} disabled={busy} onClick={() => void send()} className="rounded-xl bg-purple-600 px-4 font-semibold text-white disabled:opacity-50">Send</button>
      </div>
      <div className="mt-3 flex gap-2 text-sm">
        <button {...tid('layout-undo')} className="flex-1 rounded-xl bg-gray-100 py-2 dark:bg-gray-800"
          onClick={async () => { const v = await run(undoLastChange); add({ from: 'assistant', text: v ? 'Undone.' : 'Nothing to undo.' }); }}>
          Undo last change
        </button>
        <button {...tid('layout-reset')} className="flex-1 rounded-xl bg-gray-100 py-2 dark:bg-gray-800"
          onClick={async () => { await run(resetToDefault); add({ from: 'assistant', text: 'Back to the default layout.' }); }}>
          Reset layout
        </button>
      </div>
    </Sheet>
  );
}
