import { router } from 'expo-router';
import { View } from 'react-native';
import { AppMark } from '@/components/AppMark';
import { LoginButtons, TermsNote } from '@/components/Sheets';
import { Screen, useLayout } from '@/components/ui';
import { startTour } from '@/lib/tour';
import { useStore } from '@/store';
import { C } from '@/theme';

/**
 * 02 · 처음 온 사람: the seyo.. logo, then Apple · 카카오 · 로그인 없이 쓰기, stacked.
 * Either way you land on home, and the 마켓 is one tap from there.
 */
export default function Start() {
  const { login, enterGuest } = useStore();
  const { width, height } = useLayout();
  return (
    <Screen bg={C.white}>
      {/* logo in the middle of the screen, the buttons down low where the thumb is */}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <AppMark width={Math.min(380, width * 0.6)} />
      </View>
      <View style={{ alignSelf: 'center', width: '100%', maxWidth: 380, gap: 18, paddingHorizontal: 24, paddingBottom: Math.max(40, height * 0.08) }}>
        <LoginButtons
          skipNote={false}
          onLogin={(p) => {
            login(p);
            startTour();
            router.replace('/home');
          }}
          onSkip={() => {
            // first time in: straight to the 마켓 to look around and 받기, not an empty home
            enterGuest(null);
            startTour();
            router.replace('/home');
          }}
        />
        <TermsNote />
      </View>
    </Screen>
  );
}
