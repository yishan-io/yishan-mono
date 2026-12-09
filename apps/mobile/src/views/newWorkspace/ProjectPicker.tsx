import { Pressable, StyleSheet, Text, View } from "react-native";

import { MONO_FONT } from "@/markdown/markdownStyles";
import type { CreatableProject } from "@/newWorkspace/newWorkspaceForm";
import { useThemeTokens } from "@/theme/useThemeTokens";

type Props = { projects: CreatableProject[]; pickedId: string; onPick: (projectId: string) => void };

/** The projects to create a workspace in, one picked. */
export default function ProjectPicker({ projects, pickedId, onPick }: Props) {
  const tokens = useThemeTokens();
  return (
    <View
      style={[
        styles.list,
        { borderColor: tokens.colors.borderDefault, backgroundColor: tokens.colors.backgroundSurface },
      ]}
    >
      {projects.map((project, index) => {
        const isPicked = project.projectId === pickedId;
        return (
          <Pressable
            key={project.projectId}
            onPress={() => onPick(project.projectId)}
            style={[
              styles.row,
              index > 0 ? { borderTopColor: tokens.colors.secondary, borderTopWidth: StyleSheet.hairlineWidth } : null,
            ]}
            accessibilityRole="radio"
            accessibilityState={{ checked: isPicked }}
          >
            <View style={styles.text}>
              <Text style={[styles.name, { color: tokens.colors.textPrimary }]}>{project.name}</Text>
              <Text
                style={[styles.path, { color: tokens.colors.textSecondary }]}
                numberOfLines={1}
                ellipsizeMode="head"
              >
                {project.primary.localPath}
              </Text>
            </View>
            <View
              style={[
                styles.dot,
                {
                  borderColor: isPicked ? tokens.colors.primary : tokens.colors.textSecondary,
                  borderWidth: isPicked ? 6 : 2,
                },
              ]}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { borderWidth: 1, borderRadius: 12, overflow: "hidden" },
  row: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  text: { flex: 1, gap: 1 },
  name: { fontSize: 15, fontWeight: "600" },
  path: { fontFamily: MONO_FONT, fontSize: 11 },
  dot: { width: 20, height: 20, borderRadius: 10 },
});
