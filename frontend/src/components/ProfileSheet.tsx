import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { MakerSheet } from '@/components/MakerSheet';
import { Sheet } from '@/components/Sheets';
import { ToolIcon } from '@/components/ToolIcon';
import { Btn, noOutline, PrimaryButton, T } from '@/components/ui';
import { api, Me } from '@/lib/api';
import { pickAvatar } from '@/lib/attach';
import { useStore } from '@/store';
import { C, F } from '@/theme';

type Stats = Awaited<ReturnType<typeof api.maker>>;

/**
 * 내 프로필 (logged-in only): photo, 닉네임 (may repeat), @아이디 (unique, like Instagram), 한 줄 소개,
 * followers · following, and the tools I put on the 마켓.
 */
export function ProfileSheet({ visible, me, onClose }: { visible: boolean; me: Me | null; onClose: () => void }) {
  const { updateProfile } = useStore();
  const [name, setName] = useState(me?.named ? me.name : '');
  const [handle, setHandle] = useState(me?.handle ?? '');
  const [bio, setBio] = useState(me?.bio ?? '');
  const [photo, setPhoto] = useState(me?.photo ?? '');
  const [check, setCheck] = useState<{ h: string; ok: boolean; reason: string } | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'failed'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [people, setPeople] = useState<'followers' | 'following' | null>(null);

  useEffect(() => {
    if (visible && me) api.maker(me.id).then(setStats).catch(() => {});
  }, [visible, me]);

  // @아이디 availability while typing (a beat after the last key)
  const h = handle.trim().replace(/^@/, '').toLowerCase();
  useEffect(() => {
    if (!h || h === (me?.handle ?? '')) return;
    const t = setTimeout(() => {
      api
        .handleFree(h)
        .then((r) => setCheck({ h, ...r }))
        .catch(() => {});
    }, 350);
    return () => clearTimeout(t);
  }, [h, me?.handle]);
  const status = !h || h === me?.handle ? null : check?.h === h ? check : null;

  const save = async () => {
    setState('saving');
    setError(null);
    try {
      await updateProfile({ name: name.trim() || undefined, handle: h, bio: bio.trim(), photo });
      setState('idle');
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : null);
      setState('failed');
    }
  };
  const field = { height: 48, borderRadius: 14, backgroundColor: C.canvas, paddingHorizontal: 16, fontFamily: F[400], fontSize: 16, color: C.ink } as const;
  const face = { photo: photo || undefined, initial: name.trim()[0] || me?.initial || '나', bg: me?.bg ?? C.blueSoft };

  return (
    <Sheet visible={visible} onDismiss={onClose} width={460} label="내 프로필">
      <ScrollView style={{ maxHeight: 720 }} contentContainerStyle={{ padding: 24, gap: 18 }}>
        <View style={{ alignItems: 'center', gap: 10 }}>
          <Btn accessibilityLabel="프로필 사진 바꾸기" onPress={() => pickAvatar().then((u) => u && setPhoto(u))}>
            <Avatar p={face} size={92} />
            <View style={{ position: 'absolute', right: -2, bottom: -2, width: 30, height: 30, borderRadius: 15, backgroundColor: C.point, borderWidth: 2.5, borderColor: C.white, alignItems: 'center', justifyContent: 'center' }}>
              <T w={600} s={16} c={C.white} style={{ lineHeight: 18 }}>
                +
              </T>
            </View>
          </Btn>
          {!!photo && (
            <Btn onPress={() => setPhoto('')} hitSlop={6}>
              <T s={13} c={C.muted}>
                사진 지우기
              </T>
            </Btn>
          )}
        </View>

        {stats && (
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 36 }}>
            {(
              [
                ['팔로워', stats.followers, 'followers'],
                ['팔로잉', stats.followingCount, 'following'],
                ['도구', stats.tools.length, null],
              ] as const
            ).map(([k, v, l]) => (
              <Btn key={k} disabled={!l} readOnly={!l} accessibilityLabel={`${k} ${v}`} onPress={() => l && setPeople(l)} style={{ alignItems: 'center', gap: 2 }}>
                <T w={600} s={18}>
                  {v}
                </T>
                <T s={12.5} c={l ? C.sub : C.muted}>
                  {k}
                </T>
              </Btn>
            ))}
          </View>
        )}

        <View style={{ gap: 10 }}>
          <TextInput value={name} onChangeText={setName} placeholder="닉네임 (다른 사람과 겹쳐도 돼요)" placeholderTextColor={C.faint} maxLength={20} accessibilityLabel="닉네임" style={[field, noOutline]} />
          <View style={[field, { flexDirection: 'row', alignItems: 'center', gap: 2 }]}>
            <T s={16} c={C.muted}>
              @
            </T>
            <TextInput
              value={handle.replace(/^@/, '')}
              onChangeText={(t) => setHandle(t.replace(/\s/g, '').toLowerCase())}
              placeholder="아이디 (나만 쓰는 이름)"
              placeholderTextColor={C.faint}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={20}
              accessibilityLabel="아이디"
              style={[{ flex: 1, height: 48, fontFamily: F[400], fontSize: 16, color: C.ink }, noOutline]}
            />
          </View>
          {status && (
            <T s={12.5} c={status.ok ? C.point : C.error} style={{ paddingHorizontal: 4 }}>
              {status.ok ? '쓸 수 있는 아이디예요' : status.reason}
            </T>
          )}
          <TextInput value={bio} onChangeText={setBio} placeholder="한 줄 소개 (예: 공부 플래너 만드는 사람)" placeholderTextColor={C.faint} maxLength={60} accessibilityLabel="한 줄 소개" style={[field, noOutline]} />
        </View>

        {!!stats?.tools.length && (
          <View style={{ gap: 6 }}>
            <T w={600} s={15}>
              마켓에 올린 도구
            </T>
            {stats.tools.map((t) => (
              <Btn
                key={t.id}
                onPress={() => {
                  onClose();
                  router.push({ pathname: '/get/[id]', params: { id: t.id } });
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 }}
              >
                <ToolIcon name={t.name} html={t.html} size={40} />
                <View style={{ flex: 1 }}>
                  <T w={500} s={15} numberOfLines={1}>
                    {t.name}
                  </T>
                  <T s={12.5} c={C.muted}>
                    {t.copies}명이 받았어요
                  </T>
                </View>
              </Btn>
            ))}
          </View>
        )}

        {state === 'failed' && (
          <T s={13} c={C.error}>
            {error || '저장하지 못했어요. 다시 눌러 주세요.'}
          </T>
        )}
        <PrimaryButton label={state === 'saving' ? '저장하는 중…' : '저장'} onPress={save} disabled={state === 'saving' || !name.trim() || (!!status && !status.ok)} h={50} />
      </ScrollView>
      {me && <MakerSheet key={people ?? 'none'} userId={me.id} list={people ?? undefined} visible={!!people} onClose={() => setPeople(null)} />}
    </Sheet>
  );
}
