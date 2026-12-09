import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { MarketBag } from '@/components/AppMark';
import { Avatar } from '@/components/Avatar';
import { Coach } from '@/components/Coach';
import { ColorSheet } from '@/components/ColorSheet';
import { DotStar } from '@/components/BrandLockup';
import { ToolShot } from '@/components/MarketCard';
import { ProfileSheet } from '@/components/ProfileSheet';
import { ToolIcon } from '@/components/ToolIcon';
import { AccountSheet, LoginSheet, NameSheet, Sheet } from '@/components/Sheets';
import { Btn, Icon, IconButton, Screen, Star, T, useLayout, Wordmark } from '@/components/ui';
import { WidgetView } from '@/components/WidgetView';
import { pickPhotos } from '@/lib/attach';
import { confirmAction } from '@/lib/confirm';
import { addPhoto, decor, HomePhoto, patchPhoto, removePhoto, setWallpaper, Wallpaper as WallpaperKind } from '@/lib/homeDecor';
import { endTour, tourDone, useTour } from '@/lib/tour';
import { Page, Person } from '@/lib/page';
import { useStore } from '@/store';
import { C } from '@/theme';

const GAP = 18;
/** label under an icon / widget */
const LABEL = 24;

type Item = { kind: 'page'; id: string; page: Page; size: 'icon' | 'small' | 'large'; screen?: number } | { kind: 'photo'; id: string; photo: HomePhoto; size: 'small' | 'large'; screen?: number };
type Slot = { item: Item; screen: number; x: number; y: number; w: number; h: number };
const SPAN = { icon: [1, 1], small: [2, 2], large: [4, 2] } as const;

/**
 * iPad home screen: a grid of cells (an icon is 1×1, a small widget 2×2, a large widget 4×2).
 * Things pinned to a screen go there first; the rest fill in first-fit from the first screen.
 * A widget is never split across screens; what doesn't fit moves to the next one.
 */
function pack(items: Item[], cols: number, rows: number, cell: number, rowH: number): { slots: Slot[]; screens: number } {
  const slots: Slot[] = [];
  const grids: boolean[][][] = [];
  const fits = (g: boolean[][], r: number, c: number, sw: number, sh: number) => {
    for (let dr = 0; dr < sh; dr++) for (let dc = 0; dc < sw; dc++) if (g[r + dr]?.[c + dc]) return false;
    return true;
  };
  const place = (it: Item, from: number) => {
    const [w, h] = SPAN[it.size];
    const sw = Math.min(w, cols);
    const sh = Math.min(h, rows);
    for (let sc = from; sc < from + 50; sc++) {
      const g = (grids[sc] ??= []);
      for (let r = 0; r + sh <= rows; r++)
        for (let c = 0; c + sw <= cols; c++) {
          if (!fits(g, r, c, sw, sh)) continue;
          for (let dr = 0; dr < sh; dr++) for (let dc = 0; dc < sw; dc++) (g[r + dr] ??= [])[c + dc] = true;
          slots.push({ item: it, screen: sc, x: c * (cell + GAP), y: r * (rowH + GAP), w: sw * cell + (sw - 1) * GAP, h: sh * rowH + (sh - 1) * GAP });
          return;
        }
    }
  };
  items.filter((i) => i.screen !== undefined).forEach((i) => place(i, i.screen!));
  items.filter((i) => i.screen === undefined).forEach((i) => place(i, 0));
  // a home page left with nothing on it goes away (like iPad): renumber the pages that have things
  const used = [...new Set(slots.map((sl) => sl.screen))].sort((x, y) => x - y);
  slots.forEach((sl) => (sl.screen = used.indexOf(sl.screen)));
  return { slots, screens: Math.max(1, used.length) };
}

