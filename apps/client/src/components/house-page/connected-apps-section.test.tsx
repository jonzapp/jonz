import { ASSISTANTS, dayLabel, wordsFor } from '@app/core';
import * as Clipboard from 'expo-clipboard';
import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { Linking } from 'react-native';

import { mcpAddress } from '@/api/base';

import { appAccess, connectedApps, disconnectApp, setAppAccess, setAppOwner } from '@/api/connected-apps';
import { checkCode, ownerStatus, verifiedFactor } from '@/api/owner';
import { renderPages } from '@/testing/pages';

import { ConnectedAppsSection } from './connected-apps-section';

const words = wordsFor('en', 'housemates');

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));
jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
jest.mock('@/api/connected-apps', () => ({ connectedApps: jest.fn(), disconnectApp: jest.fn(), appAccess: jest.fn(), setAppAccess: jest.fn(), setAppOwner: jest.fn() }));
jest.mock('@/api/owner', () => ({ ownerStatus: jest.fn(), verifiedFactor: jest.fn(), checkCode: jest.fn() }));

const list = connectedApps as jest.Mock;
const access = appAccess as jest.Mock;
const setAccess = setAppAccess as jest.Mock;
const disconnect = disconnectApp as jest.Mock;
const CLAUDE = { client: { id: 'c1', name: 'Claude', uri: 'https://claude.ai', logo_uri: '' }, scopes: ['email'], granted_at: '2027-01-04T09:30:00Z' };
const since = () => dayLabel(new Date(CLAUDE.granted_at), 'Europe/London', words);
const radio = (access: 'read' | 'write') =>
  access === 'read'
    ? { name: `${words('people.appAccess.read')}, ${words('people.appAccess.readMeta')}` }
    : { name: `${words('people.appAccess.write')}, ${words('people.appAccess.writeMeta')}` };

const open = () => renderPages({ index: () => <ConnectedAppsSection zone="Europe/London" /> }, '/');

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(ownerStatus).mockResolvedValue({ owner: false, mfa: false, role: null, permissions: [] });
});

it('lists the apps you let in, what each may do and since when, and disconnects one from its sheet', async () => {
  list.mockResolvedValueOnce([CLAUDE]).mockResolvedValue([]);
  access.mockResolvedValue({ c1: { access: 'write', owner: false, adminAllowed: true } });
  disconnect.mockResolvedValue(undefined);
  await open();
  const row = await screen.findByTestId('connected-app');
  expect(row).toHaveTextContent(/^Claude/);
  await waitFor(() => expect(row).toHaveTextContent(words('people.connectedApps.since', { access: words('people.appAccess.write'), date: since() }), { exact: false }));
  await fireEvent.press(row);
  const sheet = screen.getByTestId('app-sheet');
  expect(within(sheet).getByRole('radio', radio('write'))).toBeChecked();
  await fireEvent.press(within(sheet).getByRole('button', { name: words('people.connectedApps.disconnect') }));
  expect(screen.getByText(words('people.connectedApps.confirm', { app: 'Claude' }))).toBeOnTheScreen();
  await fireEvent.press(within(screen.getByTestId('disconnect-sheet')).getByRole('button', { name: words('people.connectedApps.disconnect') }));
  expect(disconnect).toHaveBeenCalledWith('c1');
  await waitFor(() => expect(screen.queryByTestId('connected-app')).toBeNull());
  expect(screen.getByTestId('connect-assistant')).toBeOnTheScreen();
});

it('says an app you never picked for is read only, and changes it from its sheet', async () => {
  list.mockResolvedValue([CLAUDE]);
  access.mockResolvedValue({});
  setAccess.mockResolvedValue(undefined);
  await open();
  const row = await screen.findByTestId('connected-app');
  await waitFor(() => expect(row).toHaveTextContent(words('people.connectedApps.since', { access: words('people.appAccess.read'), date: since() }), { exact: false }));
  await fireEvent.press(row);
  const sheet = screen.getByTestId('app-sheet');
  expect(within(sheet).getByRole('radio', radio('read'))).toBeChecked();
  await fireEvent.press(within(sheet).getByRole('radio', radio('write')));
  expect(setAccess).toHaveBeenCalledWith('c1', 'write');
  await waitFor(() => expect(within(sheet).getByRole('radio', radio('write'))).toBeChecked());
  await waitFor(() => expect(row).toHaveTextContent(words('people.appAccess.write'), { exact: false }));
});

