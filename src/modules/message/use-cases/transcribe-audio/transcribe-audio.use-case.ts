import { downloadFile } from '../../../../services/telegram.service.js'
import { transcribeAudio } from '../../../../services/elevenlabs.service.js'

interface Input {
  fileId: string
}

interface Output {
  success: boolean
  text?: string
  error?: string
}

export class TranscribeAudioUseCase {
  async execute(input: Input): Promise<Output> {
    try {
      const audioBuffer = await downloadFile(input.fileId)
      const text = await transcribeAudio(audioBuffer)
      return { success: true, text }
    } catch (error) {
      console.error('Transcription error:', error)
      return { success: false, error: 'Failed to transcribe audio' }
    }
  }
}
