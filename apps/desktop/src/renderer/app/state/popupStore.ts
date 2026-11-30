import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

export type PopupStoreState = {
  popupCount: number;
  isPopupOpen: boolean;
  registerPopup: () => void;
  unregisterPopup: () => void;
};

/**
 * Tracks open popup/dialog count so global shortcuts pause while a popup is
 * open. Views register through app/contracts/dialogs (useDialogRegistration).
 */
export const popupStore = create<PopupStoreState>()(
  immer((set) => ({
    popupCount: 0,
    isPopupOpen: false,
    registerPopup: () => {
      set((state) => {
        state.popupCount += 1;
        state.isPopupOpen = state.popupCount > 0;
      });
    },
    unregisterPopup: () => {
      set((state) => {
        state.popupCount = Math.max(0, state.popupCount - 1);
        state.isPopupOpen = state.popupCount > 0;
      });
    },
  })),
);

/** The dialog registration App provides to views (app/contracts/dialogs). */
export const dialogRegistration = {
  register: () => {
    popupStore.getState().registerPopup();
    return () => popupStore.getState().unregisterPopup();
  },
};
