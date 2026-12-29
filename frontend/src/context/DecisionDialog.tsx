import { translate as ui, useLanguage } from '../i18n/locale';
import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../components/Button';
import { extractErrorMessage, getStoredToken } from '../services/api';

export type Decision = {
  title: string;
  message: string;
  confirm: string;
  cancel?: string;
  danger?: boolean;
  beforeConfirm?: () => Promise<void>;
  save?: () => Promise<void>;
};
type Ask = (decision:Decision) => Promise<boolean>;
const Decisions = createContext<Ask>(async () => false);
export const useDecision = () => useContext(Decisions);

export function DecisionProvider({children}:{children:ReactNode}) {
  const [dialog,setDialog] = useState<Decision>();
  const pending = useRef<((ok:boolean)=>void) | null>(null);
  const ask = useCallback<Ask>(options => new Promise(resolve => {
    if (pending.current) return resolve(false);
    pending.current = resolve;
    setDialog(options);
  }),[]);
  useLayoutEffect(() => () => { pending.current?.(false); pending.current=null; },[]);
  return <Decisions.Provider value={ask}>
    {children}
    {dialog && <Prompt {...dialog} done={ok => {
      pending.current?.(ok);
      pending.current=null;
      setDialog(undefined);
    }}/>}
  </Decisions.Provider>;
}

function Prompt({title,message,confirm,cancel,danger,save,beforeConfirm,done}:Decision & {done:(ok:boolean)=>void}) {
  useLanguage();
  const ref = useRef<HTMLDialogElement>(null);
  const [busy,setBusy] = useState('');
  const [error,setError] = useState('');
  const token = useRef(getStoredToken());
  useLayoutEffect(() => {
    const el = ref.current!;
    const focus = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow='hidden';
    el.showModal();
    return () => {
      el.close();
      document.body.style.overflow=overflow;
      if (focus instanceof HTMLElement && focus.isConnected) focus.focus({preventScroll:true});
    };
  },[]);
  async function choose(action:string, run?:()=>Promise<void>) {
    if (busy || !token.current || token.current!==getStoredToken()) return;
    setError('');
    setBusy(action);
    try {
      await run?.();
      if (ref.current && token.current===getStoredToken()) done(true);
    } catch (e) {
      setBusy('');
      setError(e instanceof Error && e.name==='Error' ? e.message : extractErrorMessage(e));
    }
  }
  return <dialog ref={ref} aria-labelledby="decision-title" aria-describedby="decision-message"
    className="fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,32rem)] overflow-y-auto rounded-2xl bg-white p-5 text-ink shadow-xl backdrop:bg-ink/40"
    onCancel={e=>{e.preventDefault(); if(!busy)done(false);}}
    onKeyDown={e=>{
      if(e.key==='Escape') e.stopPropagation();
      if(e.key!=='Tab')return;
      const buttons=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'));
      const first=buttons[0],last=buttons.at(-1);
      if(!first || !last)return;
      if(e.shiftKey && e.target===first){e.preventDefault();last.focus();}
      if(!e.shiftKey && e.target===last){e.preventDefault();first.focus();}
    }}>
    <h2 id="decision-title" className="text-lg font-semibold">{ui(title)}</h2>
    <p id="decision-message" className="my-3 text-sm text-secondary">{ui(message)}</p>
    {error && <p role="alert" className="mb-3 text-sm text-error">{ui(error)}</p>}
    <div className="flex flex-col gap-2" aria-busy={!!busy}>
      <Button disabled={!!busy} variant="secondary" onClick={()=>done(false)}>{cancel ?? ui('Continue editing')}</Button>
      {save && <Button disabled={!!busy} isLoading={busy==='save'} onClick={()=>choose('save',save)}>{ui("Save draft & leave")}</Button>}
      <Button disabled={!!busy} variant={danger?'danger':'primary'} isLoading={busy==='confirm'}
        onClick={()=>choose('confirm',beforeConfirm)}>{ui(confirm)}</Button>
    </div>
  </dialog>;
}
