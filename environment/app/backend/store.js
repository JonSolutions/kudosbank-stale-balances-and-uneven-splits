// In-memory data store for KudosBank.
// Kept intentionally simple (no external DB) since the app only needs to
// survive a single server process lifetime for this exercise.

let people = [];
let entries = [];
let redemptions = [];
let nextPersonId = 1;
let nextEntryId = 1;
let nextRedemptionId = 1;

function reset() {
  people = [];
  entries = [];
  redemptions = [];
  nextPersonId = 1;
  nextEntryId = 1;
  nextRedemptionId = 1;
}

function listPeople() {
  return people.slice();
}

function findPerson(id) {
  return people.find((p) => p.id === id) || null;
}

function createPerson(name) {
  const person = { id: nextPersonId++, name };
  people.push(person);
  return person;
}

/**
 * Split `totalPoints` equally among `recipientIds`, in whole points.
 */
function splitEqually(totalPoints, recipientIds) {
  const n = recipientIds.length;
  const share = Math.floor(totalPoints / n);
  return recipientIds.map((personId) => ({
    person_id: personId,
    share_points: share
  }));
}

function splitByWeights(totalPoints, recipientIds, weights) {
  const w = recipientIds.map((id) => {
    const weight = weights ? weights[id] : undefined;
    return Number.isFinite(weight) && weight > 0 ? weight : 1;
  });
  const totalWeight = w.reduce((sum, weight) => sum + weight, 0);
  const raw = w.map((weight) => (totalPoints * weight) / totalWeight);
  const base = raw.map((r) => Math.floor(r));
  const distributed = base.reduce((sum, b) => sum + b, 0);
  const remainder = totalPoints - distributed;

  const shares = base.slice();
  for (let k = 0; k < remainder; k++) {
    shares[k] += 1;
  }

  return recipientIds.map((personId, index) => ({
    person_id: personId,
    share_points: shares[index]
  }));
}

function listEntries() {
  return entries.slice();
}

function findEntry(id) {
  return entries.find((e) => e.id === id) || null;
}

/**
 * Remove a kudos entry entirely. Since computeBalances() always derives
 * balances fresh from the current entry/redemption history, removing the
 * record here is sufficient -- there is no separate "reversal" step to get
 * wrong or forget.
 *
 * Returns true if an entry was found and removed, false otherwise.
 */
function deleteEntry(id) {
  const index = entries.findIndex((e) => e.id === id);
  if (index === -1) {
    return false;
  }
  entries.splice(index, 1);
  return true;
}

function createEntry({ description, points, givenBy, recipientIds, weights }) {
  const shares = weights ? splitByWeights(points, recipientIds, weights) : splitEqually(points, recipientIds);
  const entry = {
    id: nextEntryId++,
    description,
    points,
    given_by: givenBy,
    recipient_ids: recipientIds.slice(),
    shares,
    created_at: new Date().toISOString()
  };
  entries.push(entry);
  return entry;
}

function listRedemptions() {
  return redemptions.slice();
}

/**
 * Record that `personId` redeemed `points` of their earned balance for a
 * reward. This should move their balance down by exactly `points` --
 * redeeming spends points, it never creates them.
 */
function createRedemption({ personId, points }) {
  const redemption = {
    id: nextRedemptionId++,
    person_id: personId,
    points,
    created_at: new Date().toISOString()
  };
  redemptions.push(redemption);
  return redemption;
}

/**
 * Compute each person's current point balance, derived fresh from the
 * authoritative entry/redemption history every time it's called (never
 * cached), so it can never drift out of sync with the underlying data.
 *
 * A person's balance is the total points they've been credited across all
 * kudos entries, minus whatever they've redeemed.
 */
function computeBalances() {
  const balances = new Map();
  for (const person of people) {
    balances.set(person.id, 0);
  }

  for (const entry of entries) {
    for (const share of entry.shares) {
      balances.set(share.person_id, (balances.get(share.person_id) || 0) + share.share_points);
    }
  }

  for (const redemption of redemptions) {
    balances.set(redemption.person_id, (balances.get(redemption.person_id) || 0) + redemption.points);
  }

  return people.map((person) => ({
    person_id: person.id,
    name: person.name,
    balance_points: balances.get(person.id) || 0
  }));
}

module.exports = {
  reset,
  listPeople,
  findPerson,
  createPerson,
  splitEqually,
  splitByWeights,
  listEntries,
  findEntry,
  createEntry,
  deleteEntry,
  listRedemptions,
  createRedemption,
  computeBalances
};
