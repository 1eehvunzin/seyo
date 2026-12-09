import { ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Btn, Icon, noOutline, T } from '@/components/ui';
import { api, type PageComment } from '@/lib/api';
import type { Person } from '@/lib/page';
import { C, F } from '@/theme';

const PIN = 34;
const CARD_W = 300;

/**
 * 피그마식 버블 댓글 over a page. Pins sit where they were dropped (x/y as fractions of the page);
 * tap a pin for its thread (replies, 해결, 지우기). In 댓글 mode a tap on the page drops a new pin.
 * Only people on the page see them; the server pushes a notification to the others.
 */
export function CommentLayer({ pageId, me, placing, onPlaced, openId }: { pageId: string; me: Person; placing: boolean; onPlaced: () => void; openId?: string }) {
  const [list, setList] = useState<PageComment[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [open, setOpen] = useState<string | null>(openId ?? null);
  const [draft, setDraft] = useState<{ x: number; y: number } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const box = useRef<ComponentRef<typeof View>>(null);

  const load = useCallback(() => {
    api
      .comments(pageId)
      .then(setList)
      .catch(() => {});
  }, [pageId]);
  useEffect(() => {
    load();
    const t = setInterval(load, 20000); // others' new comments show up without reopening
    return () => clearInterval(t);
  }, [load]);

  const pins = list.filter((c) => !c.parentId && !c.resolved);
  const thread = (id: string) => list.filter((c) => c.id === id || c.parentId === id);

  const at = (x: number, y: number) => ({ left: x * size.w, top: y * size.h });
  // keep the card inside the page: open to the right of the pin, or to its left near the edge
  const cardPos = (x: number, y: number) => {
    const p = at(x, y);
    const left = p.left + PIN + 8 + CARD_W > size.w ? Math.max(8, p.left - CARD_W - 8) : p.left + PIN + 8;
    const top = Math.min(Math.max(8, p.top - PIN), Math.max(8, size.h - 320));
    return { left, top };
  };

  return (
    <View ref={box} pointerEvents="box-none" style={StyleSheet.absoluteFill} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {/* 댓글 mode: a tap anywhere drops a pin there */}
      {placing && (
        <Pressable
          accessibilityLabel="댓글 달 곳 누르기"
          onPress={(e) => {
            let { locationX, locationY } = e.nativeEvent;
            if (Platform.OS === 'web' && box.current) {
              // the page the event reports against can be a child; measure against this layer itself
              const r = (box.current as unknown as HTMLElement).getBoundingClientRect();
              const ne = e.nativeEvent as unknown as { clientX?: number; clientY?: number; pageX: number; pageY: number };
              locationX = (ne.clientX ?? ne.pageX) - r.left;
              locationY = (ne.clientY ?? ne.pageY) - r.top;
            }
            if (!size.w || !size.h) return;
            setOpen(null);
            setDraft({ x: Math.min(1, Math.max(0, locationX / size.w)), y: Math.min(1, Math.max(0, locationY / size.h)) });
          }}
          style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,122,255,0.04)', ...(Platform.OS === 'web' ? ({ cursor: 'crosshair' } as object) : {}) }]}
        />
      )}

      {pins.map((c) => (
        <Pin key={c.id} p={c.author} count={thread(c.id).length} on={open === c.id} style={at(c.x, c.y)} onPress={() => setOpen(open === c.id ? null : c.id)} />
      ))}
      {draft && <Pin p={me} style={at(draft.x, draft.y)} on onPress={() => setDraft(null)} />}

      {open && pins.some((c) => c.id === open) && (
        <View style={[styles.card, cardPos(pins.find((c) => c.id === open)!.x, pins.find((c) => c.id === open)!.y)]}>
          <Thread
            items={thread(open)}
            me={me}
            onReply={(text) => api.addComment(pageId, { text, parentId: open }).then(load)}
            onResolve={() => {
              api.patchComment(open, { resolved: true }).then(load);
              setOpen(null);
            }}
            onDelete={(id) => {
              api.deleteComment(id).then(load);
              if (id === open) setOpen(null);
            }}
            onClose={() => setOpen(null)}
          />
        </View>
      )}

      {draft && (
        <View style={[styles.card, cardPos(draft.x, draft.y)]}>
          <Composer
            autoFocus
            placeholder="댓글 남기기"
            onSend={(text) =>
              api
                .addComment(pageId, { text, x: draft.x, y: draft.y })
                .then((c) => {
                  setFailed(null);
                  setDraft(null);
                  setOpen(c.id);
                  onPlaced();
                  load();
                })
                .catch((e) => setFailed(e instanceof Error ? e.message : '댓글을 남기지 못했어요'))
            }
            onCancel={() => setDraft(null)}
          />
          {failed && (
            <T s={12.5} c={C.error} style={{ paddingHorizontal: 14, paddingBottom: 10 }}>
              {failed}
            </T>
          )}
        </View>
      )}
    </View>
  );
}

