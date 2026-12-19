import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';
import type { Category, Wallet } from '../types';
import { ParsedMnoTransaction, pairSelfTransfers, parseSingleMnoSms } from './mnoParser';

interface NativeMnoModule {
  isPermissionGranted: () => Promise<boolean>;
  openNotificationAccessSettings: () => void;
  getPendingNotifications: () => Promise<string>;
  removePendingNotification: (id: string) => Promise<boolean>;
  clearPendingNotifications: () => Promise<boolean>;
}

export interface RawCapturedNotification {
  id: string;
  packageName: string;
  title: string;
  text: string;
  timestamp: number;
}

export interface CapturedMnoItem {
  nativeId: string;
  pairedNativeIds?: string[];
  packageName: string;
  title: string;
  timestamp: number;
  parsed: ParsedMnoTransaction;
}

const getNativeModule = (): NativeMnoModule | null => {
  if (Platform.OS !== 'android') return null;
  const mod = (NativeModules as any)?.MnoNotificationModule as NativeMnoModule | undefined;
  return mod || null;
};

export const isNativeNotificationCaptureAvailable = (): boolean => {
  return Boolean(getNativeModule());
};

export const isNotificationAccessGranted = async (): Promise<boolean> => {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return await mod.isPermissionGranted();
  } catch {
    return false;
  }
};

export const openNotificationAccessSettings = (): void => {
  const mod = getNativeModule();
  if (!mod) return;
  try {
    mod.openNotificationAccessSettings();
  } catch {
    // ignore
  }
};

export const getCapturedMnoTransactions = async (
  wallets: Wallet[],
  categories: Category[]
): Promise<CapturedMnoItem[]> => {
  const mod = getNativeModule();
  if (!mod) return [];
  try {
    const rawJson = await mod.getPendingNotifications();
    const list = JSON.parse(rawJson) as RawCapturedNotification[];
    if (!Array.isArray(list)) return [];

    const results: CapturedMnoItem[] = [];
    const seenRefs = new Set<string>();
    const seenFingerprints = new Set<string>();

    for (const item of list) {
      const combined = item.title && !item.text.includes(item.title)
        ? `${item.title} ${item.text}`
        : item.text;
      const parsed = parseSingleMnoSms(combined, wallets, categories);
      if (!parsed) continue;
      if (parsed.ref && seenRefs.has(parsed.ref)) continue;
      const fp = `${parsed.provider}|${parsed.type}|${parsed.amount}|${parsed.date}|${parsed.time || ''}`;
      if (seenFingerprints.has(fp)) continue;

      if (parsed.ref) seenRefs.add(parsed.ref);
      seenFingerprints.add(fp);
      results.push({
        nativeId: item.id,
        packageName: item.packageName,
        title: item.title,
        timestamp: item.timestamp,
        parsed: { ...parsed, id: item.id },
      });
    }

    // Pair self-transfers across captured notifications (e.g. Mixx -> HaloPesa)
    const byId = new Map(results.map((r) => [r.nativeId, r]));
    const pairedParsed = pairSelfTransfers(results.map((r) => r.parsed));
    return pairedParsed.map((p) => {
      if (p.pairedIds && p.pairedIds.length >= 2) {
        const first = byId.get(p.pairedIds[0]) || results[0];
        return {
          nativeId: p.pairedIds[0],
          pairedNativeIds: p.pairedIds,
          packageName: first?.packageName || '',
          title: `${p.provider} → ${p.toProvider || ''}`,
          timestamp: first?.timestamp || Date.now(),
          parsed: p,
        };
      }
      const orig = byId.get(p.id);
      return orig || {
        nativeId: p.id,
        packageName: '',
        title: p.provider,
        timestamp: Date.now(),
        parsed: p,
      };
    });
  } catch {
    return [];
  }
};

export const dismissCapturedNotification = async (nativeId: string): Promise<void> => {
  const mod = getNativeModule();
  if (!mod) return;
  try {
    await mod.removePendingNotification(nativeId);
  } catch {
    // ignore
  }
};

export const dismissCapturedNotifications = async (nativeIds: string[]): Promise<void> => {
  for (const id of nativeIds) {
    await dismissCapturedNotification(id);
  }
};

export const clearAllCapturedNotifications = async (): Promise<void> => {
  const mod = getNativeModule();
  if (!mod) return;
  try {
    await mod.clearPendingNotifications();
  } catch {
    // ignore
  }
};

export const subscribeToMnoNotifications = (onCaptured: () => void): (() => void) => {
  if (!isNativeNotificationCaptureAvailable()) return () => {};
  const sub = DeviceEventEmitter.addListener('onMnoNotificationCaptured', () => {
    onCaptured();
  });
  return () => sub.remove();
};
