import type { BusinessProfile, Design, DesignElement } from '../../types';

export interface EditorApi {
  design: Design;
  selected: string[];
  setSelected: (ids: string[]) => void;
  commit: (next: Design, coalesceKey?: string) => void;
  updateEl: (id: string, patch: Record<string, unknown>, coalesceKey?: string) => void;
  updateDesign: (patch: Partial<Design>, coalesceKey?: string) => void;
  addElement: (el: DesignElement) => void;
  removeSelected: () => void;
  duplicateSelected: () => void;
  reorder: (id: string, how: 'front' | 'back' | 'up' | 'down') => void;
  toast: (t: string, k?: 'success' | 'error' | 'info' | 'warning') => void;
  profile: BusinessProfile;
  focusTextId: { id: string; n: number } | null;
}
