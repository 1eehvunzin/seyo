import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, TextInput, View, Platform } from 'react-native';
import { SayIt } from '@/components/BrandLockup';
import { SeyoWord } from '@/components/AppMark';
import { Coach } from '@/components/Coach';
import { ORDER_STEPS, useMyOrder } from '@/lib/orders';
import { tourDone } from '@/lib/tour';
import { GetButton } from '@/components/GetButton';
import { MarketCard, ToolRow, users, ToolShot } from '@/components/MarketCard';
import { ToolIcon } from '@/components/ToolIcon';
import { Btn, Icon, noOutline, Screen, T, useLayout } from '@/components/ui';
import { api, MarketItem } from '@/lib/api';
import { useStore } from '@/store';
import { C, F } from '@/theme';

/**
 * seyo 마켓, like the App Store (iPad landscape first): 오늘의 도구 on top, then 인기 차트 rows and
 * 새로 올라온 cards. 받기 puts the tool on your home right here; it turns into 열기.
 */
export default function Market() {
  // tour: came in from the home's dock
  useEffect(() => tourDone('market'), []);
  const { gutter, width, phone } = useLayout();
  const { loggedIn, guest } = useStore();
  const pad = phone ? 18 : Math.max(gutter, 32);
  const [items, setItems] = useState<MarketItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState('');
  const back = () => (router.canGoBack() ? router.back() : router.replace(loggedIn || guest ? '/home' : '/start'));

  useEffect(() => {
    const t = setTimeout(
      () =>
        api
          .market(q.trim())
          .then((r) => {
            setItems(r);
            setFailed(false);
          })
          .catch(() => setFailed(true)),
      q ? 250 : 0,
    );
    return () => clearTimeout(t);
  }, [q]);

  const inner = Math.min(width, 1280) - pad * 2;

  // 세요에게 말하세요 and 오늘의 도구 sit side by side at one height

  const bannerH = phone ? 300 : Math.min(340, (inner * 0.64 - 9) * 0.5);
  const cols = inner >= 900 ? 3 : inner >= 560 ? 2 : 1;
  const GAP = 28;
  const colW = (inner - GAP * (cols - 1)) / cols;
  const searching = !!q.trim();
  const hero = !searching ? items?.[0] : undefined;
  const top = items?.slice(0, cols * 3) ?? [];
  const fresh = items ? [...items].reverse().slice(0, 8) : [];
  const shotW = Math.min(360, (inner - GAP * 2) / (cols >= 3 ? 3 : 2));

  return (
    <Screen bg={C.white}>
      <ScrollView contentContainerStyle={{ paddingBottom: 56 }}>
        <View style={{ width: inner, alignSelf: 'center', gap: phone ? 22 : 32 }}>
          {/* large title + search + 내 홈 (phones: search under the title) */}
          <View style={{ paddingTop: phone ? 12 : 28, flexDirection: 'row', flexWrap: phone ? 'wrap' : 'nowrap', alignItems: 'flex-end', gap: phone ? 10 : 16 }}>
            <Btn accessibilityLabel="뒤로" onPress={back} hitSlop={12} style={{ width: 36, height: 44, marginLeft: -10, marginRight: -8, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="back" size={26} color={C.point} stroke={2.2} />
            </Btn>
            <View style={{ flex: 1, gap: 2 }}>
              <T w={600} s={34} ls={-0.03} accessibilityRole="header">
                마켓
              </T>
            </View>
            <View style={{ width: phone ? inner : Math.min(320, inner * 0.34), height: 38, borderRadius: 10, backgroundColor: 'rgba(118,118,128,0.1)', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, gap: 6 }}>
              <SearchGlyph />
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder="도구 찾기"
                placeholderTextColor={C.muted}
                accessibilityLabel="도구 찾기"
                style={[{ flex: 1, height: 38, fontFamily: F[400], fontSize: 16, color: C.ink }, noOutline]}
              />
              {!!q && (
                <Btn accessibilityLabel="지우기" onPress={() => setQ('')} style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: C.faint, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="close" size={12} color={C.white} stroke={2.4} />
                </Btn>
              )}
            </View>
          </View>

          {failed ? (
            <T s={15} c={C.sub}>
              마켓을 불러오지 못했어요. 잠시 후 다시 열어 주세요.
            </T>
          ) : !items ? (
            <ActivityIndicator color={C.muted} style={{ padding: 60 }} />
          ) : !items.length ? (
            <T s={15} c={C.sub}>
              {searching ? `'${q}'에 맞는 도구가 아직 없어요. ` : '아직 올라온 도구가 없어요. '}
              <T s={15} w={600} c={C.point} onPress={() => router.push('/order')} accessibilityRole="link">
                세요에게 만들어 달라고 말하기
              </T>
            </T>
          ) : searching ? (
            <Rows items={items} cols={cols} colW={colW} gap={GAP} />
          ) : (
            <>
              {/* banners side by side: 오늘의 도구 · 세요에게 말하세요 */}
              <View style={{ flexDirection: phone ? 'column' : 'row', gap: phone ? 14 : 18 }}>
                <AskSeyo width={phone || !hero ? inner : inner - (inner * 0.64 + 9)} height={phone ? 260 : bannerH} />
                {hero && <Hero item={hero} width={phone ? inner : inner * 0.64 - 9} height={bannerH} phone={phone} />}
              </View>

              <Btn accessibilityLabel="직접 만든 도구 올리기" onPress={() => router.push('/import')} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, borderRadius: 18, backgroundColor: C.canvas }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <T w={600} s={16} style={{ lineHeight: 21 }}>
                      직접 만든 도구, 마켓에 올려 주
                    </T>
                    <SeyoWord size={16} />
                  </View>
                  <T s={13.5} c={C.sub}>
                    직접 만든 HTML 도구를 올리면 누구나 받아 쓸 수 있어요.
                  </T>
                </View>
                <T w={600} s={15} c={C.point}>
                  올리기
                </T>
              </Btn>

              <Section title="인기 도구" sub="사람들이 가장 많이 쓰는 도구" rule={false} onMore={() => router.push('/ranking')}>
                <Rows items={top} cols={cols} colW={colW} gap={GAP} ranked />
              </Section>

              <Section title="새로 올라온 도구" sub="사람들이 직접 만들어 올렸어요" rule={false}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -pad }} contentContainerStyle={{ paddingHorizontal: pad, gap: GAP }}>
                  {fresh.map((it) => (
                    <MarketCard key={it.id} item={it} width={shotW} />
                  ))}
                </ScrollView>
              </Section>

            </>
          )}
        </View>
      </ScrollView>
      <Coach step="get" text="마음에 드는 도구의 '받기'를 눌러 보세요. 눌러서 미리 써 볼 수도 있어요" />
      <Coach step="home" text="받은 도구는 내 홈에 놓여요" action={{ label: '내 홈 보기', onPress: () => router.replace('/home') }} />
    </Screen>
  );
}

