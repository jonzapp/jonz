import { DEFAULT_PREFS, LANGUAGE_NAMES, PASSWORD_MIN, wordsFor } from '@app/core';
import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';

import { signOut } from '@/api/auth';
import { loadHouse } from '@/api/board';
import { loadPrefs, savePrefs } from '@/api/notification-prefs';
import { renameMe } from '@/api/profile';
import { reminderSupport, remindersOn } from '@/api/push';
import { authStorage } from '@/api/storage';
import { ToastProvider } from '@/components/toast';
import { useHouse } from '@/hooks/use-house';
import { LanguageContext } from '@/hooks/use-words';
import { snapshot } from '@/testing/house';
import { renderPages } from '@/testing/pages';

import { YouSection } from './you-section';

const words = wordsFor('en', 'housemates');

jest.mock('@/api/auth', () => ({ signOut: jest.fn() }));
jest.mock('@/api/email-auth', () => ({ emailSignIn: jest.fn(async () => null), setPassword: jest.fn() }));
jest.mock('@/api/board', () => ({ loadHouse: jest.fn() }));
jest.mock('@/api/house', () => ({ catchUp: jest.fn() }));
jest.mock('@/api/notification-prefs', () => ({ loadPrefs: jest.fn(), savePrefs: jest.fn() }));
jest.mock('@/api/profile', () => ({ renameMe: jest.fn() }));
jest.mock('@/api/push', () => ({
  appleDevice: () => 'iPhone',
  reminderSupport: jest.fn(),
  remindersOn: jest.fn(),
  turnRemindersOn: jest.fn(),
  turnRemindersOff: jest.fn(),
}));
jest.mock('@/api/supabase', () => ({ supabase: {} }));

/** You on its own, once the house is read. */
async function open() {
  function Host() {
    const { view } = useHouse('h1', 'priya');
    return view ? <YouSection houseId="h1" userId="priya" view={view} /> : null;
  }
  await renderPages({ 'house/index': Host }, '/house');
  await screen.findByTestId('you-section');
}

beforeEach(() => {
  jest.clearAllMocks();
  authStorage!.clear();
  (loadHouse as jest.Mock).mockResolvedValue(snapshot());
  (reminderSupport as jest.Mock).mockReturnValue('none');
  (remindersOn as jest.Mock).mockResolvedValue(false);
  for (const move of [renameMe, signOut, savePrefs]) (move as jest.Mock).mockResolvedValue(undefined);
  (loadPrefs as jest.Mock).mockResolvedValue(DEFAULT_PREFS);
});

it('says your preferences in a line, and pushes their page', async () => {
  await open();
  expect(screen.getByTestId('to-prefs')).toHaveTextContent(new RegExp(`${words('common.title.prefs')}.*${words('week.steady.prefsNone')}`));
  const base = snapshot();
  (loadHouse as jest.Mock).mockResolvedValue(
    snapshot({ members: base.members.map((m) => (m.userId === 'priya' ? { ...m, prefs: { days: [3, 6], bestTime: 'evening', rather: {} } } : m)) }),
  );
  await open();
  expect(screen.getByTestId('to-prefs')).toHaveTextContent(/Wed, Sat, evenings/);
});

it('shows your name, and changes it in a sheet', async () => {
  await open();
  expect(screen.getByRole('header', { name: words('house.month.you') })).toBeOnTheScreen();
  expect(screen.getByTestId('to-name')).toHaveTextContent(/Name.*Priya/);
  await fireEvent.press(within(screen.getByTestId('to-name')).getByRole('button'));
  const sheet = within(screen.getByTestId('name-sheet'));
  expect(sheet.getByRole('header', { name: words('house.lower.rename') })).toBeOnTheScreen();
  // Nothing to save until the name is different.
  expect(sheet.getByTestId('save-name')).toBeDisabled();
  await fireEvent.changeText(sheet.getByLabelText(words('people.me.name')), 'Pri');
  await fireEvent.press(sheet.getByTestId('save-name'));
  expect(renameMe).toHaveBeenCalledWith('priya', 'Pri');
  await waitFor(() => expect(screen.queryByTestId('name-sheet')).toBeNull());
  // Saved, the house is read again for the new name.
  await waitFor(() => expect(loadHouse).toHaveBeenCalledTimes(2));
});

it('saves once from the keyboard, and not at all while the name is unchanged', async () => {
  let answer: () => void = () => undefined;
  (renameMe as jest.Mock).mockReturnValue(new Promise<void>((resolve) => (answer = resolve)));
  await open();
  await fireEvent.press(within(screen.getByTestId('to-name')).getByRole('button'));
  const field = within(screen.getByTestId('name-sheet')).getByLabelText(words('people.me.name'));
  await fireEvent(field, 'submitEditing');
  expect(renameMe).not.toHaveBeenCalled();
  await fireEvent.changeText(field, 'Pri');
  await fireEvent(field, 'submitEditing');
  await fireEvent(field, 'submitEditing');
  expect(renameMe).toHaveBeenCalledTimes(1);
  answer();
  await waitFor(() => expect(screen.queryByTestId('name-sheet')).toBeNull());
});

