import { randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { fail, type Principal } from './templateService';

const issuer = 'pdf-editor';
export function editorJwt() {
  const secret = process.env.EDITOR_JWT_SECRET;
  if ((!secret && process.env.NODE_ENV !== 'test') || (secret && Buffer.byteLength(secret)<32))
    throw new Error('Set EDITOR_JWT_SECRET to a persistent random secret of at least 32 bytes');
  const key = secret ? Buffer.from(secret) : randomBytes(32);
  const sign = (p:Principal, kind:'access'|'refresh') => new SignJWT({principal:p})
    .setProtectedHeader({alg:'HS256',typ:'JWT'}).setIssuer(issuer).setAudience('editor-'+kind)
    .setIssuedAt().setExpirationTime(kind==='access'?'1h':'7d').sign(key);
  async function verify(token:string, kind:'access'|'refresh'):Promise<Principal> {
    try {
      const {payload}=await jwtVerify(token,key,{issuer,audience:'editor-'+kind,algorithms:['HS256'],requiredClaims:['iat','exp','principal']});
      return payload.principal as Principal;
    } catch { return fail(401,'Editor sign-in expired or invalid'); }
  }
  return {sign,verify};
}
