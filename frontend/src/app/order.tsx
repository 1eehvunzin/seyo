import { StarWall } from '@/components/BrandLockup';
import { router, useLocalSearchParams } from 'expo-router';
import { ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, TextInput, TextInputInstance, View } from 'react-native';
import { LoadingMark } from '@/components/AppMark';
import { AppFrame } from '@/components/AppFrame';
import { GetButton } from '@/components/GetButton';
import { withImportMark } from '@/lib/vibecode';
import { Btn, Icon, noOutline, Screen, T, useLayout } from '@/components/ui';
import { api, type OrderStatus } from '@/lib/api';
import { myOrder, ORDER_STEPS, useMyOrder } from '@/lib/orders';
import { BetaTag, FeedbackSheet } from '@/components/FeedbackSheet';
import { usePastePhotos, useReferences } from '@/lib/attach';
import { PinterestChip, RefStatus, refPlaceholder } from '@/components/Attach';
import { C, F } from '@/theme';

type Msg = { role: 'user' | 'assistant'; text: string; images?: string[] };
type Turn = { reply: string; done: boolean; title: string; markdown: string };

const HELLO = '안녕하세요! 어떤 도구가 필요하세요? 생각나는 대로 편하게 말해 주세요. 핀터레스트에서 본 마음에 드는 디자인이 있으면 핀 링크를 그대로 붙여 넣어 주세요. 그 느낌대로 만들어 드려요.';
const MAX_PHOTOS = 4;

/**
 * 세요에게 말하세요 — 주문 제작. A short chat with seyo's assistant finds out what you need
 * (photos welcome), writes it up as an order (Markdown), and a seyo engineer builds it.
 */
