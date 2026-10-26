const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const FRONTEND = process.env.FRONTEND_URL || 'http://localhost:3000';
const BACKEND = process.env.BACKEND_URL || 'http://localhost:5000';

const FIXTURE_PATH = '/logs/verifier/fixture.json';

const ARTIFACTS = process.env.ARTIFACTS_DIR || '/logs/artifacts';
try {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
} catch (e) {
  void e;
}

async function snap(page, name) {
  try {
    if (page && !page.isClosed()) {
      await page.screenshot({ path: path.join(ARTIFACTS, name), fullPage: true });
    }
  } catch (e) {
    void e;
  }
}

function writeJson(name, data) {
  try {
    fs.writeFileSync(path.join(ARTIFACTS, name), JSON.stringify(data, null, 2));
  } catch (e) {
    void e;
  }
}

function readFixture() {
  return JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8'));
}

function uniqueId(tag) {
  return `qa.${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}`;
}

function recordNetwork(page) {
  const events = [];
  page.on('response', (resp) => {
    events.push({ method: resp.request().method(), url: resp.url(), status: resp.status() });
  });
  return events;
}

test('[F2P][D1] an equal split always adds up to the full points given, point for point', async ({ request }) => {
  const fixture = readFixture();
  const [alice, bob, carol] = fixture.people;

  const amount = 10; // not divisible by 3 -- exactly the case a naive floor split loses points on

  const balancesBeforeResp = await request.get(`${BACKEND}/api/balances`);
  const balancesBefore = await balancesBeforeResp.json();
  const totalBefore = balancesBefore.reduce((sum, b) => sum + b.balance_points, 0);

  const resp = await request.post(`${BACKEND}/api/entries`, {
    data: {
      description: 'Helped ship the release (D1 check)',
      points: amount,
      given_by: alice.id,
      recipient_ids: [alice.id, bob.id, carol.id]
    }
  });
  expect(resp.ok(), 'creating the entry should succeed').toBeTruthy();
  const entry = await resp.json();
  writeJson('d1_entry.json', entry);

  const shareSum = (entry.shares || []).reduce((sum, s) => sum + s.share_points, 0);
  expect(shareSum, 'the split shares must add up to the full number of points given').toBe(amount);

  const balancesAfterResp = await request.get(`${BACKEND}/api/balances`);
  const balancesAfter = await balancesAfterResp.json();
  const totalAfter = balancesAfter.reduce((sum, b) => sum + b.balance_points, 0);

  expect(
    totalAfter - totalBefore,
    'logging an entry must credit exactly as many points as were given -- none dropped, none invented'
  ).toBe(amount);
});

test('[F2P][D1] a two-person split of an odd number of points still adds up exactly', async ({ request }) => {
  const fixture = readFixture();
  const [alice, bob, carol] = fixture.people;

  const amount = 7;

  const balancesBeforeResp = await request.get(`${BACKEND}/api/balances`);
  const balancesBefore = await balancesBeforeResp.json();
  const totalBefore = balancesBefore.reduce((sum, b) => sum + b.balance_points, 0);

  const resp = await request.post(`${BACKEND}/api/entries`, {
    data: {
      description: 'Paired debugging (D1 edge case)',
      points: amount,
      given_by: carol.id,
      recipient_ids: [carol.id, alice.id]
    }
  });
  expect(resp.ok(), 'creating the entry should succeed').toBeTruthy();
  const entry = await resp.json();
  writeJson('d1b_entry.json', entry);

  const shareSum = (entry.shares || []).reduce((sum, s) => sum + s.share_points, 0);
  expect(shareSum, 'a two-way split must still add up to the full points given, even for an odd amount').toBe(amount);

  const balancesAfterResp = await request.get(`${BACKEND}/api/balances`);
  const balancesAfter = await balancesAfterResp.json();
  const totalAfter = balancesAfter.reduce((sum, b) => sum + b.balance_points, 0);

  expect(totalAfter - totalBefore, 'logging an entry must credit exactly as many points as were given').toBe(amount);
});

