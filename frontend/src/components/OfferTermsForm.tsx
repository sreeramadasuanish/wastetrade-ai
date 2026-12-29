import { translate as ui, useLanguage } from '../i18n/locale';
import { useDecision } from '../context/DecisionDialog';
import {isAxiosError} from 'axios';
import {ConfirmDialog} from './ConfirmDialog';
import {NegotiationPanel, type AppliedTerms, type AssistantContext} from './NegotiationPanel';
import {verifyPreview} from '../services/offerService';
import {extractErrorMessage,getStoredToken} from '../services/api';
import {observe} from '../services/live';
import {useDraftGuard} from '../services/viewLifecycle';
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from './Button';
import { FormField, fieldInputClass } from './FormField';
import { InlineAlert } from './InlineAlert';
import type { MaterialUnit } from '../types/api';


// Compare decimal strings at inventory precision without floating-point rounding.
function thousandths(value: string) {
  if (!/^\d{1,15}(?:\.\d{1,3})?$/.test(value.trim())) return null;
  const [whole, fraction = ''] = value.trim().split('.');
  return BigInt(whole + fraction.padEnd(3, '0'));
}

export interface OfferTermsFormProps {
  assistant?: AssistantContext;
  unit: MaterialUnit;
  maxQuantity: string;
  disabled?: boolean;
  initialQuantity?: string;
  initialPrice?: string;
  submitLabel: string;
  isLoading?: boolean;
  error?: string | null;
  fieldErrors?: Record<string, string>;
  onSubmit: (values: { quantity: string; pricePerUnit: string }, markSaved: (path:string) => void) => void | Promise<void>;
  onCancel?: () => void;
}

