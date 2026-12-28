import { InventoryHeading, ItemNotes } from './InventorySummary';
import { ActionLink } from './Button';
import { Card } from './Card';
import { ListingImage } from './ListingImage';
import type { ListingSummary } from '../types/marketplace';
import { formatInr, formatQuantity } from '../utils/format';

export interface MaterialCardProps {
  listing: ListingSummary;
}

export function MaterialCard({ listing }: MaterialCardProps) {
  return (
    <Card padded={false} className="flex flex-col overflow-hidden">
      <ListingImage
        listingId={listing.id}
        hasImage={listing.hasImage}
        alt={listing.material}
        version={listing.imageVersion ?? listing.updatedAt}
      />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <InventoryHeading item={listing}/>

        <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border-subtle pt-3 text-sm">
          <span className="font-medium text-ink">
            {formatQuantity(listing.availableQuantity, listing.unit)} available
          </span>
          <span className="font-semibold text-forest">
            {formatInr(listing.pricePerUnit)} / {listing.unit}
          </span>
        </div>

        <ItemNotes item={listing}/>
        <ActionLink to={'/listings/'+listing.id} className="mt-auto">View details</ActionLink>
      </div>
    </Card>
  );
}
