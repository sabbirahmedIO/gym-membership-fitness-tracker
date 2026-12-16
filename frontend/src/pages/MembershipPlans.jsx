import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../api/axios';
import Topbar from '../components/Topbar';

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString() : '—');

const MembershipPlans = () => {
  const [plans, setPlans] = useState([]);
  const [current, setCurrent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();

  const load = async () => {
    setLoading(true);
    const [plansRes, meRes] = await Promise.all([api.get('/memberships'), api.get('/auth/me')]);
    setPlans(plansRes.data);
    setCurrent(meRes.data.membership);
    setLoading(false);
  };

  // When Stripe sends the member back here, verify the payment and refresh the plan
  useEffect(() => {
    const result = searchParams.get('payment');
    const sessionId = searchParams.get('session_id');

    const finish = async () => {
      if (result === 'success' && sessionId) {
        try {
          const { data } = await api.get('/billing/confirm', { params: { session_id: sessionId } });
          setMessage(`Payment received. Invoice ${data.invoiceNumber} is now available under Billing & Invoices.`);
        } catch (err) {
          setError(err.response?.data?.message || 'We could not confirm your payment yet. Please refresh in a moment.');
        }
      } else if (result === 'cancelled') {
        setError('Payment was cancelled. You have not been charged.');
      }
      if (result) setSearchParams({}, { replace: true });
      await load();
    };

    finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pay = async (planId) => {
    setPaying(planId);
    setMessage('');
    setError('');
    try {
      const { data } = await api.post('/billing/checkout', { planId });
      window.location.href = data.url; // hosted Stripe Checkout page
    } catch (err) {
      setError(err.response?.data?.message || 'Could not start the payment.');
      setPaying('');
    }
  };

  return (
    <>
      <Topbar title="Membership Plans" subtitle="Choose a plan, pay securely and keep your membership running." />

      {message && <div className="alert alert--success">{message}</div>}
      {error && <div className="alert alert--error">{error}</div>}

      <p className="muted" style={{ marginBottom: '1rem' }}>
        Test mode: pay with card 4242 4242 4242 4242, any future expiry date and any CVC. No real money is charged.
      </p>

      {loading ? (
        <p className="muted">Loading plans…</p>
      ) : (
        <section className="plan-grid">
          {plans.map((plan) => {
            const samePlan = current?.plan?._id === plan._id;
            const isCurrent = samePlan && current?.status === 'active';
            return (
              <div key={plan._id} className={`plan-card${isCurrent ? ' plan-card--active' : ''}`}>
                {isCurrent && <span className="plan-card__badge">Current Plan</span>}
                <h3>{plan.name}</h3>
                <p className="plan-card__price">
                  ৳{plan.price}
                  <span> / {plan.durationInMonths} mo</span>
                </p>
                <p className="muted">{plan.description}</p>
                <ul className="plan-card__features">
                  {plan.features?.map((f) => (
                    <li key={f}>✓ {f}</li>
                  ))}
                </ul>
                {samePlan && (
                  <p className="muted">
                    {isCurrent ? 'Valid until' : 'Expired on'} {fmtDate(current.endDate)}
                  </p>
                )}
                <button
                  className={`btn ${isCurrent ? 'btn--outline' : 'btn--primary'} btn--block`}
                  disabled={paying === plan._id}
                  onClick={() => pay(plan._id)}
                >
                  {paying === plan._id ? 'Redirecting to Stripe…' : samePlan ? 'Renew Plan' : 'Pay & Choose Plan'}
                </button>
              </div>
            );
          })}
        </section>
      )}
    </>
  );
};

export default MembershipPlans;
