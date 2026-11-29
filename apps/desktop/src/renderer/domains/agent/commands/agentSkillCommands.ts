import {
  addAgentSkill,
  getAgentSkillDetail,
  listAgentSkills,
  removeAgentSkill,
  updateAgentSkill,
  updateAllAgentSkills,
} from "../daemon/daemonAgentProcedures";
import type { SkillDetail, SkillInfo } from "../daemon/daemonAgentTypes";

/** Lists all catalog and installed skills with their current status. */
export async function listSkills(): Promise<SkillInfo[]> {
  return (await listAgentSkills()).skills;
}

/** Fetches detailed skill info including file contents. */
export function getSkillDetail(name: string): Promise<SkillDetail> {
  return getAgentSkillDetail({ name });
}

/** Installs a skill package globally (~/.agents/skills) via the skills CLI. */
export async function addSkill(source: string): Promise<void> {
  await addAgentSkill({ source });
}

/** Removes an installed skill by name (user-installed skills only). */
export async function removeSkill(name: string): Promise<void> {
  await removeAgentSkill({ name });
}

/** Updates one installed skill to its latest version. */
export async function updateSkill(name: string): Promise<void> {
  await updateAgentSkill({ name });
}

/** Updates every installed global skill via the skills CLI. */
export async function updateAllSkills(): Promise<void> {
  await updateAllAgentSkills();
}
