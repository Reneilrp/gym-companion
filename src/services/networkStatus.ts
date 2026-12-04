import { useEffect, useState } from 'react';

interface NetInfoStateLike {
  isConnected?: boolean | null;
  isInternetReachable?: boolean | null;
}

interface NetInfoModuleLike {
  fetch?: () => Promise<NetInfoStateLike>;
  addEventListener?: (
    listener: (state: NetInfoStateLike) => void
  ) => () => void;
}

function getNetInfoModule(): NetInfoModuleLike | null {
  try {
    // Lazy require so Node/Jest environments without native NetInfo do not crash.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('@react-native-community/netinfo') as
      | (NetInfoModuleLike & { default?: NetInfoModuleLike })
      | undefined;
    return mod?.default ?? mod ?? null;
  } catch {
    return null;
  }
}

function resolveOnlineState(state: NetInfoStateLike | null | undefined): boolean {
  if (!state) {
    return true;
  }
  return state.isConnected !== false && state.isInternetReachable !== false;
}

/**
 * Queries current network connectivity, defaulting to `true` when NetInfo is unavailable.
 */
export async function fetchIsOnline(): Promise<boolean> {
  const netInfo = getNetInfoModule();
  if (!netInfo || typeof netInfo.fetch !== 'function') {
    return true;
  }

  try {
    const state = await netInfo.fetch();
    return resolveOnlineState(state);
  } catch {
    return true;
  }
}

/**
 * Subscribes to live network connectivity changes; defaults to `true` in non-native/test environments.
 */
export function useNetworkOnline(): boolean {
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    const netInfo = getNetInfoModule();
    if (!netInfo) {
      return;
    }

    let mounted = true;

    if (typeof netInfo.fetch === 'function') {
      void netInfo
        .fetch()
        .then((state) => {
          if (mounted) {
            setIsOnline(resolveOnlineState(state));
          }
        })
        .catch(() => {
          // Keep default online state if NetInfo fetch fails.
        });
    }

    if (typeof netInfo.addEventListener === 'function') {
      const unsubscribe = netInfo.addEventListener((state) => {
        if (mounted) {
          setIsOnline(resolveOnlineState(state));
        }
      });
      return () => {
        mounted = false;
        unsubscribe();
      };
    }

    return () => {
      mounted = false;
    };
  }, []);

  return isOnline;
}
