import { describe, expect, it, vi } from "vitest";

import {
  SpeechToTextInvalidAudioError,
  SpeechToTextNoSpeechDetectedError,
  VoiceTranscriptionPlanRequiredError,
} from "@/errors";
import { VoiceTranscriptionService } from "@/services/voice-transcription-service";
import { createSqlStores } from "@/store";
import { NodeSqliteDatabase } from "@/store/sql/node-sqlite-database";
import type { ServiceConfig } from "@/types";

const config = {
  openrouterApiKey: "test-openrouter-key",
} as ServiceConfig;

const MONTH = new Date().toISOString().slice(0, 7);

async function makeStores(plan: "free" | "pro" | "premium", usedSeconds = 0) {
  const stores = createSqlStores(new NodeSqliteDatabase());
  const now = new Date().toISOString();
  await stores.organizations.create({
    id: "org-1",
    name: "Org",
    plan,
    createdByUserId: "user-1",
    createdAt: now,
    updatedAt: now,
    members: [],
    invites: [],
  });
  if (usedSeconds > 0) {
    await stores.voiceQuota.add({ orgId: "org-1", userId: "user-1" }, MONTH, usedSeconds);
  }
  return stores;
}

const organizationService = {
  getMembershipRole: vi.fn(async () => "member"),
} as never;

describe("VoiceTranscriptionService", () => {
  it("rejects empty audio files", async () => {
    const service = new VoiceTranscriptionService(await makeStores("pro"), config, organizationService);

    await expect(
      service.transcribe({
        actorUserId: "user-1",
        organizationId: "org-1",
        audioData: "",
        audioFormat: "webm",
        durationSeconds: 1,
      }),
    ).rejects.toBeInstanceOf(SpeechToTextInvalidAudioError);
  });

  it("blocks free organizations", async () => {
    const service = new VoiceTranscriptionService(await makeStores("free"), config, organizationService);

    await expect(
      service.transcribe({
        actorUserId: "user-1",
        organizationId: "org-1",
        audioData: "YXVkaW8=",
        audioFormat: "webm",
        durationSeconds: 60,
      }),
    ).rejects.toBeInstanceOf(VoiceTranscriptionPlanRequiredError);
  });

  it("returns monthly usage for paid organizations", async () => {
    const service = new VoiceTranscriptionService(await makeStores("pro", 90), config, organizationService);

    await expect(
      service.getUsage({
        actorUserId: "user-1",
        organizationId: "org-1",
      }),
    ).resolves.toEqual({
      quotaMinutes: 300,
      usedSeconds: 90,
      remainingSeconds: 17_910,
    });
  });

  it("returns zero usage for free organizations", async () => {
    const service = new VoiceTranscriptionService(await makeStores("free"), config, organizationService);

    await expect(
      service.getUsage({
        actorUserId: "user-1",
        organizationId: "org-1",
      }),
    ).resolves.toEqual({
      quotaMinutes: 0,
      usedSeconds: 0,
      remainingSeconds: 0,
    });
  });

  it("transcribes audio, optimizes it, and adds the duration to the quota", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ text: "fix the broken tests and commit it" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [{ message: { content: "Fix the failing tests, then create a commit with the changes." } }],
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const stores = await makeStores("pro");
    const service = new VoiceTranscriptionService(stores, config, organizationService);

    const result = await service.transcribe({
      actorUserId: "user-1",
      organizationId: "org-1",
      audioData: "YXVkaW8=",
      audioFormat: "webm",
      durationSeconds: 120,
    });

    expect(result).toEqual({
      transcript: "fix the broken tests and commit it",
      optimizedText: "Fix the failing tests, then create a commit with the changes.",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://openrouter.ai/api/v1/audio/transcriptions");
    expect(fetchMock.mock.calls[1]?.[0]).toBe("https://openrouter.ai/api/v1/chat/completions");
    // Pro quotas are per (org, user).
    expect(await stores.voiceQuota.get({ orgId: "org-1", userId: "user-1" }, MONTH)).toEqual({
      seconds: 120,
      requests: 1,
    });

    vi.unstubAllGlobals();
  });

  it("reports no speech when provider returns an empty transcript", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ text: "", usage: { total_tokens: 21 } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const stores = await makeStores("pro");
    const service = new VoiceTranscriptionService(stores, config, organizationService);

    await expect(
      service.transcribe({
        actorUserId: "user-1",
        organizationId: "org-1",
        audioData: "YXVkaW8=",
        audioFormat: "webm",
        durationSeconds: 3,
      }),
    ).rejects.toBeInstanceOf(SpeechToTextNoSpeechDetectedError);
    // Failed transcriptions do not count against the quota.
    expect(await stores.voiceQuota.get({ orgId: "org-1", userId: "user-1" }, MONTH)).toEqual({
      seconds: 0,
      requests: 0,
    });

    vi.unstubAllGlobals();
  });
});
