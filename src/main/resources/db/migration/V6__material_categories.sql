ALTER TABLE listings
    DROP CONSTRAINT listings_category_check,
    ADD CONSTRAINT listings_category_check CHECK (category IN ('METAL', 'PLASTIC', 'PAPER', 'TEXTILE', 'GLASS', 'E_WASTE', 'RUBBER', 'WOOD', 'ORGANIC_WASTE', 'CONSTRUCTION_WASTE', 'OTHER'));

ALTER TABLE requirements
    DROP CONSTRAINT requirements_category_check,
    ADD CONSTRAINT requirements_category_check CHECK (category IN ('METAL', 'PLASTIC', 'PAPER', 'TEXTILE', 'GLASS', 'E_WASTE', 'RUBBER', 'WOOD', 'ORGANIC_WASTE', 'CONSTRUCTION_WASTE', 'OTHER'));
