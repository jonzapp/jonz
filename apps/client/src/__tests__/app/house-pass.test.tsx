import { BIN_NIGHT, LEGAL, passSplitOffer, wordsFor } from '@app/core';
import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';

import { loadHouse } from '@/api/board';
import { catchUp } from '@/api/house';
import { ApiRequestError } from '@/api/base';
import { leaveFor, passBillingUrl, passCheckoutOpen, passCheckoutUrl, setPassSplit } from '@/api/pass';
import PassScreen from '@/app/(house)/house/pass';
import { ToastProvider } from '@/components/toast';
import { snapshot } from '@/testing/house';
import { renderPages, untilRead } from '@/testing/pages';
import { NOW } from '@/testing/clock';

const words = wordsFor('en', 'housemates');

jest.mock('@/api/board', () => ({ loadHouse: jest.fn() }));
jest.mock('@/api/house', () => ({ catchUp: jest.fn() }));
jest.mock('@/api/auth', () => ({ getAccessToken: jest.fn() }));
jest.mock('@/api/pass', () => ({
  passCheckoutOpen: jest.fn(() => false),
  passCheckoutUrl: jest.fn(),
  passBillingUrl: jest.fn(),
  leaveFor: jest.fn(),
  setPassSplit: jest.fn(),
}));
jest.mock('@/api/supabase', () => ({ supabase: {} }));
jest.mock('@/locale', () => ({ deviceTimeZone: () => 'Europe/London' }));
jest.mock('@/hooks/use-membership', () => ({
  useMembership: () => ({ session: { user: { id: 'priya' } }, house: { id: 'h1', name: 'Flat 3' } }),
}));

const DAY = 86_400_000;

function withPass(pass: ReturnType<typeof snapshot>['house']['pass'], splitsPass = false) {
  const base = snapshot();
  (loadHouse as jest.Mock).mockResolvedValue({ ...base, house: { ...base.house, pass, splitsPass } });
}

function Page() {
  return (
    <ToastProvider>
      <PassScreen />
    </ToastProvider>
  );
}

async function open(url = '/house/pass') {
  await renderPages({ 'house/pass': Page }, url);
  await untilRead(words);
}

beforeEach(() => {
  jest.clearAllMocks();
  (loadHouse as jest.Mock).mockResolvedValue(snapshot());
  (catchUp as jest.Mock).mockResolvedValue(false);
  (passCheckoutOpen as jest.Mock).mockReturnValue(false);
});

it('sits under a title bar with the way back to House', async () => {
  await open();
  const bar = within(screen.getByTestId('title-bar'));
  expect(bar.getByRole('header', { name: words('common.title.pass') })).toBeOnTheScreen();
  expect(bar.getByRole('button', { name: words('common.shell.backTo', { place: words('common.section.house') }) })).toBeOnTheScreen();
});

it('is the Family Pass in a family, with what a family gets', async () => {
  const base = snapshot();
  (loadHouse as jest.Mock).mockResolvedValue({ ...base, house: { ...base.house, kind: 'family' } });
  await open();
  expect(within(screen.getByTestId('title-bar')).getByRole('header', { name: words('house.familyPass.title') })).toBeOnTheScreen();
  expect(screen.getByTestId('pass-lead')).toHaveTextContent(words('house.familyPass.foundingLead'));
  // Free and Family Pass side by side: what's free, then what the Pass adds for a family.
  expect(screen.getByText(wordsFor('en', 'family')('house.pass.card.label'))).toBeOnTheScreen();
  expect(screen.getByText(words('house.familyPass.pocket'))).toBeOnTheScreen();
  expect(screen.getByText(words('house.familyPass.kids'))).toBeOnTheScreen();
  expect(screen.queryByText(words('house.pass.card.money'))).toBeNull();
});

it('tells a house given the Pass for good, and offers it no plans', async () => {
  await open();
  expect(screen.getByTestId('pass-lead')).toHaveTextContent(words('house.pass.foundingLead'));
  expect(screen.getByTestId('pass-line')).toHaveTextContent(words('house.pass.founding'));
  expect(screen.getByText(words('house.pass.card.money'))).toBeOnTheScreen();
  expect(screen.queryByTestId('pass-plans')).toBeNull();
  expect(screen.queryByTestId('pass-soon')).toBeNull();
  expect(screen.getByTestId('pass-money')).toHaveTextContent(words('house.pass.money'));
  expect(screen.queryByTestId('pass-ask-free')).toBeNull();
});

