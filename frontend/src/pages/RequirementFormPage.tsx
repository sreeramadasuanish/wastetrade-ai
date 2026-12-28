import type { TextPreview } from '../components/TextAssist';
import { ActionLink } from '../components/Button';
import { useEditorRecovery } from '../components/EditorRecovery';
import { useDecision } from '../context/DecisionDialog';
import { obsolete } from '../services/readQueue';
import { useLiveRead } from '../services/live';
import { ConsistencyCheck } from '../components/ConsistencyCheck';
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
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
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
    setSuccessMessage(null);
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
    setSuccessMessage(null);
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
        if (leaving) return;
        if (!currentView()) return;
        setSaved(updated);
        setRemote(prev=>prev?.updatedAt===updated.updatedAt ? null : prev);
        setForm(toForm(updated));
        setSuccessMessage('Requirement updated.');
      } else {
        const created = await recovery.commit(leaving, options => createRequirementDraft(payload, options));
        if (leaving) return;
        if (!currentView()) return;
        setSaved(created);
        setForm(toForm(created));
        const destination = `/requirements/${created.id}/edit`;
        markSaved(destination);
        setSuccessMessage('Draft saved. Review and publish when ready.');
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
      setSuccessMessage('Requirement published and now active.');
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
        title={isEditing ? 'Edit requirement' : 'Create requirement'}
        description="Specify the material, quantity, minimum quality grade, and target INR price range."
        action={
          <ActionLink to="/requirements" variant="secondary"><ArrowLeft className="h-4 w-4" />Back to requirements</ActionLink>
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
          <span>Loading requirement…</span>
        </div>
      )}

      {!loading && (
        <>
          {successMessage && <InlineAlert tone="success">{successMessage}</InlineAlert>}
          {remote && <InlineAlert tone="warning" title="Requirement changed">
            Your entries are preserved. Current status {remote.status}, outstanding {remote.outstandingQuantity} {remote.unit}.
            <DateRange demand start={remote.requiredFrom} end={remote.requiredBy} />
            <Button variant="secondary" onClick={() => {
              setForm(prev => ({ ...prev,
                start: prev.start === (saved?.requiredFrom ?? '') ? remote.requiredFrom ?? '' : prev.start,
                end: prev.end === (saved?.requiredBy ?? '') ? remote.requiredBy ?? '' : prev.end,
              }));
              setSaved(remote);
              setRemote(null);
              setFormError(null);
            }}>Review my entries against current demand</Button>
          </InlineAlert>}
          {formError && <InlineAlert tone="error">{formError}</InlineAlert>}

          {saved?.status === 'CLOSED' && (
            <InlineAlert>This requirement is closed. Return to My Requirements to see your history.</InlineAlert>
          )}
          {saved?.termsLocked && (
            <InlineAlert>Linked offers lock material, category and unit. Quantity must cover confirmed and completed deals.</InlineAlert>
          )}
          {(!saved || saved.status === 'DRAFT') && (
            <AiAssistPanel
              targetType="REQUIREMENT"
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
              <h2 className="text-lg font-semibold text-ink">Requirement details</h2>
              {saved && (
                <StatusBadge
                  label={saved.status}
                  tone={saved.status === 'ACTIVE' ? 'success' : 'neutral'}
                />
              )}
            </div>

            <form onSubmit={handleSave} noValidate>
              <fieldset disabled={saving || publishing || unavailable || Boolean(remote) || saved?.status === 'CLOSED' || (isEditing && saved?.id !== id)} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField id="req-category" label="Category" required error={fieldErrors.category}>
                  <select
                    id="req-category"
                    disabled={saved?.termsLocked}
                    value={form.category}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        category: e.target.value as MaterialCategory,
                      }))
                    }
                    className={fieldInputClass}
                  >
                    <option value="METAL">Metal</option>
                    <option value="PLASTIC">Plastic</option>
                    <option value="TEXTILE">Textile</option>
                    <option value="PAPER">Paper</option>
                  </select>
                </FormField>

                <FormField
                  id="req-material"
                  label="Material name"
                  required
                  error={fieldErrors.material}
                >
                  <input
                    id="req-material"
                    disabled={saved?.termsLocked}
                    type="text"
                    value={form.material}
                    onChange={(e) => setForm((prev) => ({ ...prev, material: e.target.value }))}
                    placeholder="e.g. HDPE Regrind"
                    className={fieldInputClass}
                  />
                </FormField>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <FormField id="req-qty" label="Quantity" required error={fieldErrors.quantity}>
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

                <FormField id="req-unit" label="Unit" required error={fieldErrors.unit}>
                  <select
                    id="req-unit"
                    disabled={saved?.termsLocked}
                    value={form.unit}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, unit: e.target.value as MaterialUnit }))
                    }
                    className={fieldInputClass}
                  >
                    <option value="KG">KG</option>
                    <option value="TONNE">TONNE</option>
                    <option value="PIECE">PIECE</option>
                  </select>
                </FormField>

                <FormField
                  id="req-quality"
                  label="Minimum quality"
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
                    <option value="A">Grade A only</option>
                    <option value="B">Grade B or higher</option>
                    <option value="C">Grade C or higher</option>
                  </select>
                </FormField>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  id="req-min-price"
                  label="Minimum price per unit (INR)"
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
                  label="Maximum price per unit (INR)"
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

              {saved && <p className="min-h-10 text-sm text-secondary sm:min-h-5">Saved status · {saved.eligibility.reason ?? "Active"}</p>}
              <DateFields demand start={form.start} end={form.end} required={(!saved || Boolean(saved.requiredFrom))}
                error={fieldErrors.window} change={(start, end) => {
                  setForm(prev => ({ ...prev, start, end }));
                  setFieldErrors(prev => ({ ...prev, window: '' }));
                }} />

              <FormField id="req-location" label="Location" required error={fieldErrors.location}>
                <input
                  id="req-location"
                  type="text"
                  value={form.location}
                  onChange={(e) => setForm((prev) => ({ ...prev, location: e.target.value }))}
                  placeholder="Ahmedabad, Gujarat"
                  className={fieldInputClass}
                />
              </FormField>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField id="req-lat" label="Latitude" hint="Optional" error={fieldErrors.latitude}>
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
                  label="Longitude"
                  hint="Optional"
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

              {pendingPreview && <p role="status" className="text-sm text-secondary">Apply or dismiss the preview in {draftPreview?'Create with AI':'Notes'} before saving. It is included in private recovery.</p>}

              <ConsistencyCheck target="REQUIREMENT" id={id} fields={form} revision={saved?.updatedAt}
                disabled={unavailable || Boolean(remote) || saving || saved?.status === 'CLOSED'} />

              <div className="flex flex-col items-end gap-2 pt-2">
                {saved?.status === 'DRAFT' && isDirty && (
                  <p className="text-xs text-amber-800">
                    Save your changes before publishing this requirement.
                  </p>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  <Button type="submit" disabled={pendingPreview || audioBusy} isLoading={saving}>
                    {isEditing ? 'Save changes' : 'Save draft'}
                  </Button>
                  {saved?.status === 'DRAFT' && (
                    <Button
                      variant="secondary"
                      disabled={pendingPreview || audioBusy || isDirty || saving}
                      onClick={() => setPublishOpen(true)}
                    >
                      Publish requirement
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
        title="Confirm publication"
        description={'Publish this requirement with the current details?' +
          (notes.trim() ? ' Your separate AI drafting text will be discarded.' : '')}
        confirmLabel="Publish"
        isLoading={publishing}
        onConfirm={() => void handlePublish()}
        onCancel={() => setPublishOpen(false)}
      />
    </div>
  );
}
