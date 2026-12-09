import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';
import { AskBar, Toast, usePageEditor } from '@/components/AskBar';
import { BetaTag, FeedbackSheet, TextLink } from '@/components/FeedbackSheet';
import { FaceStack } from '@/components/Faces';
import { MakingOverlay } from '@/components/Making';
import { PageCanvas } from '@/components/PageCanvas';
import { DeviceSheet, LoginSheet, ShareSheet } from '@/components/Sheets';
import { Btn, Icon, noOutline, Screen, T, useLayout } from '@/components/ui';
import { confirmAction } from '@/lib/confirm';
import { api } from '@/lib/api';
import { deviceOf, isSheet, Person } from '@/lib/page';
import { tourDone } from '@/lib/tour';
import { Coach } from '@/components/Coach';
import { CommentLayer } from '@/components/Comments';
import Svg, { Path } from 'react-native-svg';
import { useStore } from '@/store';
import { C, F } from '@/theme';

/** 09 · 페이지 열기 — 방장: 수정(말로 바꾸기) · 이름 바꾸기 · 초대 / 멤버: 쓰기 · 나가기 */
export default function PageScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getPage, patchPage, removePage, loggedIn, guest, login, ready, me, refreshPage } = useStore();
  const stored = getPage(id);
  const { appGutter, compact, width, phone } = useLayout();
  /** this page was made for the other kind of screen and the user hasn't said to keep it */
  const [deviceOk, setDeviceOk] = useState(false);
  /** 입력 (typing, the page's own controls) or 필기 (pen, highlighter, photos on top of the page) */
  // 피그마식 버블 댓글: 댓글 mode drops a pin where you tap (people on the page only, logged in)
  const [commenting, setCommenting] = useState(false);
  const { comment: openComment } = useLocalSearchParams<{ comment?: string }>();
  const ed = usePageEditor(stored ?? null, ({ members: _m, inviteToken: _t, owner: _o, ...rest }) => patchPage(rest.id, rest));
  const [editing, setEditing] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  /** 전체화면: the bar folds away inside the window and the tool fills it (a small button brings it back) */
  const [full, setFull] = useState(false);
  const toggleFull = () => setFull((f) => !f);
  // a tool opens like an iPad app: zooms up from home, shrinks back on 홈
  const [zoom] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.spring(zoom, { toValue: 1, useNativeDriver: true, friction: 9, tension: 80 }).start();
  }, [zoom]);
  const goHome = () =>
    Animated.timing(zoom, { toValue: 0, duration: 170, useNativeDriver: true }).start(() => (router.canGoBack() ? router.back() : router.replace('/home')));
  // tour: opening a tool is the last step (the closing sheet shows back home)
  useEffect(() => tourDone('open'), []);
  /** out of this month's AI uses: tapping 수정 opens the paywall (or log in) once; the bar then says when it refills */
  const [payClosed, setPayClosed] = useState(false);
  const [text, setText] = useState('');
  /** photos attached to the next request */
  const [photos, setPhotos] = useState<string[]>([]);
  // a shared page: pick up what the others changed (every 10s while it's open)
  const sharedId = stored && (stored.owner || stored.members.length) ? stored.id : null;
  useEffect(() => {
    if (!sharedId) return;
    const t = setInterval(() => refreshPage(sharedId), 10000);
    return () => clearInterval(t);
  }, [sharedId, refreshPage]);

  if (!ready) return null;
  if (!loggedIn && !guest) return <Redirect href="/" />;
  if (!stored) return <Redirect href="/home" />;
  const ME: Person = me ? { id: me.id, name: me.name, initial: me.initial, bg: me.bg, photo: me.photo } : { id: 'me', name: '나', initial: '나', bg: C.pink };
  // the editor holds the working copy; the store copy is the source when nothing was edited here yet
  const page = ed.page && ed.page.id === stored.id ? { ...stored, ...ed.page, members: stored.members, inviteToken: stored.inviteToken } : stored;
  const isOwner = page.owner === null;
  const inviteUrl = api.inviteUrl(page.inviteToken);

  const send = async () => {
    if (await ed.say(text, photos)) {
      setText('');
      setPhotos([]);
    }
  };

  const leave = () =>
    confirmAction('이 페이지에서 나갈까요?', `${page.owner?.name}님이 다시 초대하면 들어올 수 있어요.`, '나가기', () => {
      removePage(page.id);
      router.replace('/home');
    });


  return (
    <Screen>
      <Animated.View style={{ flex: 1, opacity: zoom, transform: [{ scale: zoom.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] }) }] }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ flex: 1, paddingHorizontal: full ? 0 : appGutter, paddingTop: full ? 0 : 12, paddingBottom: full ? 0 : 20, gap: 16 }}>
          {!full && (
          <View style={{ height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            {/* title: always dead center (iPad nav bar), whatever sits left and right */}
            <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
              <TextInput
                accessibilityLabel={isOwner ? '페이지 이름, 눌러서 바꾸기' : '페이지 이름'}
                value={page.name}
                editable={isOwner}
                onChangeText={(name) => ed.update({ ...page, name })}
                style={[{ width: phone ? width * 0.34 : Math.min(360, width * 0.3), height: 36, textAlign: 'center', fontFamily: F[600], fontSize: 17, color: C.ink }, noOutline]}
              />
            </View>

            <Btn accessibilityLabel="홈으로" onPress={goHome} style={{ height: 44, flexDirection: 'row', alignItems: 'center', gap: 2, marginLeft: -8, paddingRight: 8 }}>
              <Icon name="back" color={C.point} stroke={2} />
              {!compact && (
                <T s={16} c={C.point}>
                  홈
                </T>
              )}
            </Btn>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {isOwner ? (
                <>
                  <BarIcon
                    label={commenting ? '댓글 달기 끝내기' : '댓글 달기'}
                    on={commenting}
                    onPress={() => {
                      if (!loggedIn) return setLoginOpen(true);
                      setEditing(false);
                      setCommenting((v) => !v);
                    }}
                  >
                    <Icon name="bubble" size={18} color={commenting ? C.white : C.ink} stroke={1.8} />
                  </BarIcon>
                  {/* without an account a page stays on this device: 초대 asks to log in first */}
                  <Btn accessibilityLabel={`함께 쓰는 사람 ${page.members.length + 1}명, 초대하기`} onPress={() => {
                      tourDone('invite');
                      if (loggedIn) setShareOpen(true);
                      else setLoginOpen(true);
                    }} style={{ height: 36, paddingLeft: 5, paddingRight: 12, borderRadius: 18, backgroundColor: C.fill, flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                    <FaceStack people={[ME, ...page.members]} size={26} ring={C.fill} />
                    {!phone && <T s={13.5}>초대</T>}
                  </Btn>
                  <Btn
                    accessibilityLabel={editing ? '말로 고치기 끝내기' : '말로 고치기 (실험실)'}
                    accessibilityState={{ selected: editing }}
                    onPress={() => {
                      setCommenting(false);
                      // out of AI uses: the log-in sheet opens (guests) when tapped, not when the page opens
                      setPayClosed(false);
                      setEditing((e) => !e);
                    }}
                    style={{ height: 36, paddingHorizontal: 13, borderRadius: 18, backgroundColor: editing ? C.ink : C.fill, flexDirection: 'row', alignItems: 'center', gap: 6 }}
                  >
                    <Icon name="pencil" size={14} color={editing ? C.white : C.ink} stroke={1.8} />
                    {(!phone || editing) && (
                      <T s={13.5} c={editing ? C.white : C.ink}>
                        {editing ? '완료' : '말로 고치기'}
                      </T>
                    )}
                  </Btn>
                </>
              ) : (
                <Btn onPress={leave} accessibilityLabel={`${page.owner?.name}님의 페이지에서 나가기`} style={{ height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: C.fill, justifyContent: 'center' }}>
                  <T s={13} c={C.sub}>
                    {page.owner?.name}님과 함께 쓰는 중 · 나가기
                  </T>
                </Btn>
              )}
              <BarIcon label="전체화면" onPress={toggleFull}>
                <FullGlyph out={false} />
              </BarIcon>
            </View>
          </View>

          )}

          <View style={{ flex: 1 }}>
            <PageCanvas page={page} onChange={ed.update} highlight={ed.change} onAppError={isOwner ? ed.repair : undefined} />
            {loggedIn && me && !full && <CommentLayer pageId={page.id} me={ME} placing={commenting} onPlaced={() => setCommenting(false)} openId={openComment} />}
            <MakingOverlay on={ed.busy} live={ed.live} />
            {full && (
              <Btn onPress={toggleFull} accessibilityLabel="전체화면 끝내기" style={{ position: 'absolute', top: 14, right: 14, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(29,29,31,0.55)', alignItems: 'center', justifyContent: 'center' }}>
                <FullGlyph out color={C.white} />
              </Btn>
            )}
          </View>
          {/* floats over the page so the header never reflows */}
          <View pointerEvents="box-none" style={{ position: 'absolute', top: 68, right: appGutter + 16 }}>
            <Toast toast={ed.toast} onUndo={ed.undo} />
          </View>

          {editing && isOwner && !full && (
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <BetaTag />
                <T s={12.5} c={C.sub}>
                  말로 고치기는 아직 실험 중이에요. 써 보고 후기를 많이 들려주세요
                </T>
                <TextLink label="후기 남기기" onPress={() => setReviewOpen(true)} />
              </View>
              <AskBar
                photos={photos}
                onPhotos={setPhotos}
                value={text}
                onChangeText={setText}
                onSend={send}
                busy={ed.busy}
                disabled={ed.limited}
                placeholder={ed.limited ? '이번 달 바꿀 수 있는 만큼 다 썼어요' : page.main.kind === 'app' ? '무엇이든 말해 보세요. 예: 버튼을 더 크게, 기록 지우기 버튼 넣어줘' : '무엇이든 말해 보세요. 예: 국어 비문학 3지문 할 일에 넣어줘'}
                autoFocus
              />
              {ed.left !== null && (
                <T s={12.5} c={C.sub} style={{ textAlign: 'center' }}>
                  {ed.limited ? (guest ? '로그인하면 매달 무료로 더 고칠 수 있어요' : '다음 달 1일에 다시 채워져요') : guest ? `무료로 ${ed.left}번 더 고칠 수 있어요` : `이번 달 무료로 ${ed.left}번 더 고칠 수 있어요`}
                </T>
              )}
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
      </Animated.View>

      {/* older pages were made for a phone or an iPad; A4 sheets fit any screen */}
      {page.main.kind === 'app' && !isSheet(page.device) && (
        <DeviceSheet
          visible={!deviceOk && !ed.busy && (page.device ?? 'tablet') !== deviceOf(width)}
          made={page.device ?? 'tablet'}
          onKeep={() => setDeviceOk(true)}
        />
      )}
      <Coach step="invite" top={64} text="마지막으로, 오른쪽 위 초대로 친구를 부르면 이 도구를 함께 쓸 수 있어요" action={{ label: '알겠어요', onPress: () => tourDone('invite') }} />

      <LoginSheet
        visible={editing && guest && ed.limited && !payClosed}
        onDismiss={() => setPayClosed(true)}
        title="로그인하면 무료로 계속 바꿀 수 있어요"
        sub="이 기기에서 만든 페이지는 계정으로 그대로 옮겨져요."
        onLogin={(p) => {
          login(p);
          setPayClosed(true);
        }}
      />

      {isOwner && (
        <ShareSheet
          visible={shareOpen}
          onClose={() => setShareOpen(false)}
          me={{ ...ME, name: `${ME.name} (나)` }}
          members={page.members}
          inviteUrl={inviteUrl}
          onKick={(mid) => {
            patchPage(page.id, { members: page.members.filter((m) => m.id !== mid) });
            api.kick(page.id, mid).catch(() => {});
          }}
          // only your own tools go on the 마켓 (not ones you 받기'd from someone else)
          copyUrl={loggedIn && page.main.kind === 'app' && !page.from ? api.copyUrl(page.id) : undefined}
          published={!!page.published}
          approved={!!page.approved}
          copies={page.copies}
          onPublish={(on) => patchPage(page.id, { published: on })}
          onResetLink={() => {
            api
              .resetInvite(page.id)
              .then((r) => patchPage(page.id, { inviteToken: r.inviteToken }))
              .catch(() => {});
          }}
        />
      )}
      <LoginSheet
        visible={loginOpen}
        onDismiss={() => setLoginOpen(false)}
        title="로그인하면 친구와 함께 써요"
        sub="링크로 초대하면 같은 페이지를 여러 명이 함께 쓸 수 있어요. 이 기기에서 쓰던 건 그대로 옮겨져요."
        onLogin={(p) => {
          login(p);
          setLoginOpen(false);
          setShareOpen(true);
        }}
      />
      <FeedbackSheet kind="edit" visible={reviewOpen} onClose={() => setReviewOpen(false)} context={{ page: page.name }} />
    </Screen>
  );
}

/** ⤢ / ⤡ : four corners out (enter) or in (exit) */
function FullGlyph({ out, color = C.ink }: { out: boolean; color?: string }) {
  const d = out ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5';
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24">
      <Path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** round icon button in the page bar */
function BarIcon({ label, on, onPress, children }: { label: string; on?: boolean; onPress: () => void; children: React.ReactNode }) {
  return (
    <Btn accessibilityLabel={label} accessibilityState={on === undefined ? undefined : { selected: on }} onPress={onPress} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: on ? C.ink : C.fill, alignItems: 'center', justifyContent: 'center' }}>
      {children}
    </Btn>
  );
}
