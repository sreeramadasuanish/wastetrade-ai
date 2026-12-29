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
import { useLayoutEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { isAxiosError } from 'axios';
import { ArrowLeft, Loader2, Upload } from 'lucide-react';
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
import { ListingImage } from '../components/ListingImage';
import { extractErrorMessage, extractFieldErrors } from '../services/api';
import {
  createListingDraft,
  fetchListing,
  publishListing,
  updateListing,
  uploadListingImage,
} from '../services/listingService';
import type { DraftResponse } from '../types/ai';
import type { MaterialCategory, MaterialUnit, QualityGrade } from '../types/api';
import type { ListingResponse } from '../types/trade';
import { formatQuantity } from '../utils/format';

import { DateFields, DateRange, marketToday } from '../components/BusinessDates';

interface ListingFormState {
  start: string;
  end: string;
  category: MaterialCategory;
  material: string;
  unit: MaterialUnit;
  quantity: string;
  pricePerUnit: string;
  quality: QualityGrade;
  location: string;
  latitude: string;
  longitude: string;
  description: string;
}

const blankForm: ListingFormState = {
  start: '',
  end: '',
  category: 'METAL',
  material: '',
  unit: 'KG',
  quantity: '',
  pricePerUnit: '',
  quality: 'A',
  location: '',
  latitude: '',
  longitude: '',
  description: '',
};

function toForm(data: ListingResponse): ListingFormState {
  return {
    category: data.category,
    material: data.material,
    unit: data.unit,
    quantity: data.remainingQuantity,
    pricePerUnit: data.pricePerUnit,
    quality: data.quality,
    start: data.availableFrom ?? '',
    end: data.availableUntil ?? '',
    location: data.location,
    latitude: data.latitude ?? '',
    longitude: data.longitude ?? '',
    description: data.description,
  };
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function ListingFormPage() {
  useLanguage();
  const notify = useToast();
  const { id } = useParams<{ id: string }>();
  const isEditing = Boolean(id);
  const navigate = useNavigate();

  const [initialForm] = useState(() => ({ ...blankForm, start: marketToday() }));
  const [form, setForm] = useState<ListingFormState>(initialForm);
  const [savedListing, setSavedListing] = useState<ListingResponse | null>(null);
  const [conflict, setConflict] = useState<ListingResponse | null>(null);
  const [loading, setLoading] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [stockReminder, setStockReminder] = useState<string | null>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [imageError, setImageError] = useState<string | null>(null);
  const [imageVersion, setImageVersion] = useState(0);
  const [locallyUploadedImage, setLocallyUploadedImage] = useState(false);
  const [publishDialogOpen, setPublishDialogOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);


  const [unavailable, setUnavailable] = useState(false);
  useLiveRead(id, h => h.ids.listingId === id, async (signal, background) => {
    if (!id) return;
    if (!background && savedListing?.id !== id) setLoading(true);
    try {
      const data = await fetchListing(id, signal);
      if (obsolete(signal)) return;
      setUnavailable(false);
      // A create redirect can finish its first read after the user resumes editing.
      if (savedListing?.id === id) {
        if (data.revision !== savedListing.revision) {
          setConflict(previous => previous?.revision === data.revision && previous.reservedQuantity === data.reservedQuantity ? previous : data);
          setPublishDialogOpen(false);
        } else if (data.reservedQuantity !== savedListing.reservedQuantity ||
                   JSON.stringify(data.eligibility) !== JSON.stringify(savedListing.eligibility)) {
          setSavedListing(data);
        }
        return;
      }
      setSavedListing(data);
      setForm(toForm(data));
    } catch (err) {
      if (obsolete(signal)) return;
      setUnavailable(true);
      setFormError(extractErrorMessage(err));
    } finally {
      if (!obsolete(signal)) setLoading(false);
    }
  }, Boolean(id));

  const locked = Boolean(unavailable || conflict || (id && savedListing?.id !== id)
    || savedListing?.status === 'CLOSED' || savedListing?.status === 'REMOVED');
  const busy = uploading || publishing || saving;

  const reconcile = () => {
    if (!conflict || !savedListing) return;
    // Rebase only deliberately edited fields. An old quantity must never silently restock a listing.
    const original = toForm(savedListing);
    const latest = toForm(conflict);
    for (const key of Object.keys(original) as (keyof ListingFormState)[]) {
      if (key !== 'quantity' && form[key] !== original[key]) Object.assign(latest, { [key]: form[key] });
    }
    setForm(latest);
    setSavedListing(conflict);
    setConflict(null);
    setFormError(null);
    setStockReminder('Using the latest stock. Review your changes and adjust the quantity if needed before saving.');
  };

  const review = useConsistency('LISTING', id, savedListing?.revision);
  function editMaterial(next: {material:string} | {category:MaterialCategory}) {
    review.inspect({material:form.material, category:form.category, ...next}, 'form', 750);
    setForm(prev => ({...prev, ...next}));
  }
  const currentView = useCurrentView(id);
  const isDirty = savedListing
    ? form.category !== savedListing.category ||
      form.material.trim() !== savedListing.material ||
      form.unit !== savedListing.unit ||
      form.quantity.trim() !== savedListing.remainingQuantity ||
      form.pricePerUnit.trim() !== savedListing.pricePerUnit ||
      form.quality !== savedListing.quality ||
      form.start !== (savedListing.availableFrom ?? '') || form.end !== (savedListing.availableUntil ?? '') ||
      form.location.trim() !== savedListing.location ||
      (form.latitude.trim() || '') !== (savedListing.latitude ?? '') ||
      (form.longitude.trim() || '') !== (savedListing.longitude ?? '') ||
      form.description.trim() !== savedListing.description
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
    // A manual create redirects to its own editor with the scratchpad intact.
    if (savedListing?.id === id) return;
    setNotes('');
    setNotePreview(undefined);
    setDraftPreview(undefined);
    setForm(initialForm);
    setSavedListing(null);
    setConflict(null);
    setUnavailable(false);
    setFieldErrors({});
    setFormError(null);
    setStockReminder(null);
  }, [id]);
  const changed = isDirty || (!savedListing && JSON.stringify(form) !== JSON.stringify(initialForm));
  const dirty = Boolean(notes.trim()) || changed || pendingPreview;
  const recovery = useEditorRecovery('listing', id, !id ? 'new' :
    savedListing?.id === id ? String(savedListing.revision) : undefined,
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
    if (!form.quantity.trim() || Number(form.quantity) < 0)
      errors.quantity = 'Enter a valid non-negative quantity.';
    if (!form.pricePerUnit.trim() || Number(form.pricePerUnit) <= 0)
      errors.pricePerUnit = 'Price per unit must be greater than zero.';
    if (!form.location.trim()) errors.location = 'Location is required.';
    if (!form.start && (!savedListing || Boolean(savedListing.availableFrom))) errors.window = 'Choose a start date.';
    else if (form.end && form.end < form.start) errors.window = 'End date must be on or after the start date.';
    const hasLat = form.latitude.trim().length > 0;
    const hasLon = form.longitude.trim().length > 0;
    if (hasLat !== hasLon) {
      errors.latitude = 'Provide both coordinates or leave both blank.';
      errors.longitude = 'Provide both coordinates or leave both blank.';
    }
    return errors;
  };

  const blocked = busy || locked;
  const businessDraft = !pendingPreview && changed && (!id || savedListing?.status === 'DRAFT') && !Object.keys(validate()).length;
  const canKeep = dirty && !blocked && !importDirty && !audioBusy && !importBusy && recovery.ready;
  const markSaved = useDraftGuard(dirty || audioBusy || importDirty || saving, {
    busy,
    editorState: JSON.stringify([id,form,notes,notePreview,draftPreview,savedListing?.revision,businessDraft]),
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
    if (busy || locked) return;
    setStockReminder(null);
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
        pricePerUnit: form.pricePerUnit.trim(),
        quality: form.quality,
        location: form.location.trim(),
        availableFrom: form.start || undefined,
        availableUntil: form.end || null,
        latitude: form.latitude.trim() || null,
        longitude: form.longitude.trim() || null,
        description: form.description.trim(),
      };
      if (isEditing && id) {
        if (!savedListing) return;
        const updated = await recovery.commit(leaving, options => updateListing(id, { ...payload, revision: savedListing.revision }, options));
        notify('listingUpdated', updated.id);
        if (leaving) return;
        if (!currentView()) return;
        setSavedListing(updated);
        setConflict(prev=>prev?.revision===updated.revision ? null : prev);
        setForm(toForm(updated));
      } else {
        const created = await recovery.commit(leaving, options => createListingDraft(payload, options));
        notify('listingCreated', created.id);
        if (leaving) return;
        if (!currentView()) return;
        setSavedListing(created);
        setForm(toForm(created));
        const destination = `/listings/${created.id}/edit`;
        markSaved(destination);
        navigate(destination, { replace: true });
      }
    } catch (err) {
      setFieldErrors(extractFieldErrors(err));
      setFormError(extractErrorMessage(err));
      if (id && isAxiosError(err) && err.response?.status === 409) {
        try {
          const current = await fetchListing(id);
          if (current.revision !== savedListing?.revision) setConflict(current);
          else setSavedListing(current);
        } catch (refreshError) {
          setFormError(extractErrorMessage(refreshError));
        }
      }
      if (leaving) throw err;
    } finally {
      setSaving(false);
    }
  }

  const handleImageSelect = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !savedListing || busy || locked) return;

    setImageError(null);
    if (!ALLOWED_TYPES.includes(file.type)) {
      setImageError('Only JPEG, PNG, and WebP images are supported.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setImageError('Image file must be 5 MB or smaller.');
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    try {
      await uploadListingImage(savedListing.id, file, setUploadProgress);
      if (!currentView()) return;
      notify('photoUploaded', savedListing.id);
      try {
        const latest = await fetchListing(savedListing.id);
        if (currentView()) {
          if (latest.revision === savedListing.revision + 1) {
            setSavedListing(latest);
            setConflict(previous => previous?.revision === latest.revision ? null : previous);
          } else setConflict(latest);
        }
      } catch {
        // Only synthesize a refresh when the committed version could not be read.
        if (!currentView()) return;
        setLocallyUploadedImage(true);
        setImageVersion(v => v + 1);
        setImageError('Photo saved. Listing details could not be refreshed. Review stock before saving changes.');
      }
    } catch (err) {
      if (currentView()) setImageError(extractErrorMessage(err));
    } finally {
      if (currentView()) setUploading(false);
    }
  };

  const handlePublish = async () => {
    if (!savedListing) return;
    setPublishing(true);
    setFormError(null);
    try {
      const updated = await publishListing(savedListing.id);
      if (!currentView()) return;
      setSavedListing(updated);
      setNotes('');
      setPublishDialogOpen(false);
      notify('listingPublished', updated.id);
    } catch (err) {
      setFormError(extractErrorMessage(err));
      setPublishDialogOpen(false);
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={isEditing ? ui('Edit listing') : ui('Create listing')}
        description={ui("Provide material details, quantity, INR price, location, and an optional photo.")}
        action={
          <ActionLink to="/listings" variant="secondary"><ArrowLeft className="h-4 w-4" />{ui("Back to listings")}</ActionLink>
        }
      />

      {recovery.banner}
      <fieldset className="min-w-0 space-y-6" disabled={!recovery.ready}>
      {!isEditing && <fieldset disabled={saving} className="min-w-0">
        <DocumentImport target="LISTING" onDirty={setImportDirty} onBusy={setImportBusy} />
      </fieldset>}
      {loading && (
        <div role="status" className="flex items-center gap-2 py-8 text-sm text-secondary">
          <Loader2 className="h-5 w-5 animate-spin text-forest" aria-hidden="true" />
          <span>{ui("Loading listing…")}</span>
        </div>
      )}

      {!loading && (
        <>
          {stockReminder && <InlineAlert tone="info">{ui(stockReminder)}</InlineAlert>}
          {formError && <InlineAlert tone="error">{ui(formError)}</InlineAlert>}
          {conflict && (
            <div id="listing-conflict" tabIndex={-1}>
              <InlineAlert title={ui("Listing changed since you opened it")} tone="warning">
              <p>
                {ui("Current stock is")} {formatQuantity(conflict.remainingQuantity, conflict.unit)} {ui("remaining,")}
                {' '}{formatQuantity(conflict.reservedQuantity, conflict.unit)} {ui("reserved and")}
                {' '}{formatQuantity(conflict.availableQuantity, conflict.unit)} {ui("unreserved.")}
              </p>
              <DateRange start={conflict.availableFrom} end={conflict.availableUntil} />
              {conflict.status === 'CLOSED' || conflict.status === 'REMOVED' ? (
                <p>{ui("This listing is")} {conflict.status.toLowerCase()} {ui("and can no longer be edited.")}</p>
              ) : (
                <>
                  <p>{ui("Your draft is still below. Use the current quantity and keep your other edits for review.")}</p>
                  <Button variant="secondary" onClick={reconcile}>{ui("Use current stock and review")}</Button>
                </>
              )}
              </InlineAlert>
            </div>
          )}

          {(!savedListing || savedListing.status === 'DRAFT') && (
            <AiAssistPanel review={review}
              targetType="LISTING" recordId={id} revision={savedListing?.revision}
              notes={notes} setNotes={setNotes} onBusy={setDraftBusy} preview={draftPreview} setPreview={setDraftPreview}
              onUseNotes={text=>setForm(prev=>({...prev,description:text}))}
              fields={form}
              disabled={busy || locked}
              onApplyDraft={(draft: DraftResponse) => {
                setForm((prev) => ({
                  ...prev,
                  category: draft.category ?? prev.category,
                  material: draft.material ?? prev.material,
                  unit: draft.unit ?? prev.unit,
                  quantity: draft.quantity ?? prev.quantity,
                  pricePerUnit: draft.pricePerUnit ?? prev.pricePerUnit,
                  quality: draft.quality ?? prev.quality,
                  location: draft.location ?? prev.location,
                  description: draft.description ?? prev.description,
                }));
              }}
            />
          )}

          <Card>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-ink">{ui("Material details")}</h2>
              {savedListing && (
                <StatusBadge
                  label={savedListing.status === 'ACTIVE' ? ui('Published') : ui(savedListing.status)}
                  tone={savedListing.status === 'ACTIVE' ? 'success' : 'neutral'}
                />
              )}
            </div>

            {savedListing && !conflict && (
              <p className="mb-4 text-sm text-secondary">
                {ui("Remaining stock includes")} {formatQuantity(savedListing.reservedQuantity, savedListing.unit)} {ui("reserved.")}
                {' '}{ui("Enter the remaining total when restocking.")}
              </p>
            )}
            <form onSubmit={handleSave} noValidate className="space-y-4">
              <fieldset disabled={saving || publishing} className="min-w-0 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField id="lst-category" label={ui("Category")} required error={fieldErrors.category}>
                  <select
                    id="lst-category"
                    value={form.category}
                    onChange={e=>editMaterial({category:e.target.value as MaterialCategory})}
                    className={fieldInputClass}
                  >
                    {categories.map(code=><option key={code} value={code}>{ui(categoryName(code))}</option>)}
                  </select>
                  <p className="text-xs text-secondary">{ui("Trade only permitted, non-hazardous materials. Regulated waste is not supported.")}</p>
                  {form.category==='OTHER' && <p className="text-xs text-forest">{ui("Specify the exact material name and add details in Notes.")}</p>}
                  {!locked && <ConsistencyHint review={review} source="form" field="category" material={form.material}
                    change={category=>setForm(prev=>({...prev,category}))}/>}

                </FormField>

                <FormField id="lst-material" label={ui("Material name")} required error={fieldErrors.material}>
                  <input
                    id="lst-material"
                    type="text"
                    value={form.material}
                    onChange={e=>editMaterial({material:e.target.value})}
                    placeholder={ui("e.g. Aluminium Scrap")}
                    className={fieldInputClass}
                  />
                </FormField>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <FormField id="lst-qty" label={ui("Quantity")} required error={fieldErrors.quantity}>
                  <input
                    id="lst-qty"
                    type="text"
                    inputMode="decimal"
                    value={form.quantity}
                    onChange={(e) => setForm((prev) => ({ ...prev, quantity: e.target.value }))}
                    placeholder="1000"
                    className={fieldInputClass}
                  />
                </FormField>

                <FormField id="lst-unit" label={ui("Unit")} required error={fieldErrors.unit}>
                  <select
                    id="lst-unit"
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
                  id="lst-price"
                  label={ui("Price per unit (INR)")}
                  required
                  error={fieldErrors.pricePerUnit}
                >
                  <input
                    id="lst-price"
                    type="text"
                    inputMode="decimal"
                    value={form.pricePerUnit}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, pricePerUnit: e.target.value }))
                    }
                    placeholder="185.00"
                    className={fieldInputClass}
                  />
                </FormField>

                <FormField id="lst-quality" label={ui("Quality grade")} required error={fieldErrors.quality}>
                  <select
                    id="lst-quality"
                    value={form.quality}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, quality: e.target.value as QualityGrade }))
                    }
                    className={fieldInputClass}
                  >
                    <option value="A">{ui("Grade A (Highest)")}</option>
                    <option value="B">{ui("Grade B (Standard)")}</option>
                    <option value="C">{ui("Grade C (Basic)")}</option>
                  </select>
                </FormField>
              </div>

              {savedListing && <p className="min-h-10 text-sm text-secondary sm:min-h-5">{ui("Saved status ·")} {savedListing.eligibility.reason ?? ui("Active")}</p>}
              <DateFields start={form.start} end={form.end} required={(!savedListing || Boolean(savedListing.availableFrom))}
                error={fieldErrors.window} change={(start, end) => {
                  setForm(prev => ({ ...prev, start, end }));
                  setFieldErrors(prev => ({ ...prev, window: '' }));
                }} />

              <FormField id="lst-location" label={ui("Location")} required error={fieldErrors.location}>
                <input
                  id="lst-location"
                  type="text"
                  value={form.location}
                  onChange={(e) => setForm((prev) => ({ ...prev, location: e.target.value }))}
                  placeholder={ui("Pune, Maharashtra")}
                  className={fieldInputClass}
                />
              </FormField>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField id="lst-lat" label={ui("Latitude")} hint={ui("Optional")} error={fieldErrors.latitude}>
                  <input
                    id="lst-lat"
                    type="text"
                    inputMode="decimal"
                    value={form.latitude}
                    onChange={(e) => setForm((prev) => ({ ...prev, latitude: e.target.value }))}
                    className={fieldInputClass}
                  />
                </FormField>
                <FormField id="lst-lon" label={ui("Longitude")} hint={ui("Optional")} error={fieldErrors.longitude}>
                  <input
                    id="lst-lon"
                    type="text"
                    inputMode="decimal"
                    value={form.longitude}
                    onChange={(e) => setForm((prev) => ({ ...prev, longitude: e.target.value }))}
                    className={fieldInputClass}
                  />
                </FormField>
              </div>

              <NotesField preview={notePreview} setPreview={setNotePreview} onBusy={setNoteBusy}
                disabled={busy || locked} id="lst-description" listing={true} value={form.description}
                error={fieldErrors.description} change={description=>setForm(prev=>({...prev,description}))}/>

              {pendingPreview && <p role="status" className="text-sm text-secondary">{ui("Apply or dismiss the preview in")} {draftPreview?ui('Create with AI'):ui('Notes')} {ui("before saving. It is included in private recovery.")}</p>}

              <div className="flex flex-col items-end gap-2 pt-2">
                {savedListing?.status === 'DRAFT' && (isDirty || Number(savedListing.remainingQuantity) === 0) && (
                  <p className="text-xs text-amber-800">
                    {Number(form.quantity) === 0 ? ui('Add stock before publishing.') : ui('Save your changes before publishing this listing.')}
                  </p>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  {savedListing && (
                    <ActionLink to={`/listings/${savedListing.id}`} variant="secondary">{ui("Preview")}</ActionLink>
                  )}
                  <Button type="submit" disabled={busy || locked || pendingPreview || audioBusy} isLoading={saving}>
                    {isEditing ? ui('Save changes') : ui('Save draft')}
                  </Button>
                  {savedListing?.status === 'DRAFT' && (
                    <Button
                      variant="secondary"
                      disabled={id !== savedListing.id || !recovery.ready || pendingPreview || audioBusy || isDirty || busy || locked || Number(savedListing.remainingQuantity) === 0}
                      onClick={() => setPublishDialogOpen(true)}
                    >
                      {ui("Publish listing")}
                    </Button>
                  )}
                </div>
              </div>
              </fieldset>
            </form>
          </Card>

          <Card className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-ink">{ui("Material photo")}</h2>
              <p className="mt-1 text-sm text-secondary">
                {savedListing
                  ? ui('Upload one JPEG, PNG, or WebP image (max 5 MB).')
                  : ui('Save the draft first to upload a photo.')}
              </p>
            </div>

            {imageError && <InlineAlert tone="error">{ui(imageError)}</InlineAlert>}

            {savedListing && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:items-center">
                <div className="overflow-hidden rounded-[10px] border border-border-subtle">
                  <ListingImage
                    listingId={savedListing.id}
                    hasImage={(conflict ?? savedListing).hasImage || locallyUploadedImage}
                    alt={savedListing.material}
                    version={`${(conflict ?? savedListing).imageVersion ?? ''}:${imageVersion}`}
                  />
                </div>
                <div className="space-y-3">
                  <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-border-subtle bg-white px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-canvas">
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    <span>{uploading ? `Uploading ${uploadProgress}%…` : ui('Choose image')}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleImageSelect}
                      disabled={busy || locked}
                      className="sr-only"
                    />
                  </label>
                  {uploading && (
                    <div className="h-2 w-full overflow-hidden rounded-full bg-canvas">
                      <div
                        className="h-full bg-emerald transition-all"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </Card>
        </>
      )}

      </fieldset>
      <ConfirmDialog
        open={publishDialogOpen}
        title={ui("Confirm publication")}
        description={ui('Once published, buyers will be able to view this listing with the current details.') +
          (notes.trim() ? ui(' Your separate AI drafting text will be discarded.') : '')}
        confirmLabel={ui("Publish")}
        isLoading={publishing}
        onConfirm={() => void handlePublish()}
        onCancel={() => setPublishDialogOpen(false)}
      />
    </div>
  );
}
