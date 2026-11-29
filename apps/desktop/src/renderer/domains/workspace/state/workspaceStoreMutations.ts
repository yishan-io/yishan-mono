/** Returns normalized workspace naming and branch values. */
export function normalizeCreateWorkspaceInput(input: {
  name: string;
}): {
  normalizedName: string;
  normalizedBranch: string;
} {
  const normalizedName = input.name.trim();
  return {
    normalizedName,
    normalizedBranch: "main",
  };
}
