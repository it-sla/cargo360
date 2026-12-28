/** Keys and labels of the chargeable-kg bands; the boundaries live in the API (ADR-055). */
export const WEIGHT_RANGES = [
  { key: 'lt70', label: 'Below 70 kg', short: '<70' },
  { key: '70_100', label: '70 to <100 kg', short: '70–<100' },
  { key: '100_150', label: '100 to <150 kg', short: '100–<150' },
  { key: '150_200', label: '150 to <200 kg', short: '150–<200' },
  { key: '200_300', label: '200 to <300 kg', short: '200–<300' },
  { key: '300_500', label: '300 to <500 kg', short: '300–<500' },
  { key: '500_1000', label: '500 to <1,000 kg', short: '500–<1k' },
  { key: '1000_plus', label: '1,000+ kg', short: '1,000+' },
] as const
