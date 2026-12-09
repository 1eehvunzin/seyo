import { useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';
import { Sheet } from '@/components/Sheets';
import { noOutline, PrimaryButton, T } from '@/components/ui';
import { api } from '@/lib/api';
import { useStore } from '@/store';
import { C, F } from '@/theme';

/**
 * 회원가입 마무리 (once, right after 약관 동의): @아이디 (unique, like Instagram) and 닉네임 (may
 * repeat). Required: no way around it but finishing. The nickname starts from what the login gave.
 */
export function SignupSheet({ visible }: { visible: boolean }) {
  const { me, updateProfile } = useStore();
  const [name, setName] = useState(me?.named ? me.name : '');
  const [handle, setHandle] = useState('');
  const [check, setCheck] = useState<{ h: string; ok: boolean; reason: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const h = handle.trim().replace(/^@/, '').toLowerCase();

  useEffect(() => {
    if (!h) return;
    const t = setTimeout(() => {
      api
        .handleFree(h)
        .then((r) => setCheck({ h, ...r }))
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [h]);
  const status = h && check?.h === h ? check : null;
  const ready = !!name.trim() && !!status?.ok;

  const done = async () => {
    setBusy(true);
    setError(null);
    try {
      await updateProfile({ name: name.trim(), handle: h });
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장하지 못했어요. 다시 눌러 주세요');
    } finally {
      setBusy(false);
    }
  };
  const field = { height: 50, borderRadius: 14, backgroundColor: C.canvas, paddingHorizontal: 16, fontFamily: F[400], fontSize: 16, color: C.ink } as const;

  return (
    <Sheet visible={visible} onDismiss={() => {}} width={440} label="프로필 만들기">
      <View style={{ padding: 28, gap: 20 }}>
        <View style={{ gap: 6 }}>
          <T w={600} s={24} ls={-0.03} accessibilityRole="header">
            반가워요! 이름을 정해 주세요
          </T>
          <T s={14.5} lh={1.6} c={C.sub}>
            아이디는 나만 쓰는 이름이고, 닉네임은 함께 쓰는 페이지와 마켓에 보여요.
          </T>
        </View>
        <View style={{ gap: 8 }}>
          <T w={600} s={13} c={C.sub}>
            아이디
          </T>
          <View style={[field, { flexDirection: 'row', alignItems: 'center', gap: 2 }]}>
            <T s={16} c={C.muted}>
              @
            </T>
            <TextInput
              value={handle}
              onChangeText={(t) => setHandle(t.replace(/\s/g, '').toLowerCase())}
              placeholder="영어 소문자·숫자·.·_ 3~20자"
              placeholderTextColor={C.faint}
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus
              maxLength={20}
              accessibilityLabel="아이디"
              style={[{ flex: 1, height: 50, fontFamily: F[400], fontSize: 16, color: C.ink }, noOutline]}
            />
          </View>
          {status && (
            <T s={12.5} c={status.ok ? C.point : C.error} style={{ paddingHorizontal: 4 }}>
              {status.ok ? '쓸 수 있는 아이디예요' : status.reason}
            </T>
          )}
        </View>
        <View style={{ gap: 8 }}>
          <T w={600} s={13} c={C.sub}>
            닉네임
          </T>
          <TextInput value={name} onChangeText={setName} placeholder="다른 사람과 겹쳐도 돼요" placeholderTextColor={C.faint} maxLength={20} accessibilityLabel="닉네임" style={[field, noOutline]} />
        </View>
        {error && (
          <T s={13} c={C.error}>
            {error}
          </T>
        )}
        <PrimaryButton label={busy ? '만드는 중…' : '시작하기'} onPress={done} disabled={!ready || busy} h={52} />
      </View>
    </Sheet>
  );
}
