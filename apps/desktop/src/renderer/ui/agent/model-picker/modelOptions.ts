export type ModelPickerOption = {
  id: string;
  name: string;
  providerId: string;
  providerName: string;
};

export type ModelPickerProviderGroup = {
  providerId: string;
  providerName: string;
  models: ModelPickerOption[];
};

/** The model a new chat starts with. */
export type DefaultModel = { provider: string; modelId: string };

/** Groups normalized model-picker options by provider while preserving order. */
export function groupModelPickerOptionsByProvider(options: ModelPickerOption[]): ModelPickerProviderGroup[] {
  const providerGroups = new Map<string, ModelPickerProviderGroup>();

  for (const option of options) {
    const existingGroup = providerGroups.get(option.providerId);
    if (existingGroup) {
      existingGroup.models.push(option);
      continue;
    }

    providerGroups.set(option.providerId, {
      providerId: option.providerId,
      providerName: option.providerName,
      models: [option],
    });
  }

  return Array.from(providerGroups.values());
}