/** 오늘의 도구: a big card with the live tool on the right */
function Hero({ item, width, height: h, phone }: { item: MarketItem; width: number; height: number; phone?: boolean }) {
  const shotW = phone ? width - 40 : Math.min(width * 0.52, h * 1.4);
  return (
    <View style={{ height: phone ? undefined : h, borderRadius: 24, backgroundColor: C.canvas, flexDirection: phone ? 'column-reverse' : 'row', alignItems: 'stretch', overflow: 'hidden', padding: phone ? 20 : 26, gap: phone ? 16 : 22 }}>
      <View style={{ flex: phone ? undefined : 1, justifyContent: 'space-between', paddingVertical: phone ? 0 : 10, gap: phone ? 14 : 0 }}>
        <View style={{ gap: 10 }}>
        <T w={600} s={13} c={C.point}>
          오늘의 도구
        </T>
        <Btn accessibilityElementsHidden onPress={() => router.push({ pathname: '/get/[id]', params: { id: item.id } })}>
          <T w={600} s={phone ? 24 : 30} ls={-0.03} lh={1.2} numberOfLines={2}>
            {item.name}
          </T>
        </Btn>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <ToolIcon name={item.name} html={item.html} size={48} />
          <View style={{ flex: 1 }}>
            <T s={13.5} c={C.sub} numberOfLines={1}>
              {item.owner.name}
            </T>
            <T s={12.5} c={C.muted}>
              {users(item.copies)}
            </T>
          </View>
          <GetButton tool={item} />
        </View>
      </View>
      <Btn accessibilityLabel={`오늘의 도구, ${item.name} 자세히 보기`} onPress={() => router.push({ pathname: '/get/[id]', params: { id: item.id } })}>
        <ToolShot html={item.html} width={shotW} height={phone ? 190 : h - 56} radius={16} />
      </Btn>
    </View>
  );
}

function Section({ title, sub, rule = true, onMore, children }: { title: string; sub?: string; rule?: boolean; /** chevron at the right: the full list */ onMore?: () => void; children: React.ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <View style={{ borderTopWidth: rule ? 0.5 : 0, borderColor: C.line, paddingTop: rule ? 20 : 0, gap: 2 }}>
        <Btn disabled={!onMore} readOnly={!onMore} accessibilityLabel={onMore ? `${title} 전체 보기` : undefined} onPress={onMore} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}>
          <T w={600} s={22} ls={-0.02} accessibilityRole="header">
            {title}
          </T>
          {onMore && (
            <View style={{ transform: [{ rotate: '180deg' }] }}>
              <Icon name="back" size={20} color={C.muted} stroke={2.4} />
            </View>
          )}
        </Btn>
        {!!sub && (
          <T s={14} c={C.muted}>
            {sub}
          </T>
        )}
      </View>
      {children}
    </View>
  );
}

