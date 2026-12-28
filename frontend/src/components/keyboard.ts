import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';

export function switchTab(event:KeyboardEvent<HTMLElement>) {
  if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
  const tabs=Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role=tab]:enabled'));
  const from=tabs.findIndex(tab=>tab===event.target);
  if (from<0) return;
  event.preventDefault();
  const index=event.key==='Home'?0:event.key==='End'?tabs.length-1:
    (from+(event.key==='ArrowLeft'?-1:1)+tabs.length)%tabs.length;
  tabs[index].focus();
  tabs[index].click();
}

export function trapTab(event:KeyboardEvent<HTMLDialogElement>) {
  if (event.key!=='Tab') return;
  const controls=event.currentTarget.querySelectorAll<HTMLElement>(
    'a[href],button:enabled,input:enabled,select:enabled,textarea:enabled,[tabindex="0"]');
  const first=controls[0], last=controls[controls.length-1];
  if (!first || !last) {event.preventDefault();return;}
  if (event.target===(event.shiftKey?first:last)) {
    event.preventDefault();
    (event.shiftKey?last:first).focus();
  }
}

export function useModal(open:boolean) {
  const ref=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    if (!open) return;
    const dialog=ref.current!;
    const opener=document.activeElement;
    const overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    dialog.showModal();
    return ()=>{
      dialog.close();
      document.body.style.overflow=overflow;
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({preventScroll:true});
    };
  },[open]);
  return ref;
}