it('says where the money goes, and offers a free Pass only once the free month has ended', async () => {
  withPass({ plan: 'trial', until: new Date(NOW.getTime() + 12 * DAY), buyerId: null });
  await open();
  expect(screen.getByTestId('pass-money')).toHaveTextContent(words('house.pass.money'));
  expect(screen.queryByTestId('pass-ask-free')).toBeNull();
});

it('lets a house past its free month ask for the Pass free', async () => {
  withPass({ plan: 'trial', until: new Date(NOW.getTime() - DAY), buyerId: null });
  await open();
  expect(screen.getByTestId('pass-hardship')).toHaveTextContent(words('house.pass.hardship'));
  expect(screen.getByRole('link', { name: words('house.pass.askFree') })).toBeOnTheScreen();
  expect(LEGAL.email).toContain('@');
});

it('shows a house on its free month the plans in its own currency, Yearly first, not yet for sale', async () => {
  withPass({ plan: 'trial', until: new Date(NOW.getTime() + 12 * DAY - 60_000), buyerId: null });
  await open();
  expect(screen.getByTestId('pass-lead')).toHaveTextContent(words('house.pass.lead'));
  expect(screen.getByTestId('pass-line')).toHaveTextContent(words('house.pass.trialLeft', { days: 12 }));
  // 12 of its 30 days left, the bar the part still to run, in ink: plenty left.
  const month = screen.getByRole('progressbar', { name: words('house.pass.trialLeft', { days: 12 }) });
  expect(month).toHaveProp('aria-valuenow', 40);
  expect(screen.getByTestId('pass-trial-fill')).toHaveStyle({ backgroundColor: BIN_NIGHT.light.foreground });
  const plans = within(screen.getByTestId('pass-plans'));
  for (const price of ['£29.99 a year', '£3.99 a month']) expect(plans.getByText(price)).toBeOnTheScreen();
  expect(within(screen.getByTestId('plan-yearly')).getByText(words('house.pass.yearly'))).toBeOnTheScreen();
  expect(screen.getByTestId('pass-soon')).toHaveTextContent(words('house.pass.buyingSoon'));
});

it('says who bought it', async () => {
  withPass({ plan: 'yearly', until: new Date(NOW.getTime() + 200 * DAY), buyerId: 'sam' });
  await open();
  expect(screen.getByTestId('pass-line')).toHaveTextContent(words('house.pass.boughtBy', { name: 'Sam' }), { exact: false });
});

