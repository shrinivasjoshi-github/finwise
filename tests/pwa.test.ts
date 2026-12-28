import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.resetModules();
});

/** Registers the service worker in a fake page and returns its "a new worker took over" event and reload spy. */
async function page(controller: object | null) {
  vi.useFakeTimers(); // registerServiceWorker starts an hourly check
  vi.stubEnv('PROD', true);
  const sw = Object.assign(new EventTarget(), { controller, register: async () => Object.assign(new EventTarget(), { waiting: null }) });
  const reload = vi.fn();
  vi.stubGlobal('navigator', { serviceWorker: sw });
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('location', { reload });
  await (await import('../src/platform/pwa')).registerServiceWorker();
  return { reload, takeOver: () => sw.dispatchEvent(new Event('controllerchange')) };
}

describe('service worker reloads', () => {
  it('does not reload on a first visit, but does for a later update', async () => {
    const { reload, takeOver } = await page(null);
    takeOver();
    expect(reload).not.toHaveBeenCalled();
    takeOver();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads once when a newer version replaces the running one', async () => {
    const { reload, takeOver } = await page({});
    takeOver();
    takeOver();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