export default function Order() {
  const { gutter, width } = useLayout();
  const mine = useMyOrder();
  // 후기: asked by a notification after 받기 (/order?review=1) → the sheet opens here
  const { review } = useLocalSearchParams<{ review?: string }>();
  const [reviewOpen, setReviewOpen] = useState(review === '1');
  const pad = Math.max(gutter, 32);
  const inner = Math.min(width - pad * 2, 760);
  const [msgs, setMsgs] = useState<Msg[]>([{ role: 'assistant', text: HELLO }]);
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [order, setOrder] = useState<Turn | null>(null);
  const [sent, setSent] = useState<'no' | 'sending' | 'yes' | 'failed'>('no');
  const [error, setError] = useState<string | null>(null);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const used = msgs.reduce((n, m) => n + (m.images?.length ?? 0), 0) + photos.length;
  const room = Math.max(0, MAX_PHOTOS - used);
  const input = useRef<TextInputInstance>(null);
  const addPhotos = useCallback((urls: string[]) => setPhotos((p) => [...p, ...urls].slice(0, MAX_PHOTOS)), []);
  // references: photo library, a pasted pin link (becomes a photo), or out to Pinterest and back
  const refs = useReferences(addPhotos, room, input);
  usePastePhotos(input, addPhotos, room > 0);
  const lastAsk = [...msgs].reverse().find((m) => m.role === 'user')?.text ?? '';

  useEffect(() => {
    setTimeout(() => list.current?.scrollToEnd({ animated: true }), 60);
  }, [msgs, order, busy]);

  const send = async () => {
    if (busy || (!text.trim() && !photos.length)) return;
    const next: Msg[] = [...msgs, { role: 'user', text: text.trim(), images: photos.length ? photos : undefined }];
    setMsgs(next);
    setText('');
    setPhotos([]);
    setBusy(true);
    setError(null);
    try {
      // the greeting is ours, not the model's: send the conversation from the first user turn
      const r = await api.orderChat(next.slice(1).map((m) => ({ role: m.role, text: m.text, images: m.images ?? [] })));
      setMsgs([...next, { role: 'assistant', text: r.reply }]);
      setOrder(r.done ? r : null);
    } catch (e) {
      setError(e instanceof Error ? e.message : '잠시 문제가 생겼어요. 다시 보내 주세요.');
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!order) return;
    setSent('sending');
    try {
      const images = msgs.flatMap((m) => m.images ?? []);
      const r = await api.sendOrder({ title: order.title || '주문 제작', markdown: order.markdown, contact: '', images });
      myOrder.set({ id: r.id, key: r.key, title: order.title });
      setSent('yes');
    } catch (e) {
      setError(e instanceof Error ? e.message : null);
      setSent('failed');
    }
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace('/market'));

  return (
    <Screen bg={C.canvas}>
      <StarWall />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: pad - 10, gap: 6 }}>
          <Btn accessibilityLabel="뒤로" onPress={back} style={{ flexDirection: 'row', alignItems: 'center', gap: 2, padding: 6 }}>
            <Icon name="back" size={20} color={C.point} stroke={2} />
            <T s={16} c={C.point}>
              마켓
            </T>
          </Btn>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <BetaTag />
            <T w={600} s={17}>
              세요에게 말하세요
            </T>
          </View>
          <View style={{ width: 70 }} />
        </View>

        {mine.order && sent !== 'yes' ? (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 20 }}>
            <View style={{ width: inner, alignSelf: 'center' }}>
              <Progress
                o={mine.order}
                onCancel={() => {
                  const m = myOrder.get();
                  if (m.id) api.cancelOrder(m.id, m.key).then(mine.set).catch((e) => setError(e instanceof Error ? e.message : null));
                }}
                onTaken={() => {
                  // 받기 → the 후기 sheet always opens (writing is optional); closing it ends the order
                  setReviewOpen(true);
                  const m = myOrder.get();
                  if (m.id) api.orderTaken(m.id, m.key).then(mine.set).catch(() => {});
                }}
                onNew={() => {
                  mine.forget();
                  setMsgs([{ role: 'assistant', text: HELLO }]);
                  setOrder(null);
                  setSent('no');
                }}
              />
              {!!error && (
                <T s={13} c={C.error} style={{ marginTop: 12 }}>
                  {error}
                </T>
              )}
            </View>
          </ScrollView>
        ) : (
        <>
        <ScrollView ref={list} style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 20 }}>
          <View style={{ width: inner, alignSelf: 'center', gap: 12 }}>
            {msgs.map((m, i) => (
              <Bubble key={i} m={m} />
            ))}
            {busy && (
              <View accessibilityLabel="세요가 생각하는 중" style={{ alignSelf: 'flex-start' }}>
                <LoadingMark size={52} />
              </View>
            )}
            {!!error && (
              <T s={13} c={C.error}>
                {error}
              </T>
            )}

            {order && (
              <View style={{ marginTop: 8, borderRadius: 20, borderWidth: 0.5, borderColor: C.line, overflow: 'hidden' }}>
                <View style={{ padding: 18, backgroundColor: C.blueSoft, gap: 2 }}>
                  <T w={600} s={13} c={C.point}>
                    주문서
                  </T>
                  <T w={600} s={19} ls={-0.02}>
                    {order.title}
                  </T>
                </View>
                <View style={{ padding: 18, gap: 4 }}>
                  <Markdown md={order.markdown} />
                </View>
                <View style={{ padding: 18, gap: 10, borderTopWidth: 0.5, borderColor: C.line }}>
                  {sent === 'yes' ? (
                    <View style={{ gap: 6 }}>
                      <T w={600} s={16}>
                        주문을 보냈어요!
                      </T>
                      <T s={14} c={C.sub} lh={1.6}>
                        마켓의 ‘세요에게 말하세요’ 자리에서 진행 상황을 볼 수 있어요. 다 만들면 거기서 바로 받을 수 있게 해 드리고, 앱 알림으로도 알려 드려요.
                      </T>
                      <Btn onPress={() => router.replace('/market')} style={{ height: 48, borderRadius: 14, backgroundColor: C.point, alignItems: 'center', justifyContent: 'center', marginTop: 6 }}>
                        <T w={600} s={16} c={C.white}>
                          마켓으로 가기
                        </T>
                      </Btn>
                    </View>
                  ) : (
                    <>
                      {sent === 'failed' && (
                        <T s={13} c={C.error}>
                          보내지 못했어요. 다시 눌러 주세요.
                        </T>
                      )}
                      <Btn
                        disabled={sent === 'sending'}
                        onPress={submit}
                        style={{ height: 48, borderRadius: 14, backgroundColor: C.point, alignItems: 'center', justifyContent: 'center', opacity: sent === 'sending' ? 0.6 : 1 }}
                      >
                        <T w={600} s={16} c={C.white}>
                          {sent === 'sending' ? '보내는 중…' : '이대로 주문 보내기'}
                        </T>
                      </Btn>
                      <T s={12.5} c={C.muted} center>
                        보내면 마켓에서 진행 상황을 볼 수 있어요. 고칠 게 있으면 아래에 말해 주세요.
                      </T>
                    </>
                  )}
                </View>
              </View>
            )}
          </View>
        </ScrollView>

        {sent !== 'yes' && (
          <View style={{ paddingTop: 8, paddingBottom: 32 }}>
            <View style={{ width: inner, alignSelf: 'center', gap: 8 }}>
              {/* references first: what it should look like matters as much as what it does */}
              {room > 0 && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Btn accessibilityLabel="갤러리에서 사진 고르기" onPress={refs.pickLibrary} style={{ height: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: C.fill, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Icon name="image" size={15} color={C.sub} />
                    <T s={13} c={C.sub}>
                      갤러리
                    </T>
                  </Btn>
                  <PinterestChip refs={refs} query={text || lastAsk} />
                  <T s={12.5} c={C.muted} style={{ flexShrink: 1, marginLeft: 4 }}>
                    마음에 드는 핀의 링크를 붙여 넣어 주세요
                  </T>
                </View>
              )}
              <RefStatus refs={refs} />
              {photos.length > 0 && (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {photos.map((u, i) => (
                    <Btn key={i} accessibilityLabel="사진 빼기" onPress={() => setPhotos(photos.filter((_, k) => k !== i))}>
                      <Image source={{ uri: u }} style={{ width: 56, height: 56, borderRadius: 10 }} />
                    </Btn>
                  ))}
                </View>
              )}
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
                <TextInput
                  ref={input}
                  value={text}
                  onChangeText={(t) => setText(refs.take(t))}
                  placeholder={refPlaceholder(refs, photos.length, order ? '고칠 점을 말해 주세요' : '예: 과외 학생 5명 수업 일정이랑 수업료를 한눈에 보고 싶어요')}
                  placeholderTextColor={C.faint}
                  multiline
                  accessibilityLabel="메시지"
                  onKeyPress={(e) => {
                    const k = e.nativeEvent as { key: string; shiftKey?: boolean; isComposing?: boolean };
                    if (Platform.OS === 'web' && k.key === 'Enter' && !k.shiftKey && !k.isComposing) {
                      (e as unknown as { preventDefault: () => void }).preventDefault();
                      send();
                    }
                  }}
                  style={[{ flex: 1, height: Platform.OS === 'web' ? 38 : undefined, minHeight: 38, maxHeight: 120, borderRadius: 19, backgroundColor: C.canvas, paddingHorizontal: 16, paddingVertical: 9, fontFamily: F[400], fontSize: 15, lineHeight: 20, color: C.ink }, noOutline]}
                />
                <Btn accessibilityLabel="보내기" disabled={busy || (!text.trim() && !photos.length)} onPress={send} style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: C.point, alignItems: 'center', justifyContent: 'center', opacity: busy || (!text.trim() && !photos.length) ? 0.35 : 1 }}>
                  <Icon name="send" size={17} color={C.white} stroke={2} />
                </Btn>
              </View>
            </View>
          </View>
        )}
        </>
        )}
      </KeyboardAvoidingView>
      <FeedbackSheet
        kind="order"
        visible={(reviewOpen || !!mine.order?.taken) && !!mine.order}
        onClose={() => {
          setReviewOpen(false);
          // after 받기, the sheet showing once is the step (writing is optional): the order is
          // finished and 세요에게 말하세요 is open for the next one
          if (mine.order?.taken || mine.order?.status === 'ready') {
            mine.forget();
            router.replace('/market');
          }
        }}
        context={{ order: mine.order?.id ?? '', tool: mine.order?.tool ?? '' }}
      />
    </Screen>
  );
}

