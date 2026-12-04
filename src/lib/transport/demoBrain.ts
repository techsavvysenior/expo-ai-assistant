import type { ToolProposal } from '../protocol';

export interface DemoReply {
  text: string;
  tool?: ToolProposal['input'];
  /** Simulates a provider outage so the retry UI can be tried without a backend. */
  fail?: boolean;
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** Best-effort due date from phrases like "tomorrow at 9", "friday 3pm", "in 2 hours". */
export function guessDueAt(text: string, now = new Date()): string | null {
  const t = text.toLowerCase();
  const due = new Date(now);
  let matched = false;

  const inHours = /in (\d{1,2}) hours?/.exec(t);
  if (inHours) {
    due.setHours(due.getHours() + Number(inHours[1]), 0, 0, 0);
    return due.toISOString();
  }

  if (t.includes('tomorrow')) {
    due.setDate(due.getDate() + 1);
    matched = true;
  } else {
    const day = WEEKDAYS.findIndex((d) => t.includes(d));
    if (day >= 0) {
      const delta = (day - due.getDay() + 7) % 7 || 7;
      due.setDate(due.getDate() + delta);
      matched = true;
    } else if (t.includes('today') || t.includes('tonight')) {
      matched = true;
    }
  }

  const time = /(?:at\s*)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/.exec(t) ?? /\bat\s*(\d{1,2})(?::(\d{2}))?\b/.exec(t);
  if (time) {
    let hour = Number(time[1]) % 24;
    if (time[3] === 'pm' && hour < 12) hour += 12;
    if (time[3] === 'am' && hour === 12) hour = 0;
    due.setHours(hour, Number(time[2] ?? 0), 0, 0);
    matched = true;
  } else if (matched) {
    due.setHours(t.includes('tonight') ? 20 : 9, 0, 0, 0);
  }

  return matched ? due.toISOString() : null;
}

/** "remind me to call the dentist tomorrow at 9" -> "Call the dentist" */
export function reminderTitle(text: string): string {
  const m = /remind me (?:to |about )?(.+)/i.exec(text);
  const raw = (m?.[1] ?? text)
    .replace(/\b(tomorrow|today|tonight|on \w+day|\w+day|at \d{1,2}(:\d{2})?\s*(am|pm)?|\d{1,2}(:\d{2})?\s*(am|pm)|in \d{1,2} hours?)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s.,!?]+$/, '')
    .trim();
  const title = raw || 'Reminder';
  return title.charAt(0).toUpperCase() + title.slice(1, 120);
}

/** Scripted replies for demo mode. Shapes match what the real model returns. */
export function demoReply(message: string, now = new Date()): DemoReply {
  const t = message.toLowerCase();

  if (t.includes('/error')) {
    return { text: 'Starting a reply that will', fail: true };
  }

  if (/\bremind\b/.test(t)) {
    const title = reminderTitle(message);
    return {
      text: `I can set that up. Here is the reminder I'd create, **${title}**. Tap *Add reminder* to save it, or dismiss it if I got it wrong.`,
      tool: { title, dueAt: guessDueAt(message, now) },
    };
  }

  if (/\b(plan|trip|itinerary|week)\b/.test(t)) {
    return {
      text: [
        '## A simple plan',
        '',
        'Here is a structure that works for most weeks:',
        '',
        '1. **Monday**, set the three outcomes that matter most.',
        '2. **Midweek**, check progress and drop one thing that is not moving.',
        '3. **Friday**, write down what shipped and what carries over.',
        '',
        '> Tip: ask me to *remind you on Friday at 4pm* and I will propose a reminder.',
      ].join('\n'),
    };
  }

  if (/\b(code|swift|kotlin|react|typescript|bug)\b/.test(t)) {
    return {
      text: [
        'Here is a small, safe pattern for cancelling a request when a screen closes:',
        '',
        '```ts',
        'useEffect(() => {',
        '  const controller = new AbortController();',
        '  load({ signal: controller.signal }).catch(ignoreAbort);',
        '  return () => controller.abort();',
        '}, [id]);',
        '```',
        '',
        'The same `AbortController` drives the **Stop** button in this app.',
      ].join('\n'),
    };
  }

  return {
    text: [
      "You're in **demo mode**, so replies come from a local script instead of a model. Everything else is real, including streaming, stop and retry, saved conversations and the daily allowance.",
      '',
      'Try one of these:',
      '- *Remind me to call the dentist tomorrow at 9*',
      '- *Help me plan my week*',
      '- *Show me some TypeScript code*',
      '- Type `/error` to see how a failed reply recovers',
      '',
      'Add your Supabase keys to `.env` to talk to a real model.',
    ].join('\n'),
  };
}

/** Splits text into word-sized chunks so the demo streams like a model. */
export function chunkForStreaming(text: string): string[] {
  return text.match(/\S+\s*|\s+/g) ?? [];
}
