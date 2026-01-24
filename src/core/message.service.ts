import { IncomingMessage, OutgoingMessage } from './message.types.js'
import { TranscribeAudioUseCase } from '../modules/message/use-cases/transcribe-audio/transcribe-audio.use-case.js'
import { SaveMessageUseCase } from '../modules/message/use-cases/save-message/save-message.use-case.js'
import { userRepository } from '../modules/user/user.repository.js'
import { groupRepository } from '../modules/group/group.repository.js'

const transcribeAudio = new TranscribeAudioUseCase()
const saveMessage = new SaveMessageUseCase()

export class MessageService {
  async handle(message: IncomingMessage): Promise<OutgoingMessage | null> {
    let text = message.text || ''

    // Transcribe audio if present
    if (message.audio && (message.type === 'voice' || message.type === 'audio')) {
      console.log(`[${message.provider}] Audio from ${message.user.name}, transcribing...`)

      const result = await transcribeAudio.execute({ fileId: message.audio.fileId })

      if (!result.success) {
        return {
          provider: message.provider,
          chatId: message.chat.id,
          text: 'Sorry, I could not transcribe the audio.'
        }
      }

      text = result.text!
      console.log(`[${message.provider}] Transcribed: ${text}`)
    }

    // Create user if not exists
    let userId: string | undefined
    let groupId: string | undefined

    try {
      const user = await userRepository.findOrCreate({
        provider: message.provider,
        provider_id: message.user.id,
        name: message.user.name,
        username: message.user.username
      })
      userId = user.id
      console.log(`[${message.provider}] User resolved: ${user.id}`)

      // Create group if not exists (only for group chats)
      if (message.chat.type === 'group') {
        const group = await groupRepository.findOrCreate({
          provider: message.provider,
          provider_id: message.chat.id,
          title: message.chat.title
        })
        groupId = group.id
        console.log(`[${message.provider}] Group resolved: ${group.id}`)

        // Add user as member of the group
        await groupRepository.addMember(group.id, user.id)
      }
    } catch (error) {
      console.error('Error creating user/group:', error)
    }

    // Save message to database
    try {
      await saveMessage.execute({
        provider: message.provider,
        provider_user_id: message.user.id,
        provider_group_id: message.chat.type === 'group' ? message.chat.id : undefined,
        user_id: userId,
        group_id: groupId,
        content: text,
        type: message.type
      })
      console.log(`[${message.provider}] Message saved to database`)
    } catch (error) {
      console.error('Error saving message:', error)
    }

    console.log(`[${message.provider}] Message from ${message.user.name}: ${text}`)

    // TODO: Process commands and business logic here

    return {
      provider: message.provider,
      chatId: message.chat.id,
      text: `Received: ${text}`
    }
  }
}

export const messageService = new MessageService()