it("says why the name didn't save, in the sheet, and keeps it open", async () => {
  (renameMe as jest.Mock).mockRejectedValue(new Error('Your name needs a letter or two.'));
  await open();
  await fireEvent.press(within(screen.getByTestId('to-name')).getByRole('button'));
  const sheet = within(screen.getByTestId('name-sheet'));
  await fireEvent.changeText(sheet.getByLabelText(words('people.me.name')), '  ');
  await fireEvent.press(sheet.getByTestId('save-name'));
  expect(await sheet.findByRole('alert')).toHaveTextContent('Your name needs a letter or two.');
  expect(screen.getByTestId('name-sheet')).toBeOnTheScreen();
});

it('starts the sheet from your name each time it opens', async () => {
  await open();
  await fireEvent.press(within(screen.getByTestId('to-name')).getByRole('button'));
  await fireEvent.changeText(screen.getByLabelText(words('people.me.name')), 'Half typed');
  await fireEvent.press(screen.getByTestId('sheet-close'));
  await fireEvent.press(within(screen.getByTestId('to-name')).getByRole('button'));
  expect(screen.getByLabelText(words('people.me.name'))).toHaveDisplayValue('Priya');
});

it('leaves out reminders where this device has none to offer', async () => {
  await open();
  expect(screen.queryByTestId('to-reminders')).toBeNull();
});

it("says whether this device's reminders are on, and holds their switch in a sheet", async () => {
  (reminderSupport as jest.Mock).mockReturnValue('ready');
  (remindersOn as jest.Mock).mockResolvedValue(true);
  await open();
  await waitFor(() => expect(screen.getByTestId('to-reminders')).toHaveTextContent(/Reminders.*On/));
  await fireEvent.press(within(screen.getByTestId('to-reminders')).getByRole('button'));
  const sheet = within(screen.getByTestId('reminders-sheet'));
  // Its title says Reminders, as every sheet's does, and the control doesn't say it again.
  expect(sheet.getByRole('header', { name: words('house.lower.reminders') })).toBeOnTheScreen();
  expect(sheet.getAllByText(new RegExp(`^${words('house.lower.reminders')}$`, 'i'))).toHaveLength(1);
  expect(sheet.getByTestId('reminders')).toBeOnTheScreen();
});

it("is as tall before it knows whether reminders are on as after, so nothing below moves", async () => {
  (reminderSupport as jest.Mock).mockReturnValue('ready');
  (remindersOn as jest.Mock).mockReturnValue(new Promise(() => undefined));
  await open();
  expect(screen.getByTestId('to-reminders')).toHaveStyle({ minHeight: 64 });
  expect(screen.getByTestId('to-reminders')).not.toHaveTextContent(/On|Off/);
});

it('chooses the look in the row itself', async () => {
  await open();
  const look = within(screen.getByTestId('look'));
  expect(look.getByRole('radio', { name: 'Auto' })).toBeChecked();
  await fireEvent.press(look.getByRole('radio', { name: 'Day' }));
  expect(look.getByRole('radio', { name: 'Day' })).toBeChecked();
  expect(look.getByRole('radio', { name: 'Auto' })).not.toBeChecked();
});

it('picks your language from a menu in its row, the test language among them while Jonz is being tried out', async () => {
  const change = jest.fn(async () => undefined);
  function Host() {
    const { view } = useHouse('h1', 'priya');
    return view ? (
      <ToastProvider>
        <LanguageContext.Provider value={{ language: 'en', change }}>
          <YouSection houseId="h1" userId="priya" view={view} />
        </LanguageContext.Provider>
      </ToastProvider>
    ) : null;
  }
  await renderPages({ 'house/index': Host }, '/house');
  const row = await screen.findByTestId('language-row');
  expect(row).toHaveTextContent(new RegExp(`${words('house.lower.language')}.*English`));
  await fireEvent.press(within(row).getByRole('button', { name: `${words('house.lower.language')}, English` }));
  await fireEvent.press(screen.getByRole('radio', { name: LANGUAGE_NAMES['en-XA'] }));
  expect(change).toHaveBeenCalledWith('en-XA');

  // One that can't be saved goes back, and says so.
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  change.mockRejectedValueOnce(new Error('offline'));
  await fireEvent.press(within(row).getByRole('button', { name: `${words('house.lower.language')}, English` }));
  await fireEvent.press(screen.getByRole('radio', { name: LANGUAGE_NAMES['en-XA'] }));
  expect(await screen.findByText(words('house.lower.languageFailed'))).toBeOnTheScreen();
});