/** 08 · 홈. 페이지가 넘치면 옆으로 넘긴다.  */
export default function Home() {
  const { pages, loggedIn, guest, login, ready, logout, me, setName } = useStore();
  const [loginOpen, setLoginOpen] = useState(false);
  /** no name from the login: ask once (this visit); or opened from the account menu */
  const [renameOpen, setRenameOpen] = useState(false);
  const ME: Person = me ? { id: me.id, name: me.name, initial: me.initial, bg: me.bg, photo: me.photo } : { id: 'me', name: '나', initial: '나', bg: '#F8D7E2' };
  const { appGutter } = useLayout();
  const pad = appGutter + 24;
  const [area, setArea] = useState({ w: 0, h: 0 });
  const [current, setCurrent] = useState(0);
  const [accountOpen, setAccountOpen] = useState(false);
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const home = decor.use();
  const tour = useTour();
  const gate = loggedIn && !!me && (!me.agreed || !me.handle);
  // arriving home is a tour step
  useEffect(() => {
    if (ready && (loggedIn || guest)) tourDone('home');
  }, [ready, loggedIn, guest]);

  if (!ready) return null;
  if (!loggedIn && !guest) return <Redirect href="/" />;


  const gridW = Math.max(0, area.w - pad * 2);
  // iPad: ~110pt cells (8 across in landscape); phones: 4 across
  const cols = Math.max(4, Math.min(8, Math.floor((gridW + GAP) / (104 + GAP))));
  const cell = gridW ? (gridW - GAP * (cols - 1)) / cols : 0;
  const rowH = Math.min(cell, 96) + LABEL;
  // rows that fit the visible area; extra goes to the next screen (swipe), not down
  const rows = Math.max(2, Math.floor((area.h + GAP) / (rowH + GAP)));
  const items: Item[] = [
    ...pages.map((p): Item => ({ kind: 'page', id: p.id, page: p, size: p.widget.size ?? 'icon', screen: p.screen })),
    ...home.photos.map((ph): Item => ({ kind: 'photo', id: ph.id, photo: ph, size: ph.size, screen: ph.screen })),
  ];
  const { slots, screens } = gridW && area.h ? pack(items, cols, rows, cell, rowH) : { slots: [], screens: 1 };
  const photoWall = isPhotoWall(home.wallpaper);
  const labelColor = photoWall || (solidOf(home.wallpaper) && isDark(solidOf(home.wallpaper)!)) ? C.white : C.ink;
  const page = Math.min(current, screens - 1);
  const recent = [...pages].sort((x, y) => y.updatedAt - x.updatedAt).slice(0, 4);

  return (
    <Screen bg={C.canvas}>
      <Wallpaper w={home.wallpaper} />
      <View style={{ flex: 1, paddingTop: 14, paddingBottom: 18, gap: 18 }}>
        {/* status row: 기기 저장 안내 · 로그인 / 계정 */}
        <View style={{ paddingHorizontal: pad, height: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 12 }}>
          <Btn accessibilityLabel="홈 편집" onPress={() => setEditOpen(true)} style={{ marginRight: 'auto', height: 34, paddingHorizontal: 16, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.8)', justifyContent: 'center' }}>
            <T s={14} w={600} c={C.point}>
              편집
            </T>
          </Btn>
          {guest ? (
            <Btn accessibilityLabel="로그인" onPress={() => setLoginOpen(true)} style={{ height: 34, paddingHorizontal: 16, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.8)', justifyContent: 'center' }}>
              <T s={14} w={600} c={C.point}>
                로그인
              </T>
            </Btn>
          ) : (
            <Btn accessibilityLabel="내 계정" onPress={() => setAccountOpen(true)}>
              <Avatar p={ME} size={36} />
            </Btn>
          )}
        </View>

        <View style={{ flex: 1 }} onLayout={(e) => setArea({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
          {area.w > 0 && items.length === 0 && <EmptyHome pad={pad} />}
          {area.w > 0 && items.length > 0 && (
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              scrollEventThrottle={32}
              onScroll={(e) => setCurrent(Math.round(e.nativeEvent.contentOffset.x / Math.max(1, area.w)))}
              accessibilityLabel={`${screens}쪽 중 ${page + 1}쪽`}
            >
              {Array.from({ length: screens }, (_, i) => (
                <View key={i} style={{ width: area.w, height: area.h }}>
                  {slots
                    .filter((sl) => sl.screen === i)
                    .map((sl) => (
                      <View key={sl.item.id} style={{ position: 'absolute', left: pad + sl.x, top: sl.y, width: sl.w, height: sl.h }}>
                        {sl.item.kind === 'page' ? (
                          <HomeItem page={sl.item.page} label={labelColor} onMenu={() => setMenu({ item: sl.item, screen: sl.screen, rect: { x: pad + sl.x, y: sl.y, w: sl.w, h: sl.h } })} />
                        ) : (
                          <PhotoItem photo={sl.item.photo} onMenu={() => setMenu({ item: sl.item, screen: sl.screen, rect: { x: pad + sl.x, y: sl.y, w: sl.w, h: sl.h } })} />
                        )}
                      </View>
                    ))}
                </View>
              ))}
            </ScrollView>
          )}
          <HomeMenu target={menu} screens={screens} area={area} label={labelColor} onClose={() => setMenu(null)} />
        </View>

        <View style={{ height: 8, flexDirection: 'row', justifyContent: 'center', gap: 8 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {screens > 1 && Array.from({ length: screens }, (_, i) => <View key={i} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: i === page ? labelColor : photoWall ? 'rgba(255,255,255,0.45)' : 'rgba(29,29,31,0.2)' }} />)}
        </View>

        {/* dock: 마켓 · 가져오기 | recently used */}
        <View style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 30, backgroundColor: 'rgba(255,255,255,0.72)', borderWidth: 0.5, borderColor: 'rgba(0,0,0,0.06)' }}>
          <DockApp label="마켓" onPress={() => router.push('/market')}>
            {!gate && tour === 'market' && <Bubble text="여기를 눌러 보세요" />}
            <MarketBag size={60} />
          </DockApp>
          <DockApp label="내가 만든 도구 가져오기" onPress={() => router.push('/import')}>
            {!gate && tour === 'import' && <Bubble text="내가 만든 도구 가져오기" />}
            <View style={{ width: 60, height: 60, borderRadius: 14, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center', borderWidth: 0.5, borderColor: 'rgba(0,0,0,0.08)' }}>
              <Icon name="plus" size={26} color={C.ink} />
            </View>
          </DockApp>
          {recent.length > 0 && <View style={{ width: 0.5, height: 44, backgroundColor: 'rgba(0,0,0,0.15)' }} />}
          {recent.map((p) => (
            <DockApp key={p.id} label={p.name} onPress={() => router.push({ pathname: '/page/[id]', params: { id: p.id } })}>
              <ToolIcon name={p.name} html={p.main.kind === 'app' ? p.main.html : undefined} size={60} />
            </DockApp>
          ))}
        </View>
      </View>

      {/* the tour waits while 약관 동의 / 아이디 정하기 is open on first login */}
      {!gate && (
        <>
          <Coach step="resize" bottom={128} text="도구를 길게 눌러 아이콘·위젯 크기를 바꿔 보세요" />
          <Coach step="decorate" bottom={128} text="왼쪽 위 편집에서 사진을 붙이거나 배경화면을 바꿔 보세요" />
          <Coach step="pages" bottom={128} text="길게 눌러 다음 페이지로 옮기면 홈을 여러 장으로 나눠 쓸 수 있어요" action={{ label: '알겠어요', onPress: () => tourDone('pages') }} />
          <Coach step="market" bottom={128} text="여기는 내 홈이에요. 아래 독의 마켓을 눌러 들어가 보세요. 사람들이 만든 도구가 모여 있어요" />
          <Coach step="import" bottom={128} text="옆의 +로는 직접 만든 HTML 도구를 가져와 홈에 놓을 수 있어요" action={{ label: '알겠어요', onPress: () => tourDone('import') }} />
          <Coach step="open" bottom={128} text={pages[0] ? `홈에 있는 '${pages[0].name}'을 한 번 눌러서 열어 보세요. 앱처럼 열려요` : '홈에 있는 도구를 한 번 눌러서 열어 보세요'} />
        </>
      )}

      <ProfileSheet key={me ? `${me.name}${me.handle}${me.photo?.length}` : 'none'} visible={profileOpen} me={me} onClose={() => setProfileOpen(false)} />
      <EditSheet visible={editOpen} screen={page} onClose={() => setEditOpen(false)} />
      <WrapSheet
        visible={tour === 'wrap'}
        guest={guest}
        onLogin={() => {
          endTour();
          setLoginOpen(true);
        }}
        onClose={endTour}
      />
      <LoginSheet
        visible={loginOpen}
        onDismiss={() => setLoginOpen(false)}
        title="로그인하고 계속 쓰기"
        sub="이 기기에서 만든 페이지는 계정으로 그대로 옮겨져요."
        onLogin={(p) => {
          login(p);
          setLoginOpen(false);
        }}
      />
      <NameSheet
        key={me?.name}
        visible={renameOpen}
        current={me?.named ? me.name : ''}
        onClose={() => {
          setRenameOpen(false);
        }}
        onSave={setName}
      />
      <AccountSheet
        visible={accountOpen}
        name={me?.named ? me.name : undefined}
        accountId={me?.id}
        onRename={() => {
          setAccountOpen(false);
          setTimeout(() => setProfileOpen(true), 350);
        }}
        onClose={() => setAccountOpen(false)}
        onLogout={() => {
          setAccountOpen(false);
          logout();
          router.replace('/');
        }}
      />
    </Screen>
  );
}

/** '#RRGGBB' = 단색 (old 'plain' = white) */
const solidOf = (w: string) => (w === 'plain' ? '#FFFFFF' : /^#[0-9a-f]{6}$/i.test(w) ? w : null);
const isPhotoWall = (w: string) => w !== 'star' && !solidOf(w);
function isDark(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b < 150;
}

/** iPad wallpaper: seyo's dotted star (기본), one color (picked on a wheel), or a photo */
function Wallpaper({ w }: { w: WallpaperKind }) {
  const { width, height } = useLayout();
  const size = Math.max(width, height) * 0.62;
  if (solidOf(w)) return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: solidOf(w)! }]} />;
  if (w !== 'star')
    return (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Image source={{ uri: w }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.08)' }]} />
      </View>
    );
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#F7F8FB', overflow: 'hidden' }]}>
      <View style={{ position: 'absolute', right: -size * 0.18, bottom: -size * 0.2, opacity: 0.55 }}>
        <DotStar size={size} />
      </View>
    </View>
  );
}

/** a small speech bubble above a dock icon */
function Bubble({ text }: { text: string }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', bottom: 74, left: 30, alignItems: 'center', transform: [{ translateX: -80 }], width: 160 }}>
      <View style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, backgroundColor: C.ink }}>
        <T s={12.5} w={500} c={C.white} numberOfLines={1}>
          {text}
        </T>
      </View>
      <View style={{ width: 10, height: 10, backgroundColor: C.ink, transform: [{ rotate: '45deg' }], marginTop: -6 }} />
    </View>
  );
}

