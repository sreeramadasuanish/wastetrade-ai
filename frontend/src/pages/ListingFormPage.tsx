import { obsolete } from '../services/readQueue';
import { useLiveRead } from '../services/live';
import { useCurrentView, useDraftGuard } from '../services/viewLifecycle';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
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
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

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
    if (!background) setLoading(true);
    try {
      const data = await fetchListing(id, signal);
      if (obsolete(signal)) return;
      setUnavailable(false);
      if (background && savedListing) {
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
    setSuccessMessage('Using the latest stock. Review your changes and adjust the quantity if needed before saving.');
  };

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

  const markSaved = useDraftGuard(isDirty || (!savedListing && JSON.stringify(form) !== JSON.stringify(initialForm)));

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
    if (!form.description.trim()) errors.description = 'Description is required.';
    const hasLat = form.latitude.trim().length > 0;
    const hasLon = form.longitude.trim().length > 0;
    if (hasLat !== hasLon) {
      errors.latitude = 'Provide both coordinates or leave both blank.';
      errors.longitude = 'Provide both coordinates or leave both blank.';
    }
    return errors;
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || locked) return;
    setSuccessMessage(null);
    setFormError(null);
    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError('Please review the highlighted fields.');
      return;
    }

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
        const updated = await updateListing(id, { ...payload, revision: savedListing.revision });
        if (!currentView()) return;
        setSavedListing(updated);
        setForm(toForm(updated));
        setSuccessMessage('Listing updated.');
      } else {
        const created = await createListingDraft(payload);
        if (!currentView()) return;
        setSavedListing(created);
        markSaved();
        setSuccessMessage('Draft saved. You can now add a photo and publish.');
        navigate(`/listings/${created.id}/edit`, { replace: true });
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
    } finally {
      setSaving(false);
    }
  };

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
      setSuccessMessage('Listing photo uploaded.');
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
      setPublishDialogOpen(false);
      setSuccessMessage('Listing published and now active.');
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
        title={isEditing ? 'Edit listing' : 'Create listing'}
        description="Provide material details, quantity, INR price, location, and an optional photo."
        action={
          <Link to="/listings">
            <Button variant="secondary" icon={<ArrowLeft className="h-4 w-4" />}>
              Back to listings
            </Button>
          </Link>
        }
      />

      {loading && (
        <div role="status" className="flex items-center gap-2 py-8 text-sm text-secondary">
          <Loader2 className="h-5 w-5 animate-spin text-forest" aria-hidden="true" />
          <span>Loading listing…</span>
        </div>
      )}

      {!loading && (
        <>
          {successMessage && <InlineAlert tone="success">{successMessage}</InlineAlert>}
          {formError && <InlineAlert tone="error">{formError}</InlineAlert>}
          {conflict && (
            <div id="listing-conflict" tabIndex={-1}>
              <InlineAlert title="Listing changed since you opened it" tone="warning">
              <p>
                Current stock is {formatQuantity(conflict.remainingQuantity, conflict.unit)} remaining,
                {' '}{formatQuantity(conflict.reservedQuantity, conflict.unit)} reserved and
                {' '}{formatQuantity(conflict.availableQuantity, conflict.unit)} unreserved.
              </p>
              <DateRange start={conflict.availableFrom} end={conflict.availableUntil} />
              {conflict.status === 'CLOSED' || conflict.status === 'REMOVED' ? (
                <p>This listing is {conflict.status.toLowerCase()} and can no longer be edited.</p>
              ) : (
                <>
                  <p>Your draft is still below. Use the current quantity and keep your other edits for review.</p>
                  <Button variant="secondary" onClick={reconcile}>Use current stock and review</Button>
                </>
              )}
              </InlineAlert>
            </div>
          )}

          {(!savedListing || savedListing.status === 'DRAFT') && (
            <AiAssistPanel
              targetType="LISTING"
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
              <h2 className="text-lg font-semibold text-ink">Material details</h2>
              {savedListing && (
                <StatusBadge
                  label={savedListing.status === 'ACTIVE' ? 'Published' : savedListing.status}
                  tone={savedListing.status === 'ACTIVE' ? 'success' : 'neutral'}
                />
              )}
            </div>

            {savedListing && !conflict && (
              <p className="mb-4 text-sm text-secondary">
                Remaining stock includes {formatQuantity(savedListing.reservedQuantity, savedListing.unit)} reserved.
                {' '}Enter the remaining total when restocking.
              </p>
            )}
            <form onSubmit={handleSave} noValidate className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField id="lst-category" label="Category" required error={fieldErrors.category}>
                  <select
                    id="lst-category"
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

                <FormField id="lst-material" label="Material name" required error={fieldErrors.material}>
                  <input
                    id="lst-material"
                    type="text"
                    value={form.material}
                    onChange={(e) => setForm((prev) => ({ ...prev, material: e.target.value }))}
                    placeholder="e.g. Aluminium Scrap"
                    className={fieldInputClass}
                  />
                </FormField>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <FormField id="lst-qty" label="Quantity" required error={fieldErrors.quantity}>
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

                <FormField id="lst-unit" label="Unit" required error={fieldErrors.unit}>
                  <select
                    id="lst-unit"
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
                  id="lst-price"
                  label="Price per unit (INR)"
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

                <FormField id="lst-quality" label="Quality grade" required error={fieldErrors.quality}>
                  <select
                    id="lst-quality"
                    value={form.quality}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, quality: e.target.value as QualityGrade }))
                    }
                    className={fieldInputClass}
                  >
                    <option value="A">Grade A (Highest)</option>
                    <option value="B">Grade B (Standard)</option>
                    <option value="C">Grade C (Basic)</option>
                  </select>
                </FormField>
              </div>

              {savedListing && <p className="min-h-10 text-sm text-secondary sm:min-h-5">Saved status · {savedListing.eligibility.reason ?? "Active"}</p>}
              <DateFields start={form.start} end={form.end} required={(!savedListing || Boolean(savedListing.availableFrom))}
                error={fieldErrors.window} change={(start, end) => {
                  setForm(prev => ({ ...prev, start, end }));
                  setFieldErrors(prev => ({ ...prev, window: '' }));
                }} />

              <FormField id="lst-location" label="Location" required error={fieldErrors.location}>
                <input
                  id="lst-location"
                  type="text"
                  value={form.location}
                  onChange={(e) => setForm((prev) => ({ ...prev, location: e.target.value }))}
                  placeholder="Pune, Maharashtra"
                  className={fieldInputClass}
                />
              </FormField>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField id="lst-lat" label="Latitude" hint="Optional" error={fieldErrors.latitude}>
                  <input
                    id="lst-lat"
                    type="text"
                    inputMode="decimal"
                    value={form.latitude}
                    onChange={(e) => setForm((prev) => ({ ...prev, latitude: e.target.value }))}
                    className={fieldInputClass}
                  />
                </FormField>
                <FormField id="lst-lon" label="Longitude" hint="Optional" error={fieldErrors.longitude}>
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

              <FormField
                id="lst-description"
                label="Description"
                required
                error={fieldErrors.description}
              >
                <textarea
                  id="lst-description"
                  rows={4}
                  value={form.description}
                  onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Describe condition, sorting, contamination level, and pickup details."
                  className={fieldInputClass}
                />
              </FormField>

              <div className="flex flex-col items-end gap-2 pt-2">
                {savedListing?.status === 'DRAFT' && (isDirty || Number(savedListing.remainingQuantity) === 0) && (
                  <p className="text-xs text-amber-800">
                    {Number(form.quantity) === 0 ? 'Add stock before publishing.' : 'Save your changes before publishing this listing.'}
                  </p>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  {savedListing && (
                    <Link to={`/listings/${savedListing.id}`}>
                      <Button variant="secondary">Preview</Button>
                    </Link>
                  )}
                  <Button type="submit" disabled={busy || locked} isLoading={saving}>
                    {isEditing ? 'Save changes' : 'Save draft'}
                  </Button>
                  {savedListing?.status === 'DRAFT' && (
                    <Button
                      variant="secondary"
                      disabled={isDirty || busy || locked || Number(savedListing.remainingQuantity) === 0}
                      onClick={() => setPublishDialogOpen(true)}
                    >
                      Publish listing
                    </Button>
                  )}
                </div>
              </div>
            </form>
          </Card>

          <Card className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-ink">Material photo</h2>
              <p className="mt-1 text-sm text-secondary">
                {savedListing
                  ? 'Upload one JPEG, PNG, or WebP image (max 5 MB).'
                  : 'Save the draft first to upload a photo.'}
              </p>
            </div>

            {imageError && <InlineAlert tone="error">{imageError}</InlineAlert>}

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
                    <span>{uploading ? `Uploading ${uploadProgress}%…` : 'Choose image'}</span>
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

      <ConfirmDialog
        open={publishDialogOpen}
        title="Confirm publication"
        description="Once published, buyers will be able to view this listing with the current details."
        confirmLabel="Publish"
        isLoading={publishing}
        onConfirm={() => void handlePublish()}
        onCancel={() => setPublishDialogOpen(false)}
      />
    </div>
  );
}
