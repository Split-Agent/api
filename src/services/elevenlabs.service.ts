import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js';

const client = new ElevenLabsClient({
  apiKey: process.env.ELEVENLABS_API_KEY,
});

export async function transcribeAudio(audioBuffer: Buffer): Promise<string> {
  const blob = new Blob([new Uint8Array(audioBuffer)], { type: 'audio/ogg' });

  const result = (await client.speechToText.convert({
    file: blob,
    modelId: 'scribe_v1',
  })) as any;

  return result.text;
}