describe('selling on the web', () => {
  beforeEach(() => {
    (passCheckoutOpen as jest.Mock).mockReturnValue(true);
  });

  it('sends a house on its free month to Checkout for the plan pressed, and says when it first pays', async () => {
    withPass({ plan: 'trial', until: new Date(NOW.getTime() + 12 * DAY - 60_000), buyerId: null });
    (passCheckoutUrl as jest.Mock).mockResolvedValue('https://checkout.stripe.com/c/pay/cs_test_1');
    await open();
    expect(screen.queryByTestId('pass-soon')).toBeNull();
    expect(screen.getByTestId('pass-first-charge')).toHaveTextContent('Nothing to pay until your free month ends on', { exact: false });
    await fireEvent.press(screen.getByTestId('plan-yearly'));
    await waitFor(() => expect(leaveFor).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/cs_test_1'));
    expect(passCheckoutUrl).toHaveBeenCalledWith('h1', 'yearly');
  });

  it('says why not when the API refuses, and stays put', async () => {
    withPass({ plan: 'trial', until: new Date(NOW.getTime() - DAY), buyerId: null });
    (passCheckoutUrl as jest.Mock).mockRejectedValue(new ApiRequestError(words('house.pass.checkoutClosed'), 503));
    await open();
    expect(screen.queryByTestId('pass-first-charge')).toBeNull();
    await fireEvent.press(screen.getByTestId('plan-monthly'));
    expect(await screen.findByText(words('house.pass.checkoutClosed'))).toBeOnTheScreen();
    expect(leaveFor).not.toHaveBeenCalled();
  });

  it('gives the buyer of a paid plan Manage plan, and no plans to buy', async () => {
    withPass({ plan: 'monthly', until: new Date(NOW.getTime() + 20 * DAY), buyerId: 'priya' });
    (passBillingUrl as jest.Mock).mockResolvedValue('https://billing.stripe.com/p/session/test_1');
    await open();
    expect(screen.queryByTestId('plan-yearly')).toBeNull();
    expect(screen.queryByTestId('plan-monthly')).toBeNull();
    expect(screen.queryByTestId('plan-founding')).toBeNull();
    await fireEvent.press(screen.getByTestId('pass-manage'));
    await waitFor(() => expect(leaveFor).toHaveBeenCalledWith('https://billing.stripe.com/p/session/test_1'));
    expect(passBillingUrl).toHaveBeenCalledWith('h1');
  });

  it('offers Manage plan only to the housemate who bought it', async () => {
    withPass({ plan: 'yearly', until: new Date(NOW.getTime() + 200 * DAY), buyerId: 'sam' });
    await open();
    expect(screen.queryByTestId('pass-manage')).toBeNull();
  });

  it('thanks the buyer back from Checkout until the Pass shows', async () => {
    withPass({ plan: 'trial', until: new Date(NOW.getTime() + 12 * DAY), buyerId: null });
    await open('/house/pass?bought=1');
    expect(screen.getByTestId('pass-bought')).toHaveTextContent(words('house.pass.bought'));
  });
});


describe('Split the Pass', () => {
  const paid = { plan: 'yearly' as const, until: new Date(NOW.getTime() + 200 * DAY) };

  it('says what the Pass would come to each before buying', async () => {
    withPass({ plan: 'trial', until: new Date(NOW.getTime() + 12 * DAY), buyerId: null });
    await open();
    expect(screen.getByTestId('pass-split-offer')).toHaveTextContent(passSplitOffer({ currency: 'GBP', kind: 'housemates', people: 2 }, words)!);
  });

  it('gives the buyer a switch, off to start, that saves at once', async () => {
    withPass({ ...paid, buyerId: 'priya' });
    (setPassSplit as jest.Mock).mockResolvedValue(undefined);
    await open();
    const toggle = screen.getByRole('switch', { name: words('house.pass.split.title') });
    expect(toggle).not.toBeChecked();
    expect(screen.getByTestId('pass-split-row')).toHaveTextContent(words('house.pass.split.off', { each: '£1.25' }), { exact: false });
    withPass({ ...paid, buyerId: 'priya' }, true);
    await fireEvent.press(toggle);
    await waitFor(() => expect(setPassSplit).toHaveBeenCalledWith('h1', true));
    await waitFor(() => expect(screen.getByRole('switch', { name: words('house.pass.split.title') })).toBeChecked());
    expect(screen.getByTestId('pass-split-row')).toHaveTextContent(words('house.pass.split.on', { each: '£1.25' }), { exact: false });
  });

  it('puts the switch back and says so when it can’t save', async () => {
    withPass({ ...paid, buyerId: 'priya' });
    (setPassSplit as jest.Mock).mockRejectedValue(new Error('offline'));
    await open();
    await fireEvent.press(screen.getByRole('switch', { name: words('house.pass.split.title') }));
    expect(await screen.findByText(words('house.pass.split.failed'))).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: words('house.pass.split.title') })).not.toBeChecked();
  });

  it('tells everyone else what they owe the buyer, only while it is split', async () => {
    withPass({ ...paid, buyerId: 'sam' }, true);
    await open();
    expect(screen.getByTestId('pass-split-yours')).toHaveTextContent(words('house.pass.split.yours', { each: '£1.25', name: 'Sam' }));
    expect(screen.queryByTestId('pass-split-row')).toBeNull();
  });

  it('says nothing of it to anyone else while the buyer has it off', async () => {
    withPass({ ...paid, buyerId: 'sam' });
    await open();
    expect(screen.queryByTestId('pass-split-yours')).toBeNull();
  });
});