test('[F2P][D2] redeeming points moves the redeemer\'s balance down by exactly what they redeemed', async ({ request }) => {
  const fixture = readFixture();
  const [alice] = fixture.people;

  const beforeResp = await request.get(`${BACKEND}/api/balances`);
  const before = await beforeResp.json();
  const beforeMap = Object.fromEntries(before.map((b) => [b.person_id, b.balance_points]));

  const amount = 15;

  const resp = await request.post(`${BACKEND}/api/redemptions`, {
    data: { person_id: alice.id, points: amount }
  });
  expect(resp.ok(), 'creating the redemption should succeed').toBeTruthy();
  writeJson('d2_redemption.json', await resp.json());

  const afterResp = await request.get(`${BACKEND}/api/balances`);
  const after = await afterResp.json();
  const afterMap = Object.fromEntries(after.map((b) => [b.person_id, b.balance_points]));

  expect(
    afterMap[alice.id],
    'redeeming points should spend them -- the redeemer\'s balance must go down by exactly the redeemed amount'
  ).toBe(beforeMap[alice.id] - amount);
});

test('[F2P][D2] redeeming a different amount for a different person still moves their balance down, not up', async ({
  request
}) => {
  const fixture = readFixture();
  const [, bob] = fixture.people;

  const beforeResp = await request.get(`${BACKEND}/api/balances`);
  const before = await beforeResp.json();
  const beforeMap = Object.fromEntries(before.map((b) => [b.person_id, b.balance_points]));

  const amount = 8;

  const resp = await request.post(`${BACKEND}/api/redemptions`, {
    data: { person_id: bob.id, points: amount }
  });
  expect(resp.ok(), 'creating the redemption should succeed').toBeTruthy();
  writeJson('d2b_redemption.json', await resp.json());

  const afterResp = await request.get(`${BACKEND}/api/balances`);
  const after = await afterResp.json();
  const afterMap = Object.fromEntries(after.map((b) => [b.person_id, b.balance_points]));

  expect(
    afterMap[bob.id],
    'redeeming points must always decrease the redeemer\'s own balance, regardless of who they are or how much they redeem'
  ).toBe(beforeMap[bob.id] - amount);
});

test('[F2P][D3] logging a kudos entry updates the balances panel without a page reload', async ({ page }) => {
  const network = recordNetwork(page);
  try {
    await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });

    const fixture = readFixture();
    const [alice, bob] = fixture.people;

    const aliceRow = page.getByTestId(`balance-${alice.id}`);
    await expect(aliceRow, 'the balances panel should render for the seeded people').toBeVisible();
    const beforeText = await aliceRow.innerText();

    await page.getByTestId('entry-description-input').fill('Great demo (D3 check)');
    await page.getByTestId('entry-points-input').fill('9');
    await page.getByTestId('entry-given-by-select').selectOption(String(alice.id));
    await page.getByTestId(`recipient-${alice.id}`).check();
    await page.getByTestId(`recipient-${bob.id}`).check();
    await page.getByTestId('add-entry-form').locator('button[type="submit"]').click();

    // useInnerText matters here: textContent (the default) concatenates the
    // name/amount spans with no separator and doesn't reflect layout, so
    // comparing it against an innerText-derived "before" value would make
    // this assertion pass unconditionally regardless of whether the balance
    // actually changed.
    await expect(
      aliceRow,
      'the balances panel must update immediately after logging kudos, without needing a page reload'
    ).not.toHaveText(beforeText, { timeout: 8000, useInnerText: true });
  } finally {
    await snap(page, 'd3_final_page.png');
    writeJson('d3_network.json', network);
  }
});

test('[F2P][D3] logging a kudos entry updates every recipient\'s balance row, not just the giver\'s', async ({ page }) => {
  const network = recordNetwork(page);
  try {
    await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });

    const fixture = readFixture();
    const [, bob, carol] = fixture.people;

    const carolRow = page.getByTestId(`balance-${carol.id}`);
    await expect(carolRow, 'the balances panel should render for the seeded people').toBeVisible();
    const beforeText = await carolRow.innerText();

    await page.getByTestId('entry-description-input').fill('Onboarding help (D3 edge case)');
    await page.getByTestId('entry-points-input').fill('12');
    await page.getByTestId('entry-given-by-select').selectOption(String(bob.id));
    await page.getByTestId(`recipient-${bob.id}`).check();
    await page.getByTestId(`recipient-${carol.id}`).check();
    await page.getByTestId('add-entry-form').locator('button[type="submit"]').click();

    await expect(
      carolRow,
      'every recipient\'s balance row must update after an entry is logged, not only the giver\'s'
    ).not.toHaveText(beforeText, { timeout: 8000, useInnerText: true });
  } finally {
    await snap(page, 'd3b_final_page.png');
    writeJson('d3b_network.json', network);
  }
});

