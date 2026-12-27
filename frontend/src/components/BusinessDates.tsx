import { businessDay } from '../services/api';
import { FormField, fieldInputClass } from './FormField';

export function marketToday() {
  return businessDay ?? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

function display(date: string) {
  const [year, month, day] = date.split('-');
  return day + ' ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(month)-1] + ' ' + year;
}

export function DateRange({ start, end, eligibility, demand = false }: {
  eligibility?: import('../types/trade').Eligibility; start?: string | null; end?: string | null; demand?: boolean;
}) {
  return <p className="text-sm text-secondary">
    {demand ? 'Required' : 'Availability'} · {start ? display(start) : 'No start limit'} – {end ? display(end) : demand ? 'No deadline' : 'No expiry'}
    {eligibility && ['UPCOMING','EXPIRED'].includes(eligibility.window) && <span> · {eligibility.window==='EXPIRED'?'Expired':'Upcoming'}</span>}
    {eligibility?.reason && <span className="block font-medium">{eligibility.reason}</span>}
  </p>;
}

export function DateFields({ start, end, demand = false, required, error, change }: {
  start: string; end: string; demand?: boolean; required: boolean; error?: string;
  change: (start: string, end: string) => void;
}) {
  const from = demand ? 'Required from' : 'Available from';
  const until = demand ? 'Required by' : 'Available until';
  return <fieldset className="col-span-full min-w-0 space-y-2">
    <legend className="text-sm font-semibold text-ink">{demand ? 'Requirement dates' : 'Availability dates'}</legend>
    <p id="date-hint" className="text-xs text-secondary">India time (IST). Both dates are included. Leave the end blank for ongoing {demand ? 'demand' : 'supply'}.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <FormField id="window-start" label={from} required={required}>
        <input className={fieldInputClass} id="window-start" type="date" required={required} value={start}
          aria-describedby="date-hint date-error" aria-invalid={Boolean(error && !start)}
          onChange={e => change(e.target.value, end)} />
      </FormField>
      <FormField id="window-end" label={until + ' (optional)'}>
        <input className={fieldInputClass} id="window-end" type="date" min={start || undefined} value={end}
          aria-describedby="date-hint date-error" aria-invalid={Boolean(error && start)}
          onChange={e => change(start, e.target.value)} />
      </FormField>
    </div>
    <p id="date-error" role="alert" className="text-sm text-error">{error}</p>
    {end && <button type="button" className="min-h-11 text-sm text-forest underline" onClick={() => change(start,'')}>Clear end date</button>}
  </fieldset>;
}
