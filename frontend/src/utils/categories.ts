export const categoryNames = {
  "METAL": "Metal",
  "PLASTIC": "Plastic",
  "PAPER": "Paper & Cardboard",
  "TEXTILE": "Textile",
  "GLASS": "Glass",
  "E_WASTE": "E-Waste",
  "RUBBER": "Rubber",
  "WOOD": "Wood",
  "ORGANIC_WASTE": "Organic Waste",
  "CONSTRUCTION_WASTE": "Construction Waste",
  "OTHER": "Other"
} as const;
export const categories = Object.keys(categoryNames) as (keyof typeof categoryNames)[];
export function categoryName(value: string) {
  return Object.prototype.hasOwnProperty.call(categoryNames,value) ? categoryNames[value as keyof typeof categoryNames] : value;
}