it('signs you out', async () => {
  await open();
  await fireEvent.press(within(screen.getByTestId('sign-out')).getByRole('button', { name: words('house.lower.signOut') }));
  expect(signOut).toHaveBeenCalledTimes(1);
});

it('adds a password in a sheet, for an account with an email address', async () => {
  const { emailSignIn, setPassword } = jest.requireMock<{ emailSignIn: jest.Mock; setPassword: jest.Mock }>('@/api/email-auth');
  emailSignIn.mockResolvedValue({ email: 'priya@example.com', hasPassword: false });
  setPassword.mockResolvedValue(undefined);
  await open();
  const row = await screen.findByTestId('to-password');
  expect(row).toHaveTextContent(new RegExp(`${words('door.password.label')}.*${words('door.password.add')}`));
  await fireEvent.press(within(row).getByRole('button'));
  const sheet = within(screen.getByTestId('password-sheet'));
  expect(sheet.getByText(words('door.password.addBody', { email: 'priya@example.com' }))).toBeOnTheScreen();
  await fireEvent.changeText(sheet.getByTestId('new-password'), 'short');
  await fireEvent.press(sheet.getByRole('button', { name: words('door.password.save') }));
  expect(setPassword).not.toHaveBeenCalled();
  expect(sheet.getByRole('alert')).toHaveTextContent(words("door.email.shortPassword", { min: PASSWORD_MIN }));
  await fireEvent.changeText(sheet.getByTestId('new-password'), 'long enough');
  await fireEvent.press(sheet.getByRole('button', { name: words('door.password.save') }));
  expect(setPassword).toHaveBeenCalledWith('long enough', undefined);
  expect(sheet.getByText(words('door.password.saved'))).toBeOnTheScreen();
});

it('asks for the authenticator code when the account has one, then saves the password', async () => {
  const { emailSignIn, setPassword } = jest.requireMock<{ emailSignIn: jest.Mock; setPassword: jest.Mock }>('@/api/email-auth');
  emailSignIn.mockResolvedValue({ email: 'glyn@example.com', hasPassword: false });
  setPassword
    .mockRejectedValueOnce({ code: 'insufficient_aal', status: 401 })
    .mockRejectedValueOnce({ code: 'authenticator_wrong' })
    .mockResolvedValueOnce(undefined);
  await open();
  const row = await screen.findByTestId('to-password');
  await fireEvent.press(within(row).getByRole('button'));
  const sheet = within(screen.getByTestId('password-sheet'));
  expect(sheet.queryByTestId('password-authenticator')).toBeNull();
  await fireEvent.changeText(sheet.getByTestId('new-password'), 'long enough');
  await fireEvent.press(sheet.getByRole('button', { name: words('door.password.save') }));
  expect(sheet.getByText(words('door.password.authenticatorBody'))).toBeOnTheScreen();
  expect(sheet.queryByText(words('door.password.saved'))).toBeNull();
  // Save with no code yet: it asks for all six digits first.
  await fireEvent.press(sheet.getByRole('button', { name: words('door.password.save') }));
  expect(setPassword).toHaveBeenCalledTimes(1);
  await fireEvent.changeText(sheet.getByTestId('password-authenticator'), '111111');
  await fireEvent.press(sheet.getByRole('button', { name: words('door.password.save') }));
  expect(setPassword).toHaveBeenLastCalledWith('long enough', '111111');
  expect(sheet.getByRole('alert')).toHaveTextContent(words('door.password.wrongAuthenticator'));
  await fireEvent.changeText(sheet.getByTestId('password-authenticator'), '222222');
  await fireEvent.press(sheet.getByRole('button', { name: words('door.password.save') }));
  expect(setPassword).toHaveBeenLastCalledWith('long enough', '222222');
  expect(sheet.getByText(words('door.password.saved'))).toBeOnTheScreen();
});

it('leaves out the password row for an account with no email address', async () => {
  jest.requireMock<{ emailSignIn: jest.Mock }>('@/api/email-auth').emailSignIn.mockResolvedValue(null);
  await open();
  await waitFor(() => expect(screen.getByTestId('sign-out')).toBeOnTheScreen());
  expect(screen.queryByTestId('to-password')).toBeNull();
});

