import { Box, ButtonBase } from "@mui/material";

type Choice<Value extends string> = { value: Value; label: string };

type Props<Value extends string> = {
  label: string;
  choices: Choice<Value>[];
  value: Value;
  onChange: (value: Value) => void;
};

/** A small row of text choices, one picked: the picked one sits on a soft fill, the rest are plain grey words. */
export function QuietChoices<Value extends string>({ label, choices, value, onChange }: Props<Value>) {
  return (
    <Box role="radiogroup" aria-label={label} sx={{ display: "flex", gap: 0.25 }}>
      {choices.map((choice) => {
        const active = choice.value === value;
        return (
          <ButtonBase
            key={choice.value}
            role="radio"
            aria-checked={active}
            onClick={() => onChange(choice.value)}
            sx={{
              height: 26,
              px: 0.75,
              borderRadius: 1,
              fontSize: 12,
              color: active ? "text.primary" : "text.secondary",
              fontWeight: active ? 500 : 400,
              bgcolor: active ? "action.selected" : "transparent",
              "&:hover": { bgcolor: active ? "action.selected" : "action.hover", color: "text.primary" },
            }}
          >
            {choice.label}
          </ButtonBase>
        );
      })}
    </Box>
  );
}
