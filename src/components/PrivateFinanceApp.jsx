import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CreditCard,
  Droplets,
  Gauge,
  Globe,
  LogOut,
  Plus,
  Trash2,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { createElement, useCallback, useEffect, useMemo, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import './private-finance.css';

const sections = [
  { id: 'overview', label: 'Overview', icon: Gauge },
  { id: 'internet_bills', label: 'Internet', icon: Globe },
  { id: 'electricity_bills', label: 'Electricity', icon: Zap },
  { id: 'savings_transactions', label: 'Savings', icon: Wallet },
  { id: 'credit_cards', label: 'Credit cards', icon: CreditCard },
  { id: 'monthly_income', label: 'Income', icon: Banknote },
];

const sectionInfo = {
  monthly_income: {
    title: 'Monthly income',
    singular: 'Income',
    description: 'Income received in each month.',
    fields: [
      { name: 'source', label: 'Income source', type: 'text', required: true },
      { name: 'amount', label: 'Amount (NPR)', type: 'number', required: true, min: 0.01, step: 0.01 },
      { name: 'month', label: 'Month', type: 'month', required: true },
      { name: 'notes', label: 'Notes', type: 'text' },
    ],
  },
  internet_bills: {
    title: 'Internet bills',
    singular: 'Internet bill',
    description: 'Track provider bills and payment status.',
    fields: [
      { name: 'isp_name', label: 'ISP name', type: 'text', required: true },
      { name: 'amount', label: 'Bill amount (NPR)', type: 'number', required: true, min: 0.01, step: 0.01 },
      { name: 'billing_month', label: 'Billing month', type: 'month', required: true },
      { name: 'paid', label: 'Payment status', type: 'checkbox' },
    ],
  },
  electricity_bills: {
    title: 'Electricity bills',
    singular: 'Electricity bill',
    description: 'Track monthly usage and utility payments.',
    fields: [
      { name: 'consumption_kwh', label: 'Consumption (kWh)', type: 'number', required: true, min: 0, step: 0.01 },
      { name: 'amount', label: 'Bill amount (NPR)', type: 'number', required: true, min: 0.01, step: 0.01 },
      { name: 'billing_month', label: 'Billing month', type: 'month', required: true },
      { name: 'paid', label: 'Payment status', type: 'checkbox' },
    ],
  },
  savings_transactions: {
    title: 'Savings reserve',
    singular: 'Savings transaction',
    description: 'Deposits and withdrawals from your reserve.',
    fields: [
      {
        name: 'transaction_type',
        label: 'Action',
        type: 'select',
        required: true,
        options: [
          { value: 'deposit', label: 'Add money' },
          { value: 'withdrawal', label: 'Withdraw money' },
        ],
      },
      { name: 'amount', label: 'Amount (NPR)', type: 'number', required: true, min: 0.01, step: 0.01 },
      { name: 'occurred_on', label: 'Date', type: 'date', required: true },
      { name: 'description', label: 'Description', type: 'text' },
    ],
  },
  credit_cards: {
    title: 'Credit cards',
    singular: 'Credit card',
    description: 'Manage statements, outstanding balances, and due dates.',
    fields: [
      { name: 'bank_name', label: 'Bank', type: 'text', required: true },
      { name: 'card_name', label: 'Card name', type: 'text', required: true },
      { name: 'outstanding_balance', label: 'Outstanding (NPR)', type: 'number', required: true, min: 0, step: 0.01 },
      { name: 'statement_amount', label: 'Statement amount (NPR)', type: 'number', required: true, min: 0, step: 0.01 },
      { name: 'minimum_payment', label: 'Minimum payment (NPR)', type: 'number', required: true, min: 0, step: 0.01 },
      { name: 'due_date', label: 'Due date', type: 'date' },
      { name: 'billing_month', label: 'Statement month', type: 'month', required: true },
      { name: 'is_paid', label: 'Statement paid', type: 'checkbox' },
    ],
  },
  credit_card_transactions: {
    title: 'Card transactions',
    singular: 'Card transaction',
    description: 'Record card purchases and payments.',
    fields: [
      {
        name: 'credit_card_id',
        label: 'Card',
        type: 'card',
        required: true,
      },
      {
        name: 'transaction_type',
        label: 'Transaction type',
        type: 'select',
        required: true,
        options: [
          { value: 'charge', label: 'Purchase / charge' },
          { value: 'payment', label: 'Payment' },
        ],
      },
      { name: 'amount', label: 'Amount (NPR)', type: 'number', required: true, min: 0.01, step: 0.01 },
      { name: 'occurred_on', label: 'Date', type: 'date', required: true },
      { name: 'description', label: 'Description', type: 'text' },
    ],
  },
};

const today = new Date();
const currentMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
const todayString = today.toISOString().slice(0, 10);
const emptyRecords = {
  monthly_income: [],
  internet_bills: [],
  electricity_bills: [],
  savings_transactions: [],
  credit_cards: [],
  credit_card_transactions: [],
};
const money = new Intl.NumberFormat('en-NP', {
  style: 'currency',
  currency: 'NPR',
  maximumFractionDigits: 0,
});
const amountOf = (items) => items.reduce((total, item) => total + Number(item.amount || 0), 0);
const dateForMonth = (value) => (value ? `${value}-01` : currentMonth + '-01');
const monthFromDate = (value) => (value ? value.slice(0, 7) : '');
const monthLabel = (value) =>
  new Date(`${value}-01T00:00:00`).toLocaleDateString('en', { month: 'long', year: 'numeric' });

function FinanceLogin({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('username-login', {
        body: { username: username.trim(), password },
      });
      if (invokeError) {
        const message = invokeError.message || '';
        if (/failed to send/i.test(message) || /fetch/i.test(message)) {
          throw new Error(
            'The Edge Function request could not reach Supabase. Confirm username-login is deployed, your browser has network access to Supabase, and VITE_SUPABASE_URL points to this project.',
          );
        }
        throw invokeError;
      }
      if (!data?.access_token || !data?.refresh_token) {
        throw new Error('Sign-in failed. Check your username and password.');
      }
      const { error: sessionError } = await supabase.auth.setSession({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
      });
      if (sessionError) throw sessionError;
      await onLogin();
    } catch (loginError) {
      setError(loginError.message || 'Unable to sign in. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="finance-login">
      <section className="finance-login-card">
        <div className="finance-brand-mark"><Wallet size={22} /></div>
        <p className="finance-eyebrow">PRIVATE WORKSPACE</p>
        <h1>Personal finances</h1>
        <p className="finance-muted">Sign in to view your private dashboard.</p>
        <form onSubmit={submit} className="finance-form">
          <label>
            Username
            <input autoComplete="username" required value={username} onChange={(event) => setUsername(event.target.value)} />
          </label>
          <label>
            Password
            <input autoComplete="current-password" type="password" required value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          {error && <p className="finance-error" role="alert">{error}</p>}
          <button className="finance-primary-button finance-full-button" disabled={loading}>
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="finance-login-footnote">Private access only · Account provisioning is managed by the owner</p>
      </section>
    </main>
  );
}

function FinanceApp() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [records, setRecords] = useState(emptyRecords);
  const [activeSection, setActiveSection] = useState('overview');
  const [month, setMonth] = useState(currentMonth);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);

  const refreshSession = useCallback(async () => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }
    const { data, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) setError(sessionError.message);
    setSession(data?.session || null);
    setAuthLoading(false);
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return undefined;
    }
    refreshSession();
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthLoading(false);
    });
    return () => data.subscription.unsubscribe();
  }, [refreshSession]);

  const loadRecords = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const names = Object.keys(emptyRecords);
      const responses = await Promise.all(
        names.map((table) =>
          supabase.from(table).select('*').order('created_at', { ascending: false }),
        ),
      );
      const failed = responses.find((response) => response.error);
      if (failed?.error) throw failed.error;
      setRecords(Object.fromEntries(names.map((name, index) => [name, responses[index].data || []])));
    } catch (loadError) {
      setError(`Could not load your financial records: ${loadError.message}`);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (session) loadRecords();
    else setRecords(emptyRecords);
  }, [session, loadRecords]);

  const monthRecords = useMemo(() => ({
    monthly_income: records.monthly_income.filter((item) => monthFromDate(item.month) === month),
    internet_bills: records.internet_bills.filter((item) => monthFromDate(item.billing_month) === month),
    electricity_bills: records.electricity_bills.filter((item) => monthFromDate(item.billing_month) === month),
    savings_transactions: records.savings_transactions.filter((item) => monthFromDate(item.occurred_on) === month),
    credit_cards: records.credit_cards.filter((item) => monthFromDate(item.billing_month) === month),
    credit_card_transactions: records.credit_card_transactions.filter((item) => monthFromDate(item.occurred_on) === month),
  }), [records, month]);

  const stats = useMemo(() => {
    const income = amountOf(monthRecords.monthly_income);
    const internet = amountOf(monthRecords.internet_bills);
    const electricity = amountOf(monthRecords.electricity_bills);
    const cardCharges = amountOf(monthRecords.credit_card_transactions.filter((item) => item.transaction_type === 'charge'));
    const spending = internet + electricity + cardCharges;
    const saved = monthRecords.savings_transactions.reduce(
      (total, item) => total + (item.transaction_type === 'deposit' ? Number(item.amount) : -Number(item.amount)),
      0,
    );
    const reserve = records.savings_transactions.reduce(
      (total, item) => total + (item.transaction_type === 'deposit' ? Number(item.amount) : -Number(item.amount)),
      0,
    );
    return {
      income,
      spending,
      saved,
      available: income - spending - saved,
      reserve,
      outstanding: amountOf(records.credit_cards),
    };
  }, [monthRecords, records]);

  const creditCardNames = useMemo(
    () => Object.fromEntries(records.credit_cards.map((card) => [card.id, `${card.bank_name} · ${card.card_name}`])),
    [records.credit_cards],
  );

  async function saveRecord(table, input, id) {
    const payload = { ...input };
    if (table === 'savings_transactions') {
      if (!['deposit', 'withdrawal'].includes(payload.transaction_type)) {
        throw new Error('Choose Add money or Withdraw money.');
      }
    }
    if (table === 'credit_card_transactions') {
      if (!['charge', 'payment'].includes(payload.transaction_type)) {
        throw new Error('Choose a valid credit card transaction type.');
      }
    }
    if (table === 'monthly_income') payload.month = dateForMonth(payload.month);
    if (table === 'internet_bills' || table === 'electricity_bills') {
      payload.billing_month = dateForMonth(payload.billing_month);
    }
    if (table === 'credit_cards') payload.billing_month = dateForMonth(payload.billing_month);
    const result = id
      ? await supabase.from(table).update(payload).eq('id', id)
      : await supabase.from(table).insert(payload);
    if (result.error) throw result.error;
    setModal(null);
    await loadRecords();
  }

  async function deleteRecord(table, id) {
    if (!window.confirm('Delete this record? This cannot be undone.')) return;
    setError('');
    const { error: deleteError } = await supabase.from(table).delete().eq('id', id);
    if (deleteError) setError(`Could not delete record: ${deleteError.message}`);
    else await loadRecords();
  }

  async function signOut() {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) setError(`Could not sign out: ${signOutError.message}`);
  }

  if (!isSupabaseConfigured) {
    return (
      <main className="finance-login">
        <section className="finance-login-card">
          <div className="finance-brand-mark"><Wallet size={22} /></div>
          <p className="finance-eyebrow">SETUP REQUIRED</p>
          <h1>Connect Supabase</h1>
          <p className="finance-muted">Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in your local environment, then rebuild the app.</p>
        </section>
      </main>
    );
  }

  if (authLoading) {
    return <main className="finance-login"><div className="finance-loading">Verifying private session…</div></main>;
  }

  if (!session) return <FinanceLogin onLogin={refreshSession} />;

  return (
    <div className="finance-shell">
      <aside className="finance-sidebar">
        <a href="/" className="finance-logo"><span><Wallet size={19} /></span>Private ledger</a>
        <p className="finance-side-label">WORKSPACE</p>
        <nav className="finance-nav" aria-label="Finance sections">
          {sections.map(({ id, label, icon }) => (
            <button key={id} className={activeSection === id ? 'active' : ''} onClick={() => setActiveSection(id)}>
              {createElement(icon, { size: 18 })}<span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="finance-sidebar-bottom">
          <div className="finance-private-note"><span className="finance-status-dot" />Private account</div>
          <button className="finance-signout" onClick={signOut}><LogOut size={17} />Sign out</button>
        </div>
      </aside>

      <main className="finance-main">
        <header className="finance-topbar">
          <div>
            <p className="finance-eyebrow">PERSONAL FINANCE</p>
            <h1>{activeSection === 'overview' ? 'Dashboard' : sectionInfo[activeSection]?.title}</h1>
          </div>
          <label className="finance-month">
            <span>Month</span>
            <input type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
          </label>
        </header>

        {error && <div className="finance-alert" role="alert">{error}<button onClick={() => setError('')} aria-label="Dismiss error"><X size={16} /></button></div>}
        {busy && <div className="finance-loading-inline">Refreshing your records…</div>}

        {activeSection === 'overview' ? (
          <Overview
            stats={stats}
            month={month}
            monthRecords={monthRecords}
            allRecords={records}
            onNavigate={setActiveSection}
            onAdd={(table) => setModal({ table })}
            onEdit={(table, item) => setModal({ table, item })}
            onDelete={deleteRecord}
          />
        ) : (
          <RecordSection
            table={activeSection}
            items={activeSection === 'credit_card_transactions' ? monthRecords.credit_card_transactions : monthRecords[activeSection]}
            cards={records.credit_cards}
            transactions={monthRecords.credit_card_transactions}
            totalReserve={stats.reserve}
            cardNames={creditCardNames}
            onAdd={() => setModal({ table: activeSection })}
            onEdit={(item) => setModal({ table: activeSection, item })}
            onDelete={(id) => deleteRecord(activeSection, id)}
            onAddCardTransaction={() => setModal({ table: 'credit_card_transactions' })}
            onEditCardTransaction={(item) => setModal({ table: 'credit_card_transactions', item })}
            onDeleteCardTransaction={(id) => deleteRecord('credit_card_transactions', id)}
          />
        )}
      </main>

      {modal && (
        <RecordModal
          table={modal.table}
          item={modal.item}
          cards={records.credit_cards}
          onClose={() => setModal(null)}
          onSave={saveRecord}
          onError={(message) => setError(message)}
        />
      )}
    </div>
  );
}

function Overview({ stats, month, monthRecords, allRecords, onNavigate, onAdd, onEdit, onDelete }) {
  const cards = [
    { label: 'Monthly income', value: stats.income, icon: ArrowDownLeft, tone: 'green', section: 'monthly_income' },
    { label: 'Monthly expenses', value: stats.spending, icon: ArrowUpRight, tone: 'orange', section: 'internet_bills' },
    { label: 'Saved this month', value: stats.saved, icon: Wallet, tone: 'blue', section: 'savings_transactions' },
    { label: 'Available balance', value: stats.available, icon: Banknote, tone: 'purple', section: 'monthly_income' },
    { label: 'Savings reserve', value: stats.reserve, icon: Droplets, tone: 'blue', section: 'savings_transactions' },
    { label: 'Card outstanding', value: stats.outstanding, icon: CreditCard, tone: 'orange', section: 'credit_cards' },
  ];
  return (
    <>
      <div className="finance-welcome">
        <div><h2>Your money, in focus.</h2><p>{monthLabel(month)} overview · values in NPR</p></div>
        <button className="finance-primary-button" onClick={() => onAdd('monthly_income')}><Plus size={17} />Add income</button>
      </div>
      <section className="finance-stat-grid" aria-label="Monthly summary">
        {cards.map(({ label, value, icon, tone, section }) => (
          <button className="finance-stat-card" key={label} onClick={() => onNavigate(section)}>
            <div className={`finance-stat-icon ${tone}`}>{createElement(icon, { size: 19 })}</div>
            <span>{label}</span><strong>{money.format(value)}</strong>
          </button>
        ))}
      </section>

      <div className="finance-content-grid">
        <ElectricityChart records={allRecords.electricity_bills} />
        <SavingsChart records={allRecords.savings_transactions} />
      </div>

      <section className="finance-panel">
        <div className="finance-panel-heading">
          <div><h3>Monthly bills</h3><p>Payment status for {monthLabel(month)}</p></div>
          <button className="finance-text-button" onClick={() => onNavigate('internet_bills')}>Manage bills</button>
        </div>
        <div className="finance-table-wrap">
          <table>
            <thead><tr><th>Bill</th><th>Amount</th><th>Type</th><th>Status</th><th /></tr></thead>
            <tbody>
              {[
                ...monthRecords.internet_bills.map((item) => ({ ...item, label: item.isp_name, type: 'Internet', table: 'internet_bills', paid: item.paid })),
                ...monthRecords.electricity_bills.map((item) => ({ ...item, label: `${item.consumption_kwh} kWh`, type: 'Electricity', table: 'electricity_bills', paid: item.paid })),
              ].map((item) => (
                <tr key={`${item.table}-${item.id}`}>
                  <td>{item.label}</td><td>{money.format(item.amount)}</td><td>{item.type}</td>
                  <td><span className={`finance-pill ${item.paid ? 'paid' : 'pending'}`}>{item.paid ? 'Paid' : 'Pending'}</span></td>
                  <td><RowActions onEdit={() => onEdit(item.table, item)} onDelete={() => onDelete(item.table, item.id)} /></td>
                </tr>
              ))}
              {!monthRecords.internet_bills.length && !monthRecords.electricity_bills.length && (
                <tr><td className="finance-empty" colSpan="5">No bills for this month yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="finance-content-grid finance-bottom-grid">
        <section className="finance-panel">
          <div className="finance-panel-heading"><div><h3>Savings activity</h3><p>Reserve balance: {money.format(stats.reserve)}</p></div><button className="finance-icon-button" onClick={() => onAdd('savings_transactions')} aria-label="Add savings transaction"><Plus size={18} /></button></div>
          <RecordRows
            items={monthRecords.savings_transactions.slice(0, 5)}
            empty="No savings activity this month."
            render={(item) => (
              <><span className={`finance-activity-icon ${item.transaction_type}`}>{item.transaction_type === 'deposit' ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}</span>
                <span className="finance-activity-copy"><strong>{item.description || (item.transaction_type === 'deposit' ? 'Savings deposit' : 'Savings withdrawal')}</strong><small>{item.occurred_on}</small></span>
                <b className={item.transaction_type === 'deposit' ? 'finance-positive' : 'finance-negative'}>{item.transaction_type === 'deposit' ? '+' : '−'}{money.format(item.amount)}</b>
                <RowActions onEdit={() => onEdit('savings_transactions', item)} onDelete={() => onDelete('savings_transactions', item.id)} /></>
            )}
          />
        </section>
        <section className="finance-panel">
          <div className="finance-panel-heading"><div><h3>Credit cards</h3><p>Outstanding account balances</p></div><button className="finance-icon-button" onClick={() => onAdd('credit_cards')} aria-label="Add credit card"><Plus size={18} /></button></div>
          <RecordRows
            items={allRecords.credit_cards.slice(0, 5)}
            empty="No credit cards added."
            render={(item) => (
              <><span className="finance-activity-icon card"><CreditCard size={17} /></span>
                <span className="finance-activity-copy"><strong>{item.bank_name} · {item.card_name}</strong><small>Due {item.due_date || 'date not set'}</small></span>
                <b>{money.format(item.outstanding_balance)}</b>
                <RowActions onEdit={() => onEdit('credit_cards', item)} onDelete={() => onDelete('credit_cards', item.id)} /></>
            )}
          />
        </section>
      </div>
      <p className="finance-disclaimer">Monthly expenses include internet and electricity bills plus card purchases recorded for the selected month. Recording the same bill as a card purchase may count it twice.</p>
    </>
  );
}

function ElectricityChart({ records }) {
  const values = useMemo(() => recentMonths().map((entry) => ({
    ...entry,
    total: records.filter((bill) => monthFromDate(bill.billing_month) === entry.key)
      .reduce((sum, bill) => sum + Number(bill.consumption_kwh), 0),
  })), [records]);
  const max = Math.max(...values.map((entry) => entry.total), 1);
  return (
    <section className="finance-panel finance-chart-panel">
      <div className="finance-panel-heading"><div><h3>Electricity consumption</h3><p>Monthly usage in kWh</p></div><Zap size={18} className="finance-chart-symbol" /></div>
      <div className="finance-bars">
        {values.map((entry) => (
          <div className="finance-bar-column" key={entry.key} title={`${entry.total} kWh`}>
            <span>{entry.total ? `${entry.total}` : '—'}</span>
            <div className="finance-bar-track"><div style={{ height: `${Math.max((entry.total / max) * 100, entry.total ? 5 : 0)}%` }} /></div>
            <small>{entry.short}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

function SavingsChart({ records }) {
  const values = useMemo(() => {
    const months = recentMonths();
    return months.map((entry, index) => {
      const total = months.slice(0, index + 1).reduce((runningTotal, monthEntry) => (
        runningTotal + records.filter((item) => monthFromDate(item.occurred_on) === monthEntry.key)
          .reduce((sum, item) => sum + (item.transaction_type === 'deposit' ? Number(item.amount) : -Number(item.amount)), 0)
      ), 0);
      return { ...entry, total };
    });
  }, [records]);
  const max = Math.max(...values.map((entry) => entry.total), 0);
  const min = Math.min(...values.map((entry) => entry.total), 0);
  const range = max - min || 1;
  return (
    <section className="finance-panel finance-chart-panel">
      <div className="finance-panel-heading"><div><h3>Savings growth</h3><p>Net reserve activity · last 6 months</p></div><Wallet size={18} className="finance-chart-symbol" /></div>
      <div className="finance-bars">
        {values.map((entry) => {
          const height = entry.total ? Math.max((Math.abs(entry.total) / range) * 100, 5) : 0;
          return (
            <div className="finance-bar-column" key={entry.key} title={money.format(entry.total)}>
              <span>{entry.total ? money.format(entry.total).replace('NPR', '').trim() : '—'}</span>
              <div className="finance-bar-track"><div className={entry.total < 0 ? 'negative' : ''} style={{ height: `${height}%` }} /></div>
              <small>{entry.short}</small>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function recentMonths() {
  return Array.from({ length: 6 }, (_value, index) => {
    const date = new Date(today.getFullYear(), today.getMonth() - 5 + index, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    return { key, short: date.toLocaleDateString('en', { month: 'short' }) };
  });
}

function RecordSection({
  table, items, cards, transactions, totalReserve, cardNames, onAdd, onEdit, onDelete,
  onAddCardTransaction, onEditCardTransaction, onDeleteCardTransaction,
}) {
  const info = sectionInfo[table];
  const showTransactions = table === 'credit_cards';
  return (
    <>
      <div className="finance-section-intro">
        <div><h2>{info.title}</h2><p>{info.description}</p></div>
        <button className="finance-primary-button" onClick={onAdd}><Plus size={17} />Add {info.singular.toLowerCase()}</button>
      </div>
      {table === 'savings_transactions' && (
        <div className="finance-reserve-banner">
          <div className="finance-stat-icon blue"><Wallet size={19} /></div>
          <div><span>Total savings reserve</span><strong>{money.format(totalReserve)}</strong></div>
          <button className="finance-secondary-button" onClick={onAdd}><Plus size={16} />Add transaction</button>
        </div>
      )}
      <section className="finance-panel">
        <div className="finance-table-wrap">
          <table>
            <thead><tr><th>{table === 'credit_cards' ? 'Card' : info.singular}</th><th>{table === 'electricity_bills' ? 'Usage' : table === 'credit_cards' ? 'Outstanding' : 'Amount'}</th><th>{table === 'credit_cards' ? 'Statement' : 'Date / month'}</th><th>{table === 'credit_cards' ? 'Due / status' : 'Status / details'}</th><th>Actions</th></tr></thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>{recordTitle(table, item)}</td>
                  <td>{table === 'electricity_bills' ? `${item.consumption_kwh} kWh` : money.format(table === 'credit_cards' ? item.outstanding_balance : item.amount)}</td>
                  <td>{table === 'credit_cards' ? money.format(item.statement_amount) : recordDate(table, item)}</td>
                  <td>{recordStatus(table, item)}</td>
                  <td><RowActions onEdit={() => onEdit(item)} onDelete={() => onDelete(item.id)} /></td>
                </tr>
              ))}
              {!items.length && <tr><td className="finance-empty" colSpan="5">No {info.title.toLowerCase()} for this month yet.</td></tr>}
            </tbody>
          </table>
        </div>
        {showTransactions && (
          <CardTransactions
            items={transactions}
            cards={cards}
            cardNames={cardNames}
            onAdd={onAddCardTransaction}
            onEdit={onEditCardTransaction}
            onDelete={onDeleteCardTransaction}
          />
        )}
      </section>
    </>
  );
}

function CardTransactions({ items, cards, cardNames, onAdd, onEdit, onDelete }) {
  return (
    <div className="finance-transactions">
      <div className="finance-panel-heading"><div><h3>Card transaction history</h3><p>Purchases and payments</p></div>
        <button className="finance-secondary-button" onClick={onAdd}><Plus size={16} />Add transaction</button></div>
      <div className="finance-table-wrap"><table>
        <thead><tr><th>Card</th><th>Description</th><th>Type</th><th>Amount</th><th>Date</th><th>Actions</th></tr></thead>
        <tbody>
          {items.map((item) => <tr key={item.id}>
            <td>{cardNames[item.credit_card_id] || 'Card'}</td><td>{item.description || '—'}</td>
            <td><span className={`finance-pill ${item.transaction_type === 'payment' ? 'paid' : 'pending'}`}>{item.transaction_type}</span></td>
            <td>{money.format(item.amount)}</td><td>{item.occurred_on}</td>
            <td><RowActions onEdit={() => onEdit(item)} onDelete={() => onDelete(item.id)} /></td>
          </tr>)}
          {!items.length && <tr><td className="finance-empty" colSpan="6">No card transactions for this month.</td></tr>}
        </tbody>
      </table></div>
      {!cards.length && <p className="finance-inline-hint">Add a card before recording a card transaction.</p>}
    </div>
  );
}

function RecordRows({ items, empty, render }) {
  return items.length ? <div className="finance-activity-list">{items.map((item) => <div className="finance-activity-row" key={item.id}>{render(item)}</div>)}
    </div> : <p className="finance-empty-inline">{empty}</p>;
}

function RowActions({ onEdit, onDelete }) {
  return <div className="finance-row-actions">
    <button onClick={onEdit} aria-label="Edit record" title="Edit"><span>Edit</span></button>
    <button onClick={onDelete} aria-label="Delete record" title="Delete"><Trash2 size={15} /></button>
  </div>;
}

function recordTitle(table, item) {
  if (table === 'monthly_income') return item.source;
  if (table === 'internet_bills') return item.isp_name;
  if (table === 'electricity_bills') return 'Electricity';
  if (table === 'savings_transactions') return item.description || `Savings ${item.transaction_type}`;
  if (table === 'credit_cards') return `${item.bank_name} · ${item.card_name}`;
  return item.description || 'Card transaction';
}

function recordDate(table, item) {
  if (item.month) return monthLabel(monthFromDate(item.month));
  if (item.billing_month) return monthLabel(monthFromDate(item.billing_month));
  return item.occurred_on || '—';
}

function recordStatus(table, item) {
  if (table === 'internet_bills' || table === 'electricity_bills') {
    return <span className={`finance-pill ${item.paid ? 'paid' : 'pending'}`}>{item.paid ? 'Paid' : 'Pending'}</span>;
  }
  if (table === 'credit_cards') {
    return <>{item.due_date || 'No due date'} · <span className={`finance-pill ${item.is_paid ? 'paid' : 'pending'}`}>{item.is_paid ? 'Paid' : 'Pending'}</span></>;
  }
  if (table === 'savings_transactions') {
    return <span className={`finance-pill ${item.transaction_type === 'deposit' ? 'paid' : 'pending'}`}>{item.transaction_type}</span>;
  }
  return item.notes || '—';
}

function RecordModal({ table, item, cards, onClose, onSave, onError }) {
  const info = table === 'credit_card_transactions' ? sectionInfo.credit_card_transactions : sectionInfo[table];
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const initialValues = useMemo(() => {
    const value = { ...(item || {}) };
    for (const field of info.fields) {
      if (value[field.name] !== undefined && field.type !== 'month') continue;
      if (field.type === 'checkbox') value[field.name] = false;
      else if (field.type === 'month') value[field.name] = monthFromDate(value[field.name]) || currentMonth;
      else if (field.type === 'date') value[field.name] = value[field.name] || (field.name === 'occurred_on' ? todayString : '');
      else if (field.type === 'select') value[field.name] = field.options[0]?.value ?? '';
      else value[field.name] = value[field.name] ?? '';
    }
    if (table === 'credit_card_transactions' && !value.credit_card_id) value.credit_card_id = cards[0]?.id || '';
    return value;
  }, [cards, info.fields, item, table]);
  const [values, setValues] = useState(initialValues);

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const payload = Object.fromEntries(info.fields.map((field) => [field.name, values[field.name]]));
      for (const field of info.fields) {
        if (field.type === 'number' && payload[field.name] !== '') payload[field.name] = Number(payload[field.name]);
      }
      await onSave(table, payload, item?.id);
    } catch (saveError) {
      setFormError(saveError.message || 'Could not save this record.');
      onError(`Could not save ${info.singular.toLowerCase()}: ${saveError.message}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="finance-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="finance-modal" role="dialog" aria-modal="true" aria-labelledby="finance-modal-title">
        <div className="finance-modal-heading"><div><p className="finance-eyebrow">{item ? 'UPDATE RECORD' : 'NEW RECORD'}</p><h2 id="finance-modal-title">{item ? 'Edit' : 'Add'} {info.singular.toLowerCase()}</h2></div><button className="finance-icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <form onSubmit={submit} className="finance-form">
          {info.fields.map((field) => (
            <label key={field.name} className={field.type === 'checkbox' ? 'finance-checkbox-label' : ''}>
              {field.type === 'checkbox' ? (
                <><input type="checkbox" checked={Boolean(values[field.name])} onChange={(event) => setValues({ ...values, [field.name]: event.target.checked })} />{field.label}</>
              ) : field.type === 'select' ? (
                <>{field.label}<select required={field.required} value={values[field.name]} onChange={(event) => setValues({ ...values, [field.name]: event.target.value })}>{field.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></>
              ) : field.type === 'card' ? (
                <>{field.label}<select required={field.required} value={values[field.name]} disabled={!cards.length} onChange={(event) => setValues({ ...values, [field.name]: event.target.value })}>{cards.map((card) => <option key={card.id} value={card.id}>{card.bank_name} · {card.card_name}</option>)}</select></>
              ) : <>{field.label}<input type={field.type} required={field.required} min={field.min} step={field.step} value={values[field.name]} onChange={(event) => setValues({ ...values, [field.name]: event.target.value })} /></>}
            </label>
          ))}
          {formError && <p className="finance-error" role="alert">{formError}</p>}
          <div className="finance-modal-actions"><button type="button" className="finance-secondary-button" onClick={onClose}>Cancel</button><button className="finance-primary-button" disabled={saving || (table === 'credit_card_transactions' && !cards.length)}>{saving ? 'Saving…' : 'Save record'}</button></div>
        </form>
      </section>
    </div>
  );
}

export default FinanceApp;
