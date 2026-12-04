import { EntitlementState, SQLiteExecutor } from '../types/domain';

export const ONLINE_PRO_ENTITLEMENT_ID = 'online_pro_lifetime';

interface EntitlementRow {
  online_pro_unlocked: number;
  purchase_token: string | null;
  verified_at: number | null;
}

/**
 * Reads the cached Online Pro entitlement state from local SQLite.
 */
export async function getCachedEntitlement(
  db: SQLiteExecutor
): Promise<EntitlementState> {
  const row = await db.getFirstAsync<EntitlementRow>(
    `SELECT online_pro_unlocked, purchase_token, verified_at
     FROM entitlements
     WHERE id = 1
     LIMIT 1`
  );

  if (!row || row.online_pro_unlocked !== 1) {
    return { onlineProUnlocked: false };
  }

  return {
    onlineProUnlocked: true,
    ...(row.purchase_token !== null ? { purchaseToken: row.purchase_token } : {}),
    ...(row.verified_at !== null ? { verifiedAt: row.verified_at } : {}),
  };
}

/**
 * Persists the Online Pro entitlement state into local SQLite.
 */
export async function saveCachedEntitlement(
  db: SQLiteExecutor,
  state: EntitlementState
): Promise<void> {
  await db.runAsync(
    `INSERT OR REPLACE INTO entitlements (
      id, online_pro_unlocked, purchase_token, verified_at
    ) VALUES (1, ?, ?, ?)`,
    [
      state.onlineProUnlocked ? 1 : 0,
      state.purchaseToken ?? null,
      state.verifiedAt ?? null,
    ]
  );
}

/**
 * Runs the one-time Online Pro purchase flow and caches the unlocked entitlement locally.
 */
export async function purchaseOnlinePro(deps: {
  db: SQLiteExecutor;
  purchasePackage: () => Promise<{ unlocked: boolean; purchaseToken?: string }>;
  nowMs?: number;
}): Promise<EntitlementState> {
  const result = await deps.purchasePackage();

  if (!result.unlocked) {
    return { onlineProUnlocked: false };
  }

  const state: EntitlementState = {
    onlineProUnlocked: true,
    ...(result.purchaseToken !== undefined
      ? { purchaseToken: result.purchaseToken }
      : {}),
    verifiedAt: deps.nowMs ?? Date.now(),
  };

  await saveCachedEntitlement(deps.db, state);
  return state;
}

/**
 * Creates a RevenueCat non-consumable purchaser with lazy require so Node/Jest never crashes.
 */
export function createRevenueCatPurchaser(
  apiKey?: string
): () => Promise<{ unlocked: boolean; purchaseToken?: string }> {
  return async () => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const purchasesModule = require('react-native-purchases');
      const Purchases = purchasesModule?.default ?? purchasesModule;
      if (!Purchases) {
        return { unlocked: false };
      }

      if (apiKey && typeof Purchases.configure === 'function') {
        Purchases.configure({ apiKey });
      }

      const offerings = await Purchases.getOfferings();
      const lifetimePkg =
        offerings?.current?.lifetime ??
        offerings?.current?.availablePackages?.find(
          (pkg: { identifier?: string }) =>
            pkg.identifier === ONLINE_PRO_ENTITLEMENT_ID ||
            pkg.identifier === '$rc_lifetime'
        ) ??
        offerings?.current?.availablePackages?.[0];

      if (!lifetimePkg) {
        return { unlocked: false };
      }

      const purchaseResult = await Purchases.purchasePackage(lifetimePkg);
      const entitlement =
        purchaseResult?.customerInfo?.entitlements?.active?.[
          ONLINE_PRO_ENTITLEMENT_ID
        ];

      if (entitlement) {
        return {
          unlocked: true,
          purchaseToken:
            purchaseResult?.transaction?.transactionIdentifier ??
            entitlement?.productIdentifier ??
            ONLINE_PRO_ENTITLEMENT_ID,
        };
      }

      return { unlocked: false };
    } catch {
      return { unlocked: false };
    }
  };
}
