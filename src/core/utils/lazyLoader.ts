import { NotificationItem } from '../types/editor';

export type NotifyFn = (item: Omit<NotificationItem, 'id'> & { id?: string }) => string;
export type UpdateNotifyFn = (id: string, patch: Partial<NotificationItem>) => void;
export type DismissNotifyFn = (id: string) => void;

const loadedModules = new Set<string>();

/**
 * Wraps dynamic section/asset imports so:
 * 1) Only essential modules load at startup.
 * 2) When a section or AI asset is visited/requested for the first time,
 *    a highlighted loading notification is shown.
 * 3) Any network/chunk/model failure surfaces a clear error message with a Retry callback.
 */
export async function loadSectionWithNotice<T>(
  moduleKey: string,
  label: string,
  importer: () => Promise<T>,
  notify?: {
    push: NotifyFn;
    update: UpdateNotifyFn;
    dismiss: DismissNotifyFn;
  }
): Promise<T> {
  if (loadedModules.has(moduleKey)) {
    return importer();
  }

  const toastId = notify?.push({
    id: `load_${moduleKey}`,
    type: 'loading',
    title: `Loading ${label}...`,
    detail: 'Fetching module assets on demand to keep startup fast.',
    progress: 35,
  });

  try {
    const mod = await importer();
    loadedModules.add(moduleKey);

    if (toastId && notify) {
      notify.update(toastId, {
        type: 'success',
        title: `${label} ready`,
        detail: 'Module cached for instant switching.',
        progress: 100,
        autoDismissMs: 2200,
      });
    }
    return mod;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown loading failure';
    if (toastId && notify) {
      notify.update(toastId, {
        type: 'error',
        title: `Failed to load ${label}`,
        detail: `${msg}. Check your connection or browser permissions and retry.`,
        progress: undefined,
        retryAction: () => {
          void loadSectionWithNotice(moduleKey, label, importer, notify);
        },
      });
    }
    throw err;
  }
}

export function isModuleLoaded(moduleKey: string): boolean {
  return loadedModules.has(moduleKey);
}