it('keeps what it had when saving fails, and says why', async () => {
  list.mockResolvedValue([CLAUDE]);
  access.mockResolvedValue({ c1: { access: 'read', owner: false, adminAllowed: true } });
  setAccess.mockRejectedValue(new Error('You’re offline.'));
  await open();
  await fireEvent.press(await screen.findByTestId('connected-app'));
  const sheet = screen.getByTestId('app-sheet');
  await fireEvent.press(within(sheet).getByRole('radio', radio('write')));
  expect(await within(sheet).findByText('You’re offline.')).toBeOnTheScreen();
  expect(within(sheet).getByRole('radio', radio('read'))).toBeChecked();
});

it('shows no admin pages switch to anyone but the owner', async () => {
  list.mockResolvedValue([CLAUDE]);
  access.mockResolvedValue({ c1: { access: 'write', owner: false, adminAllowed: true } });
  jest.mocked(ownerStatus).mockResolvedValue({ owner: true, mfa: true, role: 'support', permissions: [] });
  await open();
  await fireEvent.press(await screen.findByTestId('connected-app'));
  await waitFor(() => expect(ownerStatus).toHaveBeenCalled());
  expect(screen.queryByTestId('app-owner-row')).toBeNull();
});

it('lets the owner turn on an app’s admin pages with their code, and off without it', async () => {
  list.mockResolvedValue([CLAUDE]);
  access.mockResolvedValue({ c1: { access: 'write', owner: false, adminAllowed: true } });
  jest.mocked(ownerStatus).mockResolvedValueOnce({ owner: true, mfa: false, role: 'owner', permissions: [] }).mockResolvedValue({ owner: true, mfa: true, role: 'owner', permissions: [] });
  jest.mocked(verifiedFactor).mockResolvedValue('f1');
  jest.mocked(checkCode).mockResolvedValue(true);
  jest.mocked(setAppOwner).mockResolvedValue(undefined);
  await open();
  const row = await screen.findByTestId('connected-app');
  await fireEvent.press(row);
  const sheet = screen.getByTestId('app-sheet');
  const owner = await within(sheet).findByRole('switch', { name: words('people.connectedApps.owner') });
  expect(within(sheet).getByText(words('people.connectedApps.ownerOff'))).toBeOnTheScreen();
  // On asks for the code first: nothing is saved until it passes.
  await fireEvent.press(owner);
  expect(await within(sheet).findByText(words('people.connectedApps.ownerCode'))).toBeOnTheScreen();
  expect(setAppOwner).not.toHaveBeenCalled();
  await fireEvent.changeText(within(sheet).getByTestId('admin-code'), '123456');
  await waitFor(() => expect(setAppOwner).toHaveBeenCalledWith('c1', true));
  expect(checkCode).toHaveBeenCalledWith('f1', '123456');
  expect(await within(sheet).findByText(words('people.connectedApps.ownerOn'))).toBeOnTheScreen();
  await waitFor(() =>
    expect(row).toHaveTextContent(words('people.connectedApps.sinceOwner', { access: words('people.appAccess.write'), date: since() }), { exact: false }),
  );
  // Off saves at once.
  await fireEvent.press(within(sheet).getByRole('switch', { name: words('people.connectedApps.owner') }));
  await waitFor(() => expect(setAppOwner).toHaveBeenLastCalledWith('c1', false));
  expect(await within(sheet).findByText(words('people.connectedApps.ownerOff'))).toBeOnTheScreen();
});

