import { Inject, Injectable } from '@nestjs/common';
import { jwtVerify, SignJWT } from 'jose';
import { CONFIG, type AppConfig } from '../config/config';

export interface AccessClaims {
  sub: string; // userId
  mid: string; // membershipId
  cid: string; // companyId
  sid: string; // sessionId
}

export const ACCESS_TTL_SECONDS = 15 * 60;
export const REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60;
export const ACCESS_COOKIE = 'mod_at';
export const REFRESH_COOKIE = 'mod_rt';
export const REFRESH_COOKIE_PATH = '/api/auth';

@Injectable()
export class TokensService {
  private readonly key: Uint8Array;
  constructor(@Inject(CONFIG) cfg: AppConfig) {
    this.key = new TextEncoder().encode(cfg.JWT_SECRET);
  }

  signAccess(c: AccessClaims): Promise<string> {
    return new SignJWT({ mid: c.mid, cid: c.cid, sid: c.sid })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(c.sub)
      .setIssuedAt()
      .setIssuer('modulares')
      .setAudience('modulares-web')
      .setExpirationTime(`${ACCESS_TTL_SECONDS}s`)
      .sign(this.key);
  }

  async verifyAccess(token: string): Promise<AccessClaims | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        issuer: 'modulares',
        audience: 'modulares-web',
        algorithms: ['HS256'],
      });
      const { sub, mid, cid, sid } = payload as Record<string, unknown>;
      if ([sub, mid, cid, sid].every((v) => typeof v === 'string')) {
        return { sub, mid, cid, sid } as AccessClaims;
      }
      return null;
    } catch {
      return null;
    }
  }
}
