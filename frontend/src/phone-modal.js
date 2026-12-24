import { bindPhoneInput } from './phone-input.js';
import { requestOtp } from './otp.js';
export function showPhoneModal() {
  const back = document.createElement('div');
  back.className = 'modal-backdrop open';
  back.innerHTML =
    '<section class="modal" role="dialog" aria-modal="true" aria-labelledby="phoneTitle"><button class="modal-close" aria-label="Close">×</button><h2 id="phoneTitle">Sign in with your phone</h2><p>We’ll send a verification code on WhatsApp.</p><form novalidate><label class="modal-label" for="pPhone">MOBILE NUMBER</label><input class="modal-field" id="pPhone" type="tel" autocomplete="tel" placeholder="9876543210" inputmode="numeric" pattern="[6-9][0-9]{9}" maxlength="10" aria-describedby="phoneError"><button class="button button-dark modal-action" type="submit">Send WhatsApp code</button><div id="phoneError" class="modal-message" role="alert"></div></form></section>';
  document.body.append(back);
  const close = () => back.remove();
  back.querySelector('.modal-close').onclick = close;
  back.onclick = (e) => {
    if (e.target === back) close();
  };
  const form = back.querySelector('form'),
    input = back.querySelector('input'),
    button = form.querySelector('button'),
    error = back.querySelector('[role=alert]');
  bindPhoneInput(input, error);
  input.focus();
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (button.disabled) return;
    error.textContent = '';
    input.removeAttribute('aria-invalid');
    button.disabled = true;
    button.textContent = 'Sending code…';
    try {
      const base = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '') + '/api/v1';
      const challenge = await requestOtp(input.value, { base });
      if (!back.isConnected) return;
      form.innerHTML =
        '<label class="modal-label" for="pCode">VERIFICATION CODE</label><input class="modal-field" id="pCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6"><button class="button button-dark modal-action" type="submit">Verify and continue</button><div class="modal-message" role="alert"></div>';
      back.querySelector('p').textContent = 'Enter the six digit code sent to ' + challenge.phone;
      const code = form.querySelector('input'),
        verify = form.querySelector('button'),
        notice = form.querySelector('[role=alert]');
      code.focus();
      form.onsubmit = async (ev) => {
        ev.preventDefault();
        if (verify.disabled) return;
        if (!/^\d{6}$/.test(code.value.trim())) {
          notice.textContent = 'Enter the six digit verification code.';
          return;
        }
        verify.disabled = true;
        notice.textContent = '';
        try {
          const res = await fetch(base + '/auth/otp/verify', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json', 'X-Cab-Request': '1' },
            body: JSON.stringify({ challengeId: challenge.challengeId, code: code.value.trim() }),
          });
          const data = await res.json().catch(() => null);
          if (!res.ok)
            throw new Error(
              res.status >= 500
                ? 'Verification service unavailable. Please try again later.'
                : data?.error || 'Invalid or expired code.',
            );
          close();
          location.reload();
        } catch (err) {
          notice.textContent = err.message;
        } finally {
          verify.disabled = false;
        }
      };
    } catch (err) {
      error.textContent = err.message;
      input.setAttribute('aria-invalid', 'true');
    } finally {
      button.disabled = false;
      button.textContent = 'Send WhatsApp code';
    }
  };
}
