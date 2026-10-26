import React, { useCallback, useEffect, useState } from 'react';
import * as api from './api';
import './App.css';

function BalanceLine({ balance }) {
  return (
    <li className="balance-line" data-testid={`balance-${balance.person_id}`}>
      <span className="balance-line__name">{balance.name}</span>
      <span className="balance-line__amount">{balance.balance_points} pts</span>
    </li>
  );
}

export default function App() {
  const [people, setPeople] = useState([]);
  const [entries, setEntries] = useState([]);
  const [balances, setBalances] = useState([]);
  const [error, setError] = useState('');

  const [personName, setPersonName] = useState('');

  const [description, setDescription] = useState('');
  const [points, setPoints] = useState('');
  const [givenBy, setGivenBy] = useState('');
  const [recipients, setRecipients] = useState([]);
  const [recipientWeights, setRecipientWeights] = useState({});

  const [redeemPerson, setRedeemPerson] = useState('');
  const [redeemPoints, setRedeemPoints] = useState('');

  const fetchPeople = useCallback(async () => {
    setPeople(await api.getPeople());
  }, []);
  const fetchEntries = useCallback(async () => {
    setEntries(await api.getEntries());
  }, []);
  const fetchBalances = useCallback(async () => {
    setBalances(await api.getBalances());
  }, []);

  useEffect(() => {
    Promise.all([fetchPeople(), fetchEntries(), fetchBalances()]).catch((e) => setError(e.message));
  }, [fetchPeople, fetchEntries, fetchBalances]);

  async function handleAddPerson(e) {
    e.preventDefault();
    setError('');
    const name = personName.trim();
    if (!name) return;
    try {
      await api.createPerson(name);
      setPersonName('');
      await fetchPeople();
    } catch (err) {
      setError(err.message);
    }
  }

  function toggleRecipient(id) {
    setRecipients((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
  }

  function setRecipientWeight(id, value) {
    setRecipientWeights((prev) => ({ ...prev, [id]: value }));
  }

  async function handleAddEntry(e) {
    e.preventDefault();
    setError('');
    const pointsValue = Math.round(parseFloat(points));
    if (!description.trim() || !givenBy || !Number.isFinite(pointsValue) || pointsValue <= 0 || recipients.length === 0) {
      setError('Fill in a description, a positive number of points, who is giving them, and who receives them.');
      return;
    }
    try {
      const weights = {};
      recipients.forEach((id) => {
        const raw = recipientWeights[id];
        const parsed = Number(raw);
        weights[id] = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
      });
      await api.createEntry({
        description: description.trim(),
        points: pointsValue,
        given_by: Number(givenBy),
        recipient_ids: recipients.map(Number),
        weights
      });
      setDescription('');
      setPoints('');
      setRecipients([]);
      setRecipientWeights({});
      await fetchEntries();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteEntry(id) {
    setError('');
    try {
      await api.deleteEntry(id);
      await Promise.all([fetchEntries(), fetchBalances()]);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRedeem(e) {
    e.preventDefault();
    setError('');
    const pointsValue = Math.round(parseFloat(redeemPoints));
    if (!redeemPerson || !Number.isFinite(pointsValue) || pointsValue <= 0) {
      setError('Choose who is redeeming and a positive number of points.');
      return;
    }
    try {
      await api.createRedemption({
        person_id: Number(redeemPerson),
        points: pointsValue
      });
      setRedeemPoints('');
      await fetchBalances();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="app">
      <header className="app__header">
        <h1>KudosBank</h1>
        <p className="app__tagline">Give teammates credit, and cash it in for rewards.</p>
      </header>

      {error && (
        <div className="banner banner--error" data-testid="error-banner">
          {error}
        </div>
      )}

      <div className="layout">
        <section className="panel">
          <h2>Team</h2>
          <ul className="people-list" data-testid="people-list">
            {people.map((p) => (
              <li key={p.id} data-testid={`person-${p.id}`}>
                {p.name}
              </li>
            ))}
          </ul>
          <form className="inline-form" data-testid="add-person-form" onSubmit={handleAddPerson}>
            <input
              type="text"
              placeholder="Add a teammate"
              value={personName}
              onChange={(e) => setPersonName(e.target.value)}
              data-testid="person-name-input"
            />
            <button type="submit">Add</button>
          </form>

          <h2>Give kudos</h2>
          <form className="stacked-form" data-testid="add-entry-form" onSubmit={handleAddEntry}>
            <label>
              What happened
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                data-testid="entry-description-input"
              />
            </label>
            <label>
              Points
              <input
                type="number"
                step="1"
                min="0"
                value={points}
                onChange={(e) => setPoints(e.target.value)}
                data-testid="entry-points-input"
              />
            </label>
            <label>
              Given by
              <select value={givenBy} onChange={(e) => setGivenBy(e.target.value)} data-testid="entry-given-by-select">
                <option value="">Choose a person</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="participants">
              <legend>Recipients</legend>
              {people.map((p) => (
                <label key={p.id} className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={recipients.includes(p.id)}
                    onChange={() => toggleRecipient(p.id)}
                    data-testid={`recipient-${p.id}`}
                  />
                  {p.name}
                  {recipients.includes(p.id) && (
                    <input
                      type="number"
                      className="participant-shares"
                      min="1"
                      step="1"
                      placeholder="shares"
                      title={`${p.name}'s shares of these points (default 1, everyone equal)`}
                      value={recipientWeights[p.id] || ''}
                      onChange={(e) => setRecipientWeight(p.id, e.target.value)}
                      data-testid={`shares-${p.id}`}
                    />
                  )}
                </label>
              ))}
            </fieldset>
            <button type="submit">Give kudos</button>
          </form>

          <h2>Redeem points</h2>
          <form className="inline-form" data-testid="redeem-form" onSubmit={handleRedeem}>
            <select value={redeemPerson} onChange={(e) => setRedeemPerson(e.target.value)} data-testid="redeem-person-select">
              <option value="">Who</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              type="number"
              step="1"
              min="0"
              placeholder="Points"
              value={redeemPoints}
              onChange={(e) => setRedeemPoints(e.target.value)}
              data-testid="redeem-points-input"
            />
            <button type="submit">Redeem</button>
          </form>
        </section>

        <section className="panel">
          <h2>Balances</h2>
          <ul className="balances-list" data-testid="balances-panel">
            {balances.map((b) => (
              <BalanceLine key={b.person_id} balance={b} />
            ))}
          </ul>

          <h2>Kudos history</h2>
          <ul className="entry-list" data-testid="entry-list">
            {entries
              .slice()
              .reverse()
              .map((entry) => {
                const giver = people.find((p) => p.id === entry.given_by);
                return (
                  <li key={entry.id} className="entry-item" data-testid={`entry-item-${entry.id}`}>
                    <div className="entry-item__row">
                      <span className="entry-item__description">{entry.description}</span>
                      <span className="entry-item__amount">{entry.points} pts</span>
                    </div>
                    <div className="entry-item__meta">
                      logged by {giver ? giver.name : 'someone removed'}
                      <button
                        type="button"
                        className="entry-item__delete"
                        onClick={() => handleDeleteEntry(entry.id)}
                        data-testid={`delete-entry-${entry.id}`}
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                );
              })}
          </ul>
        </section>
      </div>
    </div>
  );
}
