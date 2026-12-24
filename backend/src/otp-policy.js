export async function reserveOtpSend(redis, identity) {
  return !!(await redis.set('otp-cooldown:v2:' + identity, '1', { NX: true, EX: 60 }));
}
