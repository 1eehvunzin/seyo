import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { LoginSheet, Sheet } from '@/components/Sheets';
import { Avatar } from '@/components/Avatar';
import { ToolIcon } from '@/components/ToolIcon';
import { Btn, Icon, T } from '@/components/ui';
import { api } from '@/lib/api';
import type { Person } from '@/lib/page';
import { useStore } from '@/store';
import { C } from '@/theme';

type Maker = Awaited<ReturnType<typeof api.maker>>;

/**
 * 만든 사람 프로필 (modal): face, name, bio, their 마켓 tools, 팔로우.
 * One-way follow only: seyo has no DMs or comments between people here.
 */
export function MakerSheet({ userId: first, visible, onClose, list: firstList }: { userId: string; visible: boolean; onClose: () => void; /** open straight on a 팔로워/팔로잉 list */ list?: 'followers' | 'following' }) {
  // inside the sheet you can walk: profile → its followers → someone's profile → …
  const [userId, setUserId] = useState(first);
  const [list, setList] = useState<'followers' | 'following' | null>(firstList ?? null);
  // (the parent remounts this sheet with a new `key` to start over)
  const [got, setGot] = useState<{ k: string; people: Person[] } | null>(null);
  const k = `${userId}:${list}`;
  const people = got?.k === k ? got.people : null;
  useEffect(() => {
    if (!visible || !list) return;
    api
      .people(userId, list)
      .then((p) => setGot({ k: `${userId}:${list}`, people: p }))
      .catch(() => setGot({ k: `${userId}:${list}`, people: [] }));
  }, [visible, list, userId]);
  const { loggedIn, login } = useStore();
  const [m, setM] = useState<Maker | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  useEffect(() => {
    if (!visible) return;
    api.maker(userId).then(setM).catch(() => {});
  }, [visible, userId, loggedIn]);

  const toggle = () => {
    if (!m) return;
    if (!loggedIn) return setLoginOpen(true);
    const on = !m.following;
    setM({ ...m, following: on, followers: m.followers + (on ? 1 : -1) });
    api
      .follow(userId, on)
      .then((r) => setM((x) => (x ? { ...x, ...r } : x)))
      .catch(() => setM((x) => (x ? { ...x, following: !on, followers: x.followers - (on ? 1 : -1) } : x)));
  };

  return (
    <Sheet visible={visible} onDismiss={onClose} width={460} label="만든 사람">
      {list ? (
        <View style={{ padding: 24, gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Btn accessibilityLabel="뒤로" onPress={() => setList(null)} style={{ padding: 4 }}>
              <Icon name="back" size={20} color={C.point} stroke={2} />
            </Btn>
            <T w={600} s={18}>
              {list === 'followers' ? '팔로워' : '팔로잉'}
            </T>
          </View>
          <ScrollView style={{ maxHeight: 420 }}>
            {people === null ? null : !people.length ? (
              <T s={14} c={C.muted} style={{ paddingVertical: 20 }} center>
                {list === 'followers' ? '아직 팔로워가 없어요' : '아직 팔로우한 사람이 없어요'}
              </T>
            ) : (
              people.map((p) => (
                <Btn
                  key={p.id}
                  onPress={() => {
                    setUserId(p.id);
                    setList(null);
                  }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}
                >
                  <Avatar p={p} size={40} />
                  <View style={{ flex: 1 }}>
                    <T w={500} s={15}>
                      {p.name}
                    </T>
                    {!!p.handle && (
                      <T s={12.5} c={C.muted}>
                        @{p.handle}
                      </T>
                    )}
                  </View>
                </Btn>
              ))
            )}
          </ScrollView>
        </View>
      ) : !m ? (
        <View style={{ height: 280 }} />
      ) : (
        <View style={{ padding: 28, gap: 20 }}>
          <View style={{ alignItems: 'center', gap: 10 }}>
            <Avatar p={m.maker} size={84} />
            <View style={{ alignItems: 'center', gap: 2 }}>
              <T w={600} s={22} ls={-0.02}>
                {m.maker.name}
              </T>
              {!!m.maker.handle && (
                <T s={14} c={C.muted}>
                  @{m.maker.handle}
                </T>
              )}
            </View>
            {!!m.maker.bio && (
              <T s={14.5} c={C.sub} center>
                {m.maker.bio}
              </T>
            )}
          </View>

          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 36 }}>
            {(
              [
                ['팔로워', m.followers, 'followers'],
                ['팔로잉', m.followingCount, 'following'],
                ['도구', m.tools.length, null],
              ] as const
            ).map(([k, v, l]) => (
              <Btn key={k} disabled={!l} readOnly={!l} accessibilityLabel={`${k} ${v}`} onPress={() => l && setList(l)} style={{ alignItems: 'center', gap: 2 }}>
                <T w={600} s={18}>
                  {v}
                </T>
                <T s={12.5} c={l ? C.sub : C.muted}>
                  {k}
                </T>
              </Btn>
            ))}
          </View>

          {!m.me && (
            <Btn onPress={toggle} accessibilityState={{ selected: m.following }} style={{ height: 44, borderRadius: 14, backgroundColor: m.following ? C.canvas : C.point, alignItems: 'center', justifyContent: 'center' }}>
              <T w={600} s={15} c={m.following ? C.ink : C.white}>
                {m.following ? '팔로잉' : '팔로우'}
              </T>
            </Btn>
          )}

          <View style={{ gap: 8 }}>
              <T w={600} s={15}>
                {m.me ? '내가 만든 도구' : `${m.maker.name}님이 만든 도구`}
              </T>
              {!m.tools.length && (
                <T s={13.5} c={C.muted}>
                  아직 마켓에 올린 도구가 없어요
                </T>
              )}
              <ScrollView style={{ maxHeight: 220 }}>
                {m.tools.map((t) => (
                  <Btn
                    key={t.id}
                    onPress={() => {
                      onClose();
                      router.push({ pathname: '/get/[id]', params: { id: t.id } });
                    }}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}
                  >
                    <ToolIcon name={t.name} html={t.html} size={44} />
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
              </ScrollView>
          </View>
        </View>
      )}
      <LoginSheet
        visible={loginOpen}
        onDismiss={() => setLoginOpen(false)}
        title="로그인하고 팔로우하기"
        sub="팔로우한 사람이 새 도구를 올리면 마켓에서 먼저 보여 드려요."
        onLogin={(p) => {
          login(p);
          setLoginOpen(false);
        }}
      />
    </Sheet>
  );
}
