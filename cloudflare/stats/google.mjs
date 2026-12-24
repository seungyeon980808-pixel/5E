import { createRemoteJWKSet, jwtVerify } from 'jose';

const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

export async function googleAdmin(request, { clientId, email, keys = googleKeys }) {
  if (!clientId || !email) return 503;
  const header = request.headers.get('Authorization') || '';
  if (!header.startsWith('Bearer ') || header.length > 8192) return 401;
  let payload;
  try {
    ({ payload } = await jwtVerify(header.slice(7), keys, {
      audience: clientId, issuer: ['https://accounts.google.com', 'accounts.google.com'], algorithms: ['RS256'],
      requiredClaims: ['sub', 'iat', 'exp', 'email', 'email_verified'], maxTokenAge: '1h',
    }));
  } catch (error) {
    console.error('구글 로그인 확인 실패', error.code || error.name);
    return 401;
  }
  if (payload.email_verified !== true || typeof payload.email !== 'string') return 401;
  return payload.email.toLowerCase() === email.toLowerCase() ? 200 : 403;
}
