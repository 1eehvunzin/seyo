import { DotStar } from '@/components/BrandLockup';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Coach } from '@/components/Coach';
import { GetButton } from '@/components/GetButton';
import { AppFrame } from '@/components/AppFrame';
import { ToolIcon } from '@/components/ToolIcon';
import { users } from '@/components/MarketCard';
import { Btn, Icon, PrimaryButton, Screen, T, useLayout } from '@/components/ui';
import { api } from '@/lib/api';
import { MakerSheet } from '@/components/MakerSheet';
import { Avatar } from '@/components/Avatar';
import { withImportMark } from '@/lib/vibecode';
import { useStore } from '@/store';
import { C } from '@/theme';

type Shared = Awaited<ReturnType<typeof api.copy>>;

/**
 * A tool's page (App Store product page), also the 담기 링크 https://app.sayitseyo.kr/get/<id>.
 * Anyone can open it: icon, name, maker, 받기 — then the live tool to try right here. 받기 makes your
 * own blank copy on your home; only the tool comes along, never the maker's data.
 */
export default function Get() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ready } = useStore();
  const { width, height, gutter, phone } = useLayout();
  const [shared, setShared] = useState<Shared | null>(null);
  const [failed, setFailed] = useState(false);
  const [makerOpen, setMakerOpen] = useState(false);

  useEffect(() => {
    if (!id) return;
    api
      .copy(id)
      .then(setShared)
      .catch(() => setFailed(true));
  }, [id]);

  if (!ready) return null;

  if (failed)
    return (
      <Screen>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 20, padding: 32 }}>
          <DotStar size={88} />
          <T w={600} s={24} ls={-0.03} center>
            이 도구를 찾을 수 없어요
          </T>
          <T s={15} lh={1.6} c={C.sub} center>
            만든 사람이 마켓에서 내렸거나 지웠을 수 있어요.
          </T>
          <PrimaryButton label="마켓 둘러보기" onPress={() => router.replace('/market')} />
        </View>
      </Screen>
    );

  const pad = phone ? 18 : Math.max(gutter, 32);
  const inner = Math.min(width, 1280) - pad * 2;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/market'));

  return (
    <Screen bg={C.white}>
      <View style={{ height: 52, justifyContent: 'center', paddingHorizontal: pad - 10 }}>
        <Btn accessibilityLabel="마켓으로" onPress={back} style={{ flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start', padding: 6 }}>
          <Icon name="back" size={20} color={C.point} stroke={2} />
          <T s={16} c={C.point}>
            마켓
          </T>
        </Btn>
      </View>
      {!shared ? null : (
        <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
          <View style={{ width: inner, alignSelf: 'center', gap: 24 }}>
            {/* header: icon · name · maker (tap → profile) | 받기 on the right */}
            <View style={{ flexDirection: 'row', flexWrap: phone ? 'wrap' : 'nowrap', alignItems: 'center', gap: phone ? 14 : 22, paddingTop: 6 }}>
              <ToolIcon name={shared.name} html={shared.html} size={phone ? 84 : 112} />
              <View style={{ flex: 1, gap: 6 }}>
                <T w={600} s={phone ? 23 : 28} ls={-0.03} numberOfLines={2} accessibilityRole="header">
                  {shared.name}
                </T>
                <Btn accessibilityLabel={`만든 사람 ${shared.owner.name} 프로필 보기`} onPress={() => setMakerOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' }}>
                  <Avatar p={shared.owner} size={24} />
                  <T s={15} c={C.point}>
                    {shared.owner.name}
                  </T>
                </Btn>
                {shared.copies !== undefined && (
                  <T s={13} c={C.muted}>
                    {users(shared.copies)}
                  </T>
                )}
              </View>
              {phone ? (
                <View style={{ width: '100%' }}>
                  <GetButton tool={{ id, name: shared.name, html: shared.html }} wide />
                </View>
              ) : (
                <GetButton tool={{ id, name: shared.name, html: shared.html }} big />
              )}
            </View>

            {!!shared.desc && (
              <T s={16} lh={1.75} c={C.ink2}>
                {shared.desc}
              </T>
            )}

            <View style={{ paddingTop: 8, gap: 10 }}>
              <T w={600} s={22} ls={-0.02}>
                받으면
              </T>
              <T s={15} lh={1.65} c={C.ink2}>
                {'내 홈에 아이콘이나 위젯으로 놓여요. 아이패드·폰·웹 어디서 열어도 적은 내용이 그대로 이어져요.\n말로 고쳐 쓸 수도 있어요. 만든 사람의 데이터는 오지 않아요.'}
              </T>
            </View>

            <View style={{ paddingTop: 8, gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
                <T w={600} s={22} ls={-0.02}>
                  미리 써 보기
                </T>
                <T s={13} c={C.muted}>
                  여기서 적은 건 저장되지 않아요
                </T>
              </View>
              <LiveTool html={shared.html} width={inner} height={phone ? Math.max(460, height - 220) : Math.max(420, height - 300)} />
            </View>

          </View>
        </ScrollView>
      )}
      {shared && <MakerSheet key={makerOpen ? 'open' : 'closed'} userId={shared.owner.id} visible={makerOpen} onClose={() => setMakerOpen(false)} />}
      <Coach step="get" text="'받기'를 누르면 내 홈에 놓여요. 아래에서 먼저 써 봐도 돼요" />
      <Coach step="home" text="받았어요! 내 홈에 놓였어요" action={{ label: '내 홈 보기', onPress: () => router.replace('/home') }} />
    </Screen>
  );
}

/** the tool itself, usable, in a device-like frame */
function LiveTool({ html, width, height }: { html: string; width: number; height: number }) {
  return (
    <View style={{ width, height, borderRadius: 20, overflow: 'hidden', borderWidth: 0.5, borderColor: 'rgba(0,0,0,0.12)', backgroundColor: C.white }}>
      <AppFrame html={withImportMark(html)} state={{}} />
    </View>
  );
}
