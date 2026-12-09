import { KIND_WASH, lidColour, withAlpha } from '@app/core';
import { StyleSheet, Text, View } from 'react-native';

import { Meta } from '@/components/text';
import { useWords } from '@/hooks/use-words';
import { FONT, MARK_GAP, TAG_RADIUS, useTheme } from '@/theme';

/**
 * A John's kind where its name goes unsaid: a short bar of its lid colour,
 * a bin lid seen side on, before the line (the John list, under its kind's
 * name; Row's `lid` puts it there). `lid` is the kind's own colour
 * (`#rrggbb`), made to read in this scheme, or `other`'s grey for a John
 * with no kind (a starting kind's name, such as `kitchen`, wears its bin
 * lid: the style page's samples). Where the line names the kind, it's a
 * `KindTag` instead.
 */
export function LidBar({ lid }: { lid: string }) {
  const { colors } = useTheme();
  return <View aria-hidden testID="lid-bar" style={[styles.bar, { backgroundColor: lidColour(colors, lid) }]} />;
}

/** How wide a lid bar is: words that line up past it start this far in, plus their gap. */
export const LID_BAR = 14;

/** The lid's corner: just off square. */
const BAR_CORNER = 1.5;

/**
 * A John's kind named on a soft wash of its lid colour, in bold ink, inside
 * a line of words (it wraps with them). The wash is the house's own colour
 * for that kind, as its lid reads in this scheme, so the words always meet
 * contrast on it. A John with no kind has none.
 */
function KindTag({ name, lid }: { name: string; lid: string }) {
  const { colors, scheme } = useTheme();
  return (
    <Text testID="kind-tag" style={[styles.tag, { backgroundColor: withAlpha(lidColour(colors, lid), KIND_WASH[scheme]), color: colors.foreground }]}>
      {name}
    </Text>
  );
}

/**
 * A meta line led by its John's kind: the kind on its `KindTag`, then the
 * rest in Meta ("Kitchen  today 21:00"). No kind, just the rest.
 */
export function KindMeta({
  before,
  kind,
  lid,
  rest,
  numberOfLines,
  testID,
}: {
  /** Whose it is, before the kind ("You, [Bins] done Tue"): the Track record's rows. */
  before?: string;
  /** The kind's name; '' for none. */
  kind: string;
  /** Its colour, as LidBar takes it. */
  lid: string;
  rest: string;
  numberOfLines?: number;
  testID?: string;
}) {
  const words = useWords();
  return (
    <Meta numberOfLines={numberOfLines} style={styles.shrink} testID={testID}>
      {before ? words('common.join.then', { first: words('common.join.trailingComma', { text: before }), second: '' }) : null}
      {kind ? <KindTag name={kind} lid={lid} /> : null}
      {kind && rest ? words('common.join.lead', { text: rest }) : rest}
    </Meta>
  );
}

const styles = StyleSheet.create({
  bar: { width: LID_BAR, height: 5, borderRadius: BAR_CORNER },
  tag: { fontFamily: FONT.bold, paddingHorizontal: MARK_GAP, borderRadius: TAG_RADIUS },
  shrink: { flexShrink: 1 },
});
