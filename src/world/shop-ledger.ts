import type { World } from './types.ts';

export const chartFragmentPrice=2;
export const grapplePrice=12;

export function chartFragmentCount(w:World) {
  return w.progress.shop.chartBought-w.progress.shop.chartSpent;
}

export function blueprintPagePrice(previousPurchases:number) {
  return 2*(previousPurchases+1)*(previousPurchases+2);
}
