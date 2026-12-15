import type { ConversationPoint } from "@yishan-io/core/daemon/generated";

/** Waiting points shown before the rest are folded away. */
export const WAITING_SHOWN = 3;

/** A chat's points by where they stand; waiting ones newest first, the others in the order raised. */
export type PointGroups = {
  waiting: ConversationPoint[];
  open: ConversationPoint[];
  settled: ConversationPoint[];
  dismissed: ConversationPoint[];
};

export function groupPoints(points: readonly ConversationPoint[]): PointGroups {
  const groups: PointGroups = { waiting: [], open: [], settled: [], dismissed: [] };
  for (const point of points) {
    if (point.dismissedAt > 0) groups.dismissed.push(point);
    else if (point.state === "waiting") groups.waiting.push(point);
    else if (point.state === "settled") groups.settled.push(point);
    else groups.open.push(point);
  }
  groups.waiting.sort((a, b) => b.updatedAt - a.updatedAt);
  groups.dismissed.sort((a, b) => b.dismissedAt - a.dismissedAt);
  return groups;
}

/** A chat about one thing needs no list: it shows once two points are not dismissed. */
export function hasPointList(points: readonly ConversationPoint[]): boolean {
  return points.filter((point) => point.dismissedAt === 0).length >= 2;
}

/** The label of an open point's state, when it is not plainly open. */
export function stateLabelKey(point: ConversationPoint): string | null {
  if (point.state === "not_discussed") return "agentChat.points.notDiscussed";
  if (point.state === "parked") return "agentChat.points.parked";
  return null;
}
