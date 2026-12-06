import { act, render, screen } from '@testing-library/react-native';
import { Platform, Text } from 'react-native';

import { authStorage } from '@/api/storage';
import { RAIL, RAIL_SLIM } from '@/theme';

import { foldRail, useFoldKey, useRailWidth } from './use-rail';

/** What a page sees: how wide the rail is now. With `keys`, Ctrl B is listened for, as on a laptop. */
function Probe({ keys = false }: { keys?: boolean }) {
  useFoldKey(keys);
  return <Text testID="width">{String(useRailWidth())}</Text>;
}

/** What the window was asked to listen to: Jest's window has no events of its own. */
let heard: ((event: Partial<KeyboardEvent>) => void)[] = [];

/** A key going down in the browser window; whether the page kept it from the browser. */
function press(init: Partial<KeyboardEvent>): boolean {
  let kept = false;
  heard.forEach((listener) => listener({ ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...init, preventDefault: () => void (kept = true) }));
  return kept;
}

beforeEach(() => {
  authStorage!.clear();
  foldRail(false);
});

it('is open until someone folds it, then slim on every screen at once, and remembered on this device', async () => {
  authStorage!.clear();
  await render(
    <>
      <Probe />
      <Probe />
    </>,
  );
  expect(screen.getAllByTestId('width').map((w) => w.props.children)).toEqual([String(RAIL), String(RAIL)]);
  await act(() => foldRail(true));
  expect(screen.getAllByTestId('width').map((w) => w.props.children)).toEqual([String(RAIL_SLIM), String(RAIL_SLIM)]);
  expect(authStorage!.getItem('rail')).toBe('folded');
  await act(() => foldRail(false));
  expect(screen.getAllByTestId('width').map((w) => w.props.children)).toEqual([String(RAIL), String(RAIL)]);
  expect(authStorage!.getItem('rail')).toBe('open');
});

it('comes up folded where it was left folded', async () => {
  authStorage!.setItem('rail', 'folded');
  await jest.isolateModulesAsync(async () => {
    // A fresh copy of the module, as a page load reads it (and of React with it, so the hook has its own).
    const fresh: typeof import('./use-rail') = require('./use-rail');
    const rntl: typeof import('@testing-library/react-native/pure') = require('@testing-library/react-native/pure');
    const React: typeof import('react') = require('react');
    const { Text: FreshText }: typeof import('react-native') = require('react-native');
    function Fresh() {
      return React.createElement(FreshText, { testID: 'width' }, String(fresh.useRailWidth()));
    }
    await rntl.render(React.createElement(Fresh));
    expect(rntl.screen.getByTestId('width')).toHaveTextContent(String(RAIL_SLIM));
    await rntl.cleanup();
  });
});

describe('Ctrl B, on the web', () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'web');
    heard = [];
    Object.assign(window, {
      addEventListener: (type: string, listener: (event: Partial<KeyboardEvent>) => void) => {
        if (type === 'keydown') heard.push(listener);
      },
      removeEventListener: (_type: string, listener: (event: Partial<KeyboardEvent>) => void) => {
        heard = heard.filter((l) => l !== listener);
      },
    });
  });

  it('folds the side bar and unfolds it again, with ⌘ on a Mac too', async () => {
    await render(<Probe keys />);
    let kept = false;
    await act(() => void (kept = press({ key: 'b', ctrlKey: true })));
    expect(screen.getByTestId('width')).toHaveTextContent(String(RAIL_SLIM));
    // Not the browser's own Ctrl B (bold, or bookmarks).
    expect(kept).toBe(true);
    await act(() => press({ key: 'B', metaKey: true }));
    expect(screen.getByTestId('width')).toHaveTextContent(String(RAIL));
  });

  it('leaves B alone without Ctrl, and Ctrl Shift B (the browser\'s bookmarks bar) to the browser', async () => {
    await render(<Probe keys />);
    await act(() => press({ key: 'b' }));
    await act(() => press({ key: 'b', ctrlKey: true, shiftKey: true }));
    expect(screen.getByTestId('width')).toHaveTextContent(String(RAIL));
  });

  it('listens only while a rail is showing', async () => {
    await render(<Probe />);
    await act(() => press({ key: 'b', ctrlKey: true }));
    expect(screen.getByTestId('width')).toHaveTextContent(String(RAIL));
  });
});
