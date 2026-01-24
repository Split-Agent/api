import { supabase } from '../../../config/database.js'
import { jwtService } from '../jwt/jwt.service.js'

export interface LoginDTO {
  email: string
}

export interface LoginResponse {
  token: string
  user: {
    id: string
    email: string
    pix_key: string | null
  }
}

export class LoginService {
  async execute(dto: LoginDTO): Promise<LoginResponse> {
    const { data: user, error } = await supabase
      .from('users')
      .select('id, email, pix_key')
      .eq('email', dto.email)
      .single()

    if (error || !user) {
      throw new Error('User not found')
    }

    const token = jwtService.generate({ sub: user.id, email: user.email })

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        pix_key: user.pix_key
      }
    }
  }
}

export const loginService = new LoginService()
