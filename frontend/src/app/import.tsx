import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, ScrollView, TextInput, View } from 'react-native';
import { SeyoWord } from '@/components/AppMark';
import { Avatar } from '@/components/Avatar';
import { ToolShot } from '@/components/MarketCard';
import { LoginSheet } from '@/components/Sheets';
import { Btn, Icon, noOutline, Screen, T, useLayout } from '@/components/ui';
import { longKo } from '@/lib/date';
import { appName, importedPage, looksLikeHtml } from '@/lib/vibecode';
import { useStore } from '@/store';
import { C, F } from '@/theme';

/**
 * 도구 가져오기, written like a blog post: the tool itself is the cover, then a big title, a byline
 * and a few lines about it. Publishing = 내 홈에 놓기, and (logged in) 마켓 심사 요청.
 * No install; what you write in the tool is kept and follows you to iPad, phone and web.
 */
export default function Import() {
  const { savePage, loggedIn, guest, enterGuest, login, me } = useStore();
  const { gutter, width, height } = useLayout();
  const col = Math.min(720, width - Math.max(gutter, 28) * 2);
  // one screen, no scrolling: 공개 설정 stays under the cover, and the cover (upload box / the tool)
  // takes whatever height is left
  const main = col;
  const [html, setHtml] = useState('');
  const [name, setName] = useState('');
  const [file, setFile] = useState<string | null>(null);
  const [codeOpen, setCodeOpen] = useState(false);
  const [publish, setPublish] = useState(false);
  const coverH = Math.round(Math.max(170, Math.min(main * 0.6, height - 400 - (publish ? 110 : 0))));
  const [desc, setDesc] = useState('');
  const [loginOpen, setLoginOpen] = useState(false);
  const ok = looksLikeHtml(html);
  const exit = () => (router.canGoBack() ? router.back() : router.replace('/home'));

  const pickFile = () => {
    if (Platform.OS !== 'web') return setCodeOpen(true);
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.html,.htm,text/html';
    input.onchange = () => {
      const f = input.files?.[0];
      if (!f) return;
      f.text().then((t) => {
        setHtml(t);
        setFile(f.name);
        if (!name) setName(appName(t, f.name.replace(/\.html?$/i, '')));
      });
    };
    input.click();
  };

  const add = () => {
    const page = importedPage(html, name || appName(html, '내 도구'));
    if (loggedIn && publish) {
      page.published = true;
      if (desc.trim()) page.desc = desc.trim();
    }
    if (!loggedIn && !guest) enterGuest(page);
    else savePage(page);
    router.replace({ pathname: '/page/[id]', params: { id: page.id } });
  };

  const author = me?.named ? me.name : '나';

  return (
    <Screen bg={C.white}>
      {/* editor bar: 취소 · 홈에 놓기 / 올리기 */}
      <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Math.max(gutter, 20) }}>
        <Btn accessibilityLabel="취소" onPress={exit} style={{ padding: 6 }}>
          <T s={16} c={C.point}>
            취소
          </T>
        </Btn>
        <T s={13} c={C.muted}>
          {ok ? (file ?? 'HTML 불러옴') : '새 도구'}
        </T>
        <Btn accessibilityLabel={publish ? '홈에 놓고 마켓 심사 요청' : '내 홈에 놓기'} disabled={!ok} onPress={add} style={{ height: 34, paddingHorizontal: 16, borderRadius: 17, backgroundColor: ok ? C.point : C.pill, justifyContent: 'center' }}>
          <T w={600} s={14.5} c={ok ? C.white : C.faint}>
            {publish ? '올리기' : '홈에 놓기'}
          </T>
        </Btn>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        <View style={{ width: col, alignSelf: 'center', gap: 18, paddingTop: 4 }}>

          {/* title · byline, then the tool itself where the story would go */}
          <View style={{ width: main, gap: 12 }}>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="제목"
              placeholderTextColor={C.dot}
              maxLength={24}
              accessibilityLabel="도구 이름"
              style={[{ fontFamily: F[600], fontSize: 32, letterSpacing: -1, color: C.ink, paddingVertical: 2 }, noOutline]}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Avatar p={me ?? { initial: '나', bg: C.pink }} size={28} />
              <T s={14} c={C.sub}>
                {author} · {longKo(new Date())}
              </T>
            </View>
            <View style={{ height: 0.5, backgroundColor: C.line, marginVertical: 2 }} />
            {/* cover: the tool itself */}
            {ok ? (
              <View style={{ gap: 8 }}>
                <ToolShot html={html} width={main} height={coverH} radius={18} />
                <View style={{ flexDirection: 'row', gap: 14, justifyContent: 'flex-end' }}>
                  <Btn onPress={pickFile} hitSlop={8}>
                    <T s={13} c={C.sub}>
                      다른 파일
                    </T>
                  </Btn>
                  <Btn onPress={() => setCodeOpen((v) => !v)} hitSlop={8}>
                    <T s={13} c={C.sub}>
                      {codeOpen ? '코드 닫기' : '코드 보기'}
                    </T>
                  </Btn>
                </View>
              </View>
            ) : (
              <View style={{ height: coverH, borderRadius: 18, backgroundColor: C.canvas, alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <Btn accessibilityLabel="HTML 파일 고르기" onPress={pickFile} style={{ alignItems: 'center', gap: 10 }}>
                  <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="plus" size={22} color={C.point} />
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <T w={500} s={16} style={{ lineHeight: 21 }}>
                      직접 만든 HTML 파일을 올려 주
                    </T>
                    <SeyoWord size={16} w={500} />
                  </View>
                </Btn>
                <Btn accessibilityRole="link" onPress={() => setCodeOpen(true)} hitSlop={8}>
                  <T s={13.5} c={C.point} style={{ textDecorationLine: 'underline' }}>
                    파일 대신 코드 붙여 넣기
                  </T>
                </Btn>
              </View>
            )}

            {(codeOpen || (!ok && Platform.OS !== 'web')) && (
              <TextInput
                value={html}
                onChangeText={(t) => {
                  setHtml(t);
                  setFile(null);
                }}
                multiline
                placeholder={'여기에 코드를 붙여 넣어 주세요\n<!doctype html>…'}
                placeholderTextColor={C.faint}
                accessibilityLabel="HTML 코드"
                autoCapitalize="none"
                autoCorrect={false}
                style={[{ minHeight: 140, maxHeight: Math.min(280, coverH), borderRadius: 14, backgroundColor: C.canvas, padding: 16, fontFamily: Platform.select({ web: 'ui-monospace, Menlo, monospace', default: F[400] }), fontSize: 13, color: C.ink, textAlignVertical: 'top' }, noOutline]}
              />
            )}
            {!!html && !ok && (
              <T s={13} c={C.error}>
                HTML 코드가 아닌 것 같아요. 코드 전체를 처음부터 끝까지 복사해 주세요.
              </T>
            )}
          </View>

          {/* 공개 설정 */}
          <View style={{ borderTopWidth: 0.5, borderColor: C.line, paddingTop: 16, gap: 6 }}>
            <T s={13} c={C.muted}>
              공개 설정
            </T>
            <Choice on={!publish} title="나만 쓰기" sub="내 홈에 놓고 나만 써요" onPress={() => setPublish(false)} />
            <Choice
              on={publish}
              title="마켓에도 올리기"
              sub={loggedIn ? 'seyo 심사를 거쳐 마켓에 올라가요 (보통 1~2일). 심사 때는 내가 적은 내용도 함께 봐요. 마켓에는 도구만 올라가요.' : '마켓에 올리려면 로그인이 필요해요'}
              onPress={() => (loggedIn ? setPublish(true) : setLoginOpen(true))}
            />
            {publish && (
              <TextInput
                value={desc}
                onChangeText={setDesc}
                multiline
                maxLength={200}
                autoFocus
                placeholder="마켓에 보일 간단한 설명 (예: 25분 집중, 5분 휴식. 오늘 몇 번 했는지도 세어 줘요)"
                placeholderTextColor={C.faint}
                accessibilityLabel="마켓에 보일 설명"
                style={[{ marginLeft: 36, minHeight: 84, maxHeight: 140, borderRadius: 14, backgroundColor: C.canvas, padding: 14, fontFamily: F[400], fontSize: 15, lineHeight: 22, color: C.ink, textAlignVertical: 'top' }, noOutline]}
              />
            )}
          </View>
        </View>
      </ScrollView>

      <LoginSheet
        visible={loginOpen}
        onDismiss={() => setLoginOpen(false)}
        title="로그인하고 마켓에 올리기"
        sub="이 기기에서 쓰던 건 계정으로 그대로 옮겨져요."
        onLogin={(p) => {
          login(p);
          setLoginOpen(false);
          setPublish(true);
        }}
      />
    </Screen>
  );
}

function Choice({ on, title, sub, onPress }: { on: boolean; title: string; sub: string; onPress: () => void }) {
  return (
    <Btn accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8 }}>
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: on ? 6.5 : 1.5, borderColor: on ? C.point : C.faint }} />
      <View style={{ flex: 1, gap: 2 }}>
        <T w={500} s={16}>
          {title}
        </T>
        <T s={13.5} c={C.sub}>
          {sub}
        </T>
      </View>
    </Btn>
  );
}
