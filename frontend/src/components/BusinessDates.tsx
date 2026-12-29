import { translate as ui, useLanguage } from '../i18n/locale';
import { businessDay } from '../services/api';
import { FormField, fieldInputClass } from './FormField';

export function marketToday() {
  return businessDay ?? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

function display(date: string) {
  return new Intl.DateTimeFormat(document.documentElement.lang+'-IN', {
    day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'
  }).format(new Date(date+'T00:00:00Z'));
}

export function DateRange({ start, end, eligibility, demand = false, detail = false }: {
  eligibility?: import('../types/trade').Eligibility; start?: string | null; end?: string | null; demand?: boolean; detail?:boolean;
}) {
  useLanguage();
  const future=eligibility?.window==='UPCOMING';
  const expired=eligibility?.window==='EXPIRED';
  const from=demand?'Required from':'Available from';
  const until=demand?'Required by':'Available until';
  const unrestricted=eligibility?.eligible && eligibility.window==='CURRENT';
  return <div className="text-sm text-secondary">
    {expired ? <span className="font-medium text-amber-800">{demand?ui('Deadline passed'):ui('Availability expired')}</span>
      : future && start && eligibility?.reason?.includes(' starts on ') ? <span>{ui(from)} {display(start)}</span>
      : unrestricted ? end ? <span>{ui(until)} {display(end)}</span>
        : <span>{demand?ui('Required now · No deadline'):ui('Available now · No expiry')}</span>
      : eligibility?.reason && <span className="font-medium">{ui(eligibility.reason)}</span>}
    {(detail || !eligibility || eligibility.window==='UNASSESSED') && <p className="text-xs">
      {demand ? ui('Required') : ui('Availability')} · {start ? display(start) : ui('No start limit')} – {end ? display(end) : demand ? ui('No deadline') : ui('No expiry')}
    </p>}
  </div>;
}

export function DateFields({ start, end, demand = false, required, error, change }: {
  start: string; end: string; demand?: boolean; required: boolean; error?: string;
  change: (start: string, end: string) => void;
}) {
  useLanguage();
  const from = demand ? 'Required from' : 'Available from';
  const until = demand ? 'Required by' : 'Available until';
  return <fieldset className="col-span-full min-w-0 space-y-2">
    <legend className="text-sm font-semibold text-ink">{demand ? ui('Requirement dates') : ui('Availability dates')}</legend>
    <p id="date-hint" className="text-xs text-secondary">{ui("India time (IST). Both dates are included. Leave the end blank for ongoing")} {demand ? ui('demand') : ui('supply')}.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <FormField id="window-start" label={from} required={required}>
        <input className={fieldInputClass} id="window-start" type="date" required={required} value={start}
          aria-describedby="date-hint date-error" aria-invalid={Boolean(error && !start)}
          onChange={e => change(e.target.value, end)} />
      </FormField>
      <FormField id="window-end" label={ui(until) + ui(' (optional)')}>
        <input className={fieldInputClass} id="window-end" type="date" min={start || undefined} value={end}
          aria-describedby="date-hint date-error" aria-invalid={Boolean(error && start)}
          onChange={e => change(start, e.target.value)} />
      </FormField>
    </div>
    <p id="date-error" role="alert" className="text-sm text-error">{ui(error)}</p>
    {end && <button type="button" className="min-h-11 text-sm text-forest underline" onClick={() => change(start,'')}>{ui("Clear end date")}</button>}
  </fieldset>;
}
