import { Pressable, View } from "react-native";

import { RiffLockup, type LogoProps as RiffLogoProps } from "./Logo";
import { Text } from "./Text";

/**
 * The RIFF brand mark in the app header. Renders the approved primary lockup
 * from ./Logo in the inverted variation — magenta pick, white wordmark — which
 * is the variant the brand guide specifies for dark surfaces, and the app
 * shell sits on Ink Black.
 *
 * Pass `onPress` to make it a shortcut back to Home, which is what the web
 * wordmark does — it is a link to /dashboard there. Without `onPress` it stays
 * a plain header mark, so the admin header is unaffected.
 *
 * The props are unchanged from the previous text mark, so callers keep working:
 * `size` is still the mark's height in px.
 */
export function Wordmark({
  size = 24,
  suffix,
  onPress,
  clear = { r: 1 },
}: {
  size?: number;
  suffix?: string;
  onPress?: () => void;
  /**
   * Per-side clear space, forwarded to the lockup. Defaults to the right side
   * only: this mark is a native header title, and the navigator already lays
   * out generous space above, below and to the left of it.
   */
  clear?: RiffLogoProps["clear"];
}) {
  const label = suffix ? `Riff ${suffix}` : "Riff";

  const mark = (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      {/* The lockup already contains the wordmark, so it carries the whole
          mark at roughly the height the text mark used to occupy. */}
      <RiffLockup height={size * 0.82} tone="inverted" clear={clear} />
      {suffix ? <Text variant="caption">{suffix}</Text> : null}
    </View>
  );

  if (!onPress) {
    return (
      <View accessibilityRole="header" accessibilityLabel={label}>
        {mark}
      </View>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={`${label}, go to Home`}
      // The mark is short and sits at the screen edge, so widen the touch
      // target rather than the mark itself.
      hitSlop={12}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      {mark}
    </Pressable>
  );
}