export function OfferTermsForm({
  unit,
  assistant,
  maxQuantity,
  disabled = false,
  initialQuantity = '',
  initialPrice = '',
  submitLabel,
  isLoading = false,
  error = null,
  fieldErrors = {},
  onSubmit,
  onCancel,
}: OfferTermsFormProps) {
  useLanguage();
  const [quantity, setQuantity] = useState(initialQuantity);
  const [pricePerUnit, setPricePerUnit] = useState(initialPrice);
  const baseline = useRef({quantity:initialQuantity, price:initialPrice}).current;
  const dirty = quantity.trim() !== baseline.quantity.trim() || pricePerUnit.trim() !== baseline.price.trim();
  const ask = useDecision();
  const markSaved = useDraftGuard(dirty);
  const [applied,setApplied]=useState<AppliedTerms>();
  const [confirm,setConfirm]=useState(false);
  const [checking,setChecking]=useState(false);
  const [reviewError,setReviewError]=useState('');
  const validation=useRef<AbortController|null>(null);
  const stale=!!applied && (applied.version!==assistant?.version || disabled);
  useLayoutEffect(()=>{
    setConfirm(false);
    setChecking(false);
    const off=observe(h=>{
      if(h?.type==='MARKET_DAY' && applied) {
        validation.current?.abort();
        setConfirm(false);
        setChecking(false);
        setApplied({...applied,version:''});
      }
    });
    return ()=>{off();validation.current?.abort();validation.current=null;};
  },[assistant?.version,disabled,applied,quantity,pricePerUnit]);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});

  const limit = thousandths(maxQuantity);
  const amount = thousandths(quantity);
  const exceeds = limit === null || (amount !== null && amount > limit);
  const priceNum = Number(pricePerUnit);
  const [whole, fraction=''] = pricePerUnit.trim().split('.');
  const paise = /^\d{1,16}(?:\.\d{1,2})?$/.test(pricePerUnit.trim()) ? BigInt(whole+fraction.padEnd(2,'0')) : 0n;
  const cents = amount && paise>0n ? (amount*paise+500n)/1000n : null;
  const estimatedTotal = cents===null ? null : '₹'+(cents/100n).toLocaleString('en-IN')+'.'+String(cents%100n).padStart(2,'0');

  async function confirmSend() {
    if (!applied || !assistant || stale || validation.current || isLoading) return;
    const controller=new AbortController();
    const token=getStoredToken();
    validation.current=controller;
    setChecking(true);
    setReviewError('');
    try {
      await verifyPreview(applied.request,applied.snapshot,false,controller.signal);
      if (controller.signal.aborted || token!==getStoredToken())return;
      setConfirm(false);
      await onSubmit({quantity:quantity.trim(),pricePerUnit:pricePerUnit.trim()}, markSaved);
    } catch(err) {
      if (controller.signal.aborted || token!==getStoredToken())return;
      setConfirm(false);
      setReviewError(extractErrorMessage(err));
      if (isAxiosError(err) && [403,404,409].includes(err.response?.status||0)) {
        setApplied({...applied,version:''});
        void assistant.refresh();
      }
    } finally {
      if (validation.current===controller) {validation.current=null;setChecking(false);}
    }
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isLoading || checking || disabled || stale || exceeds) return;
    const errors: Record<string, string> = {};
    if (amount === null || amount <= 0n) {
      errors.quantity = 'Enter a positive quantity with up to three decimal places.';
    }
    if (!paise || priceNum <= 0) {
      errors.pricePerUnit = 'Enter a positive price with up to two decimal places.';
    }
    setLocalErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }
    if(applied){setConfirm(true);return;}
    await onSubmit({
      quantity: quantity.trim(),
      pricePerUnit: pricePerUnit.trim(),
    }, markSaved);
  };

  const mergedErrors = { ...localErrors, ...fieldErrors };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <p className="text-sm text-secondary">{ui("Maximum quantity:")} {maxQuantity} {ui(unit)}</p>
      {exceeds && <InlineAlert tone="warning">{ui("Reduce the quantity to the current maximum.")}</InlineAlert>}
      {error && <InlineAlert tone="error">{ui(error)}</InlineAlert>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField
          id="offer-quantity"
          label={`${ui("Quantity")} (${ui(unit)})`}
          required
          error={mergedErrors.quantity}
        >
          <input
            id="offer-quantity"
            disabled={isLoading}
            type="text"
            inputMode="decimal"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            aria-invalid={Boolean(mergedErrors.quantity)}
            placeholder={ui("e.g. 500")}
            className={fieldInputClass}
          />
        </FormField>

        <FormField
          id="offer-price"
          label={`${ui("Price per")} ${ui(unit)} (INR)`}
          required
          error={mergedErrors.pricePerUnit}
        >
          <input
            id="offer-price"
            disabled={isLoading}
            type="text"
            inputMode="decimal"
            value={pricePerUnit}
            onChange={(e) => setPricePerUnit(e.target.value)}
            aria-invalid={Boolean(mergedErrors.pricePerUnit)}
            placeholder={ui("e.g. 180.00")}
            className={fieldInputClass}
          />
        </FormField>
      </div>

      {estimatedTotal !== null && (
        <p className="text-sm text-secondary">
          {ui("Estimated total:")}{' '}
          <strong className="font-semibold text-forest">{estimatedTotal}</strong>
        </p>
      )}

      {assistant && !disabled && !isLoading && <NegotiationPanel context={assistant} draft={{quantity,pricePerUnit}}
        apply={(terms,source)=>{
          setLocalErrors({});setReviewError('');
          setQuantity(terms.quantity);setPricePerUnit(terms.pricePerUnit);setApplied(source);
        }}/>}
      {applied && <div className="space-y-1 text-sm" role="status">
        <p>{stale?ui('Conditions changed. Review your draft manually or request a fresh suggestion.'):ui('Suggestion applied. Review or edit the draft before sending.')}</p>
        {reviewError && <p className="text-error">{ui(reviewError)}</p>}
        <Button variant="ghost" disabled={checking || isLoading} onClick={()=>{setApplied(undefined);setReviewError('');}}>{ui("Keep terms and continue manually")}</Button>
      </div>}
      <ConfirmDialog open={confirm && !stale} title={ui("Send these terms?")}
        description={quantity+' '+ui(unit)+ui(' at INR ')+pricePerUnit+ui(' per ')+ui(unit)+ui('. Estimated total ')+estimatedTotal+'.'}
        confirmLabel={ui("Confirm and send")} onCancel={()=>setConfirm(false)} onConfirm={confirmSend} isLoading={checking || isLoading}/>
      <div className="flex flex-wrap justify-end gap-2">
        {onCancel && (
          <Button variant="secondary" onClick={async () => {
            if (!dirty || await ask({title:'Discard unsaved offer terms?',message:'Nothing will be submitted.',confirm:'Discard terms',danger:true})) onCancel();
          }} disabled={isLoading}>
            {ui("Cancel")}
          </Button>
        )}
        <Button type="submit" isLoading={isLoading} disabled={disabled || exceeds || stale || checking}>
          {ui(submitLabel)}
        </Button>
      </div>
    </form>
  );
}
