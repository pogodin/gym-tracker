// WR-15: rest-over alert that also fires when the app is in the background or the screen is locked.
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Haptics, NotificationType } from '@capacitor/haptics';

const REST_ID = 1001;
const CHANNEL = 'rest-timer';
const native = () => Capacitor.isNativePlatform();
let prepared: Promise<boolean> | null = null;

function prepare(): Promise<boolean> {
  prepared ??= (async () => {
    if (!native()) return false;
    try {
      let perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') perm = await LocalNotifications.requestPermissions();
      if (Capacitor.getPlatform() === 'android') {
        await LocalNotifications.createChannel({
          id: CHANNEL, name: 'Rest timer', description: 'Rest is over', importance: 5, vibration: true, visibility: 1,
        });
      }
      return perm.display === 'granted';
    } catch {
      return false;
    }
  })();
  return prepared;
}

export async function scheduleRestAlert(at: Date, exerciseName: string) {
  if (!(await prepare())) return;
  await cancelRestAlert();
  await LocalNotifications.schedule({
    notifications: [{
      id: REST_ID, title: 'Rest is over', body: `Next set: ${exerciseName}`, channelId: CHANNEL,
      schedule: { at, allowWhileIdle: true },
    }],
  });
}

export async function cancelRestAlert() {
  if (!native()) return;
  try {
    await LocalNotifications.cancel({ notifications: [{ id: REST_ID }] });
  } catch { /* nothing scheduled */ }
}

/** In-app alert when the countdown ends with the app open. */
export async function restOverFeedback() {
  if (native()) {
    try { await Haptics.notification({ type: NotificationType.Success }); } catch { /* no haptics */ }
  } else if ('vibrate' in navigator) {
    navigator.vibrate?.([200, 100, 200]);
  }
  beep();
}

function beep() {
  try {
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.value = 0.2;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  } catch { /* audio unavailable */ }
}
