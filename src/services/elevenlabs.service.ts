import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js'

const client = new ElevenLabsClient({
  apiKey: process.env.ELEVENLABS_API_KEY
})

export async function transcribeAudio(audioBuffer: Buffer): Promise<string> {
  const blob = new Blob([audioBuffer], { type: 'audio/ogg' })

  const result = await client.speechToText.convert({
    file: blob,
    model_id: 'scribe_v1'
  })

  return result.text
}
