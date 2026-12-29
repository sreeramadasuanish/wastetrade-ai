import { translate as ui, useLanguage } from '../i18n/locale';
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
  useLanguage();
  return (
    <Card padded={false} className="material-card flex flex-col overflow-hidden">
      <ListingImage category={listing.category}
        listingId={listing.id}
        hasImage={listing.hasImage}
        alt={listing.material}
        version={listing.imageVersion ?? listing.updatedAt}
      />
      <div className="flex flex-1 flex-col gap-2 p-4">
        <InventoryHeading item={listing}/>

        <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border-subtle pt-3 text-sm">
          <span className="font-medium text-ink">
            {formatQuantity(listing.availableQuantity, listing.unit)} {ui("available")}
          </span>
          <span className="text-lg font-bold text-forest">
            {formatInr(listing.pricePerUnit)} / {ui(listing.unit)}
          </span>
        </div>

        <div className="mt-auto flex flex-wrap items-center justify-between gap-1 pt-2">
          <ItemNotes item={listing}/>
          <ActionLink variant="primary" to={'/listings/'+listing.id} className="ml-auto">{ui("View details")}</ActionLink>
        </div>
      </div>
    </Card>
  );
}
