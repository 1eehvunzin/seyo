import { useEffect, useState } from 'react';
import { api, type OrderStatus } from './api';
import { persisted } from './persisted';

/**
 * My 세요에게 말하세요 order on this device (one at a time). Kept until I start a new one after it is
 * ready or canceled. The key lets a guest follow it too.
 */
export const myOrder = persisted<{ id: string | null; key: string; title: string }>('seyo.order.v1', { id: null, key: '', title: '' });

export const ORDER_STEPS: { key: OrderStatus['status']; label: string }[] = [
  { key: 'sent', label: '주문 접수' },
  { key: 'seen', label: '세요가 확인' },
  { key: 'making', label: '만드는 중' },
  { key: 'ready', label: '준비됐어요' },
];

export const orderLive = (o: OrderStatus | null) => !!o && o.status !== 'ready' && o.status !== 'canceled';

/** the current order's status from the server (refreshes every 30s while a screen shows it) */
export function useMyOrder() {
  const mine = myOrder.use();
  const [o, setO] = useState<OrderStatus | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!mine.id) return;
    let alive = true;
    api
      .order(mine.id, mine.key)
      .then((r) => alive && setO(r))
      .catch(() => {});
    const t = setTimeout(() => setTick((n) => n + 1), 30000);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [mine.id, mine.key, tick]);
  return {
    order: mine.id && o?.id === mine.id ? o : null,
    refresh: () => setTick((n) => n + 1),
    set: setO,
    forget: () => {
      myOrder.set({ id: null, key: '', title: '' });
      setO(null);
    },
  };
}