/** a photo stuck on the home screen */
function PhotoItem({ photo, onMenu }: { photo: HomePhoto; onMenu: () => void }) {
  return (
    <Btn accessibilityLabel="사진" accessibilityHint="길게 누르면 크기 바꾸기·옮기기·지우기" onLongPress={onMenu} onPress={onMenu} delayLongPress={380} style={{ flex: 1, paddingBottom: 24 }}>
      <Image source={{ uri: photo.uri }} style={{ flex: 1, borderRadius: 24, backgroundColor: C.fill }} resizeMode="cover" />
    </Btn>
  );
}

/** 편집: add a photo to this home page, or change the wallpaper */
function EditSheet({ visible, screen, onClose }: { visible: boolean; screen: number; onClose: () => void }) {
  const home = decor.use();
  const [busy, setBusy] = useState(false);
  const pick = async (then: (uri: string) => void) => {
    setBusy(true);
    try {
      const [uri] = await pickPhotos(1);
      if (uri) {
        then(uri);
        tourDone('decorate');
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };
  const solid = solidOf(home.wallpaper);
  const [lastSolid, setLastSolid] = useState(solid ?? '#DCE8F7');
  const [wheel, setWheel] = useState(false);
  return (
    <Sheet visible={visible} onDismiss={onClose} width={420} label="홈 편집">
      <View style={{ padding: 22, gap: 18 }}>
        <T w={600} s={20} ls={-0.02}>
          홈 꾸미기
        </T>
        <Btn disabled={busy} onPress={() => pick((uri) => addPhoto(uri, screen))} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 16, backgroundColor: C.canvas }}>
          <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="image" size={22} />
          </View>
          <View style={{ flex: 1 }}>
            <T w={500} s={16}>
              사진 위젯 붙이기
            </T>
            <T s={13} c={C.muted}>
              지금 보는 페이지에 놓여요
            </T>
          </View>
        </Btn>
        <View style={{ gap: 10 }}>
          <T s={13} c={C.muted}>
            배경화면
          </T>
          {/* iOS-style wallpaper thumbnails: a mini home screen each, the name under it */}
          <View style={{ flexDirection: 'row', gap: 14 }}>
            <WallThumb label="별" on={home.wallpaper === 'star'} onPress={() => { setWallpaper('star'); tourDone('decorate'); }}>
              <View style={{ flex: 1, backgroundColor: '#F7F8FB', alignItems: 'flex-end', justifyContent: 'flex-end', overflow: 'hidden' }}>
                <View style={{ marginRight: -10, marginBottom: -12, opacity: 0.6 }}>
                  <DotStar size={64} />
                </View>
              </View>
            </WallThumb>
            {/* 단색: tap to open the color wheel (the chosen color shows in the thumbnail) */}
            <WallThumb label="단색" on={!!solid} onPress={() => setWheel(true)}>
              <View style={{ flex: 1, backgroundColor: solid ?? lastSolid, alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: C.white, backgroundColor: 'transparent', shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 3 }} />
              </View>
            </WallThumb>
            <WallThumb label="사진" on={(home.wallpaper.startsWith('data:') || home.wallpaper.startsWith('file:') || home.wallpaper.startsWith('blob:'))} disabled={busy} onPress={() => pick((uri) => { setWallpaper(uri); tourDone('decorate'); })}>
              {(home.wallpaper.startsWith('data:') || home.wallpaper.startsWith('file:') || home.wallpaper.startsWith('blob:')) ? (
                <Image source={{ uri: home.wallpaper }} style={{ flex: 1 }} resizeMode="cover" />
              ) : (
                <View style={{ flex: 1, backgroundColor: C.canvas, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="image" size={20} color={C.sub} />
                </View>
              )}
            </WallThumb>
          </View>
        </View>
      </View>
      <ColorSheet
        visible={wheel}
        value={solid ?? lastSolid}
        title="배경 색"
        onPick={(hex) => {
          setLastSolid(hex);
          setWallpaper(hex);
          tourDone('decorate');
        }}
        onClose={() => setWheel(false)}
      />
    </Sheet>
  );
}

/** one wallpaper choice: a small landscape screen with a hairline, a blue ring when chosen, label below */
function WallThumb({ label, on, disabled, onPress, children }: { label: string; on: boolean; disabled?: boolean; onPress: () => void; children: React.ReactNode }) {
  return (
    <Btn accessibilityRole="radio" accessibilityLabel={`배경화면 ${label}`} accessibilityState={{ selected: on }} disabled={disabled} onPress={onPress} style={{ flex: 1, alignItems: 'center', gap: 8 }}>
      <View style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 12, padding: 2, borderWidth: 2, borderColor: on ? C.point : 'transparent' }}>
        <View style={{ flex: 1, borderRadius: 9, overflow: 'hidden', borderWidth: 0.5, borderColor: 'rgba(0,0,0,0.12)' }}>{children}</View>
      </View>
      <T s={13} w={on ? 600 : 400} c={on ? C.point : C.sub}>
        {label}
      </T>
    </Btn>
  );
}

