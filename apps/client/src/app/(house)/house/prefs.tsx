import { Redirect } from 'expo-router';

/** Preferences are on Settings now: an old link lands there. */
export default function PrefsScreen() {
  return <Redirect href="/you/prefs" />;
}