/** rows laid out in columns, top to bottom then left to right (App Store charts) */
function Rows({ items, cols, colW, gap, ranked }: { items: MarketItem[]; cols: number; colW: number; gap: number; ranked?: boolean }) {
  const per = Math.ceil(items.length / cols);
  return (
    <View style={{ flexDirection: 'row', gap }}>
      {Array.from({ length: cols }, (_, c) => (
        <View key={c} style={{ width: colW }}>
          {items.slice(c * per, c * per + per).map((it, i, arr) => (
            <ToolRow key={it.id} item={it} rank={ranked ? c * per + i + 1 : undefined} line={i < arr.length - 1} />
          ))}
        </View>
      ))}
    </View>
  );
}

function SearchGlyph() {
  return (
    <View style={{ width: 16, height: 16 }}>
      <View style={{ width: 11, height: 11, borderRadius: 6, borderWidth: 1.8, borderColor: C.muted }} />
      <View style={{ position: 'absolute', width: 6, height: 1.8, backgroundColor: C.muted, right: 0, bottom: 2, transform: [{ rotate: '45deg' }] }} />
    </View>
  );
}

/** 세요에게 말하세요: the 주문 제작 banner. Text on a clean left column; the dotted "Say it," rests low right. */
/** Apple-like frosted glass (web: backdrop blur; native keeps the translucent fill) */
const GLASS = (Platform.OS === 'web' ? { backdropFilter: 'blur(18px) saturate(160%)', WebkitBackdropFilter: 'blur(18px) saturate(160%)' } : {}) as object;

function AskSeyo({ width, height }: { width: number; height: number }) {
  // my order on its way: the banner shows where it is (and 준비됐어요 when it's done)
  const { order } = useMyOrder();
  const step = order && order.status !== 'canceled' ? ORDER_STEPS.findIndex((x) => x.key === order.status) : -1;
  return (
    <Btn accessibilityLabel="찾는 도구가 없으세요? 세요에게 말하세요" onPress={() => router.push('/order')} style={{ width, height, borderRadius: 24, backgroundColor: C.blueSoft, paddingHorizontal: 26, paddingVertical: 36, justifyContent: 'space-between', overflow: 'hidden' }}>
      <View pointerEvents="none" style={{ position: 'absolute', right: -12, bottom: width < 500 ? 8 : 14, opacity: width < 500 ? 0.35 : 0.55 }}>
        <SayIt width={width < 500 ? 150 : Math.min(200, width * 0.62)} />
      </View>
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, backgroundColor: C.white }}>
            <T w={600} s={11} c={C.point}>
              주문 제작
            </T>
          </View>
        </View>
        <View>
          <T w={600} s={26} ls={-0.03} style={{ lineHeight: 34 }}>
            세요에게
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <T w={600} s={26} ls={-0.03} style={{ lineHeight: 34 }}>
              말하
            </T>
            <SeyoWord size={26} />
          </View>
        </View>
        {step < 0 && (
          <T s={14} lh={1.55} c={C.sub}>
            {'찾는 도구가 없으면 말해 주세요.\nseyo 엔지니어가 직접 만들어 드려요.'}
          </T>
        )}
      </View>
      {step >= 0 && order ? (
        <View style={[{ gap: 8, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 18, alignSelf: 'stretch', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.5)', borderWidth: 0.5, borderColor: 'rgba(255,255,255,0.8)' }, GLASS]}>
          <T w={600} s={14} numberOfLines={1} center>
            {order.status === 'ready' ? `'${order.title}' 준비됐어요!` : order.title}
          </T>
          <View style={{ flexDirection: 'row', gap: 4, alignSelf: 'stretch' }}>
            {ORDER_STEPS.map((x, i) => (
              <View key={x.key} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= step ? C.point : C.canvas }} />
            ))}
          </View>
          <T s={12.5} c={order.status === 'ready' ? C.point : C.sub} center>
            {order.status === 'ready' ? '눌러서 써 보고 받기' : `${ORDER_STEPS[step].label} · 눌러서 자세히 보기`}
          </T>
        </View>
      ) : (
        <View style={{ alignSelf: 'flex-start', height: 36, paddingHorizontal: 18, borderRadius: 18, backgroundColor: C.point, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <T w={600} s={14.5} c={C.white}>
            말하기
          </T>
        </View>
      )}
    </Btn>
  );
}
