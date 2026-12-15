/* Data prevista de entrega a partir dos dias úteis dos Correios, sem contar fim de semana nem feriado nacional */

const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const FIXED_HOLIDAYS = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];
const DAY = 24 * 60 * 60 * 1000;

/* Sexta-feira Santa do ano (dois dias antes da Páscoa) */
const goodFriday = (year: number): number => {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(year, month - 1, day) - 2 * DAY;
};

const isBusinessDay = (time: number): boolean => {
  const date = new Date(time);
  if (date.getUTCDay() === 0 || date.getUTCDay() === 6) return false;
  return !FIXED_HOLIDAYS.includes(date.toISOString().slice(5, 10)) && time !== goodFriday(date.getUTCFullYear());
};

/* "sexta, 19/12" contando a partir de hoje (dia de Brasília) */
export const deliveryDateLabel = (businessDays: number, from: Date = new Date()): string => {
  // en-CA devolve AAAA-MM-DD
  const today = from.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  let time = Date.parse(`${today}T00:00:00Z`);
  let left = Math.max(1, Math.min(90, Math.round(businessDays) || 1));
  while (left > 0) {
    time += DAY;
    if (isBusinessDay(time)) left -= 1;
  }
  const date = new Date(time);
  return `${WEEKDAYS[date.getUTCDay()]}, ${String(date.getUTCDate()).padStart(2, '0')}/${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
};
