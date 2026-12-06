import type { Href } from 'expo-router';

import { Button, type ButtonIcon } from '@/components/button';

/**
 * An icon-only control: close, the title bar's ••• and sparkles, a step back
 * or on. One size everywhere (an ICON_ONLY glyph in a TAP square) and one
 * look: no edge, or with `outline` the outline button's edge, never heavier.
 * `label` is what a screen reader says, so it is required. `expanded` is for
 * one that opens a panel or menu; `ink` for one on a coloured band; `keys`
 * for one the keyboard also does (Ctrl B), shown after its name in the
 * tooltip.
 */
export function IconButton({
  icon,
  label,
  onPress,
  href,
  outline = false,
  disabled,
  expanded,
  ink,
  hold,
  keys,
  testID,
}: {
  icon: ButtonIcon;
  label: string;
  onPress?: () => void;
  href?: Href;
  outline?: boolean;
  disabled?: boolean;
  expanded?: boolean;
  ink?: string;
  /** Only a press held this long (ms) counts (Button's `hold`). */
  hold?: number;
  /** The keys that do the same (Button's `keys`). */
  keys?: string;
  testID?: string;
}) {
  return (
    <Button
      variant={outline ? 'outline' : 'ghost'}
      icon={icon}
      label={label}
      iconOnly
      onPress={onPress}
      href={href}
      disabled={disabled}
      expanded={expanded}
      ink={ink}
      hold={hold}
      keys={keys}
      testID={testID}
    />
  );
}
