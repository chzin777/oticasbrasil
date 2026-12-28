import { useEffect, useState } from 'react';

/* Valor que só muda depois de uma pausa (busca: filtra quando a pessoa para de digitar). Campo limpo vale na hora. */
export const useDebounced = (value: string, delay = 200): string => {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), value.trim() ? delay : 0);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return value.trim() ? settled : '';
};
