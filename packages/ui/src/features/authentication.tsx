'use client';
import { useEffect, useState } from 'react';
import { api, errorText } from '../api';
import type { User } from '../types';
function IndiaFlag() {
  return (
    <svg className="phone-flag" viewBox="0 0 30 20" aria-hidden="true">
      <rect width="30" height="6.67" fill="#ff9933" />
      <rect y="6.67" width="30" height="6.66" fill="#fff" />
      <rect y="13.33" width="30" height="6.67" fill="#138808" />
      <circle cx="15" cy="10" r="2.15" fill="none" stroke="#000080" strokeWidth=".55" />
      <g stroke="#000080" strokeWidth=".25">
        {Array.from({ length: 24 }, (_, index) => (
          <line
            key={index}
            x1="15"
            y1="8.25"
            x2="15"
            y2="9.7"
            transform={`rotate(${index * 15} 15 10)`}
          />
        ))}
      </g>
      <circle cx="15" cy="10" r=".3" fill="#000080" />
    </svg>
  );
}
export function Login({
  onDone,
  customerBooking = false,
  portal,
}: {
  onDone: (user: User) => void;
  customerBooking?: boolean;
  portal?: 'driver' | 'admin';
}) {
  const [phone, setPhone] = useState(''),
    [channel, setChannel] = useState('whatsapp'),
    [challenge, setChallenge] = useState(''),
    [code, setCode] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [until, setUntil] = useState(0),
    [remaining, setRemaining] = useState(0);
  useEffect(() => {
    const timer = setInterval(
      () => setRemaining(Math.max(0, Math.ceil((until - Date.now()) / 1000))),
      1000,
    );
    return () => clearInterval(timer);
  }, [until]);
  async function send() {
    if (busy) return;
    if (!/^[6-9]\d{9}$/.test(phone)) {
      setError('Enter exactly 10 digits, starting with 6, 7, 8 or 9.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await api<{ challengeId: string; resendAfter?: number }>(
        '/auth/otp/request',
        { phone, channel },
      );
      setChallenge(result.challengeId);
      setUntil(Date.now() + (result.resendAfter ?? 60) * 1000);
      setRemaining(result.resendAfter ?? 60);
      setCode('');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel auth-panel">
      <h1>
        {challenge
          ? 'Verify your phone'
          : portal === 'admin'
            ? 'Operations sign in'
            : portal === 'driver'
              ? 'Driver sign in'
              : 'Sign in to Mileway'}
      </h1>
      <p className={customerBooking ? 'auth-hint' : undefined}>
        {customerBooking
          ? 'New to Mileway? Verify your phone to create your customer account. Returning customers can use the same number.'
          : portal === 'admin'
            ? 'Use the mobile number linked to your operations account.'
            : portal === 'driver'
              ? 'Use the mobile number linked to your verified driver account.'
              : 'Your route stays in this tab while you sign in.'}
      </p>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (!challenge) {
            await send();
            return;
          }
          if (busy) return;
          if (!/^\d{6}$/.test(code)) {
            setError('Enter the six digit verification code.');
            return;
          }
          setBusy(true);
          setError('');
          try {
            const result = await api<{ user: User }>('/auth/otp/verify', {
              challengeId: challenge,
              code,
            });
            onDone(result.user);
          } catch (e) {
            setError(errorText(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {!challenge ? (
          <>
            <label>
              Mobile number
              <div className="phone-input">
                <span className="phone-country">
                  <IndiaFlag />
                  <span>+91</span>
                </span>
                <input
                  aria-describedby="login-error"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  autoFocus
                  maxLength={10}
                  pattern="[6-9][0-9]{9}"
                  value={phone}
                  placeholder="9876543210"
                  onPaste={(event) => {
                    const value = event.clipboardData.getData('text');
                    if (
                      !/^\d+$/.test(value) ||
                      value.length +
                        phone.length -
                        (event.currentTarget.selectionEnd! - event.currentTarget.selectionStart!) >
                        10
                    ) {
                      event.preventDefault();
                      setError('Use 10 digits only. Do not include +91, spaces or symbols.');
                    }
                  }}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (/^\d{0,10}$/.test(value)) {
                      setPhone(value);
                      setError('');
                    } else setError('Only digits are allowed.');
                  }}
                />
              </div>
            </label>
            <label>
              Send verification code by
              <select value={channel} onChange={(e) => setChannel(e.target.value)}>
                <option value="whatsapp">WhatsApp</option>
                <option value="sms">SMS (when configured)</option>
              </select>
            </label>
          </>
        ) : (
          <>
            <p>
              Code sent by {channel === 'sms' ? 'SMS' : 'WhatsApp'} to +91 {phone}. Expires in five
              minutes.
            </p>
            <label>
              Verification code
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => {
                  if (/^\d{0,6}$/.test(e.target.value)) setCode(e.target.value);
                }}
              />
            </label>
          </>
        )}
        <p id="login-error" role="alert" className="error">
          {error}
        </p>
        <button disabled={busy} className="primary">
          {busy ? 'Please wait…' : challenge ? 'Verify and continue' : 'Send verification code'}
        </button>
        {challenge && (
          <div className="row">
            <button type="button" disabled={busy || remaining > 0} onClick={() => void send()}>
              {remaining > 0 ? `Resend in ${remaining}s` : 'Resend code'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setChallenge('');
                setCode('');
              }}
            >
              Change number or channel
            </button>
          </div>
        )}
      </form>
    </section>
  );
}