function DockApp({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  return (
    <Btn accessibilityLabel={label} onPress={onPress}>
      {children}
    </Btn>
  );
}

function EmptyHome({ pad }: { pad: number }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: pad, gap: 14 }}>
      <T w={600} s={26} ls={-0.03} center>
        아직 홈이 비어 있어요
      </T>
      <T s={15} lh={1.6} c={C.sub} center>
        {'마켓에서 마음에 드는 도구를 받으면\n여기에 아이콘이나 위젯으로 놓여요.'}
      </T>
      <Btn accessibilityLabel="마켓 둘러보기" onPress={() => router.push('/market')} style={{ marginTop: 6, height: 44, paddingHorizontal: 22, borderRadius: 22, backgroundColor: C.point, justifyContent: 'center' }}>
        <T w={600} s={16} c={C.white}>
          마켓 둘러보기
        </T>
      </Btn>
    </View>
  );
}

/** one thing on the home screen: an app icon, or a widget, with its name under it */
function HomeItem({ page, onMenu, label }: { page: Page; onMenu: () => void; label: string }) {
  const size = page.widget.size;
  const html = page.main.kind === 'app' ? page.main.html : undefined;
  const open = () => router.push({ pathname: '/page/[id]', params: { id: page.id } });
  return (
    <Btn
      accessibilityLabel={page.name}
      accessibilityHint="길게 누르면 크기 바꾸기·지우기"
      onPress={open}
      onLongPress={onMenu}
      delayLongPress={380}
      accessibilityActions={[{ name: 'menu', label: '크기 바꾸기·지우기' }]}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'menu' && onMenu()}
      style={{ flex: 1, alignItems: 'center', gap: 6 }}
    >
      {size === 'icon' ? (
        <View style={{ flex: 1, width: '100%', alignItems: 'center', justifyContent: 'flex-end' }}>
          <ToolIcon name={page.name} html={html} size={76} />
        </View>
      ) : (
        <View style={{ flex: 1, width: '100%', borderRadius: 24, overflow: 'hidden', backgroundColor: C.white, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }}>
          {page.main.kind === 'app' ? size === 'large' ? <LargeAppWidget page={page} /> : <SmallAppWidget page={page} /> : <WidgetView page={page} widget={{ ...page.widget, size: size === 'large' ? 'large' : 'small' }} />}
        </View>
      )}
      <T s={12.5} w={500} c={label} numberOfLines={1} center style={{ height: 18, maxWidth: '100%', textShadowColor: label === C.white ? 'rgba(0,0,0,0.35)' : 'transparent', textShadowRadius: 4 }}>
        {page.name}
      </T>
    </Btn>
  );
}

