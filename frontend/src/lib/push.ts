import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Platform } from 'react-native';
import { api } from './api';

/**
 * 푸시 알림 (iPad/phone app only; the web has none): 주문 제작 progress, 마켓 심사 결과, and people
 * joining or commenting on a shared page. Tapping one opens the screen in its `data.url`.
 */
type N = typeof import('expo-notifications');
// web has no push: the module is only loaded on iPad/phone
// eslint-disable-next-line @typescript-eslint/no-require-imports
const load = (): N | null => (Platform.OS === 'web' ? null : (require('expo-notifications') as N));

let started = false;

/** after login: ask once, send this device's push token to the server, and follow taps */
export async function startPush() {
  const Notifications = load();
  if (!Notifications || started) return;
  started = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
  });
  Notifications.addNotificationResponseReceivedListener((r) => openFrom(r.notification.request.content.data));
  // a tap that launched the app
  Notifications.getLastNotificationResponseAsync()
    .then((r) => r && openFrom(r.notification.request.content.data))
    .catch(() => {});
  try {
    if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('default', { name: 'seyo', importance: Notifications.AndroidImportance.DEFAULT });
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await api.registerPush(token);
  } catch {
    started = false; // offline or no build support: try again next launch
  }
}

function openFrom(data: unknown) {
  const url = (data as { url?: unknown } | undefined)?.url;
  if (typeof url === 'string' && url.startsWith('/')) router.push(url as never);
}