test('[F2P][D4] deleting a kudos entry removes it and exactly reverses its effect on balances', async ({ request }) => {
  const fixture = readFixture();
  const [alice, bob] = fixture.people;

  const createResp = await request.post(`${BACKEND}/api/entries`, {
    data: {
      description: 'Extra QA pass (D4 check)',
      points: 4,
      given_by: alice.id,
      recipient_ids: [alice.id, bob.id]
    }
  });
  expect(createResp.ok(), 'creating the entry should succeed').toBeTruthy();
  const created = await createResp.json();
  writeJson('d4_created_entry.json', created);

  const balancesBeforeDelete = await (await request.get(`${BACKEND}/api/balances`)).json();
  const beforeMap = Object.fromEntries(balancesBeforeDelete.map((b) => [b.person_id, b.balance_points]));

  const deleteResp = await request.delete(`${BACKEND}/api/entries/${created.id}`);
  expect(deleteResp.ok(), 'deleting an entry that exists should succeed, not fail').toBeTruthy();

  const entriesAfter = await (await request.get(`${BACKEND}/api/entries`)).json();
  expect(
    entriesAfter.some((e) => e.id === created.id),
    'a deleted entry must no longer appear in the kudos history'
  ).toBe(false);

  const balancesAfterDelete = await (await request.get(`${BACKEND}/api/balances`)).json();
  const afterMap = Object.fromEntries(balancesAfterDelete.map((b) => [b.person_id, b.balance_points]));

  expect(afterMap[alice.id], 'deleting an entry must exactly reverse its effect on each recipient\'s balance').toBe(
    beforeMap[alice.id] - 2
  );
  expect(afterMap[bob.id], 'deleting an entry must exactly reverse its effect on each recipient\'s balance').toBe(
    beforeMap[bob.id] - 2
  );
});

test('[F2P][D5] rapidly double-clicking "Give kudos" only logs the entry once', async ({ page, request }) => {
  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const fixture = readFixture();
  const [alice, bob] = fixture.people;

  const uniqueDescription = uniqueId('double-submit');
  await page.getByTestId('entry-description-input').fill(uniqueDescription);
  await page.getByTestId('entry-points-input').fill('6');
  await page.getByTestId('entry-given-by-select').selectOption(String(alice.id));
  await page.getByTestId(`recipient-${alice.id}`).check();
  await page.getByTestId(`recipient-${bob.id}`).check();

  const submitButton = page.getByTestId('add-entry-form').locator('button[type="submit"]');
  await expect(submitButton).toBeEnabled();

  // Dispatch two submit clicks back-to-back inside the page's own JS turn,
  // before either handler has had a chance to await anything. Two separate
  // locator.click() calls can get serialized by Playwright's own
  // actionability waiting and land on an already-cleared form after the
  // first submission succeeds, which would pass vacuously either way.
  await page.evaluate(() => {
    const button = document.querySelector('[data-testid="add-entry-form"] button[type="submit"]');
    button.click();
    button.click();
  });

  await page.waitForTimeout(1500);

  const afterEntries = await (await request.get(`${BACKEND}/api/entries`)).json();
  const matching = afterEntries.filter((e) => e.description === uniqueDescription);
  writeJson('d5_matching_entries.json', matching);

  expect(matching.length, 'a rapid double-click on "Give kudos" must not log the same entry twice').toBe(1);
});

