import { messageRepository, CreateMessageDTO } from '../../message.repository.js'

interface Input extends CreateMessageDTO {}

export class SaveMessageUseCase {
  async execute(input: Input) {
    return messageRepository.create(input)
  }
}
