const express = require('express');
const cors = require('cors');
const store = require('./store');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/people', (req, res) => {
  res.json(store.listPeople());
});

app.post('/api/people', (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  if (!name) {
    return res.status(400).json({ error: 'name is required' });
  }
  const person = store.createPerson(name);
  res.status(201).json(person);
});

app.get('/api/entries', (req, res) => {
  res.json(store.listEntries());
});

app.post('/api/entries', (req, res) => {
  const {
    description,
    points,
    given_by: givenBy,
    recipient_ids: recipientIds,
    weights
  } = req.body;

  const cleanDescription = typeof description === 'string' ? description.trim() : '';
  if (!cleanDescription) {
    return res.status(400).json({ error: 'description is required' });
  }
  if (!Number.isInteger(points) || points <= 0) {
    return res.status(400).json({ error: 'points must be a positive integer' });
  }
  if (!store.findPerson(givenBy)) {
    return res.status(400).json({ error: 'given_by must reference an existing person' });
  }
  if (!Array.isArray(recipientIds) || recipientIds.length === 0) {
    return res.status(400).json({ error: 'recipient_ids must be a non-empty array' });
  }
  for (const id of recipientIds) {
    if (!store.findPerson(id)) {
      return res.status(400).json({ error: `recipient_ids contains unknown person ${id}` });
    }
  }
  if (weights !== undefined && (typeof weights !== 'object' || weights === null || Array.isArray(weights))) {
    return res.status(400).json({ error: 'weights must be an object mapping person id to a positive weight' });
  }

  const entry = store.createEntry({
    description: cleanDescription,
    points,
    givenBy,
    recipientIds,
    weights
  });
  res.status(201).json(entry);
});

app.delete('/api/entries/:id', (req, res) => {
  const id = req.params.id;
  const removed = store.deleteEntry(id);
  if (!removed) {
    return res.status(404).json({ error: `no entry with id ${id}` });
  }
  res.status(200).json({ deleted: true, id });
});

app.get('/api/balances', (req, res) => {
  res.json(store.computeBalances());
});

app.get('/api/redemptions', (req, res) => {
  res.json(store.listRedemptions());
});

app.post('/api/redemptions', (req, res) => {
  const { person_id: personId, points } = req.body;

  if (!store.findPerson(personId)) {
    return res.status(400).json({ error: 'person_id must reference an existing person' });
  }
  if (!Number.isInteger(points) || points <= 0) {
    return res.status(400).json({ error: 'points must be a positive integer' });
  }

  const redemption = store.createRedemption({ personId, points });
  res.status(201).json(redemption);
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`KudosBank backend listening on port ${PORT}`);
});

module.exports = app;
