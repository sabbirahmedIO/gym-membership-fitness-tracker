import { useEffect, useState } from 'react';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import Topbar from '../components/Topbar';

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString() : '—');

// Members see their own invoices; admins see every invoice plus total revenue.
const Invoices = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [invoices, setInvoices] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const { data } = await api.get(isAdmin ? '/billing/admin/invoices' : '/billing/invoices');
      setInvoices(data.invoices);
      setTotal(data.total);
      setLoading(false);
    };
    load();
  }, [isAdmin]);

  return (
    <>
      <Topbar
        title={isAdmin ? 'Billing & Revenue' : 'Billing & Invoices'}
        subtitle={isAdmin ? 'All paid invoices across the gym.' : 'Your payments, invoices and renewals.'}
      />

      {loading ? (
        <p className="muted">Loading invoices…</p>
      ) : (
        <>
          <p className="muted" style={{ marginBottom: '1rem' }}>
            {isAdmin ? 'Total revenue' : 'Total paid'}: <strong>৳{total}</strong> across {invoices.length} invoice
            {invoices.length === 1 ? '' : 's'}
          </p>
          <div className="panel table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  {isAdmin && <th>Member</th>}
                  <th>Plan</th>
                  <th>Type</th>
                  <th>Amount</th>
                  <th>Period</th>
                  <th>Paid on</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv._id}>
                    <td>{inv.invoiceNumber}</td>
                    {isAdmin && <td>{inv.user?.name || '—'}</td>}
                    <td>{inv.planName}</td>
                    <td>
                      <span className={`status-pill status-pill--${inv.type === 'renewal' ? 'active' : 'none'}`}>
                        {inv.type}
                      </span>
                    </td>
                    <td>৳{inv.amount}</td>
                    <td>
                      {fmtDate(inv.periodStart)} → {fmtDate(inv.periodEnd)}
                    </td>
                    <td>{fmtDate(inv.paidAt)}</td>
                  </tr>
                ))}
                {invoices.length === 0 && (
                  <tr>
                    <td colSpan={isAdmin ? 7 : 6} className="muted" style={{ textAlign: 'center', padding: '2rem' }}>
                      No invoices yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
};

export default Invoices;
