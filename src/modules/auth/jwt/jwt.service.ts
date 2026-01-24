import { createHmac } from 'crypto'

export interface JwtPayload {
  sub: string
  email: string
  [key: string]: unknown
}

export class JwtService {
  private secret: string

  constructor() {
    this.secret = process.env.JWT_SECRET || 'default-secret-change-me'
  }

  generate(payload: JwtPayload, expiresInSeconds: number = 60 * 60 * 24 * 7): string {
    const tokenPayload = {
      ...payload,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + expiresInSeconds
    }

    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
    const body = Buffer.from(JSON.stringify(tokenPayload)).toString('base64url')

    const signature = createHmac('sha256', this.secret)
      .update(`${header}.${body}`)
      .digest('base64url')

    return `${header}.${body}.${signature}`
  }

  verify(token: string): JwtPayload | null {
    try {
      const [header, body, signature] = token.split('.')

      const expectedSignature = createHmac('sha256', this.secret)
        .update(`${header}.${body}`)
        .digest('base64url')

      if (signature !== expectedSignature) {
        return null
      }

      const payload = JSON.parse(Buffer.from(body, 'base64url').toString()) as JwtPayload & { exp: number }

      if (payload.exp < Math.floor(Date.now() / 1000)) {
        return null
      }

      return payload
    } catch {
      return null
    }
  }
}

export const jwtService = new JwtService()
