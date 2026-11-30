import { useRef, useState } from 'react';

export function useAction(handle) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);
  async function run(value) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      await handle(value);
    } catch (cause) {
      setError(cause.message || 'Попробуйте ещё раз.');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { busy, error, run };
}
