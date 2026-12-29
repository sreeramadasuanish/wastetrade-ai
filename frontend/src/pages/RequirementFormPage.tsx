import { translate as ui, useLanguage } from '../i18n/locale';
import { categories, categoryName } from '../utils/categories';
import { useConsistency, ConsistencyHint } from '../components/ConsistencyCheck';
import { useToast } from '../context/ToastContext';
import type { TextPreview } from '../components/TextAssist';
import { ActionLink } from '../components/Button';
import { useEditorRecovery } from '../components/EditorRecovery';
import { useDecision } from '../context/DecisionDialog';
import { obsolete } from '../services/readQueue';
import { useLiveRead } from '../services/live';
import { DocumentImport } from '../components/DocumentImport';
import { NotesField } from '../components/NotesField';
import { useCurrentView, useDraftGuard } from '../services/viewLifecycle';
import { useLayoutEffect, useState, type FormEvent } from 'react';
import { isAxiosError } from 'axios';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import {
  AiAssistPanel,
  Button,
  Card,
  ConfirmDialog,
  FormField,
  InlineAlert,
  PageHeader,
  StatusBadge,
  fieldInputClass,
} from '../components';
import { extractErrorMessage, extractFieldErrors } from '../services/api';
import {
  createRequirementDraft,
  fetchRequirement,
  publishRequirement,
  updateRequirement,
} from '../services/requirementService';
import type { DraftResponse } from '../types/ai';
import type { MaterialCategory, MaterialUnit, QualityGrade } from '../types/api';
import type { RequirementResponse } from '../types/trade';

import { DateFields, marketToday, DateRange } from '../components/BusinessDates';

interface RequirementFormState {
  start: string;
  end: string;
  category: MaterialCategory;
  material: string;
  unit: MaterialUnit;
  quantity: string;
  minimumQuality: QualityGrade;
  minPrice: string;
  maxPrice: string;
  location: string;
  latitude: string;
  longitude: string;
  description: string;
}

const blankForm: RequirementFormState = {
  start: '',
  end: '',
  category: 'METAL',
  material: '',
  unit: 'KG',
  quantity: '',
  minimumQuality: 'B',
  minPrice: '',
  maxPrice: '',
  location: '',
  latitude: '',
  longitude: '',
  description: '',
};

function toForm(data: RequirementResponse): RequirementFormState {
  return {
    category: data.category,
    material: data.material,
    unit: data.unit,
    quantity: data.quantity,
    minimumQuality: data.minimumQuality,
    minPrice: data.minPrice,
    maxPrice: data.maxPrice,
    start: data.requiredFrom ?? '',
    end: data.requiredBy ?? '',
    location: data.location,
    latitude: data.latitude ?? '',
    longitude: data.longitude ?? '',
    description: data.description ?? '',
  };
}

