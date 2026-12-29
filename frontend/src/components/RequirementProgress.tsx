import { translate as ui, useLanguage } from '../i18n/locale';
import { translate } from '../i18n/locale';
import { Link } from 'react-router-dom';
import type { RequirementResponse } from '../types/trade';

export function RequirementProgress({ requirement: req }: { requirement: RequirementResponse }) {
  useLanguage();
  // Preserve the full precision of converted demand, including sub-gram tonne equivalents.
  const quantity = (value: string) =>
    (value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value) + ' ' + translate(req.unit);

  return (
    <div className="space-y-1 text-sm text-secondary">
      {req.reviewRequired ? (
        <p className="font-medium text-amber-800">{ui("Check linked deals before making another purchase.")}</p>
      ) : (
        <>
          <p>{ui("Requested total:")} {quantity(req.quantity)}</p>
          <progress aria-label={ui("Demand covered")} className="w-full accent-emerald-700" max={Number(req.quantity)} value={Number(req.completedQuantity)+Number(req.confirmedQuantity)} />
          <p>{ui("Confirmed:")} {quantity(req.confirmedQuantity)} {ui("· Completed:")} {quantity(req.completedQuantity)}</p>
          <p className="font-medium text-ink">
            {Number(req.outstandingQuantity) === 0 ? ui('Demand fully covered · ') + (Number(req.confirmedQuantity)>0?ui('Awaiting completion'):ui('Completed'))
              : (req.status==='CLOSED' || req.eligibility.window==='EXPIRED'?ui('Unmet at present: '):ui('Outstanding: ')) + quantity(req.outstandingQuantity)}
          </p>
        </>
      )}
      {req.pendingOfferIds.map((id, index) => (
        <Link className="block text-forest underline" key={id} to={'/offers/' + id}>
          {ui("View pending negotiation")} {index + 1}
        </Link>
      ))}
    </div>
  );
}
