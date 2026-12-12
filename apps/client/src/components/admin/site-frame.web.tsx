import { createElement } from 'react';
import { StyleSheet, View } from 'react-native';

import { RADIUS, useTheme } from '@/theme';

/** As tall as a phone's screen: what a reader sees before they scroll. */
const HEIGHT = 720;

/**
 * A page of the site (jonz.app/articles/…) drawn beside the editor, as a
 * reader will see it: the site's own page in a frame, from the same
 * address, which the site lets jonz.app frame (apps/site, PREVIEW_HEADERS).
 */
export function SiteFrame({ path, title }: { path: string; title: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.frame, { borderColor: colors.border }]} testID="site-frame">
      {createElement('iframe', { src: path, title, style: { border: 0, width: '100%', height: '100%' } })}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { height: HEIGHT, borderWidth: 1, borderRadius: RADIUS, overflow: 'hidden' },
});
