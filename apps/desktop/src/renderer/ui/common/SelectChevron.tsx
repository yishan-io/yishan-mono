import { LuChevronDown } from "react-icons/lu";

/** Size of the arrow at the end of every dropdown field. */
export const SELECT_CHEVRON_SIZE = 16;

type Props = {
  /** MUI passes its icon classes here when the chevron is a Select's `IconComponent`. */
  className?: string;
};

/** The arrow at the end of a dropdown field: MUI selects, autocompletes and the custom pickers. */
export function SelectChevron({ className }: Props) {
  return <LuChevronDown className={className} size={SELECT_CHEVRON_SIZE} />;
}
