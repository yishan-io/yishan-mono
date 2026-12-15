import { Box, Divider } from "@mui/material";
import { Fragment } from "react";
import { ToolCheckRow } from "./ToolCheckRow";
import { YishanCliAction } from "./YishanCliAction";
import type { ToolCheck } from "./toolChecks";

type Props = {
  checks: ToolCheck[];
  isChecking: boolean;
};

/** Every tool Yishan works through, one row each, as the setup page and the Tools settings page show them. */
export function ToolCheckList({ checks, isChecking }: Props) {
  return (
    <Box>
      {checks.map((check, index) => (
        <Fragment key={check.toolId}>
          {index > 0 ? <Divider /> : null}
          <ToolCheckRow
            check={check}
            isChecking={isChecking}
            action={check.toolId === "yishan" ? <YishanCliAction check={check} /> : null}
          />
        </Fragment>
      ))}
    </Box>
  );
}