/** a small widget of a code tool: its icon, and the number it reports (seyo.widget) — or, until
 * it has reported one, the tool itself shrunk */
function SmallAppWidget({ page }: { page: Page }) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  if (page.main.kind !== 'app') return null;
  const w = (page.main.state as { __widget?: { label: string; value: string } }).__widget;
  if (!w)
    return (
      <View style={{ flex: 1 }} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {box.w > 0 && <ToolShot html={page.main.html} state={page.main.state} width={box.w} height={box.h} radius={0} />}
      </View>
    );
  return (
    <View style={{ flex: 1, padding: 18, justifyContent: 'space-between' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <ToolIcon name={page.name} html={page.main.html} size={30} />
        <T s={13} c={C.sub} numberOfLines={1} style={{ flex: 1 }}>
          {w.label}
        </T>
      </View>
      <T w={300} s={w.value.length > 6 ? 30 : 44} ls={-0.04} numberOfLines={1} adjustsFontSizeToFit>
        {w.value}
      </T>
    </View>
  );
}

/** a large widget of a code tool: the tool itself, live with my data, shrunk (tap opens it) */
function LargeAppWidget({ page }: { page: Page }) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  if (page.main.kind !== 'app') return null;
  return (
    <View style={{ flex: 1 }} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {box.w > 0 && <ToolShot html={page.main.html} state={page.main.state} width={box.w} height={box.h} radius={0} />}
    </View>
  );
}

