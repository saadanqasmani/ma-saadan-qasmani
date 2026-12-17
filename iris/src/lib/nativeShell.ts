/**
 * The desktop and Android shells live in the IRIS app repository. The web
 * edition has no native shell, so these are no-ops kept for the call sites.
 */
export function isNativeApp(): boolean {
  return false;
}

export async function initNativeShell(): Promise<void> {}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function syncStatusBar(_dark: boolean): Promise<void> {}
