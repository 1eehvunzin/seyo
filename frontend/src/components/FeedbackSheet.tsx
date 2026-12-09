import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { Sheet } from '@/components/Sheets';
import { Btn, noOutline, PrimaryButton, T } from '@/components/ui';
import { api } from '@/lib/api';
import { C, F } from '@/theme';

type Kind = 'edit' | 'request' | 'order';

const COPY: Record<Kind, { title: string; sub: string; placeholder: string; done: string }> = {
  order: {
    title: '주문 제작 후기',
    sub: '세요가 만들어 드린 도구는 어땠나요? 마음에 든 점, 아쉬운 점, 더 바라는 점 무엇이든 들려주세요.',
    placeholder: '예: 원하던 대로 나왔어요! 수업료 합계가 월별로도 보이면 좋겠어요',
    done: '고마워요! 다음 도구를 만들 때 꼭 참고할게요.',
  },
  edit: {
    title: '말로 고치기 후기',
    sub: '아직 실험실(베타) 기능이에요. 잘 된 것, 안 된 것, 바랐던 것 무엇이든 들려주세요. 하나하나 읽고 고쳐요.',
    placeholder: '예: 버튼 색은 잘 바뀌었는데 표 칸 늘리기는 안 됐어요',
    done: '고마워요! 꼼꼼히 읽어 볼게요.',
  },
  request: {
    title: '세요에게 말하세요',
    sub: '마켓에 없는 도구가 필요하면 말해 주세요. seyo 엔지니어가 직접 만들어 드려요(주문 제작). 다 되면 받은 연락처로 알려 드려요.',
    placeholder: '예: 과외 학생 5명 수업 일정이랑 수업료 받은 날을 한눈에 보는 도구가 필요해요. 매주 화·목 수업이고…',
    done: '잘 받았어요! 엔지니어가 읽고 연락드릴게요.',
  },
};

/** 후기 (실험실) and 세요에게 말하세요 (주문 제작): a short form that goes to the seyo team. */
export function FeedbackSheet({ kind, visible, onClose, context }: { kind: Kind; visible: boolean; onClose: () => void; context?: Record<string, string> }) {
  const c = COPY[kind];
  const [text, setText] = useState('');
  const [contact, setContact] = useState('');
  const [stars, setStars] = useState(0);
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const close = () => {
    onClose();
    if (state === 'sent') {
      setText('');
      setContact('');
      setState('idle');
    }
  };
  const send = async () => {
    setState('sending');
    try {
      await api.feedback(text.trim() || '(별점만)', kind, { ...context, ...(contact.trim() ? { contact: contact.trim() } : {}), ...(stars ? { stars: String(stars) } : {}) });
      setState('sent');
    } catch {
      setState('failed');
    }
  };
  const input = { borderRadius: 14, backgroundColor: C.canvas, paddingHorizontal: 16, fontFamily: F[400], fontSize: 15, color: C.ink } as const;
  return (
    <Sheet visible={visible} onDismiss={close} width={480} label={c.title}>
      <View style={{ padding: 24, gap: 16 }}>
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T w={600} s={21} ls={-0.02}>
              {c.title}
            </T>
            {kind === 'edit' && <BetaTag />}
          </View>
          <T s={14} lh={1.6} c={C.sub}>
            {c.sub}
          </T>
        </View>
        {state === 'sent' ? (
          <View style={{ gap: 16 }}>
            <T w={500} s={16}>
              {c.done}
            </T>
            <PrimaryButton label="닫기" onPress={close} h={50} />
          </View>
        ) : (
          <>
            <TextInput value={text} onChangeText={setText} multiline placeholder={c.placeholder} placeholderTextColor={C.faint} accessibilityLabel={c.title} maxLength={2000} style={[input, { minHeight: 140, paddingTop: 14, textAlignVertical: 'top' }, noOutline]} />
            {kind === 'order' && <Stars value={stars} onChange={setStars} size={34} />}
            {kind === 'request' && (
              <TextInput value={contact} onChangeText={setContact} placeholder="연락받을 곳 (이메일·카카오톡 ID·X 아이디)" placeholderTextColor={C.faint} accessibilityLabel="연락받을 곳" autoCapitalize="none" maxLength={120} style={[input, { height: 48 }, noOutline]} />
            )}
            {state === 'failed' && (
              <T s={13} c={C.error}>
                보내지 못했어요. 잠시 후 다시 눌러 주세요.
              </T>
            )}
            <PrimaryButton label={state === 'sending' ? '보내는 중…' : kind === 'request' ? '의뢰 보내기' : '후기 보내기'} onPress={send} disabled={(kind === 'order' ? !stars : !text.trim()) || state === 'sending' || (kind === 'request' && !contact.trim())} h={50} />
          </>
        )}
      </View>
    </Sheet>
  );
}

/** 실험실 · 베타 tag */
export function BetaTag() {
  return (
    <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, backgroundColor: C.blueSoft }}>
      <T w={600} s={11} c={C.point}>
        실험실 · 베타
      </T>
    </View>
  );
}

/** a small text link */
export function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Btn onPress={onPress} accessibilityRole="link" hitSlop={8}>
      <T s={12.5} w={600} c={C.point}>
        {label}
      </T>
    </Btn>
  );
}

/** 별점: five stars, tap to rate */
export function Stars({ value, onChange, size = 28 }: { value: number; onChange?: (n: number) => void; size?: number }) {
  return (
    <View accessibilityRole={onChange ? 'adjustable' : 'image'} accessibilityLabel={`별점 ${value}점`} style={{ flexDirection: 'row', gap: size * 0.18, alignSelf: onChange ? 'center' : 'flex-start' }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Btn key={n} disabled={!onChange} accessibilityLabel={`${n}점`} onPress={() => onChange?.(n)} hitSlop={4}>
          <T s={size} c={n <= Math.round(value) ? '#F5B83D' : C.line} style={{ lineHeight: size * 1.15 }}>
            ★
          </T>
        </Btn>
      ))}
    </View>
  );
}
