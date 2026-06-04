import { create } from 'zustand';
import { ClientTableState } from '@poker/shared';

interface TableStoreState {
  tableState: ClientTableState | null;
  setTableState: (s: ClientTableState) => void;
  clearTableState: () => void;
}

export const useTableStore = create<TableStoreState>((set) => ({
  tableState: null,
  setTableState: (s) => set({ tableState: s }),
  clearTableState: () => set({ tableState: null }),
}));