/** long press: 크기 · 페이지 옮기기 · 지우기 (iPad home's context menu) */
type MenuTarget = { item: Item; screen: number; rect: { x: number; y: number; w: number; h: number } };

function MenuRow({ label, onPress, danger, disabled }: { label: string; onPress: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <Btn disabled={disabled} onPress={onPress} style={{ height: 44, paddingHorizontal: 16, justifyContent: 'center', borderTopWidth: 0.5, borderColor: 'rgba(0,0,0,0.08)', opacity: disabled ? 0.35 : 1 }}>
      <T s={15.5} c={danger ? '#FF3B30' : C.ink}>
        {label}
      </T>
    </Btn>
  );
}

/**
 * Long press → iOS context menu, right next to the icon or widget: the item stays lit above a
 * dimmed home, and a menu card opens beside it (sizes on top, then 페이지 옮기기 and 지우기).
 */
function HomeMenu({ target, screens, area, label, onClose }: { target: MenuTarget | null; screens: number; area: { w: number; h: number }; label: string; onClose: () => void }) {
  const { patchPage, removePage } = useStore();
  const [a] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (target) {
      a.setValue(0);
      Animated.spring(a, { toValue: 1, useNativeDriver: true, friction: 8, tension: 120 }).start();
    }
  }, [target, a]);
  if (!target) return null;
  const { item, screen, rect } = target;
  const setSize = (size: 'icon' | 'small' | 'large') => {
    if (item.kind === 'page') patchPage(item.id, { widget: { size, templates: item.page.widget.templates.length ? item.page.widget.templates : ['bigNumber'] } });
    else if (size !== 'icon') patchPhoto(item.id, { size });
    tourDone('resize');
    onClose();
  };
  const move = (to: number) => {
    if (item.kind === 'page') patchPage(item.id, { screen: to });
    else patchPhoto(item.id, { screen: to });
    tourDone('pages');
    onClose();
  };
  const remove = () => {
    onClose();
    if (item.kind === 'photo') return removePhoto(item.id);
    const page = item.page;
    const run = () => removePage(page.id);
    if (page.owner) confirmAction('이 페이지에서 나갈까요?', `${page.owner.name}님이 다시 초대하면 들어올 수 있어요.`, '나가기', run);
    else confirmAction(`'${page.name}'을 지울까요?`, '홈에서 지우면 적은 내용도 함께 지워져요. 마켓에서 다시 받을 수는 있어요.', '지우기', run);
  };
  const sizes = (item.kind === 'page' ? (['icon', 'small', 'large'] as const) : (['small', 'large'] as const)).map((k) => ({ k, label: k === 'icon' ? '아이콘' : k === 'small' ? '작은 위젯' : '큰 위젯' }));
  // the card sits beside the item (right if there is room, else left), kept inside the home area
  const MW = 250;
  const MH = 56 + 44 * 3 + 16;
  const right = rect.x + rect.w + 14 + MW <= area.w;
  const left = right ? rect.x + rect.w + 14 : Math.max(8, rect.x - 14 - MW);
  const top = Math.max(0, Math.min(rect.y, area.h - MH));
  return (
    <View style={StyleSheet.absoluteFill}>
      <Pressable accessibilityLabel="메뉴 닫기" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.16)' }]} />
      {/* the item, lit above the dim */}
      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: rect.x, top: rect.y, width: rect.w, height: rect.h, transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) }] }}>
        {item.kind === 'page' ? <HomeItem page={item.page} label={label} onMenu={() => {}} /> : <PhotoItem photo={item.photo} onMenu={() => {}} />}
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        style={{ position: 'absolute', left, top, width: MW, borderRadius: 14, backgroundColor: 'rgba(250,250,252,0.97)', overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, opacity: a, transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] }}
      >
        <View style={{ flexDirection: 'row', padding: 6, gap: 4 }}>
          {sizes.map((o) => {
            const on = item.size === o.k;
            return (
              <Btn key={o.k} accessibilityRole="radio" accessibilityLabel={o.label} accessibilityState={{ selected: on }} onPress={() => setSize(o.k)} style={{ flex: 1, height: 44, borderRadius: 10, backgroundColor: on ? 'rgba(0,122,255,0.12)' : 'transparent', alignItems: 'center', justifyContent: 'center', gap: 3 }}>
                <SizeGlyph k={o.k} on={on} />
                <T s={11} w={on ? 600 : 400} c={on ? C.point : C.sub}>
                  {o.label}
                </T>
              </Btn>
            );
          })}
        </View>
        <MenuRow label="앞 페이지로 옮기기" onPress={() => move(screen - 1)} disabled={screen === 0} />
        <MenuRow label={screen + 1 >= screens ? '새 페이지로 옮기기' : '다음 페이지로 옮기기'} onPress={() => move(screen + 1)} />
        <MenuRow label={item.kind === 'photo' ? '사진 떼기' : item.page.owner ? '나가기' : '홈에서 지우기'} onPress={remove} danger />
      </Animated.View>
    </View>
  );
}

