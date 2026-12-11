import { useMutation } from "@tanstack/react-query";
import type { Automation } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { Alert, StyleSheet, View } from "react-native";

import { runAutomationNow, setAutomationStatus } from "@/automations/automationActions";
import { errorText } from "@/i18n/errorText";
import ActionButton from "@/views/ActionButton";

type Props = { nodeId: string; automation: Automation };

/** Pause or resume an automation, and run it now; a paused one can still be run. */
export default function AutomationControls({ nodeId, automation }: Props) {
  const { t } = useTranslation();
  const { id, status } = automation;
  const changeStatus = useMutation({
    mutationFn: (next: "active" | "paused") => setAutomationStatus(nodeId, id, next),
    onError: (error, next) =>
      Alert.alert(
        t(next === "paused" ? "automations.actions.pauseFailed" : "automations.actions.resumeFailed"),
        errorText(error, t),
      ),
  });
  const runNow = useMutation({
    mutationFn: () => runAutomationNow(nodeId, id),
    onError: (error) => Alert.alert(t("automations.actions.runFailed"), errorText(error, t)),
  });
  const isActive = status === "active";
  return (
    <View style={styles.row}>
      {isActive || status === "paused" ? (
        <View style={styles.button}>
          <ActionButton
            variant="secondary"
            label={t(isActive ? "automations.actions.pause" : "automations.actions.resume")}
            isDisabled={changeStatus.isPending}
            onPress={() => changeStatus.mutate(isActive ? "paused" : "active")}
          />
        </View>
      ) : null}
      <View style={styles.button}>
        <ActionButton
          label={t(runNow.isPending ? "automations.actions.starting" : "automations.actions.runNow")}
          isDisabled={runNow.isPending}
          onPress={() => runNow.mutate()}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 10 },
  button: { flex: 1 },
});
