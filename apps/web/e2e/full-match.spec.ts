/** Five isolated browsers play through the real client, server and database. */
import { devices, expect, test, type Browser, type Page } from '@playwright/test';

const NAMES = ['Ada', 'Bram', 'Chidi', 'Dina', 'Eli'];
const shots = process.env.SCREENSHOT_DIR;

interface Player {
  readonly page: Page;
  readonly errors: string[];
  /** Every message the server pushed to this browser. */
  readonly received: string[];
}

async function openPlayer(browser: Browser, phone: boolean): Promise<Player> {
  // Reduced motion keeps the backdrop to one frame per change, so five browsers stay quick.
  const context = await browser.newContext({
    ...(phone ? devices['Pixel 7'] : { viewport: { width: 1280, height: 800 } }),
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const errors: string[] = [];
  const received: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // Anything the content security policy blocks is a bug in the client.
  page.on('console', (message) => {
    if (message.text().includes('Content Security Policy')) errors.push(message.text());
  });
  page.on('websocket', (socket) => socket.on('framereceived', ({ payload }) => received.push(String(payload))));
  return { page, errors, received };
}

async function shot(page: Page, name: string): Promise<void> {
  if (!shots) return;
  await page.screenshot({ path: `${shots}/${name}.png` });
  await page.screenshot({ path: `${shots}/${name}-full.png`, fullPage: true });
}

async function seatEveryone(browser: Browser, untimed: boolean): Promise<Player[]> {
  const players = [];
  for (let index = 0; index < NAMES.length; index += 1) players.push(await openPlayer(browser, index % 2 === 1));
  const host = players[0]!.page;

  await host.goto('/');
  await host.waitForTimeout(shots ? 1800 : 0);
  await shot(host, '01-home');
  await host.getByLabel('Your name').fill(NAMES[0]!);
  if (untimed) await host.getByRole('checkbox', { name: /No time limits/ }).check();
  await host.getByRole('button', { name: 'Create room' }).click();
  await expect(host.getByRole('heading', { name: 'Waiting to sail' })).toBeVisible();

  let previous = '';
  for (let index = 1; index < players.length; index += 1) {
    await host.getByRole('button', { name: 'Create invitation link' }).click();
    const field = host.getByRole('textbox');
    await expect(field).not.toHaveValue(previous);
    previous = await field.inputValue();
    const { page } = players[index]!;
    await page.goto(previous);
    await page.getByLabel('Your name').fill(NAMES[index]!);
    await page.getByRole('button', { name: 'Take a seat' }).click();
    await expect(page.getByRole('heading', { name: 'Waiting to sail' })).toBeVisible();
    expect(page.url()).not.toContain('#');
  }

  await expect(host.getByRole('button', { name: 'Start the mission' })).toBeDisabled();
  for (const { page } of players) await page.getByRole('button', { name: "I'm ready" }).click();
  await expect(host.getByText('5 of 5 ready.')).toBeVisible();
  await shot(host, '02-lobby');
  await host.getByRole('button', { name: 'Start the mission' }).click();
  for (const { page } of players) await expect(page.getByRole('heading', { name: 'Briefing' })).toBeVisible();
  return players;
}

const phase = async (players: Player[], name: string) => {
  for (const { page } of players) {
    await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
  }
};

const everyoneMovesOn = async (players: Player[]) => {
  for (const { page } of players) await page.getByRole('button', { name: /Ready to move on/ }).click();
};

/** Opens each player's slip and returns the seats that are told they are the insider. */
async function insiders(players: Player[]): Promise<number[]> {
  const found = [];
  for (const [index, { page }] of players.entries()) {
    const orders = page.getByRole('region', { name: 'Your orders' });
    await expect(orders.getByText(/You are/)).toHaveCount(0);
    await orders.getByRole('button', { name: 'Keep open' }).click();
    await expect(orders.getByText(/^You are (loyal|the insider)$/)).toBeVisible();
    if ((await orders.getByText('You are the insider', { exact: true }).count()) > 0) found.push(index);
    else await shot(page, `orders-${index}`);
    await orders.getByRole('button', { name: 'Seal' }).click();
  }
  return found;
}

test('five players finish all four rounds and the debrief', async ({ browser }) => {
  const players = await seatEveryone(browser, true);
  const [host, second] = [players[0]!.page, players[1]!.page];
  const halves: number[][] = [];

  for (let round = 1; round <= 4; round += 1) {
    await phase(players, 'Briefing');
    if (round === 1 || round === 3) halves.push(await insiders(players));
    await everyoneMovesOn(players);

    await phase(players, 'Discussion');
    if (round === 1) {
      await second.getByLabel('Prefix letter').fill('m');
      await second.getByRole('button', { name: 'Post report' }).click();
      for (const { page } of players) await expect(page.getByText('Amber radio prefix is M')).toBeVisible();
      await host.getByRole('region', { name: 'Your orders' }).getByRole('button', { name: 'Keep open' }).click();
      await shot(host, '03-discussion-desktop');
      await shot(second, '04-discussion-phone');

      // A reload keeps the seat and everything on the table.
      await second.reload();
      await expect(second.getByText('Amber radio prefix is M')).toBeVisible();
    }
    await everyoneMovesOn(players);

    await phase(players, 'Vote');
    for (const { page } of players) {
      await expect(page.getByRole('button', { name: /Vote to continue/ })).toBeDisabled();
      await page.getByRole('button', { name: 'Blue', exact: true }).click();
      await page.getByRole('button', { name: 'Amber', exact: true }).click();
      await expect(page.getByText('Your vote is sealed: Amber.')).toBeVisible();
    }
    if (round === 1) await shot(second, '05-vote-phone');
    await everyoneMovesOn(players);

    await phase(players, 'Result');
    await expect(second.getByText('The crew took Amber.')).toBeVisible();
    if (round === 1) await shot(second, '06-result-phone');
    for (const player of players) expect(player.received.join()).not.toContain('correctRoute');
    await everyoneMovesOn(players);

    if (round === 2) {
      await phase(players, 'Handoff');
      await shot(second, '07-handoff-phone');
      await everyoneMovesOn(players);
    }
  }

  await phase(players, 'Result').catch(() => undefined);
  for (const { page } of players) await expect(page.getByRole('region', { name: 'Scores' })).toBeVisible();
  await shot(host, '08-debrief-desktop');
  await shot(second, '09-debrief-phone');

  expect(halves.map((seats) => seats.length)).toEqual([1, 1]);
  expect(halves[0]).not.toEqual(halves[1]);
  await expect(host.getByRole('region', { name: 'Insiders' })).toContainText(NAMES[halves[0]![0]!]!);
  for (const player of players) expect(player.errors).toEqual([]);
  // Phones must not scroll sideways.
  expect(await second.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // The same five seats go again, and the finished match stays readable.
  await host.getByRole('button', { name: 'Rematch with the same crew' }).click();
  for (const { page } of players) await expect(page.getByRole('heading', { name: 'Waiting to sail' })).toBeVisible();
  const past = second.getByRole('region', { name: 'Past matches' });
  await past.getByText(/^Match 1:/).click();
  await expect(past).toContainText('Insider, rounds 1 and 2:');
  await shot(second, '11-rematch-lobby-phone');
});

test('a dropped host pauses the match, is replaced, and rejoins on another device', async ({ browser }) => {
  const players = await seatEveryone(browser, false);
  const [host, second] = [players[0]!.page, players[1]!.page];

  await host.getByRole('button', { name: 'Get my rejoin link' }).click();
  const link = await host.getByRole('textbox').inputValue();
  await host.close();

  // Thirty seconds of grace, then the clock stops and seat two takes over.
  const paused = second.getByText(/Waiting for Ada\./);
  await expect(paused).toBeVisible({ timeout: 45_000 });
  await expect(second.getByText('You are the host now.')).toBeVisible();
  await shot(second, '12-dropout-phone');

  const back = await openPlayer(browser, true);
  await back.page.goto(link);
  await back.page.getByRole('button', { name: 'Take back my seat' }).click();
  await expect(back.page.getByRole('region', { name: 'Your orders' })).toBeVisible();
  await expect(second.getByText('Everyone is back. The host can resume.')).toBeVisible();
  await expect(back.page.getByRole('button', { name: 'Resume' })).toHaveCount(0);

  await second.getByRole('button', { name: 'Resume' }).click();
  await expect(back.page.getByText('Everyone is back.')).toHaveCount(0);
  await expect(back.page.getByRole('timer')).toBeVisible();
  for (const player of [...players.slice(1), back]) expect(player.errors).toEqual([]);
});

test('a timed room counts down and the host can pause it', async ({ browser }) => {
  const players = await seatEveryone(browser, false);
  const [host, second] = [players[0]!.page, players[1]!.page];
  const timer = second.getByRole('timer');

  await expect(timer).toHaveText(/0:(20|1\d)/);
  await expect(second.getByRole('button', { name: 'Pause' })).toHaveCount(0);
  await host.getByRole('button', { name: 'Pause' }).click();
  await expect(second.getByText('The host paused the match.')).toBeVisible();
  const held = await timer.textContent();
  await second.waitForTimeout(1500);
  await expect(timer).toHaveText(held!);
  await host.getByRole('button', { name: 'Resume' }).click();
  await expect(second.getByText('The host paused the match.')).toHaveCount(0);

  // The server's clock ends the briefing without anyone pressing anything.
  await expect(second.getByRole('heading', { level: 1, name: 'Discussion' })).toBeVisible({ timeout: 25_000 });
  await expect(timer).toHaveText(/[12]:\d\d/);
  await shot(second, '10-timed-discussion-phone');
  for (const player of players) expect(player.errors).toEqual([]);
});

test('leaving the lobby frees the seat', async ({ browser }) => {
  const host = await openPlayer(browser, false);
  const guest = await openPlayer(browser, true);
  await host.page.goto('/');
  await host.page.getByLabel('Your name').fill('Ada');
  await host.page.getByRole('button', { name: 'Create room' }).click();
  await host.page.getByRole('button', { name: 'Create invitation link' }).click();
  await guest.page.goto(await host.page.getByRole('textbox').inputValue());
  await guest.page.getByLabel('Your name').fill('Bram');
  await guest.page.getByRole('button', { name: 'Take a seat' }).click();
  await expect(host.page.getByText('Bram')).toBeVisible();
  // The host can hear of the join before the guest's reply arrives, while the guest is still on the invitation.
  await expect(guest.page).toHaveURL(/\/room\//);
  const room = guest.page.url();

  await guest.page.getByRole('button', { name: 'Leave this room' }).click();
  await expect(guest.page.getByRole('button', { name: 'Create room' })).toBeVisible();
  await expect(host.page.getByText('Bram')).toHaveCount(0);
  await guest.page.goto(room);
  await expect(guest.page.getByRole('heading', { name: 'No seat on this device' })).toBeVisible();
});