function SizeGlyph({ k, on }: { k: 'icon' | 'small' | 'large'; on: boolean }) {
  const c = on ? C.point : C.faint;
  const d = k === 'icon' ? [9, 9] : k === 'small' ? [15, 15] : [26, 13];
  return <View style={{ width: d[0], height: d[1], borderRadius: 4, backgroundColor: c }} />;
}

/** end of the tour, back home. Without an account: what stays off until you log in. */
function WrapSheet({ visible, guest, onLogin, onClose }: { visible: boolean; guest: boolean; onLogin: () => void; onClose: () => void }) {
  // what logging in adds (said positively; without it, these stay off)
  const perks = ['나만의 프로필 만들기', '어느 기기에서든 그대로 이어 쓰기', '친구와 링크로 함께 쓰기', '직접 만든 도구를 마켓에 올리기'];
  return (
    <Sheet visible={visible} onDismiss={onClose} width={480} label="둘러보기 끝">
      <Star size={200} fill={C.blueSoft} style={{ position: 'absolute', right: -50, top: -60 }} />
      <View style={{ position: 'absolute', top: 18, right: 18, zIndex: 2 }}>
        <IconButton name="close" label="닫기" onPress={onClose} bg={C.fill} iconSize={14} />
      </View>
      <View style={{ paddingTop: 40, paddingHorizontal: 40, paddingBottom: 26, gap: 26 }}>
        <View style={{ gap: 10, alignItems: 'center' }}>
          <Wordmark height={18} />
          <T w={600} s={28} lh={1.35} ls={-0.03} center accessibilityRole="header">
            {guest ? '다 둘러봤어요!\n로그인하면 더 할 수 있어요' : '다 둘러봤어요!\n이제 홈을 채워 보세요'}
          </T>
          {guest && (
            <T s={14} lh={1.6} c={C.sub} center>
              지금은 로그인 없이 쓰고 있어서, 이 기기에만 저장돼요.
            </T>
          )}
        </View>
        {guest && (
          <View style={{ gap: 12, paddingHorizontal: 8 }}>
            {perks.map((p) => (
              <View key={p} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Icon name="check" size={18} color={C.point} stroke={2.4} />
                <T s={15}>{p}</T>
              </View>
            ))}
          </View>
        )}
        <View style={{ gap: 6, alignItems: 'center' }}>
          <Btn onPress={guest ? onLogin : onClose} style={{ alignSelf: 'stretch', height: 54, borderRadius: 27, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' }}>
            <T w={500} s={16} c={C.white}>
              {guest ? '로그인하기' : '시작하기'}
            </T>
          </Btn>
          {guest && (
            <Btn onPress={onClose} style={{ padding: 10 }}>
              <T s={14} c={C.sub}>
                로그인 없이 계속 쓰기
              </T>
            </Btn>
          )}
        </View>
      </View>
    </Sheet>
  );
}