describe('the monthly report', () => {
  const base = snapshot();
  const house = (changes: Partial<typeof base.house>, role?: 'admin' | 'member') =>
    snapshot({ house: { ...base.house, ...changes }, members: base.members.map((m) => (m.userId === 'priya' && role ? { ...m, role } : m)) });

  it('has a switch with the Pass, on until you turn it off, saved at once', async () => {
    await open();
    const row = screen.getByTestId('month-report-row');
    expect(row).toHaveTextContent(new RegExp(words('house.lower.monthReport')));
    const toggle = await within(row).findByRole('switch', { name: words('house.lower.monthReport') });
    expect(toggle).toBeChecked();
    await fireEvent.press(toggle);
    expect(toggle).not.toBeChecked();
    await waitFor(() => expect(savePrefs).toHaveBeenCalledWith('priya', { ...DEFAULT_PREFS, monthReport: false }));
  });

  it("goes back, and says so, when the switch can't be saved", async () => {
    (savePrefs as jest.Mock).mockRejectedValue(new Error('offline'));
    function Host() {
      const { view } = useHouse('h1', 'priya');
      return view ? <YouSection houseId="h1" userId="priya" view={view} /> : null;
    }
    await renderPages({ 'house/index': () => <ToastProvider><Host /></ToastProvider> }, '/house');
    const toggle = await screen.findByRole('switch', { name: words('house.lower.monthReport') });
    await fireEvent.press(toggle);
    await waitFor(() => expect(toggle).toBeChecked());
    expect(await screen.findByText(words('house.notify.failed'))).toBeOnTheScreen();
  });

  it('says it comes with the Pass, and opens it, once the Pass has ended', async () => {
    (loadHouse as jest.Mock).mockResolvedValue(house({ pass: { plan: 'trial', until: new Date(0), buyerId: null } }));
    await open();
    const row = screen.getByTestId('month-report-locked');
    expect(row).toHaveTextContent(new RegExp(`${words('house.lower.monthReport')}.*${words('house.lower.monthReportLocked')}`));
    expect(screen.queryByRole('switch', { name: words('house.lower.monthReport') })).toBeNull();
  });

  it("is a parent's in a family, and a kid has no row", async () => {
    (loadHouse as jest.Mock).mockResolvedValue(house({ kind: 'family' }, 'member'));
    await open();
    expect(screen.queryByTestId('month-report-row')).toBeNull();
    expect(screen.queryByTestId('month-report-locked')).toBeNull();
    (loadHouse as jest.Mock).mockResolvedValue(house({ kind: 'family' }, 'admin'));
    await open();
    expect(screen.getByTestId('month-report-row')).toHaveTextContent(/parents/);
  });
});

describe('the weekly email', () => {
  const base = snapshot();
  const toggle = () => screen.findByRole('switch', { name: words('house.lower.weekEmail') });

  /** You with toasts above it, opened at `at`. */
  async function openAt(at: string) {
    function Host() {
      const { view } = useHouse('h1', 'priya');
      return view ? <YouSection houseId="h1" userId="priya" view={view} /> : null;
    }
    await renderPages({ 'house/index': () => <ToastProvider><Host /></ToastProvider> }, at);
    return toggle();
  }

  it('is on until you turn it off, and saves over your settings as they are now', async () => {
    const email = await openAt('/house');
    expect(email).toBeChecked();
    // Quiet hours, changed in the reminders sheet since this page read them.
    (loadPrefs as jest.Mock).mockResolvedValue({ ...DEFAULT_PREFS, quietFrom: 22, quietUntil: 7 });
    await fireEvent.press(email);
    expect(email).not.toBeChecked();
    await waitFor(() => expect(savePrefs).toHaveBeenCalledWith('priya', { ...DEFAULT_PREFS, quietFrom: 22, quietUntil: 7, weekEmail: false }));
  });

  it('is free: the switch is there once the Pass has ended', async () => {
    (loadHouse as jest.Mock).mockResolvedValue(snapshot({ house: { ...base.house, pass: { plan: 'trial', until: new Date(0), buyerId: null } } }));
    expect(await openAt('/house')).toBeChecked();
  });

  it("turns off, once, from the email's own link, and says so", async () => {
    const email = await openAt('/house?stop=week-email');
    await waitFor(() => expect(email).not.toBeChecked());
    expect(savePrefs).toHaveBeenCalledTimes(1);
    expect(savePrefs).toHaveBeenCalledWith('priya', { ...DEFAULT_PREFS, weekEmail: false });
    expect(await screen.findByText(words('house.lower.weekEmailStopped'))).toBeOnTheScreen();
    // Turned on again there, it stays on.
    await fireEvent.press(email);
    await waitFor(() => expect(savePrefs).toHaveBeenLastCalledWith('priya', { ...DEFAULT_PREFS, weekEmail: true }));
    expect(email).toBeChecked();
  });

  it("is there for a family's parents and kids alike: both are dealt Johns", async () => {
    for (const role of ['admin', 'member'] as const) {
      (loadHouse as jest.Mock).mockResolvedValue(
        snapshot({ house: { ...base.house, kind: 'family' }, members: base.members.map((m) => (m.userId === 'priya' ? { ...m, role } : m)) }),
      );
      await openAt('/house');
      expect(screen.getByTestId('week-email-row')).toBeOnTheScreen();
      await screen.unmount();
    }
  });
});
