// Scratch: selected-tab options for the picker (localStorage zzSel = '' | 'a' | 'b' | 'c'). Never merge.
import type { LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';

import { RADIUS, SPACE, useTheme } from '@/theme';

export const ZZ_SEL: string = (typeof localStorage !== 'undefined' && localStorage.getItem('zzSel')) || '';
export const ZZ_BAR = ZZ_SEL === '' || ZZ_SEL === 'a';

/** B: the icon in a hi-vis pill when it's the current place (56 x 32; 48 x 32 beside its name on the open rail). */
export function ZzIcon({ icon: Icon, on, ink, size = 24, beside = false, stroke }: { icon: LucideIcon; on: boolean; ink: string; size?: number; beside?: boolean; stroke?: object }) {
  const { colors } = useTheme();
  if (ZZ_SEL !== 'b')
    return (
      <View>
        <Icon size={size} color={ink} strokeWidth={2.5} {...stroke} aria-hidden />
      </View>
    );
  return (
    <View
      style={{
        width: beside ? 48 : 56,
        height: 32,
        borderRadius: 16,
        marginLeft: beside ? -12 : 0,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: on ? colors.hivis : 'transparent',
      }}
    >
      <Icon size={size} color={on ? colors.onHivis : ink} strokeWidth={2.5} {...stroke} aria-hidden />
    </View>
  );
}

/** C: a rounded tile in the accent colour behind the current place. */
export function ZzTile({ on, x = SPACE.sm, y = 0 }: { on: boolean; x?: number; y?: number }) {
  const { colors } = useTheme();
  if (ZZ_SEL !== 'c' || !on) return null;
  return <View aria-hidden style={{ position: 'absolute', left: x, right: x, top: y, bottom: y, borderRadius: RADIUS, backgroundColor: colors.accent }} />;
}
