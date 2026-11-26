import type { AlertButton, AlertOptions } from 'react-native';

export type DialogAction = AlertButton & { icon?: 'camera-outline' | 'images-outline' | 'download-outline' | 'share-social-outline'; primary?: boolean };
export type Dialog = { title: string; message?: string; actions: DialogAction[]; options?: AlertOptions };
let dialogs: Dialog[] = [];
let modalScopes: string[] = [];
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export function alert(title: string, message?: string, actions?: DialogAction[], options?: AlertOptions) {
  dialogs = [...dialogs, { title, message, actions: actions?.length ? actions : [{ text: 'OK' }], options }];
  notify();
}

export function subscribeDialogs(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function registerDialogScope(id: string) {
  modalScopes = [...modalScopes, id];
  notify();
  return () => { modalScopes = modalScopes.filter((entry) => entry !== id); notify(); };
}

export const currentDialog = (scope?: string) => modalScopes.at(-1) === scope ? dialogs[0] ?? null : null;

export function resolveDialog(dialog: Dialog, action?: DialogAction) {
  if (dialogs[0] !== dialog) return;
  dialogs = dialogs.slice(1);
  notify();
  if (action) action.onPress?.();
  else if (dialog.options?.onDismiss) dialog.options.onDismiss();
  else dialog.actions.find((item) => item.style === 'cancel')?.onPress?.();
}
