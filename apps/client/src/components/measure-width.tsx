import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';

/** Wider than any line of words, so they lay out at their own width. */
const ROOMY = 10000;

/**
 * How wide some words are on one line at their own size: they lay out
 * unseen in a row too wide to wrap them, out of the page's flow, and say
 * their width through `onWidth`. For a line that shrinks rather than be cut
 * off (a page's title, Help's address): render it until the width is
 * known, then take it away, so the words are never on the page twice.
 * Clipped by whatever holds it, so it never widens the page.
 */
export function MeasureWidth({
  children,
  style,
  onWidth,
  testID,
}: {
  children: string;
  style: StyleProp<TextStyle>;
  onWidth: (width: number) => void;
  testID?: string;
}) {
  return (
    <View aria-hidden pointerEvents="none" style={styles.wide}>
      <Text
        style={[style, styles.natural]}
        onLayout={(event) => {
          if (event.nativeEvent.layout) onWidth(event.nativeEvent.layout.width);
        }}
        testID={testID}
      >
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wide: { position: 'absolute', left: 0, top: 0, width: ROOMY, flexDirection: 'row', opacity: 0 },
  natural: { flexGrow: 0, flexShrink: 0 },
});
