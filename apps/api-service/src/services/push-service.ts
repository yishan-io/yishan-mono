import { PushDeliveryFailedError } from "@/errors";
import type { SqlStores } from "@/store";
import type { PushDeviceRecord, PushLanguage, PushPlatform } from "@/store/types";
import type { ServiceConfig } from "@/types";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

export type PushEvent = "wait_input" | "finished" | "failed";
export type PushAgentKind = "ys" | "claude";

/** An agent run changed: what happened, where; the ids let a tap open the workspace and its session tab. */
export type AgentRunPushInput = {
  userId: string;
  event: PushEvent;
  agentKind: PushAgentKind;
  workspaceName: string;
  projectName?: string;
  nodeId: string;
  workspaceId: string;
  sessionId?: string;
};

/** An automation's notify action ran; a tap opens the app. */
export type AutomationPushInput = {
  userId: string;
  event: "automation";
  automationName: string;
  nodeId: string;
};

export type PushNotificationInput = AgentRunPushInput | AutomationPushInput;

const AGENT_NAMES: Record<PushAgentKind, string> = { ys: "ys", claude: "Claude Code" };

/** The body line in each app language; the phone shows the text the server writes. */
const BODIES: Record<PushLanguage, Record<PushEvent, (agent: string) => string>> = {
  en: {
    wait_input: (agent) => `${agent} is waiting for you`,
    finished: (agent) => `${agent} finished`,
    failed: (agent) => `${agent} failed`,
  },
  zh: {
    wait_input: (agent) => `${agent} 在等你处理`,
    finished: (agent) => `${agent} 已完成`,
    failed: (agent) => `${agent} 运行失败`,
  },
};

/** The part of `fetch` the service uses; tests pass a stub. */
export type FetchFunction = (input: string, init: RequestInit) => Promise<Response>;

type ExpoTicket = { status: "ok" | "error"; details?: { error?: string } };

/** An automation push's body line in each app language. */
const AUTOMATION_BODIES: Record<PushLanguage, string> = { en: "Automation ran", zh: "自动化已运行" };

/** "project · workspace", or the workspace alone when they share the name. */
export function notificationTitle(input: Pick<AgentRunPushInput, "workspaceName" | "projectName">): string {
  const project = input.projectName?.trim();
  return project && project !== input.workspaceName ? `${project} · ${input.workspaceName}` : input.workspaceName;
}

/** The notification's body line in a language. */
export function notificationBody(input: Pick<AgentRunPushInput, "event" | "agentKind">, language: PushLanguage) {
  return BODIES[language][input.event](AGENT_NAMES[input.agentKind]);
}

/** Push tokens of the user's phones, and sending them title-level notifications through Expo Push. */
export class PushService {
  constructor(
    private readonly stores: SqlStores,
    private readonly config: Pick<ServiceConfig, "expoAccessToken">,
    private readonly fetchFn: FetchFunction = (input, init) => fetch(input, init),
    private readonly now: () => Date = () => new Date(),
  ) {}

  async registerDevice(input: { userId: string; token: string; platform: PushPlatform; language: PushLanguage }) {
    await this.stores.pushDevices.upsert({ ...input, updatedAt: this.now().toISOString() });
  }

  /** Forgets the phone; forgetting one that is not there is not an error, so sign-out can always call it. */
  async unregisterDevice(input: { userId: string; token: string }): Promise<void> {
    await this.stores.pushDevices.remove(input.userId, input.token);
  }

  /** Sends to every phone of the user; tokens Expo calls unregistered are dropped. Returns how many were accepted. */
  async send(input: PushNotificationInput): Promise<{ devices: number; sent: number }> {
    const devices = await this.stores.pushDevices.listByUser(input.userId);
    if (devices.length === 0) return { devices: 0, sent: 0 };

    const response = await this.fetchFn(EXPO_PUSH_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(this.config.expoAccessToken ? { Authorization: `Bearer ${this.config.expoAccessToken}` } : {}),
      },
      body: JSON.stringify(devices.map((device) => this.message(device, input))),
    });
    if (!response.ok) throw new PushDeliveryFailedError(response.status);

    const tickets = ((await response.json()) as { data?: ExpoTicket[] }).data ?? [];
    const gone = devices
      .filter((_, index) => tickets[index]?.details?.error === "DeviceNotRegistered")
      .map((device) => device.token);
    await this.stores.pushDevices.removeTokens(gone);
    return { devices: devices.length, sent: tickets.filter((ticket) => ticket.status === "ok").length };
  }

  private message(device: PushDeviceRecord, input: PushNotificationInput) {
    if (input.event === "automation") {
      return {
        to: device.token,
        title: input.automationName,
        body: AUTOMATION_BODIES[device.language],
        sound: "default",
        priority: "high",
        data: { event: input.event, nodeId: input.nodeId },
      };
    }
    return {
      to: device.token,
      title: notificationTitle(input),
      body: notificationBody(input, device.language),
      sound: "default",
      priority: "high",
      data: {
        event: input.event,
        nodeId: input.nodeId,
        workspaceId: input.workspaceId,
        ...(input.sessionId ? { sessionId: input.sessionId } : {}),
        sessionKind: input.agentKind,
      },
    };
  }
}
