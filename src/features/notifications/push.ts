import { supabase } from '../../lib/supabase';

/**
 * Phone notifications (push_phase34.sql): this browser signs up with its push
 * service, and the address and keys it gets are saved for send-push to use.
 *
 * Veldrune's public VAPID key. It's public by design (browsers need it to sign
 * up); the private half is only in the send-push function's secrets.
 */
export const VAPID_PUBLIC_KEY = 'BJquPsj26ilXZBDXZb0sS7XOsDfhFEWbuaZHsOWKTPdc8CUowdEltD4caNYAr4O54rBhfl3D_wWMwwhq3lLsfq4';

export type PushState =
    /** Signed up on this browser. */
    | 'on'
    /** Can be turned on. */
    | 'off'
    /** The person said no; only the browser's settings can undo that. */
    | 'blocked'
    /** iPhone or iPad in Safari: works only from the Home Screen app. */
    | 'needs-home-screen'
    /** This browser can't (or development mode, which has no service worker). */
    | 'unsupported';

function isAppleMobile(): boolean {
    return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isHomeScreenApp(): boolean {
    return window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
}

/** The service worker, if there is one (production builds only, see main.tsx). */
async function getRegistration(): Promise<ServiceWorkerRegistration | null> {
    if (!('serviceWorker' in navigator)) return null;
    return (await navigator.serviceWorker.getRegistration()) ?? null;
}

export async function getPushState(): Promise<PushState> {
    const supported = 'PushManager' in window && 'Notification' in window && 'serviceWorker' in navigator;
    if (!supported) return isAppleMobile() && !isHomeScreenApp() ? 'needs-home-screen' : 'unsupported';
    if (Notification.permission === 'denied') return 'blocked';
    const registration = await getRegistration();
    if (!registration) return 'unsupported';
    const subscription = await registration.pushManager.getSubscription();
    return subscription && Notification.permission === 'granted' ? 'on' : 'off';
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
    const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (base64url.length % 4)) % 4);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

/** A short name for this device, so a person could tell their phones apart later. */
function deviceName(): string {
    const ua = navigator.userAgent;
    const device = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Browser';
    const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
    return browser ? `${device}, ${browser}` : device;
}

/** Asks permission, signs this browser up, and saves it. Returns the new state. */
export async function turnOnPush(): Promise<PushState> {
    const registration = await getRegistration();
    if (!registration) return 'unsupported';

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';

    let subscription: PushSubscription;
    try {
        subscription =
            (await registration.pushManager.getSubscription()) ??
            (await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: keyBytes(VAPID_PUBLIC_KEY),
            }));
    } catch {
        // Private windows, and browsers whose push service can't be reached
        throw new Error("This browser couldn't sign up for notifications. They don't work in private windows; otherwise try again in a moment.");
    }
    const json = subscription.toJSON();
    const { error } = await supabase.rpc('save_push_subscription', {
        endpoint_input: subscription.endpoint,
        p256dh_input: json.keys?.p256dh ?? '',
        auth_input: json.keys?.auth ?? '',
        device_input: deviceName(),
    });
    if (error) {
        await subscription.unsubscribe().catch(() => undefined);
        throw error;
    }
    return 'on';
}

/** Stops notifications on this browser, for whoever is signed in. */
export async function turnOffPush(): Promise<PushState> {
    const registration = await getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) {
        // Forget it in the database first, while still signed in
        const { error } = await supabase.rpc('delete_push_subscription', { endpoint_input: subscription.endpoint });
        if (error) throw error;
        await subscription.unsubscribe().catch(() => undefined);
    }
    return 'off';
}

/**
 * Before signing out: this browser stops getting the person's notifications.
 * Never throws, so signing out always works.
 */
export async function forgetPushOnSignOut(): Promise<void> {
    try {
        await turnOffPush();
    } catch {
        // Signed out anyway; send-push drops addresses the push service rejects
    }
}
