ALTER TABLE listings
    ADD COLUMN available_from date,
    ADD COLUMN available_until date,
    ADD CONSTRAINT listing_date_order CHECK (available_from <= available_until);

ALTER TABLE requirements
    ADD COLUMN required_from date,
    ADD COLUMN required_by date,
    ADD CONSTRAINT requirement_date_order CHECK (required_from <= required_by);
