import { useMemo, useState } from 'preact/hooks';
import { useData, useServices, useT } from '../app/context';
import { BrandMark } from '../ui/Brand';

export function Keypad({ value, onChange, onSubmit, maxLength = 4, masked = false }: {
  value: string; onChange(value: string): void; onSubmit(): void; maxLength?: number; masked?: boolean;
}) {
  const press = (digit: string) => value.length < maxLength && onChange(value + digit);
  return (
    <div class="keypad-wrap">
      <output class="keypad-display" dir="ltr">{(masked ? value.replace(/./g, '•') : value) || '\u00A0'}</output>
      <div class="keypad" dir="ltr">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(digit => (
          <button key={digit} type="button" onClick={() => press(digit)}>{digit}</button>
        ))}
        <button type="button" onClick={() => onChange(value.slice(0, -1))} aria-label="⌫">⌫</button>
        <button type="button" onClick={() => press('0')}>0</button>
        <button type="button" class="primary" onClick={onSubmit} aria-label="OK">✓</button>
      </div>
    </div>
  );
}

/** Keeps young children out of the parent area: a PIN if set, otherwise a multiplication. */
export function ParentGate({ onPass, onCancel }: { onPass(): void; onCancel(): void }) {
  const data = useData();
  const t = useT();
  const { random } = useServices();
  const pin = data.parent?.pin ?? null;
  const [value, setValue] = useState('');
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const question = useMemo(() => ({ a: 3 + Math.floor(random() * 7), b: 3 + Math.floor(random() * 7) }), [attempt]);

  const submit = () => {
    const ok = pin ? value === pin : Number(value) === question.a * question.b;
    if (ok) {
      onPass();
      return;
    }
    setError(true);
    setValue('');
    if (!pin) setAttempt(attempt + 1);
  };

  return (
    <main class="screen parent-gate">
      <header class="topbar site-header">
        <button type="button" class="icon-button" onClick={onCancel} aria-label={t('back')}><span aria-hidden="true">🏠</span></button>
        <h1 class="brand-heading"><BrandMark subtitle={t('parentSpace')} /></h1>
      </header>
      <section class="card narrow">
        <p class="gate-question">{pin ? t('gatePin') : t('gateMath', question)}</p>
        <Keypad value={value} onChange={next => { setValue(next); setError(false); }} onSubmit={submit} maxLength={pin ? 4 : 3} masked={!!pin} />
        {error && <p class="error" role="alert">{t('gateWrong')}</p>}
      </section>
    </main>
  );
}
