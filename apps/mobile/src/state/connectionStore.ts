import { create } from "zustand";

import type { ConnectionState } from "@/connection/connectionState";

type ConnectionStoreState = {
  /** The computer the app is connected to (or trying to); null shows the picker. */
  selectedNodeId: string | null;
  connectionState: ConnectionState;
  setSelectedNode: (nodeId: string | null) => void;
  setConnectionState: (connectionState: ConnectionState) => void;
};

/** The chosen computer and the state of the connection to it (client state). */
export const useConnectionStore = create<ConnectionStoreState>((set) => ({
  selectedNodeId: null,
  connectionState: "connecting",
  setSelectedNode: (selectedNodeId) => set({ selectedNodeId, connectionState: "connecting" }),
  setConnectionState: (connectionState) => set({ connectionState }),
}));