/** where my order is: 접수 → 세요가 확인 → 만드는 중 → 준비됐어요 */
function Progress({ o, onCancel, onNew, onTaken }: { o: OrderStatus; onCancel: () => void; onNew: () => void; onTaken: () => void }) {
  const [open, setOpen] = useState(false);
  const at = ORDER_STEPS.findIndex((s) => s.key === o.status);
  const canceled = o.status === 'canceled';
  return (
    <View style={{ borderRadius: 22, backgroundColor: C.white, borderWidth: 0.5, borderColor: C.line, overflow: 'hidden' }}>
      <View style={{ padding: 22, gap: 4, backgroundColor: o.status === 'ready' ? C.blueSoft : C.white }}>
        <T w={600} s={13} c={canceled ? C.muted : C.point}>
          {canceled ? '취소한 주문' : o.status === 'ready' ? '준비됐어요!' : '진행 중인 주문'}
        </T>
        <T w={600} s={22} ls={-0.02}>
          {o.title || '주문 제작'}
        </T>
      </View>

      {!canceled && (
        <View style={{ paddingHorizontal: 22, paddingVertical: 22, gap: 18 }}>
          {/* timeline: dots joined by a line, filled up to where the order is */}
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', paddingTop: 4 }}>
            {ORDER_STEPS.map((s, i) => {
              const done = i <= at;
              const now = i === at;
              return (
                <View key={s.key} style={{ flex: 1, alignItems: 'center', gap: 8 }}>
                  <View style={{ alignSelf: 'stretch', height: 24, justifyContent: 'center' }}>
                    {i > 0 && <View style={{ position: 'absolute', left: 0, right: '50%', height: 3, backgroundColor: done ? C.point : C.line }} />}
                    {i < ORDER_STEPS.length - 1 && <View style={{ position: 'absolute', left: '50%', right: 0, height: 3, backgroundColor: i < at ? C.point : C.line }} />}
                    <View style={{ alignSelf: 'center', width: now ? 24 : 16, height: now ? 24 : 16, borderRadius: 12, backgroundColor: done ? C.point : C.white, borderWidth: done ? 0 : 2, borderColor: C.line, alignItems: 'center', justifyContent: 'center', ...(now ? { shadowColor: C.point, shadowOpacity: 0.35, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } } : {}) }}>
                      {done && <Icon name="check" size={now ? 13 : 10} color={C.white} stroke={2.6} />}
                    </View>
                  </View>
                  <T s={13} w={now ? 600 : 400} c={done ? C.ink : C.muted} center>
                    {s.label}
                  </T>
                </View>
              );
            })}
          </View>
          {!!o.note && (
            <T s={14} lh={1.6} c={C.ink2} center style={{ marginTop: 4 }}>
              세요: {o.note}
            </T>
          )}
          <T s={13} lh={1.6} c={C.muted} center>
            {o.status === 'sent'
              ? '세요가 확인하기 전까지는 취소할 수 있어요. 이 주문이 끝나야 새 주문을 할 수 있어요.'
              : o.status === 'ready'
                ? '아래에서 먼저 써 보고, 마음에 들면 받아서 내 홈에 놓아 보세요.'
                : '다 만들면 여기와 마켓에서 알려 드려요.'}
          </T>
        </View>
      )}

      <View style={{ paddingHorizontal: 22, paddingBottom: 20, gap: 10 }}>
        {o.status === 'ready' && !!o.tool && <ReadyTool id={o.tool} onTake={onTaken} />}
        {o.status === 'sent' && (
          <Btn onPress={onCancel} style={{ height: 44, borderRadius: 14, backgroundColor: C.canvas, alignItems: 'center', justifyContent: 'center' }}>
            <T s={15} c={C.error}>
              주문 취소하기
            </T>
          </Btn>
        )}
        {canceled && (
          <Btn onPress={onNew} style={{ height: 44, borderRadius: 14, backgroundColor: C.canvas, alignItems: 'center', justifyContent: 'center' }}>
            <T s={15} c={C.point}>
              새로 말하기
            </T>
          </Btn>
        )}
        <Btn onPress={() => setOpen((v) => !v)} style={{ alignSelf: 'center', padding: 6 }}>
          <T s={13.5} c={C.sub}>
            {open ? '주문서 접기' : '주문서 보기'}
          </T>
        </Btn>
        {open && (
          <View style={{ gap: 4, paddingTop: 4 }}>
            <Markdown md={o.markdown} />
          </View>
        )}
      </View>
    </View>
  );
}

