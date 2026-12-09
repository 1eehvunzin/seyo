/**
 * Client for seyo/backend. The store (src/store.tsx) syncs pages through it once logged in.
 * Set EXPO_PUBLIC_API_URL (e.g. http://192.168.0.10:8000 for a device on the same Wi-Fi).
 */
import { fetch as streamFetch } from 'expo/fetch';
import type { Change, Device, Page, Person } from './page';
import { saveToken } from './session';

// an empty value (an unset CI variable) counts as not set
const BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8000';
let token: string | null = null;
/** where the app runs on the web (invite links point here) */
const WEB = process.env.EXPO_PUBLIC_WEB_URL || 'https://app.sayitseyo.kr';

export type Me = Person & { named: boolean; plus: boolean; plusUntil: string | null; paywallSeen: boolean; agreed: boolean };
export type ServerPage = Page & { version: number };
export type MarketItem = { id: string; name: string; html: string; device?: Device; owner: Person; copies: number; desc?: string };

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Install id for the onboarding AI tries (before there is an account). Web keeps it in
 * localStorage; native keeps it for the session until a storage module is added.
 */
let installId: string | null = null;
export function deviceId(): string {
  if (installId) return installId;
  try {
    installId = globalThis.localStorage?.getItem('seyo.install') ?? null;
  } catch {}
  if (!installId) {
    installId = `i_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    try {
      globalThis.localStorage?.setItem('seyo.install', installId);
    } catch {}
  }
  return installId;
}

/** 주문 제작 progress: sent (접수, 취소 가능) → seen (세요가 확인) → making → ready | canceled */
/** 마켓 별점: average, how many, per star (1→5), and mine (0 = none) */
export type Ratings = { avg: number; count: number; counts: number[]; mine: number };

/** 피그마식 버블 댓글: a pin (parentId null) at x/y (0–1 of the page) and its replies */
export type PageComment = { id: string; parentId: string | null; x: number; y: number; text: string; resolved: boolean; author: Person; createdAt: string | null };

export type OrderStatus = { id: string; title: string; markdown: string; status: 'sent' | 'seen' | 'making' | 'ready' | 'canceled'; note: string; tool?: string | null; taken?: boolean; createdAt?: string | null };

async function call<T>(method: string, path: string, body?: unknown, extra?: Record<string, string>): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Device-Id': deviceId(), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  // the server's detail strings are already user-facing Korean copy
  if (!res.ok) throw new ApiError(res.status, typeof data.detail === 'string' ? data.detail : '잠시 후 다시 해 주세요');
  return data as T;
}

/** code.MAX_HTML on the server: the longest page the AI can edit */
export const MAX_APP_HTML = 120_000;

/** 바이브 코딩 stream events (backend/app/code.py). */
export type AppEvent =
  | { t: 'code'; d: string }
  | { t: 'restart' }
  | { t: 'skills'; names: string[] }
  | { t: 'fixing'; issues: string[] }
  | { t: 'checking' }
  | { t: 'done'; html: string | null; summary: string; left: number }
  | { t: 'error'; message: string };

/**
 * Create (no html) or edit (html) a code app. Calls `on` for each event as it streams in;
 * resolves after the last one. Throws ApiError (402 = out of tries) before the stream starts.
 */
async function appStream(body: { prompt: string; html?: string | null; name?: string; error?: string; page?: Page; images?: string[]; device?: Device }, on: (e: AppEvent) => void): Promise<void> {
  // the server's limits (AppIn in backend/app/routes.py): trim what can be trimmed, say so for the rest
  if (body.html && body.html.length > MAX_APP_HTML) throw new ApiError(413, '이 도구는 너무 길어서 말로 고칠 수 없어요. 더 짧은 HTML로 가져와 주세요');
  body = { ...body, prompt: body.prompt.slice(0, 1000), name: body.name?.slice(0, 40), error: body.error?.slice(0, 300), images: body.images?.slice(0, 3) };
  const res = await streamFetch(`${BASE}/ai/app`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Device-Id': deviceId(), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}) as { detail?: unknown });
    throw new ApiError(res.status, typeof data.detail === 'string' ? data.detail : '잠시 후 다시 해 주세요');
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  const flush = (all: boolean) => {
    const lines = buf.split('\n');
    buf = all ? '' : (lines.pop() ?? '');
    for (const l of lines) if (l.trim()) on(JSON.parse(l) as AppEvent);
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    flush(false);
  }
  buf += dec.decode();
  flush(true);
}

type Session = { accessToken: string; user: Me };
/** escalate: the fixed blocks can't do it → rebuild the page as a code app (appStream with `page`) */
export type EditResult = { page: Page | null; change: Change | null; changed: string[]; message: string; source: string; left: number; escalate?: boolean };
export type Usage = { limit: number; left: number; period: 'month' | 'trial' };
// a login keeps its token for API calls and across reloads (lib/session.ts)
const keep = (s: Session) => {
  token = s.accessToken;
  saveToken(token);
  return s.user;
};

export const api = {
  setToken: (t: string | null) => (token = t),
  hasToken: () => !!token,
  loginApple: (identityToken: string, name?: string, nonce?: string) => call<Session>('POST', '/auth/apple', { identity_token: identityToken, name, nonce }).then(keep),
  /** local only (see mockLogin): the dev account, since Apple/Kakao can't redirect back to localhost */
  loginDev: (sub: string, name: string) => call<Session>('POST', '/auth/dev', { sub, name }).then(keep),
  loginKakao: (accessToken: string) => call<Session>('POST', '/auth/kakao', { access_token: accessToken }).then(keep),
  /** web: the code Kakao sent back to /auth/kakao */
  loginKakaoCode: (code: string, redirectUri: string) => call<Session>('POST', '/auth/kakao/code', { code, redirect_uri: redirectUri }).then(keep),
  me: () => call<Me>('GET', '/me'),
  /** nickname shown to people on shared pages */
  setName: (name: string) => call<Me>('PATCH', '/me', { name }),
  /** 프로필: name, face (one emoji/letter, '' = name's first letter), bg (palette), bio */
  handleFree: (h: string) => call<{ ok: boolean; reason: string }>('GET', `/handles/${encodeURIComponent(h)}`),
  updateProfile: (p: { name?: string; face?: string; bg?: string; bio?: string; handle?: string; photo?: string }) => call<Me>('PATCH', '/me', p),
  /** 만 14세 이상 + 약관 동의 (once per account) */
  agree: () => call<Me>('PATCH', '/me', { agreed: true }),
  paywallSeen: () => call<Me>('POST', '/me/paywall-seen'),
  deleteAccount: () => call<void>('DELETE', '/me'),

  pages: () => call<ServerPage[]>('GET', '/pages'),
  page: (id: string) => call<ServerPage>('GET', `/pages/${id}`),
  createPage: (page: Page) => call<ServerPage>('POST', '/pages', { page }),
  /** 402 = free limit (show the paywall), 409 = someone else saved first (refetch) */
  updatePage: (id: string, patch: Partial<Page>, baseVersion?: number) => call<ServerPage>('PATCH', `/pages/${id}`, { patch, base_version: baseVersion }),
  deletePage: (id: string) => call<void>('DELETE', `/pages/${id}`),

  resetInvite: (id: string) => call<{ inviteToken: string; inviteUrl: string }>('POST', `/pages/${id}/invite/reset`),
  kick: (id: string, userId: string) => call<void>('DELETE', `/pages/${id}/members/${userId}`),
  leave: (id: string) => call<void>('POST', `/pages/${id}/leave`),
  invite: (t: string) => call<{ pageName: string; owner: Person; memberCount: number }>('GET', `/invites/${t}`),
  join: (t: string) => call<ServerPage>('POST', `/invites/${t}/join`),
  /** 담기 링크: a published code app (name + HTML only, no data). Works without login. */
  copy: (id: string) => call<{ name: string; html: string; device?: Device; owner: Person; desc?: string; copies?: number }>('GET', `/copies/${id}`),
  /** someone put the tool in their pages (마켓의 담은 사람 수) */
  taken: (id: string) => call<void>('POST', `/copies/${id}/taken`),
  /** seyo 마켓: tools people put up, most taken first. Works without login. */
  market: (q = '') => call<MarketItem[]>('GET', `/market${q ? `?q=${encodeURIComponent(q)}` : ''}`),

  /** 말로 새 페이지 (login required). The page comes back without sharing fields; 402 = out of tries. */
  generate: (prompt: string) => call<{ page: Omit<Page, 'owner' | 'members' | 'inviteToken' | 'createdAt' | 'updatedAt'>; steps: { key: string; text: string }[]; followUps: string[]; source: string; left: number }>('POST', '/ai/generate', { prompt }),
  /** 말로 고치기. Logged in → monthly quota; before login → onboarding tries (guest). 402 = out of tries. */
  /** a pasted Pinterest pin link → its image (data URL), attached as a reference */
  pinImage: (url: string) => call<{ image: string }>('POST', '/ref/pinterest', { url }),
  edit: (page: Page, command: string) => call<EditResult>('POST', token ? '/ai/edit' : '/ai/guest/edit', { page, command }),
  appStream,
  usage: () => call<Usage>('GET', token ? '/ai/usage' : '/ai/guest/usage'),
  loggedIn: () => token !== null,

  /** 테스트용 구독: plus for a year without the App Store (server has DEV_BILLING on; 404 otherwise) */
  devPlus: () => call<Me>('POST', '/billing/dev-plus'),
  verifyPurchase: (signedTransaction: string) => call<Me>('POST', '/billing/apple', { signed_transaction: signedTransaction }),
  registerPush: (expoPushToken: string) => call<void>('POST', '/devices', { expo_push_token: expoPushToken }),
  /** the invite link opens the web app's /join/<token> (works without the app installed) */
  inviteUrl: (t: string) => `${WEB}/join/${t}`,
  /** 담기 링크: anyone who opens it gets their own blank copy of the app */
  /** 후기 (실험실) or 세요에게 말하세요 (주문 제작 request to the team) */
  feedback: (text: string, topic: 'edit' | 'request' | 'order', context: Record<string, string> = {}) => call<{ ok: boolean }>('POST', '/feedback', { text, topic, context }),
  /** 세요에게 말하세요: one interview turn, then the finished 주문서 */
  orderChat: (messages: { role: 'user' | 'assistant'; text: string; images: string[] }[]) => call<{ reply: string; done: boolean; title: string; markdown: string }>('POST', '/order/chat', { messages }),
  sendOrder: (o: { title: string; markdown: string; contact: string; images: string[] }) => call<{ ok: boolean; id: string; key: string }>('POST', '/orders', o),
  order: (id: string, key: string) => call<OrderStatus>('GET', `/orders/${id}`, undefined, { 'X-Order-Key': key }),
  orderTaken: (id: string, key: string) => call<OrderStatus>('POST', `/orders/${id}/taken`, undefined, { 'X-Order-Key': key }),
  cancelOrder: (id: string, key: string) => call<OrderStatus>('POST', `/orders/${id}/cancel`, undefined, { 'X-Order-Key': key }),
  ratings: (id: string) => call<Ratings>('GET', `/market/${id}/ratings`),
  rate: (id: string, stars: number) => call<Ratings>('PUT', `/market/${id}/rating`, { stars }),
  maker: (userId: string) => call<{ maker: Person; tools: MarketItem[]; followers: number; followingCount: number; taken: number; following: boolean; me: boolean }>('GET', `/makers/${userId}`),
  people: (userId: string, kind: 'followers' | 'following') => call<Person[]>('GET', `/makers/${userId}/people?kind=${kind}`),
  follow: (userId: string, on: boolean) => call<{ following: boolean; followers: number }>(on ? 'POST' : 'DELETE', `/makers/${userId}/follow`),
  comments: (pageId: string) => call<PageComment[]>('GET', `/pages/${pageId}/comments`),
  addComment: (pageId: string, c: { text: string; x?: number; y?: number; parentId?: string }) => call<PageComment>('POST', `/pages/${pageId}/comments`, c),
  patchComment: (id: string, c: { resolved?: boolean; text?: string }) => call<PageComment>('PATCH', `/comments/${id}`, c),
  deleteComment: (id: string) => call<void>('DELETE', `/comments/${id}`),
  copyUrl: (id: string) => `${WEB}/get/${id}`,
};
