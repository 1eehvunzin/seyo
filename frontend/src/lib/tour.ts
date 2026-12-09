import { persisted } from '@/lib/persisted';

/**
 * 처음 온 사람의 둘러보기, like a feature film you play yourself: each step is done by doing it.
 * market (home → 독의 마켓) → get → home → resize → decorate → pages → import (+ for your own HTML) → open → invite (inside the tool), then 'wrap'
 * (back home: what logging in adds). 말로 고치기 is 실험실, so it stays out of the tour. Any step can be skipped (ends the tour).
 */
export const STEPS = ['market', 'get', 'home', 'resize', 'decorate', 'pages', 'import', 'open', 'invite', 'wrap'] as const;
/** steps shown as n/총 in the caption ('wrap' is the closing sheet, not a step) */
export const SHOWN = STEPS.length - 1;
export type Step = (typeof STEPS)[number];

const tour = persisted<{ step: Step | null }>('seyo.tour.v1', { step: null });

export const useTour = () => tour.use().step;
export const startTour = () => tour.set({ step: 'market' });
export const endTour = () => tour.set({ step: null });
/** finish `s` if it is the current step (doing things out of order never jumps the tour) */
export const tourDone = (s: Step) => {
  if (tour.get().step !== s) return;
  const i = STEPS.indexOf(s);
  tour.set({ step: STEPS[i + 1] ?? null });
};
export const stepNo = (s: Step) => STEPS.indexOf(s) + 1;
