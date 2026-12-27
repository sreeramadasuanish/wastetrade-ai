import { Link } from 'react-router-dom';
import type { RequirementResponse } from '../types/trade';

export function RequirementProgress({ requirement: req }: { requirement: RequirementResponse }) {
  // Preserve the full precision of converted demand, including sub-gram tonne equivalents.
  const quantity = (value: string) =>
    (value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value) + ' ' + req.unit;

  return (
    <div className="space-y-1 text-sm text-secondary">
      {req.reviewRequired ? (
        <p className="font-medium text-amber-800">Check linked deals before making another purchase.</p>
      ) : (
        <>
          <p>Requested total: {quantity(req.quantity)}</p>
          <progress aria-label="Demand covered" className="w-full accent-emerald-700" max={Number(req.quantity)} value={Number(req.completedQuantity)+Number(req.confirmedQuantity)} />
          <p>Confirmed: {quantity(req.confirmedQuantity)} · Completed: {quantity(req.completedQuantity)}</p>
          <p className="font-medium text-ink">
            {Number(req.outstandingQuantity) === 0 ? 'Demand fully covered · ' + (Number(req.confirmedQuantity)>0?'Awaiting completion':'Completed')
              : (req.status==='CLOSED' || req.eligibility.window==='EXPIRED'?'Unmet at present: ':'Outstanding: ') + quantity(req.outstandingQuantity)}
          </p>
        </>
      )}
      {req.pendingOfferIds.map((id, index) => (
        <Link className="block text-forest underline" key={id} to={'/offers/' + id}>
          View pending negotiation {index + 1}
        </Link>
      ))}
    </div>
  );
}