it('says only Claude can use the admin pages on any other app, with no switch', async () => {
  list.mockResolvedValue([{ ...CLAUDE, client: { ...CLAUDE.client, id: 'c2', name: 'ChatGPT', uri: 'https://chatgpt.com' } }]);
  access.mockResolvedValue({ c2: { access: 'write', owner: false, adminAllowed: false } });
  jest.mocked(ownerStatus).mockResolvedValue({ owner: true, mfa: true, role: 'owner', permissions: [] });
  await open();
  await fireEvent.press(await screen.findByTestId('connected-app'));
  const sheet = screen.getByTestId('app-sheet');
  expect(await within(sheet).findByText(words('people.connectedApps.ownerClaudeOnly'))).toBeOnTheScreen();
  expect(within(sheet).queryByRole('switch', { name: words('people.connectedApps.owner') })).toBeNull();
});

it('says to add an authenticator on the admin page when the owner has none', async () => {
  list.mockResolvedValue([CLAUDE]);
  access.mockResolvedValue({ c1: { access: 'read', owner: false, adminAllowed: true } });
  jest.mocked(ownerStatus).mockResolvedValue({ owner: true, mfa: false, role: 'owner', permissions: [] });
  jest.mocked(verifiedFactor).mockResolvedValue(null);
  await open();
  await fireEvent.press(await screen.findByTestId('connected-app'));
  const sheet = screen.getByTestId('app-sheet');
  await fireEvent.press(await within(sheet).findByRole('switch', { name: words('people.connectedApps.owner') }));
  expect(await within(sheet).findByText(words('people.connectedApps.ownerNoAuthenticator'))).toBeOnTheScreen();
  expect(within(sheet).getByRole('link', { name: words('admin.shell.open') })).toBeOnTheScreen();
  expect(setAppOwner).not.toHaveBeenCalled();
});

it('shows how to connect each assistant from one sheet: a choice that switches the steps, the address to copy, and the way in', async () => {
  list.mockResolvedValue([]);
  await open();
  const row = await screen.findByTestId('connect-assistant');
  expect(row).toHaveTextContent(words('people.connectApp.row'), { exact: false });
  expect(screen.queryByTestId('connected-app')).toBeNull();
  await fireEvent.press(row);
  const sheet = screen.getByTestId('connect-assistant-sheet');
  const choice = within(sheet).getByTestId('assistant-choice');
  expect(choice).toHaveProp('accessibilityLabel', words('people.connectApp.which'));
  // Every assistant in the list is a choice; the first is picked to start.
  expect(within(choice).getAllByRole('radio').map((r) => r.props.accessibilityLabel)).toEqual(ASSISTANTS.map((a) => a.name));
  for (const assistant of ASSISTANTS) {
    await fireEvent.press(within(choice).getByRole('radio', { name: assistant.name }));
    expect(within(choice).getByRole('radio', { name: assistant.name })).toBeChecked();
    expect(within(sheet).getByTestId(`assistant-steps-${assistant.id}`)).toBeOnTheScreen();
    expect(within(sheet).getByText(words(`people.connectApp.${assistant.id}.note`))).toBeOnTheScreen();
    expect(within(sheet).getByTestId('reply-copy-value')).toHaveTextContent(mcpAddress());
    await fireEvent.press(within(sheet).getByTestId('reply-copy-copy'));
    expect(Clipboard.setStringAsync).toHaveBeenLastCalledWith(mcpAddress());
    await fireEvent.press(within(sheet).getByRole('button', { name: words(`people.connectApp.${assistant.id}.open`) }));
    expect(Linking.openURL).toHaveBeenLastCalledWith(assistant.settings);
  }
  expect(ASSISTANTS.map((a) => a.id)).toEqual(['claude', 'chatgpt']);
});

it('gives jonz.app’s own API address when the app has none set', async () => {
  const was = process.env.EXPO_PUBLIC_API_URL;
  delete process.env.EXPO_PUBLIC_API_URL;
  try {
    expect(mcpAddress()).toBe('https://api.jonz.app/mcp');
    process.env.EXPO_PUBLIC_API_URL = 'https://api.staging.jonz.app/';
    expect(mcpAddress()).toBe('https://api.staging.jonz.app/mcp');
  } finally {
    process.env.EXPO_PUBLIC_API_URL = was;
  }
});
