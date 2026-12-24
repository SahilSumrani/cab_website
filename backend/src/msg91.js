// Provider request builder. Template variables must match the operator's approved template.
export function buildWhatsAppOtp(config, phone, code) {
  if (
    !/^\d{10,15}$/.test(config.integratedNumber || '') ||
    !config.template ||
    !config.language ||
    !config.namespace ||
    !config.components
  )
    throw new Error('MSG91 WhatsApp template configuration is incomplete');
  if (!/^\+91[6-9]\d{9}$/.test(phone) || !/^\d{6}$/.test(code))
    throw new Error('Invalid OTP delivery input');
  let components;
  try {
    const raw = JSON.stringify(config.components);
    if (raw.length > 4000 || !raw.includes('{{OTP}}')) throw new Error();
    components = JSON.parse(raw.replaceAll('{{OTP}}', code));
  } catch {
    throw new Error('MSG91 WhatsApp components must contain an OTP variable');
  }
  return {
    integrated_number: config.integratedNumber,
    content_type: 'template',
    payload: {
      messaging_product: 'whatsapp',
      type: 'template',
      template: {
        name: config.template,
        language: { code: config.language, policy: 'deterministic' },
        namespace: config.namespace,
        to_and_components: [{ to: [phone.slice(1)], components }],
      },
    },
  };
}
