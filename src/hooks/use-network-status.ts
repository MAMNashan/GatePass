import NetInfo, {
  NetInfoCellularGeneration,
  NetInfoState,
  NetInfoStateType,
} from '@react-native-community/netinfo';
import { useCallback, useEffect, useState } from 'react';

interface NetworkDetails {
  isConnected: boolean;
  isInternetReachable: boolean | null;
  connectionType: string;
  isSlowConnection: boolean;
}

export interface NetworkStatus extends NetworkDetails {
  isOnline: boolean;
  refreshNetworkStatus: () => Promise<void>;
}

function getNetworkDetails(state: NetInfoState): NetworkDetails {
  const isSlowConnection =
    state.type === NetInfoStateType.cellular &&
    (state.details.cellularGeneration === NetInfoCellularGeneration['2g'] ||
      state.details.cellularGeneration === NetInfoCellularGeneration['3g']);

  return {
    isConnected: state.isConnected ?? true,
    isInternetReachable: state.isInternetReachable,
    connectionType: state.type,
    isSlowConnection,
  };
}

export function useNetworkStatus(): NetworkStatus {
  const [details, setDetails] = useState<NetworkDetails>({
    isConnected: true,
    isInternetReachable: true,
    connectionType: 'unknown',
    isSlowConnection: false,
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