export function RequirementFormPage() {
  useLanguage();
  const notify = useToast();
  const { id } = useParams<{ id: string }>();
  const isEditing = Boolean(id);
  const navigate = useNavigate();

  const [initialForm] = useState(() => ({ ...blankForm, start: marketToday() }));
  const [form, setForm] = useState<RequirementFormState>(initialForm);
  const [saved, setSaved] = useState<RequirementResponse | null>(null);
  const [loading, setLoading] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const [remote, setRemote] = useState<RequirementResponse | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  useLiveRead(id, h => h.ids.requirementId === id, async (signal, background) => {
    if (!id) return;
    if (!background && saved?.id !== id) setLoading(true);
    try {
      const data = await fetchRequirement(id, signal);
      if (obsolete(signal)) return;
      setUnavailable(false);
      // Preserve input entered while the post-create refresh is in flight.
      if (saved?.id === id) {
        if (JSON.stringify(saved) === JSON.stringify(data)) return;
        // A freshly persisted decimal can come back as 21.000 instead of 21.
        const equivalent = saved.updatedAt === data.updatedAt &&
          saved.status === data.status && saved.reviewRequired === data.reviewRequired && saved.termsLocked === data.termsLocked &&
          Number(saved.outstandingQuantity) === Number(data.outstandingQuantity) &&
          Number(saved.confirmedQuantity) === Number(data.confirmedQuantity) &&
          Number(saved.completedQuantity) === Number(data.completedQuantity) &&
          JSON.stringify(saved.pendingOfferIds) === JSON.stringify(data.pendingOfferIds);
        if (equivalent) {
          setSaved(data);
        } else {
          setRemote(data);
          setPublishOpen(false);
        }
        return;
      }
      setSaved(data);
      setForm(toForm(data));
    } catch (err) {
      if (obsolete(signal)) return;
      setUnavailable(true);
      setFormError(extractErrorMessage(err));
    } finally {
      if (!obsolete(signal)) setLoading(false);
    }
  }, Boolean(id));

  const review = useConsistency('REQUIREMENT', id, saved?.updatedAt);
  function editMaterial(next: {material:string} | {category:MaterialCategory}) {
    review.inspect({material:form.material, category:form.category, ...next}, 'form', 750);
    setForm(prev => ({...prev, ...next}));
  }
  const currentView = useCurrentView(id);
  const isDirty = saved
    ? form.category !== saved.category ||
      form.material.trim() !== saved.material ||
      form.unit !== saved.unit ||
      form.quantity.trim() !== saved.quantity ||
      form.minimumQuality !== saved.minimumQuality ||
      form.minPrice.trim() !== saved.minPrice ||
      form.maxPrice.trim() !== saved.maxPrice ||
      form.start !== (saved.requiredFrom ?? '') || form.end !== (saved.requiredBy ?? '') ||
      form.location.trim() !== saved.location ||
      (form.latitude.trim() || '') !== (saved.latitude ?? '') ||
      (form.longitude.trim() || '') !== (saved.longitude ?? '') ||
      (form.description.trim() || '') !== (saved.description ?? '')
    : false;

  const [importBusy,setImportBusy] = useState(false);
  const [importDirty,setImportDirty] = useState(false);
  const [notes, setNotes] = useState('');
  const [draftBusy, setDraftBusy] = useState(false);
  const [noteBusy, setNoteBusy] = useState(false);
  const [notePreview,setNotePreview] = useState<TextPreview>();
  const [draftPreview,setDraftPreview] = useState<TextPreview>();
  const pendingPreview = !!(notePreview || draftPreview);
  const audioBusy = draftBusy || noteBusy;
  const ask = useDecision();
  useLayoutEffect(() => {
    if (saved?.id === id) return;
    setNotes('');
    setNotePreview(undefined);
    setDraftPreview(undefined);
    setForm(initialForm);
    setSaved(null);
    setRemote(null);
    setUnavailable(false);
    setFieldErrors({});
    setFormError(null);
  }, [id]);
  const changed = isDirty || (!saved && JSON.stringify(form) !== JSON.stringify(initialForm));
  const dirty = Boolean(notes.trim()) || changed || pendingPreview;
  const recovery = useEditorRecovery('requirement', id, !id ? 'new' :
    saved?.id === id ? saved.updatedAt : undefined,
    form, notes, dirty, {notePreview,draftPreview}, (values,text,previews) => {
      setNotePreview(previews.notePreview ?? undefined);
      setDraftPreview(previews.draftPreview ?? undefined);
      setForm(prev=>({...prev,...values}));
      setNotes(text);
      setFormError(null);
      setFieldErrors({});
    });

  const validate = (): Record<string, string> => {
    const errors: Record<string, string> = {};
    if (!form.material.trim()) errors.material = 'Material name is required.';
    if (!form.quantity.trim() || Number(form.quantity) <= 0)
      errors.quantity = 'Quantity must be greater than zero.';
    const minP = Number(form.minPrice);
    const maxP = Number(form.maxPrice);
    if (!form.minPrice.trim() || Number.isNaN(minP) || minP < 0)
      errors.minPrice = 'Minimum price cannot be negative.';
    if (!form.maxPrice.trim() || Number.isNaN(maxP) || maxP <= 0)
      errors.maxPrice = 'Maximum price must be greater than zero.';
    if (!errors.minPrice && !errors.maxPrice && maxP < minP)
      errors.maxPrice = 'Maximum price must be at least the minimum price.';
    if (!form.location.trim()) errors.location = 'Location is required.';
    if (!form.start && (!saved || Boolean(saved.requiredFrom))) errors.window = 'Choose a start date.';
    else if (form.end && form.end < form.start) errors.window = 'End date must be on or after the start date.';
    const hasLat = form.latitude.trim().length > 0;
    const hasLon = form.longitude.trim().length > 0;
    if (hasLat !== hasLon) {
      errors.latitude = 'Provide both coordinates or leave both blank.';
      errors.longitude = 'Provide both coordinates or leave both blank.';
    }
    return errors;
  };

  const blocked = saving || publishing || unavailable || !!remote || saved?.status === 'CLOSED' || (isEditing && saved?.id !== id);
  const businessDraft = !pendingPreview && changed && (!id || saved?.status === 'DRAFT') && !Object.keys(validate()).length;
  const canKeep = dirty && !blocked && !importDirty && !audioBusy && !importBusy && recovery.ready;
  const markSaved = useDraftGuard(dirty || audioBusy || importDirty || saving, {
    busy: saving || publishing,
    editorState: JSON.stringify([id,form,notes,notePreview,draftPreview,saved?.updatedAt,businessDraft]),
    message: canKeep ? (businessDraft
      ? 'Save a business draft without publishing. Any AI drafting text stays private for 24 hours.'
      : 'Save these edits privately for 24 hours. No business record or published quantity will change.')
      : 'Discard unsaved edits, including any document corrections? Saved records will remain.',
    discard: () => recovery.leave(false),
    save: !canKeep ? undefined : async () => {
      if (businessDraft) await handleSave();
      else await recovery.leave(true);
    },
  });

  async function handleSave(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const leaving = !event;
    if (leaving && (blocked || !recovery.ready || importBusy || audioBusy)) throw new Error('Review current changes before saving.');
    if (unavailable || remote || saving || saved?.status === 'CLOSED' || (isEditing && saved?.id !== id)) return;
    setFormError(null);
    if (pendingPreview || audioBusy) {
      setFormError('Finish the AI request or review the text preview before saving.'); return;
    }
    if (importBusy) {setFormError('Wait for the document request to finish or cancel it first.');return;}
    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError('Please review the highlighted fields.');
      return;
    }

    if (importDirty && !await ask({title:'Save the manual draft and leave this page?',
      message:'Unsaved document corrections will be lost. Saved imports will remain.',confirm:'Save manual draft'})) return;
    setSaving(true);
    setFieldErrors({});
    try {
      const payload = {
        category: form.category,
        material: form.material.trim(),
        unit: form.unit,
        quantity: form.quantity.trim(),
        minimumQuality: form.minimumQuality,
        minPrice: form.minPrice.trim(),
        maxPrice: form.maxPrice.trim(),
        location: form.location.trim(),
        requiredFrom: form.start || undefined,
        requiredBy: form.end || null,
        expectedUpdatedAt: saved?.updatedAt,
        latitude: form.latitude.trim() || null,
        longitude: form.longitude.trim() || null,
        description: form.description.trim() || null,
      };
      if (isEditing && id) {
        const updated = await recovery.commit(leaving, options => updateRequirement(id, payload, options));
        notify('requirementUpdated', updated.id);
        if (leaving) return;
        if (!currentView()) return;
        setSaved(updated);
        setRemote(prev=>prev?.updatedAt===updated.updatedAt ? null : prev);
        setForm(toForm(updated));
      } else {
        const created = await recovery.commit(leaving, options => createRequirementDraft(payload, options));
        notify('requirementCreated', created.id);
        if (leaving) return;
        if (!currentView()) return;
        setSaved(created);
        setForm(toForm(created));
        const destination = `/requirements/${created.id}/edit`;
        markSaved(destination);
        navigate(destination, { replace: true });
      }
    } catch (err) {
      if (!currentView()) return;
      setFieldErrors(extractFieldErrors(err));
      setFormError(extractErrorMessage(err));
      if (id && isAxiosError(err) && err.response?.status === 409) {
        try {
          const current = await fetchRequirement(id);
          if (currentView() && current.updatedAt !== saved?.updatedAt) setRemote(current);
        } catch (refreshError) {
          if (currentView()) setFormError(extractErrorMessage(refreshError));
        }
      }
      if (leaving) throw err;
    } finally {
      setSaving(false);
    }
  }

  const handlePublish = async () => {
    if (!saved) return;
    setPublishing(true);
    setFormError(null);
    try {
      const updated = await publishRequirement(saved.id);
      if (!currentView()) return;
      setSaved(updated);
      setNotes('');
      setPublishOpen(false);
      notify('requirementPublished', updated.id);
    } catch (err) {
      setFormError(extractErrorMessage(err));
      setPublishOpen(false);
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={isEditing ? ui('Edit requirement') : ui('Create requirement')}
        description={ui("Specify the material, quantity, minimum quality grade, and target INR price range.")}
        action={
          <ActionLink to="/requirements" variant="secondary"><ArrowLeft className="h-4 w-4" />{ui("Back to requirements")}</ActionLink>
        }
      />

      {recovery.banner}
      <fieldset className="min-w-0 space-y-6" disabled={!recovery.ready}>
      {!isEditing && <fieldset disabled={saving} className="min-w-0">
        <DocumentImport target="REQUIREMENT" onDirty={setImportDirty} onBusy={setImportBusy} />
      </fieldset>}
      {loading && (
        <div role="status" className="flex items-center gap-2 py-8 text-sm text-secondary">
          <Loader2 className="h-5 w-5 animate-spin text-forest" aria-hidden="true" />
          <span>{ui("Loading requirement…")}</span>
        </div>
      )}

      {!loading && (
        <>
          {remote && <InlineAlert tone="warning" title={ui("Requirement changed")}>
            {ui("Your entries are preserved. Current status")} {ui(remote.status)}{ui(", outstanding")} {remote.outstandingQuantity} {ui(remote.unit)}.
            <DateRange demand start={remote.requiredFrom} end={remote.requiredBy} />
            <Button variant="secondary" onClick={() => {
              setForm(prev => ({ ...prev,
                start: prev.start === (saved?.requiredFrom ?? '') ? remote.requiredFrom ?? '' : prev.start,
                end: prev.end === (saved?.requiredBy ?? '') ? remote.requiredBy ?? '' : prev.end,
              }));
              setSaved(remote);
              setRemote(null);
              setFormError(null);
            }}>{ui("Review my entries against current demand")}</Button>
          </InlineAlert>}
          {formError && <InlineAlert tone="error">{ui(formError)}</InlineAlert>}

          {saved?.status === 'CLOSED' && (
            <InlineAlert>{ui("This requirement is closed. Return to My Requirements to see your history.")}</InlineAlert>
          )}
          {saved?.termsLocked && (
            <InlineAlert>{ui("Linked offers lock material, category and unit. Quantity must cover confirmed and completed deals.")}</InlineAlert>
          )}
          {(!saved || saved.status === 'DRAFT') && (
            <AiAssistPanel review={review}
              targetType="REQUIREMENT" recordId={id} revision={saved?.updatedAt}
              notes={notes} setNotes={setNotes} onBusy={setDraftBusy} preview={draftPreview} setPreview={setDraftPreview}
              onUseNotes={text=>setForm(prev=>({...prev,description:text}))}
              fields={form}
              disabled={saving || publishing || unavailable || Boolean(remote)}
              onApplyDraft={(draft: DraftResponse) => {
                setForm((prev) => ({
                  ...prev,
                  category: draft.category ?? prev.category,
                  material: draft.material ?? prev.material,
                  unit: draft.unit ?? prev.unit,
                  quantity: draft.quantity ?? prev.quantity,
                  minimumQuality: draft.quality ?? prev.minimumQuality,
                  minPrice: draft.minPrice ?? prev.minPrice,
                  maxPrice: draft.maxPrice ?? prev.maxPrice,
                  location: draft.location ?? prev.location,
                  description: draft.description ?? prev.description,
                }));
              }}
            />
          )}

          <Card>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-ink">{ui("Requirement details")}</h2>
              {saved && (
                <StatusBadge
                  label={ui(saved.status)}
                  tone={saved.status === 'ACTIVE' ? 'success' : 'neutral'}
                />
              )}
            </div>

            <form onSubmit={handleSave} noValidate>
              <fieldset disabled={saving || publishing || unavailable || Boolean(remote) || saved?.status === 'CLOSED' || (isEditing && saved?.id !== id)} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField id="req-category" label={ui("Category")} required error={fieldErrors.category}>
                  <select
                    id="req-category"
                    disabled={saved?.termsLocked}
                    value={form.category}
                    onChange={e=>editMaterial({category:e.target.value as MaterialCategory})}
                    className={fieldInputClass}
                  >
                    {categories.map(code=><option key={code} value={code}>{ui(categoryName(code))}</option>)}
                  </select>
                  <p className="text-xs text-secondary">{ui("Trade only permitted, non-hazardous materials. Regulated waste is not supported.")}</p>
                  {form.category==='OTHER' && <p className="text-xs text-forest">{ui("Specify the exact material name and add details in Notes.")}</p>}
                  {!saved?.termsLocked && !remote && !unavailable && <ConsistencyHint review={review} source="form" field="category" material={form.material}
                    change={category=>setForm(prev=>({...prev,category}))}/>}

                </FormField>

                <FormField
                  id="req-material"
                  label={ui("Material name")}
                  required
                  error={fieldErrors.material}
                >
                  <input
                    id="req-material"
                    disabled={saved?.termsLocked}
                    type="text"
                    value={form.material}
                    onChange={e=>editMaterial({material:e.target.value})}
                    placeholder={ui("e.g. HDPE Regrind")}
                    className={fieldInputClass}
                  />
                </FormField>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <FormField id="req-qty" label={ui("Quantity")} required error={fieldErrors.quantity}>
                  <input
                    id="req-qty"
                    type="text"
                    inputMode="decimal"
                    value={form.quantity}
                    onChange={(e) => setForm((prev) => ({ ...prev, quantity: e.target.value }))}
                    placeholder="2500"
                    className={fieldInputClass}
                  />
                </FormField>

                <FormField id="req-unit" label={ui("Unit")} required error={fieldErrors.unit}>
                  <select
                    id="req-unit"
                    disabled={saved?.termsLocked}
                    value={form.unit}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, unit: e.target.value as MaterialUnit }))
                    }
                    className={fieldInputClass}
                  >
                    <option value="KG">{ui("KG")}</option>
                    <option value="TONNE">{ui("TONNE")}</option>
                    <option value="PIECE">{ui("PIECE")}</option>
                  </select>
                </FormField>

                <FormField
                  id="req-quality"
                  label={ui("Minimum quality")}
                  required
                  error={fieldErrors.minimumQuality}
                >
                  <select
                    id="req-quality"
                    value={form.minimumQuality}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        minimumQuality: e.target.value as QualityGrade,
                      }))
                    }
                    className={fieldInputClass}
                  >
                    <option value="A">{ui("Grade A only")}</option>
                    <option value="B">{ui("Grade B or higher")}</option>
                    <option value="C">{ui("Grade C or higher")}</option>
                  </select>
                </FormField>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  id="req-min-price"
                  label={ui("Minimum price per unit (INR)")}
                  required
                  error={fieldErrors.minPrice}
                >
                  <input
                    id="req-min-price"
                    type="text"
                    inputMode="decimal"
                    value={form.minPrice}
                    onChange={(e) => setForm((prev) => ({ ...prev, minPrice: e.target.value }))}
                    placeholder="60.00"
                    className={fieldInputClass}
                  />
                </FormField>

                <FormField
                  id="req-max-price"
                  label={ui("Maximum price per unit (INR)")}
                  required
                  error={fieldErrors.maxPrice}
                >
                  <input
                    id="req-max-price"
                    type="text"
                    inputMode="decimal"
                    value={form.maxPrice}
                    onChange={(e) => setForm((prev) => ({ ...prev, maxPrice: e.target.value }))}
                    placeholder="85.00"
                    className={fieldInputClass}
                  />
                </FormField>
              </div>

              {saved && <p className="min-h-10 text-sm text-secondary sm:min-h-5">{ui("Saved status ·")} {saved.eligibility.reason ?? ui("Active")}</p>}
              <DateFields demand start={form.start} end={form.end} required={(!saved || Boolean(saved.requiredFrom))}
                error={fieldErrors.window} change={(start, end) => {
                  setForm(prev => ({ ...prev, start, end }));
                  setFieldErrors(prev => ({ ...prev, window: '' }));
                }} />

              <FormField id="req-location" label={ui("Location")} required error={fieldErrors.location}>
                <input
                  id="req-location"
                  type="text"
                  value={form.location}
                  onChange={(e) => setForm((prev) => ({ ...prev, location: e.target.value }))}
                  placeholder={ui("Ahmedabad, Gujarat")}
                  className={fieldInputClass}
                />
              </FormField>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField id="req-lat" label={ui("Latitude")} hint={ui("Optional")} error={fieldErrors.latitude}>
                  <input
                    id="req-lat"
                    type="text"
                    inputMode="decimal"
                    value={form.latitude}
                    onChange={(e) => setForm((prev) => ({ ...prev, latitude: e.target.value }))}
                    className={fieldInputClass}
                  />
                </FormField>
                <FormField
                  id="req-lon"
                  label={ui("Longitude")}
                  hint={ui("Optional")}
                  error={fieldErrors.longitude}
                >
                  <input
                    id="req-lon"
                    type="text"
                    inputMode="decimal"
                    value={form.longitude}
                    onChange={(e) => setForm((prev) => ({ ...prev, longitude: e.target.value }))}
                    className={fieldInputClass}
                  />
                </FormField>
              </div>

              <NotesField preview={notePreview} setPreview={setNotePreview} onBusy={setNoteBusy}
                disabled={blocked} id="req-description" listing={false} value={form.description}
                error={fieldErrors.description} change={description=>setForm(prev=>({...prev,description}))}/>

              {pendingPreview && <p role="status" className="text-sm text-secondary">{ui("Apply or dismiss the preview in")} {draftPreview?ui('Create with AI'):ui('Notes')} {ui("before saving. It is included in private recovery.")}</p>}

              <div className="flex flex-col items-end gap-2 pt-2">
                {saved?.status === 'DRAFT' && isDirty && (
                  <p className="text-xs text-amber-800">
                    {ui("Save your changes before publishing this requirement.")}
                  </p>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  <Button type="submit" disabled={pendingPreview || audioBusy} isLoading={saving}>
                    {isEditing ? ui('Save changes') : ui('Save draft')}
                  </Button>
                  {saved?.status === 'DRAFT' && (
                    <Button
                      variant="secondary"
                      disabled={id !== saved.id || !recovery.ready || pendingPreview || audioBusy || isDirty || saving}
                      onClick={() => setPublishOpen(true)}
                    >
                      {ui("Publish requirement")}
                    </Button>
                  )}
                </div>
              </div>
              </fieldset>
            </form>
          </Card>
        </>
      )}

      </fieldset>
      <ConfirmDialog
        open={publishOpen}
        title={ui("Confirm publication")}
        description={ui('Publish this requirement with the current details?') +
          (notes.trim() ? ui(' Your separate AI drafting text will be discarded.') : '')}
        confirmLabel={ui("Publish")}
        isLoading={publishing}
        onConfirm={() => void handlePublish()}
        onCancel={() => setPublishOpen(false)}
      />
    </div>
  );
}
