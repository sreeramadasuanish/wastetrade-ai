const dev = import.meta.env.DEV;
const requestLive = dev && (import.meta.env.VITE_LIVE_EVALUATION ?? 'true') === 'true';
const requestCalendar = dev && (import.meta.env.VITE_CALENDAR_EVALUATION ?? 'true') === 'true';

// The API controls eligibility. Vite flags configure the development UI only.
export function evaluation(header?: unknown) {
  const flags = typeof header === 'string' ? header.split(',').map(s=>s.trim()) : [];
  const serverLive = flags.includes('live=true');
  const enforced = flags.includes('calendar=true');
  const live = requestLive && serverLive;
  const calendar = live && requestCalendar && enforced;
  const mismatch = dev && (requestLive!==serverLive || requestCalendar!==enforced ||
    (requestCalendar && !calendar));
  return {live,calendar,enforced,mismatch};
}