test('[F2P][D6] a custom-weighted split hands rounding points to the largest remaining fraction, not just list order', async ({
  request
}) => {
  const fixture = readFixture();
  const [alice, bob, carol] = fixture.people;

  // Total weight is 7 (1 + 3 + 3). Raw proportional shares: carol
  // 100*1/7 ~= 14.29, alice and bob 100*3/7 ~= 42.86 each. Flooring gives
  // 14 + 42 + 42 = 98, leaving 2 points to hand out. The correct (largest
  // remainder / Hamilton apportionment) method gives those 2 points to
  // whoever's raw share had the biggest leftover fraction -- alice and
  // bob (~0.86 each) -- not carol (~0.29), regardless of what order the
  // recipients were listed in. Carol is deliberately listed first here so
  // that an implementation which just hands the remainder to the first N
  // recipients in list order gives the wrong person an extra point.
  const resp = await request.post(`${BACKEND}/api/entries`, {
    data: {
      description: 'Big project (D6 check)',
      points: 100,
      given_by: alice.id,
      recipient_ids: [carol.id, alice.id, bob.id],
      weights: { [carol.id]: 1, [alice.id]: 3, [bob.id]: 3 }
    }
  });
  expect(resp.ok(), 'creating a custom-weighted entry should succeed').toBeTruthy();
  const entry = await resp.json();
  writeJson('d6_entry.json', entry);

  const shareByPerson = Object.fromEntries((entry.shares || []).map((s) => [s.person_id, s.share_points]));

  expect(
    shareByPerson[carol.id],
    'the recipient with the smallest fractional remainder should not receive a rounding point meant for someone else'
  ).toBe(14);
  expect(
    shareByPerson[alice.id],
    'the recipient with a larger fractional remainder should receive the rounding point'
  ).toBe(43);
  expect(shareByPerson[bob.id], 'the recipient with a larger fractional remainder should receive the rounding point').toBe(
    43
  );

  const total = (entry.shares || []).reduce((sum, s) => sum + s.share_points, 0);
  expect(total, 'weighted shares must still add up to the full points given, point for point').toBe(100);
});

test('[F2P][D7] the kudos history does not clip entries off -- everything logged stays visible', async ({
  page,
  request
}) => {
  const fixture = readFixture();
  const [alice] = fixture.people;

  // Log enough entries that, on a container with no clipping, the earliest
  // one is still findable in the DOM and not cut off by a fixed-height
  // container with overflow hidden.
  const titles = [uniqueId('history-a'), uniqueId('history-b'), uniqueId('history-c'), uniqueId('history-d')];
  for (const title of titles) {
    // eslint-disable-next-line no-await-in-loop
    const resp = await request.post(`${BACKEND}/api/entries`, {
      data: { description: title, points: 3, given_by: alice.id, recipient_ids: [alice.id] }
    });
    expect(resp.ok(), `logging entry "${title}" should succeed`).toBeTruthy();
  }

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const historyList = page.getByTestId('entry-list');
  await expect(historyList).toBeVisible();

  const firstTitle = titles[0];
  await expect(
    historyList,
    'every logged entry should still be present in the kudos history, not clipped out of view'
  ).toContainText(firstTitle);

  const entryLocator = historyList.locator(`text=${firstTitle}`).first();
  const box = await entryLocator.boundingBox();
  expect(box, 'the entry element should have a real position').toBeTruthy();

  const listBox = await historyList.boundingBox();
  expect(
    box.y + box.height,
    'a logged entry must not be clipped below the bottom edge of the history container'
  ).toBeLessThanOrEqual(listBox.y + listBox.height + 1);
});

test('[P2P] adding a new teammate appears in the team list and the "given by" dropdown', async ({ page }) => {
  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('people-list')).toBeVisible();

  const uniqueName = uniqueId('person');
  await page.getByTestId('person-name-input').fill(uniqueName);
  await page.getByTestId('add-person-form').locator('button[type="submit"]').click();

  await expect(page.getByTestId('people-list'), 'a newly added teammate should show up in the team list').toContainText(
    uniqueName
  );
  await expect(
    page.getByTestId('entry-given-by-select'),
    'a newly added teammate should be selectable as who gave the kudos'
  ).toContainText(uniqueName);
});

test('[P2P] the kudos history shows a newly logged entry with its description and points', async ({ page }) => {
  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const fixture = readFixture();
  const [alice, bob] = fixture.people;

  const uniqueDescription = uniqueId('entry');
  await page.getByTestId('entry-description-input').fill(uniqueDescription);
  await page.getByTestId('entry-points-input').fill('5');
  await page.getByTestId('entry-given-by-select').selectOption(String(alice.id));
  await page.getByTestId(`recipient-${alice.id}`).check();
  await page.getByTestId(`recipient-${bob.id}`).check();
  await page.getByTestId('add-entry-form').locator('button[type="submit"]').click();

  await expect(
    page.getByTestId('entry-list'),
    'the kudos history should include the new entry\'s description'
  ).toContainText(uniqueDescription);
  await expect(page.getByTestId('entry-list'), 'the kudos history should include the new entry\'s points').toContainText(
    '5 pts'
  );
});
