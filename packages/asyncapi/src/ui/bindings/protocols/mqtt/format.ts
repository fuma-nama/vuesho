export function formatQos(value?: number) {
  if (value === 0) return "At most once (0)";
  if (value === 1) return "At least once (1)";
  if (value === 2) return "Exactly once (2)";
  return value?.toString();
}

export function formatPayloadFormatIndicator(value?: number) {
  if (value === 0) return "Unspecified bytes (0)";
  if (value === 1) return "UTF-8 (1)";
  return value?.toString();
}
