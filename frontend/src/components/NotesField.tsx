import { translate as ui, useLanguage } from '../i18n/locale';
import { useState } from 'react';
import { TextAssist, type PreviewProps } from './TextAssist';
import { FormField, fieldInputClass } from './FormField';

export const notesLimit = 4000;

export function NotesField({id,value,change,error,listing,disabled,...tools}:PreviewProps & {
  disabled:boolean;
  id:string; value:string; change:(text:string)=>void; error?:string; listing:boolean;
}) {
  useLanguage();
  const [pasteError,setPasteError]=useState(false);
  return <section className="min-w-0 space-y-2" aria-label={ui("Notes tools")}>
    <FormField id={id} label={ui("Notes (optional)")} error={error}
    hint={listing ? ui('Buyers can read these notes when you publish.') : ui('Include specifications or delivery instructions if needed.')}>
    <textarea id={id} rows={4} value={value} maxLength={notesLimit}
      aria-invalid={!!error} aria-describedby={id+(error?'-error':'-hint')+' '+id+'-count'}
      onPaste={event=>{
        const {selectionStart,selectionEnd}=event.currentTarget;
        const over=value.length+event.clipboardData.getData('text').replace(/\r\n/g,'\n').length-(selectionEnd-selectionStart)>notesLimit;
        if(over)event.preventDefault();
        setPasteError(over);
      }}
      onChange={event=>{setPasteError(false);change(event.target.value);}}
      placeholder={listing?ui('Material condition, packaging, storage and pickup instructions.'):ui('Material specifications, quality expectations and delivery instructions.')}
      className={fieldInputClass}/>
    {pasteError && <p role="alert" className="text-sm text-error">{ui("Paste cancelled. Shorten the text to fit within 4,000 characters.")}</p>}
    <p id={id+'-count'} className="text-right text-xs text-secondary">{value.length} / {notesLimit} {ui("characters")}</p>
  </FormField>
    <TextAssist {...tools} disabled={disabled} value={value} change={change}/>
  </section>;
}