function Bubble({ m }: { m: Msg }) {
  const mine = m.role === 'user';
  return (
    <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '82%', gap: 6, alignItems: mine ? 'flex-end' : 'flex-start' }}>
      {!!m.images?.length && (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {m.images.map((u, i) => (
            <Image key={i} source={{ uri: u }} style={{ width: 120, height: 120, borderRadius: 14 }} />
          ))}
        </View>
      )}
      {!!m.text && (
        <View style={{ paddingHorizontal: 16, paddingVertical: 11, borderRadius: 20, backgroundColor: mine ? C.point : C.canvas }}>
          <T s={15} lh={1.5} c={mine ? C.white : C.ink}>
            {m.text}
          </T>
        </View>
      )}
    </View>
  );
}

/** just enough Markdown for the 주문서: headings, bullets, checkboxes, paragraphs */
function Markdown({ md }: { md: string }) {
  return (
    <>
      {md.split('\n').map((line, i) => {
        const l = line.trimEnd();
        if (!l.trim()) return <View key={i} style={{ height: 6 }} />;
        if (l.startsWith('# ')) return null; // shown as the card title
        if (l.startsWith('## '))
          return (
            <T key={i} w={600} s={15} style={{ marginTop: 8 }}>
              {l.slice(3)}
            </T>
          );
        const bullet = l.match(/^\s*[-*]\s+(\[[ xX]\]\s+)?(.*)$/);
        if (bullet)
          return (
            <View key={i} style={{ flexDirection: 'row', gap: 8, paddingLeft: 4 }}>
              <T s={14.5} c={C.muted}>
                {bullet[1] ? '☐' : '•'}
              </T>
              <T s={14.5} lh={1.55} c={C.ink2} style={{ flex: 1 }}>
                {bullet[2]}
              </T>
            </View>
          );
        return (
          <T key={i} s={14.5} lh={1.55} c={C.ink2}>
            {l.replace(/\*\*/g, '')}
          </T>
        );
      })}
    </>
  );
}

/** a ready order's tool: try it right here, then 받기 */
function ReadyTool({ id, onTake }: { id: string; onTake: () => void }) {
  const [tool, setTool] = useState<{ name: string; html: string } | null>(null);
  useEffect(() => {
    api
      .copy(id)
      .then((t) => setTool({ name: t.name, html: t.html }))
      .catch(() => {});
  }, [id]);
  if (!tool) return <View style={{ height: 320, borderRadius: 16, backgroundColor: C.canvas }} />;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ height: 360, borderRadius: 16, overflow: 'hidden', borderWidth: 0.5, borderColor: 'rgba(0,0,0,0.12)', backgroundColor: C.white }}>
        <AppFrame html={withImportMark(tool.html)} state={{}} />
      </View>
      <T s={12.5} c={C.muted} center>
        여기서 적은 건 저장되지 않아요
      </T>
      <GetButton tool={{ id, name: tool.name, html: tool.html }} wide onTake={onTake} />
    </View>
  );
}