/** the bubble: a round avatar in a speech-bubble shape whose sharp corner points at the spot */
function Pin({ p, count, on, style, onPress }: { p: Person; count?: number; on?: boolean; style: { left: number; top: number }; onPress: () => void }) {
  return (
    <Btn
      accessibilityLabel={`${p.name}의 댓글${count && count > 1 ? `, 답글 ${count - 1}개` : ''}`}
      onPress={onPress}
      style={{
        position: 'absolute',
        left: style.left,
        top: style.top - PIN,
        width: PIN,
        height: PIN,
        padding: 3,
        borderRadius: PIN / 2,
        borderBottomLeftRadius: 4,
        backgroundColor: on ? C.point : C.white,
        shadowColor: '#000',
        shadowOpacity: 0.18,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
        elevation: 4,
      }}
    >
      <Avatar p={p} size={PIN - 6} />
      {!!count && count > 1 && (
        <View style={{ position: 'absolute', right: -6, top: -6, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' }}>
          <T w={600} s={10.5} c={C.white}>
            {count}
          </T>
        </View>
      )}
    </Btn>
  );
}

function Thread({ items, me, onReply, onResolve, onDelete, onClose }: { items: PageComment[]; me: Person; onReply: (t: string) => Promise<unknown>; onResolve: () => void; onDelete: (id: string) => void; onClose: () => void }) {
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, paddingHorizontal: 8, paddingTop: 8 }}>
        <Btn accessibilityLabel="해결" onPress={onResolve} style={styles.iconBtn}>
          <Icon name="check" size={16} color={C.sub} stroke={2} />
        </Btn>
        <Btn accessibilityLabel="닫기" onPress={onClose} style={styles.iconBtn}>
          <Icon name="close" size={14} color={C.sub} stroke={2} />
        </Btn>
      </View>
      <ScrollView style={{ maxHeight: 240 }} contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 6, gap: 12 }}>
        {items.map((c) => (
          <View key={c.id} style={{ flexDirection: 'row', gap: 10 }}>
            <Avatar p={c.author} size={26} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                <T w={600} s={13.5}>
                  {c.author.name}
                </T>
                <T s={11.5} c={C.muted}>
                  {ago(c.createdAt)}
                </T>
                {c.author.id === me.id && (
                  <T s={11.5} c={C.muted} onPress={() => onDelete(c.id)} accessibilityRole="button" style={{ marginLeft: 'auto' }}>
                    지우기
                  </T>
                )}
              </View>
              <T s={14} lh={1.5} c={C.ink2}>
                {c.text}
              </T>
            </View>
          </View>
        ))}
      </ScrollView>
      <Composer placeholder="답글" onSend={onReply} />
    </View>
  );
}

function Composer({ placeholder, autoFocus, onSend, onCancel }: { placeholder: string; autoFocus?: boolean; onSend: (t: string) => Promise<unknown>; onCancel?: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    onSend(t)
      .then(() => setText(''))
      .catch(() => {})
      .finally(() => setBusy(false));
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, padding: 10, borderTopWidth: onCancel ? 0 : 0.5, borderColor: C.line }}>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder={placeholder}
        placeholderTextColor={C.faint}
        autoFocus={autoFocus}
        multiline
        maxLength={1000}
        accessibilityLabel={placeholder}
        onKeyPress={(e) => {
          const k = e.nativeEvent as { key: string; shiftKey?: boolean; isComposing?: boolean };
          if (Platform.OS === 'web' && k.key === 'Enter' && !k.shiftKey && !k.isComposing) {
            (e as unknown as { preventDefault: () => void }).preventDefault();
            send();
          }
          if (Platform.OS === 'web' && k.key === 'Escape') onCancel?.();
        }}
        style={[{ flex: 1, minHeight: 34, maxHeight: 100, borderRadius: 17, backgroundColor: C.canvas, paddingHorizontal: 12, paddingVertical: 7, fontFamily: F[400], fontSize: 14, lineHeight: 20, color: C.ink }, noOutline]}
      />
      <Btn accessibilityLabel="보내기" disabled={!text.trim() || busy} onPress={send} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: C.point, alignItems: 'center', justifyContent: 'center', opacity: !text.trim() || busy ? 0.35 : 1 }}>
        <Icon name="send" size={15} color={C.white} stroke={2} />
      </Btn>
    </View>
  );
}

function ago(iso: string | null) {
  if (!iso) return '';
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  if (m < 60 * 24) return `${Math.floor(m / 60)}시간 전`;
  return `${Math.floor(m / 1440)}일 전`;
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    width: CARD_W,
    borderRadius: 16,
    backgroundColor: C.white,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
    borderWidth: 0.5,
    borderColor: 'rgba(0,0,0,0.06)',
  },
  iconBtn: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
