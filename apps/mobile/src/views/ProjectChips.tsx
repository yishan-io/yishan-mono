import type { ProjectWithWorkspaces } from "@yishan-io/core/daemon/generated";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";
import ProjectIcon from "@/views/icon/ProjectIcon";

type Props = { projects: ProjectWithWorkspaces[]; pickedId: string | null; onPick: (projectId: string) => void };

/** The computer's projects as one scrolling row; the picked one is the project whose tasks are shown. */
export default function ProjectChips({ projects, pickedId, onPick }: Props) {
  const tokens = useThemeTokens();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {projects.map((project) => {
        const isPicked = project.id === pickedId;
        return (
          <Pressable
            key={project.id}
            onPress={() => onPick(project.id)}
            style={[
              styles.chip,
              {
                borderColor: isPicked ? tokens.colors.primary : tokens.colors.borderDefault,
                backgroundColor: isPicked ? tokens.colors.actionHover : tokens.colors.backgroundSurface,
              },
            ]}
            accessibilityRole="radio"
            accessibilityState={{ checked: isPicked }}
          >
            <ProjectIcon icon={project.icon} color={project.color} size="sm" />
            <Text style={[styles.name, { color: tokens.colors.textPrimary }]} numberOfLines={1}>
              {project.name}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8, paddingHorizontal: 16 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 18,
  },
  name: { maxWidth: 180, fontSize: 14, fontWeight: "600" },
});
