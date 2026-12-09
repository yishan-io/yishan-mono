import { useQuery } from "@tanstack/react-query";
import { getErrorMessage } from "@yishan-io/core";
import { isCompleteBranch, pickSourceBranch, suggestTargetBranch } from "@yishan-io/core/git";
import { useMemo, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { MONO_FONT } from "@/markdown/markdownStyles";
import { createWorkspaceWithAgent } from "@/newWorkspace/newWorkspaceActions";
import { creatableProjects, firstLine } from "@/newWorkspace/newWorkspaceForm";
import { branchListQueryOptions } from "@/newWorkspace/queries";
import { useConnectionStore } from "@/state/connectionStore";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ProjectPicker from "@/views/newWorkspace/ProjectPicker";
import SheetHeader from "@/views/sheets/SheetHeader";
import { projectsQueryOptions } from "@/workspaces/queries";

type Props = { nodeId: string; isOpen: boolean; onClose: () => void };

/** Creates a workspace on a new branch and starts the ys agent on what to do; the phone then opens it. */
export default function NewWorkspaceView({ nodeId, isOpen, onClose }: Props) {
  const tokens = useThemeTokens();
  const isConnected = useConnectionStore((store) => store.connectionState === "connected");
  const projects = useQuery({ ...projectsQueryOptions(nodeId), enabled: isConnected });
  const choices = useMemo(() => creatableProjects(projects.data ?? []), [projects.data]);
  const [pickedId, setPickedId] = useState("");
  const [prompt, setPrompt] = useState("");
  const [typedBranch, setTypedBranch] = useState<string | null>(null);
  const [state, setState] = useState<{ isCreating: boolean; error: string }>({ isCreating: false, error: "" });
  const project = choices.find((choice) => choice.projectId === pickedId) ?? choices[0];
  const branches = useQuery({
    ...branchListQueryOptions(nodeId, project?.primary.id ?? ""),
    enabled: isConnected && isOpen && !!project,
  });
  const list = branches.data;
  const projectBranch = project?.primary.branch?.trim() || "main";
  const sourceBranch = list
    ? pickSourceBranch(
        [...(list.localBranches ?? []), ...(list.worktreeBranches ?? []), ...(list.remoteBranches ?? [])],
        projectBranch,
      )
    : "";
  const branch = (typedBranch ?? suggestTargetBranch(firstLine(prompt))).trim();
  const canCreate =
    !!project && prompt.trim() !== "" && isCompleteBranch(branch) && sourceBranch !== "" && !state.isCreating;
  const muted = { color: tokens.colors.textSecondary };
  const fieldStyle = {
    color: tokens.colors.textPrimary,
    borderColor: tokens.colors.borderDefault,
    backgroundColor: tokens.colors.backgroundSurface,
  };

  const create = () => {
    if (!project || !canCreate) return;
    setState({ isCreating: true, error: "" });
    createWorkspaceWithAgent(nodeId, {
      projectId: project.projectId,
      branch,
      sourceBranch,
      prompt: prompt.trim(),
    }).then(
      () => {
        setState({ isCreating: false, error: "" });
        setPrompt("");
        setTypedBranch(null);
      },
      (error: unknown) => setState({ isCreating: false, error: getErrorMessage(error) }),
    );
  };

  return (
    <Modal
      visible={isOpen}
      animationType="slide"
      presentationStyle="pageSheet"
      allowSwipeDismissal
      onRequestClose={onClose}
    >
      <View style={[styles.screen, { backgroundColor: tokens.colors.backgroundApp }]}>
        <SheetHeader onClose={onClose}>
          <Text style={[styles.title, { color: tokens.colors.textPrimary }]}>New workspace</Text>
        </SheetHeader>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={[styles.label, muted]}>Project</Text>
          {choices.length === 0 ? (
            <Text style={[styles.hint, muted]}>No project with a git checkout on this computer.</Text>
          ) : (
            <ProjectPicker projects={choices} pickedId={project?.projectId ?? ""} onPick={setPickedId} />
          )}
          <Text style={[styles.label, muted]}>What to do</Text>
          <TextInput
            value={prompt}
            onChangeText={setPrompt}
            multiline
            placeholder="Describe the change; it is the agent's first message."
            placeholderTextColor={tokens.colors.textSecondary}
            style={[styles.prompt, fieldStyle]}
          />
          <Text style={[styles.hint, muted]}>Sent to the ys agent as its first message. No Local Task is created.</Text>
          <Text style={[styles.label, muted]}>Branch</Text>
          <TextInput
            value={branch}
            onChangeText={setTypedBranch}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="branch-name"
            placeholderTextColor={tokens.colors.textSecondary}
            style={[styles.branch, fieldStyle]}
          />
          <Text style={[styles.hint, muted]}>
            {branches.isLoading
              ? "Reading the branches…"
              : sourceBranch
                ? `From ${sourceBranch}.`
                : "No branch to start from."}
            {typedBranch === null ? " Named after what to do; you can change it." : ""}
          </Text>
          {state.error ? <Text style={[styles.hint, { color: tokens.colors.tag.red }]}>{state.error}</Text> : null}
        </ScrollView>
        <View style={[styles.footer, { borderTopColor: tokens.colors.secondary }]}>
          <Pressable
            onPress={create}
            disabled={!canCreate}
            style={[
              styles.create,
              { backgroundColor: canCreate ? tokens.colors.primary : tokens.colors.borderDefault },
            ]}
            accessibilityRole="button"
          >
            {state.isCreating ? (
              <View style={styles.creating}>
                <ActivityIndicator color={tokens.colors.backgroundSurface} />
                <Text style={[styles.createText, { color: tokens.colors.backgroundSurface }]}>Creating…</Text>
              </View>
            ) : (
              <Text style={[styles.createText, { color: tokens.colors.backgroundSurface }]}>Create and start</Text>
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingTop: 8 },
  title: { fontSize: 17, fontWeight: "600", paddingVertical: 10 },
  content: { padding: 16, gap: 8 },
  label: { fontSize: 13, fontWeight: "600", marginTop: 12 },
  hint: { fontSize: 12 },
  prompt: {
    minHeight: 120,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    lineHeight: 22,
    textAlignVertical: "top",
  },
  branch: { height: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontFamily: MONO_FONT, fontSize: 14 },
  footer: { padding: 16, paddingBottom: 34, borderTopWidth: StyleSheet.hairlineWidth },
  create: { height: 50, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  creating: { flexDirection: "row", alignItems: "center", gap: 8 },
  createText: { fontSize: 16, fontWeight: "600" },
});
