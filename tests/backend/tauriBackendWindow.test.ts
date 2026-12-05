import { afterEach, expect, test, vi } from 'vitest';
const { calls, main, splash } = vi.hoisted(() => {
  const calls: string[] = [];
  return {
    calls,
    main: { show: vi.fn(async () => { calls.push('show'); }), setFocus: vi.fn(async () => { calls.push('focus'); }) },
    splash: { close: vi.fn(async () => { calls.push('close splash'); }) },
  };
});
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => main }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({ WebviewWindow: { getByLabel: vi.fn(async () => splash) } }));
import { TauriBackend } from '../../src/backend/tauriBackend';
afterEach(() => { calls.length = 0; vi.clearAllMocks(); vi.useRealTimers(); });

const start = async () => {
  vi.useFakeTimers();
  const shown = new TauriBackend().showMainWindow();
  await vi.runAllTimersAsync();
  await shown;
};

// Shown under the always-on-top splash and never focused, the IDE stayed behind the app that had the focus once the splash closed
test('the main window is shown and focused before the splash closes', async () => {
  await start();
  expect(calls).toEqual(['show', 'focus', 'close splash']);
});

test('the splash still closes when focusing fails', async () => {
  main.setFocus.mockRejectedValueOnce(new Error('denied'));
  await start();
  expect(calls).toEqual(['show', 'close splash']);
});
