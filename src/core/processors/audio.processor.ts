import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js'
import { MessageContent, ProcessedContent } from '../message.types.js'
import { downloadFile } from '../../modules/telegram/telegram.api.js'

let client: ElevenLabsClient | null = null

function getClient(): ElevenLabsClient {
  if (!client) {
    const apiKey = process.env.ELEVENLABS_API_KEY
    if (!apiKey) {
      throw new Error('ELEVENLABS_API_KEY environment variable is not set')
    }
    client = new ElevenLabsClient({ apiKey })
  }
  return client
}

/**
 * Process audio content by transcribing it using ElevenLabs Speech-to-Text
 */
export async function processAudio(content: MessageContent): Promise<ProcessedContent> {
  if (content.type !== 'audio' || !content.fileId) {
    throw new Error('Invalid audio content: missing fileId')
  }

  // Download the audio file from Telegram
  const audioBuffer = await downloadFile(content.fileId)

  // Create a Blob from the buffer for the ElevenLabs API
  const uint8Array = new Uint8Array(audioBuffer)
  const audioBlob = new Blob([uint8Array], { type: content.mimeType || 'audio/ogg' })

  // Transcribe using ElevenLabs
  const elevenlabs = getClient()
  const transcription = await elevenlabs.speechToText.convert({
    file: audioBlob,
    modelId: 'scribe_v1' // ElevenLabs' speech-to-text model
  })

  // Handle the response - extract text from the transcription result
  const result = transcription as { text?: string }
  const text = result.text || ''

  return {
    type: 'text', // Audio becomes text after transcription
    text
  }
}
