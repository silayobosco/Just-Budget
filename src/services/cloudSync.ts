import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  setDoc,
  Unsubscribe,
  writeBatch,
} from 'firebase/firestore';
import { getDB } from './db';
import { getFirebaseServices } from './firebase';

export type SyncCollectionName =
  | 'wallets'
  | 'categories'
  | 'subcategories'
  | 'transactions'
  | 'budget_cycles'
  | 'recurring_bills'
  | 'budgets'
  | 'debts'
  | 'debt_settlements'
  | 'settings'
  | 'quick_register_prefs';

interface TableSyncSpec {
  name: SyncCollectionName;
  pk: string;
  columns: string[];
  hasUpdatedAtCol?: boolean;
}

/**
 * Sync order respects SQLite foreign key dependencies:
 * wallets & categories first -> subcategories -> transactions/bills/budgets/debts -> settlements -> settings/prefs.
 */
export const SYNC_TABLES: TableSyncSpec[] = [
  {
    name: 'wallets',
    pk: 'id',
    columns: [
      'id',
      'name',
      'currency',
      'starting_balance',
      'current_balance',
      'color',
      'icon',
      'is_default',
      'goal_amount',
      'goal_deadline',
      'spendable_amount',
    ],
  },
  {
    name: 'categories',
    pk: 'id',
    columns: [
      'id',
      'name',
      'type',
      'icon',
      'color',
      'is_default',
      'exclude_from_analytics',
      'sort_order',
    ],
  },
  {
    name: 'subcategories',
    pk: 'id',
    columns: ['id', 'category_id', 'name'],
  },
  {
    name: 'budget_cycles',
    pk: 'id',
    columns: ['id', 'name', 'start_date', 'end_date', 'target_budget', 'target_income', 'is_active'],
  },
  {
    name: 'recurring_bills',
    pk: 'id',
    columns: [
      'id',
      'name',
      'amount',
      'currency',
      'frequency',
      'type',
      'due_day',
      'next_due_date',
      'category_id',
      'subcategory_id',
      'wallet_id',
      'reminder_enabled',
      'is_active',
      'end_type',
      'end_occurrences',
      'end_date',
      'occurrences_count',
      'paid_by',
      'split_participants',
      'created_at',
    ],
  },
  {
    name: 'budgets',
    pk: 'id',
    columns: ['id', 'scope', 'category_id', 'subcategory_id', 'amount', 'period', 'created_at'],
  },
  {
    name: 'transactions',
    pk: 'id',
    hasUpdatedAtCol: true,
    columns: [
      'id',
      'wallet_id',
      'category_id',
      'subcategory_id',
      'type',
      'amount',
      'tax_amount',
      'currency',
      'base_amount',
      'date',
      'time',
      'is_paid',
      'media_uri',
      'note',
      'to_wallet_id',
      'recurring_bill_id',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'debts',
    pk: 'id',
    hasUpdatedAtCol: true,
    columns: [
      'id',
      'type',
      'person_name',
      'amount',
      'paid_amount',
      'currency',
      'date',
      'due_date',
      'note',
      'wallet_id',
      'origin_transaction_id',
      'status',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'debt_settlements',
    pk: 'id',
    columns: [
      'id',
      'transaction_id',
      'debt_id',
      'debt_type',
      'person_name',
      'applied_amount',
      'excess_amount',
      'excess_mode',
      'created_debt_id',
      'currency',
      'created_at',
    ],
  },
  {
    name: 'settings',
    pk: 'key',
    columns: ['key', 'value'],
  },
  {
    name: 'quick_register_prefs',
    pk: 'preset_key',
    hasUpdatedAtCol: true,
    columns: ['preset_key', 'status', 'payload', 'variable_amount', 'updated_at'],
  },
];

// Device-local settings that should NOT overwrite another phone's local security/sync state
const LOCAL_ONLY_SETTING_KEYS = new Set([
  'sync_device_id',
  'firebase_runtime_config',
  'last_cloud_sync_at',
  'app_lock_pin_hash',
  'app_lock_enabled',
  'biometric_enabled',
  'security_enabled',
  'security_pin_hash',
  'security_biometrics',
]);

export const getOrCreateDeviceId = (): string => {
  const db = getDB();
  try {
    const row = db.getFirstSync<{ value: string }>(
      `SELECT value FROM settings WHERE key = 'sync_device_id'`
    );
    if (row?.value) return row.value;
    const id = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    db.runSync(`INSERT OR REPLACE INTO settings (key, value) VALUES ('sync_device_id', ?)`, [id]);
    return id;
  } catch {
    return `dev-${Date.now().toString(36)}`;
  }
};

export const getLastCloudSyncAt = (): string | null => {
  try {
    const db = getDB();
    const row = db.getFirstSync<{ value: string }>(
      `SELECT value FROM settings WHERE key = 'last_cloud_sync_at'`
    );
    return row?.value || null;
  } catch {
    return null;
  }
};

const setLastCloudSyncAt = (iso: string) => {
  try {
    const db = getDB();
    db.runSync(`INSERT OR REPLACE INTO settings (key, value) VALUES ('last_cloud_sync_at', ?)`, [iso]);
  } catch {
    // ignore
  }
};

/**
 * Firestore document IDs cannot contain '/'. Encode safely while keeping real PK inside doc data.
 */
const toFirestoreDocId = (pk: string): string => {
  return encodeURIComponent(pk).replace(/\./g, '%2E');
};

const sanitizeForFirestore = (row: Record<string, any>, columns: string[]): Record<string, any> => {
  const out: Record<string, any> = {};
  for (const col of columns) {
    const val = row[col];
    if (val !== undefined) {
      out[col] = val;
    }
  }
  return out;
};

const readLocalTableRows = (spec: TableSyncSpec): Record<string, any>[] => {
  const db = getDB();
  try {
    const rows = db.getAllSync<Record<string, any>>(`SELECT * FROM ${spec.name}`);
    if (spec.name === 'settings') {
      return rows.filter((r) => !LOCAL_ONLY_SETTING_KEYS.has(String(r.key || '')));
    }
    return rows;
  } catch {
    return [];
  }
};

const canonicalRowHash = (row: Record<string, any>, columns: string[]): string => {
  const obj: Record<string, any> = {};
  for (const col of columns) {
    if (col === 'updated_at') continue;
    obj[col] = row[col] ?? null;
  }
  return JSON.stringify(obj);
};

// In-memory baseline snapshot of synced local rows keyed by `${table}:${pk}` -> canonical hash
const lastSyncedHashes = new Map<string, string>();
let activeUid: string | null = null;
let activeListeners: Unsubscribe[] = [];
let onRemoteDataAppliedCb: (() => void) | null = null;
let onSyncStateCb: ((state: { status: 'idle' | 'syncing' | 'synced' | 'error'; lastSyncedAt?: string; error?: string }) => void) | null = null;
let reloadDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let pushDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let isApplyingRemote = false;

const rebuildLocalBaseline = () => {
  lastSyncedHashes.clear();
  for (const spec of SYNC_TABLES) {
    const rows = readLocalTableRows(spec);
    for (const row of rows) {
      const pk = String(row[spec.pk] ?? '');
      if (!pk) continue;
      lastSyncedHashes.set(`${spec.name}:${pk}`, canonicalRowHash(row, spec.columns));
    }
  }
};

const upsertRowIntoSQLite = (spec: TableSyncSpec, data: Record<string, any>) => {
  const db = getDB();
  const cols = spec.columns.filter((c) => data[c] !== undefined);
  if (cols.length === 0) return;
  const placeholders = cols.map(() => '?').join(', ');
  const values = cols.map((c) => {
    const v = data[c];
    if (typeof v === 'boolean') return v ? 1 : 0;
    return v === undefined ? null : v;
  });
  db.runSync(
    `INSERT OR REPLACE INTO ${spec.name} (${cols.join(', ')}) VALUES (${placeholders})`,
    values
  );
};

const deleteRowFromSQLite = (spec: TableSyncSpec, pkVal: string) => {
  const db = getDB();
  db.runSync(`DELETE FROM ${spec.name} WHERE ${spec.pk} = ?`, [pkVal]);
};

const commitChunkedWrites = async (
  ops: { ref: ReturnType<typeof doc>; data: Record<string, any> }[]
) => {
  const services = getFirebaseServices();
  if (!services || ops.length === 0) return;
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(services.firestore);
    const slice = ops.slice(i, i + CHUNK_SIZE);
    for (const op of slice) {
      batch.set(op.ref, op.data, { merge: false });
    }
    await batch.commit();
  }
};

const scheduleRemoteReload = () => {
  if (!onRemoteDataAppliedCb) return;
  if (reloadDebounceTimer) clearTimeout(reloadDebounceTimer);
  reloadDebounceTimer = setTimeout(() => {
    reloadDebounceTimer = null;
    onRemoteDataAppliedCb?.();
  }, 300);
};

/**
 * Performs a full bidirectional row-by-row merge between local SQLite and Firestore
 * for the authenticated user, resolving conflicts by Last-Write-Wins (`updated_at`).
 */
export const performFullBidirectionalSync = async (uid: string): Promise<{ pulled: number; pushed: number }> => {
  const services = getFirebaseServices();
  if (!services) return { pulled: 0, pushed: 0 };

  onSyncStateCb?.({ status: 'syncing' });
  const deviceId = getOrCreateDeviceId();
  const nowIso = new Date().toISOString();
  const db = getDB();
  let pulled = 0;
  let pushed = 0;

  try {
    // Ensure user profile metadata doc exists
    await setDoc(
      doc(services.firestore, 'users', uid),
      {
        email: services.auth.currentUser?.email || null,
        displayName: services.auth.currentUser?.displayName || null,
        updated_at: nowIso,
        lastSyncAt: nowIso,
        _deviceId: deviceId,
      },
      { merge: true }
    );

    const writeOps: { ref: ReturnType<typeof doc>; data: Record<string, any> }[] = [];
    const prevSyncIso = getLastCloudSyncAt() || '';

    isApplyingRemote = true;
    try {
      db.execSync('PRAGMA foreign_keys = OFF;');

      for (const spec of SYNC_TABLES) {
        const colRef = collection(services.firestore, 'users', uid, spec.name);
        const snap = await getDocs(colRef);

        const remoteByPk = new Map<string, Record<string, any>>();
        snap.forEach((docSnap) => {
          const data = docSnap.data();
          const pk = String(data[spec.pk] ?? decodeURIComponent(docSnap.id));
          if (pk) remoteByPk.set(pk, data);
        });

        const localRows = readLocalTableRows(spec);
        const localByPk = new Map<string, Record<string, any>>();
        for (const r of localRows) {
          const pk = String(r[spec.pk] ?? '');
          if (pk) localByPk.set(pk, r);
        }

        // 1. Reconcile remote -> local
        for (const [pk, remote] of remoteByPk.entries()) {
          if (spec.name === 'settings' && LOCAL_ONLY_SETTING_KEYS.has(pk)) continue;
          const local = localByPk.get(pk);
          const remoteUpdated = typeof remote.updated_at === 'string' ? remote.updated_at : '';
          const localUpdated =
            spec.hasUpdatedAtCol && typeof local?.updated_at === 'string'
              ? local.updated_at
              : typeof local?.created_at === 'string'
                ? local.created_at
                : '';
          const remoteIsFromThisDevice = remote._deviceId === deviceId;

          if (remote.deleted === true) {
            if (local && !remoteIsFromThisDevice && (!localUpdated || remoteUpdated >= localUpdated)) {
              deleteRowFromSQLite(spec, pk);
              localByPk.delete(pk);
              pulled++;
            }
            continue;
          }

          if (!local) {
            upsertRowIntoSQLite(spec, remote);
            localByPk.set(pk, remote);
            pulled++;
          } else {
            const localHash = canonicalRowHash(local, spec.columns);
            const remoteHash = canonicalRowHash(remote, spec.columns);
            if (localHash !== remoteHash) {
              // Never let an older copy written by THIS same device overwrite newer local SQLite data.
              // For tables without an updated_at column (e.g. wallets), only accept a remote update
              // if it came from ANOTHER device after our last sync.
              const remoteWins =
                !remoteIsFromThisDevice &&
                Boolean(remoteUpdated) &&
                (localUpdated
                  ? remoteUpdated > localUpdated
                  : !prevSyncIso || remoteUpdated > prevSyncIso);

              if (remoteWins) {
                upsertRowIntoSQLite(spec, remote);
                localByPk.set(pk, remote);
                pulled++;
              } else {
                // Local is newer -> push local
                const payload = {
                  ...sanitizeForFirestore(local, spec.columns),
                  updated_at: nowIso,
                  _deviceId: deviceId,
                  deleted: false,
                };
                writeOps.push({
                  ref: doc(services.firestore, 'users', uid, spec.name, toFirestoreDocId(pk)),
                  data: payload,
                });
                pushed++;
              }
            }
          }
        }

        // 2. Push local-only rows -> remote
        for (const [pk, local] of localByPk.entries()) {
          if (remoteByPk.has(pk)) continue;
          const localUpdated =
            spec.hasUpdatedAtCol && typeof local.updated_at === 'string' && local.updated_at.length >= 10
              ? local.updated_at
              : nowIso;
          const payload = {
            ...sanitizeForFirestore(local, spec.columns),
            updated_at: localUpdated,
            _deviceId: deviceId,
            deleted: false,
          };
          writeOps.push({
            ref: doc(services.firestore, 'users', uid, spec.name, toFirestoreDocId(pk)),
            data: payload,
          });
          pushed++;
        }
      }
    } finally {
      db.execSync('PRAGMA foreign_keys = ON;');
      isApplyingRemote = false;
    }

    if (writeOps.length > 0) {
      await commitChunkedWrites(writeOps);
    }

    rebuildLocalBaseline();
    const doneIso = new Date().toISOString();
    setLastCloudSyncAt(doneIso);
    onSyncStateCb?.({ status: 'synced', lastSyncedAt: doneIso });

    if (pulled > 0) {
      onRemoteDataAppliedCb?.();
    }
    return { pulled, pushed };
  } catch (err: any) {
    const msg = err?.message || 'Cloud sync failed';
    onSyncStateCb?.({ status: 'error', error: msg });
    throw err;
  }
};

/**
 * Starts real-time `onSnapshot` listeners across all 11 user subcollections
 * for instant multi-device row-level sync.
 */
export const startRealtimeCloudSync = async (
  uid: string,
  callbacks: {
    onRemoteDataApplied: () => void;
    onSyncStateChange: (state: {
      status: 'idle' | 'syncing' | 'synced' | 'error';
      lastSyncedAt?: string;
      error?: string;
    }) => void;
  }
): Promise<void> => {
  stopRealtimeCloudSync();
  const services = getFirebaseServices();
  if (!services) return;

  activeUid = uid;
  onRemoteDataAppliedCb = callbacks.onRemoteDataApplied;
  onSyncStateCb = callbacks.onSyncStateChange;

  const deviceId = getOrCreateDeviceId();

  // 1. Initial bidirectional sync
  await performFullBidirectionalSync(uid);

  // 2. Attach live row-level listeners for all 11 collections
  for (const spec of SYNC_TABLES) {
    const colRef = collection(services.firestore, 'users', uid, spec.name);
    let isFirstSnapshot = true;

    const unsub = onSnapshot(
      colRef,
      (snapshot) => {
        // Skip initial snapshot since performFullBidirectionalSync already merged state
        if (isFirstSnapshot) {
          isFirstSnapshot = false;
          return;
        }
        const changes = snapshot.docChanges();
        if (changes.length === 0) return;

        const db = getDB();
        let appliedAny = false;
        isApplyingRemote = true;
        try {
          db.execSync('PRAGMA foreign_keys = OFF;');
          for (const change of changes) {
            const data = change.doc.data();
            // Ignore echoes from this device
            if (data?._deviceId === deviceId) continue;

            const pk = String(data?.[spec.pk] ?? decodeURIComponent(change.doc.id));
            if (!pk) continue;
            if (spec.name === 'settings' && LOCAL_ONLY_SETTING_KEYS.has(pk)) continue;

            if (change.type === 'removed' || data?.deleted === true) {
              deleteRowFromSQLite(spec, pk);
              lastSyncedHashes.delete(`${spec.name}:${pk}`);
              appliedAny = true;
            } else {
              upsertRowIntoSQLite(spec, data);
              lastSyncedHashes.set(`${spec.name}:${pk}`, canonicalRowHash(data, spec.columns));
              appliedAny = true;
            }
          }
        } catch (err) {
          console.warn(`[CloudSync] Failed applying snapshot for ${spec.name}:`, err);
        } finally {
          db.execSync('PRAGMA foreign_keys = ON;');
          isApplyingRemote = false;
        }

        if (appliedAny) {
          const iso = new Date().toISOString();
          setLastCloudSyncAt(iso);
          onSyncStateCb?.({ status: 'synced', lastSyncedAt: iso });
          scheduleRemoteReload();
        }
      },
      (err) => {
        console.warn(`[CloudSync] Snapshot listener error (${spec.name}):`, err);
        onSyncStateCb?.({ status: 'error', error: err.message });
      }
    );

    activeListeners.push(unsub);
  }
};

export const stopRealtimeCloudSync = () => {
  activeListeners.forEach((u) => {
    try {
      u();
    } catch {
      // ignore
    }
  });
  activeListeners = [];
  activeUid = null;
  if (reloadDebounceTimer) {
    clearTimeout(reloadDebounceTimer);
    reloadDebounceTimer = null;
  }
  if (pushDebounceTimer) {
    clearTimeout(pushDebounceTimer);
    pushDebounceTimer = null;
  }
  lastSyncedHashes.clear();
};

/**
 * Diffs local SQLite against the last-synced row hashes and pushes ONLY
 * added, modified, or deleted rows (as tombstones) to Firestore.
 * Safe to call after any local mutation; debounced to coalesce rapid writes.
 */
export const schedulePushLocalChanges = () => {
  if (!activeUid || isApplyingRemote) return;
  if (pushDebounceTimer) clearTimeout(pushDebounceTimer);
  pushDebounceTimer = setTimeout(() => {
    pushDebounceTimer = null;
    pushDirtyLocalRowsNow().catch((err) => {
      console.warn('[CloudSync] Push dirty rows failed:', err);
    });
  }, 450);
};

export const pushDirtyLocalRowsNow = async (): Promise<number> => {
  if (!activeUid || isApplyingRemote) return 0;
  const services = getFirebaseServices();
  if (!services) return 0;

  const uid = activeUid;
  const deviceId = getOrCreateDeviceId();
  const nowIso = new Date().toISOString();
  const writeOps: { ref: ReturnType<typeof doc>; data: Record<string, any> }[] = [];
  const nextHashes = new Map<string, string>();

  for (const spec of SYNC_TABLES) {
    const rows = readLocalTableRows(spec);
    const seenKeys = new Set<string>();

    for (const row of rows) {
      const pk = String(row[spec.pk] ?? '');
      if (!pk) continue;
      const compositeKey = `${spec.name}:${pk}`;
      seenKeys.add(compositeKey);
      const hash = canonicalRowHash(row, spec.columns);
      nextHashes.set(compositeKey, hash);

      if (lastSyncedHashes.get(compositeKey) !== hash) {
        const payload = {
          ...sanitizeForFirestore(row, spec.columns),
          updated_at: nowIso,
          _deviceId: deviceId,
          deleted: false,
        };
        writeOps.push({
          ref: doc(services.firestore, 'users', uid, spec.name, toFirestoreDocId(pk)),
          data: payload,
        });
      }
    }

    // Detect deleted rows -> write tombstones
    const prefix = `${spec.name}:`;
    for (const prevKey of lastSyncedHashes.keys()) {
      if (!prevKey.startsWith(prefix)) continue;
      if (seenKeys.has(prevKey)) continue;
      const pk = prevKey.slice(prefix.length);
      const tombstone: Record<string, any> = {
        [spec.pk]: pk,
        updated_at: nowIso,
        _deviceId: deviceId,
        deleted: true,
      };
      writeOps.push({
        ref: doc(services.firestore, 'users', uid, spec.name, toFirestoreDocId(pk)),
        data: tombstone,
      });
    }
  }

  if (writeOps.length === 0) return 0;

  onSyncStateCb?.({ status: 'syncing' });
  await commitChunkedWrites(writeOps);

  // Update baseline hashes after successful commit
  lastSyncedHashes.clear();
  for (const [k, v] of nextHashes.entries()) {
    lastSyncedHashes.set(k, v);
  }

  const doneIso = new Date().toISOString();
  setLastCloudSyncAt(doneIso);
  onSyncStateCb?.({ status: 'synced', lastSyncedAt: doneIso });
  return writeOps.length;
};
