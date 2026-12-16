import NetInfo from '@react-native-community/netinfo';
import type { NetInfoState } from '@react-native-community/netinfo';
import { useCallback, useEffect, useState } from 'react';

interface NetworkDetails {
  isConnected: boolean;
  isInternetReachable: boolean | null;
  connectionType: string;
}

export interface NetworkStatus extends NetworkDetails {
  isOnline: boolean;
  refreshNetworkStatus: () => Promise<void>;
}

function getNetworkDetails(state: NetInfoState): NetworkDetails {
  return {
    isConnected: state.isConnected ?? true,
    isInternetReachable: state.isInternetReachable,
    connectionType: state.type,
  };
}

export function useNetworkStatus(): NetworkStatus {
  const [details, setDetails] = useState<NetworkDetails>({
    isConnected: true,
    isInternetReachable: true,
    connectionType: 'unknown',
  });

  useEffect(() => {
    let isMounted = true;
    const updateStatus = (state: NetInfoState) => {
      if (isMounted) {
        setDetails(getNetworkDetails(state));
      }
    };

    NetInfo.fetch()
      .then(updateStatus)
      .catch(error => {
        if (isMounted) {
          console.error('Unable to read network status.', error);
        }
      });

    const unsubscribe = NetInfo.addEventListener(updateStatus);

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  const refreshNetworkStatus = useCallback(async () => {
    try {
      const state = await NetInfo.refresh();
      setDetails(getNetworkDetails(state));
    } catch (error) {
      console.error('Unable to refresh network status.', error);
    }
  }, []);

  return {
    ...details,
    isOnline: details.isConnected && details.isInternetReachable !== false,
    refreshNetworkStatus,
  };
}
