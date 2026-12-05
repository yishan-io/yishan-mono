import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { requestJson } from "@renderer/transport/rest/client";
import { voiceQueries } from "../queries/voiceQueries";

/** Turns recorded speech into text, which counts against the cloud organization's voice usage. */
export async function transcribeVoice(input: {
  organizationId: string;
  audio: Blob;
  durationSeconds: number;
}): Promise<string> {
  const scope = getQueryScope();
  const { optimizedText } = await requestJson<{ optimizedText: string }>(
    `/orgs/${input.organizationId}/voice-transcribe`,
    {
      method: "POST",
      body: {
        audioData: await blobToBase64(input.audio),
        audioFormat: getAudioFormat(input.audio),
        durationSeconds: input.durationSeconds,
      },
    },
  );
  void rendererQueryClient.invalidateQueries({
    queryKey: voiceQueries.usage(scope, input.organizationId).queryKey,
  });
  return optimizedText;
}

function getAudioFormat(audio: Blob): "webm" | "wav" | "mp4" | "ogg" | "m4a" {
  if (audio.type.includes("wav")) {
    return "wav";
  }

  if (audio.type.includes("m4a")) {
    return "m4a";
  }

  if (audio.type.includes("mp4")) {
    return "mp4";
  }

  if (audio.type.includes("ogg")) {
    return "ogg";
  }

  return "webm";
}

async function blobToBase64(audio: Blob): Promise<string> {
  const buffer = await audio.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";

  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...chunk);
  }

  return btoa(binary);
}
